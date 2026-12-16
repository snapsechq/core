import crypto from "node:crypto";
import axios from "axios";
import { BaseProvider } from "../base.provider.js";
import { GoogleParser } from "./parser.js";

const SCOPES = [
    "https://www.googleapis.com/auth/admin.directory.user.readonly",
    "https://www.googleapis.com/auth/admin.directory.group.readonly",
    "https://www.googleapis.com/auth/admin.directory.group.member.readonly",
    "https://www.googleapis.com/auth/admin.directory.domain.readonly",
    "https://www.googleapis.com/auth/admin.directory.user.security",
    "https://www.googleapis.com/auth/drive.readonly"
];

function extractConfig(params) {
    if (!params) return {};
    if (params.google) return { ...params.google };
    if (params.config) return params.config.google ? { ...params.config.google } : { ...params.config };
    return { ...params };
}

function base64UrlEncode(input) {
    return Buffer.from(input)
        .toString("base64")
        .replace(/=/g, "")
        .replace(/\+/g, "-")
        .replace(/\//g, "_");
}

function parseServiceAccount(serviceAccountKey) {
    let credentials;
    try {
        credentials = typeof serviceAccountKey === "string"
            ? JSON.parse(serviceAccountKey)
            : serviceAccountKey;
    } catch {
        throw new Error("Service Account Key must be valid JSON");
    }
    if (!credentials?.client_email || !credentials?.private_key) {
        throw new Error("Service Account Key is missing client_email or private_key");
    }
    return credentials;
}

function createSignedJwt(credentials, adminEmail, scopes) {
    const now = Math.floor(Date.now() / 1000);
    const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const payload = base64UrlEncode(JSON.stringify({
        iss: credentials.client_email,
        sub: adminEmail,
        scope: scopes.join(" "),
        aud: "https://oauth2.googleapis.com/token",
        iat: now,
        exp: now + 3600
    }));

    const signingInput = `${header}.${payload}`;
    const signer = crypto.createSign("RSA-SHA256");
    signer.update(signingInput);
    const signature = signer
        .sign(credentials.private_key, "base64")
        .replace(/=/g, "")
        .replace(/\+/g, "-")
        .replace(/\//g, "_");

    return `${signingInput}.${signature}`;
}

async function getAccessToken(serviceAccountKey, adminEmail, scopes) {
    const credentials = parseServiceAccount(serviceAccountKey);
    const assertion = createSignedJwt(credentials, adminEmail, scopes);

    const body = new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion
    });

    const response = await axios.post("https://oauth2.googleapis.com/token", body.toString(), {
        headers: { "Content-Type": "application/x-www-form-urlencoded" }
    });

    if (!response.data?.access_token) {
        throw new Error("Failed to obtain Google OAuth access token");
    }
    return response.data.access_token;
}

export class GoogleProvider extends BaseProvider {
    static providerName = "Google Workspace";

    static {
        this.registerCapability("assets", "getAssets", {
            aliases: ["fetchassets", "fetch-assets", "workspace", "employees", "domains"],
            description: "Fetch users, groups, domains, shared drives, and OAuth apps from Google Workspace"
        });
    }

    static async verifyIntegrationConfig(config) {
        const { serviceAccountKey, adminEmail, customerId, skipLiveCheck } = extractConfig(config);
        if (!serviceAccountKey || !adminEmail) {
            throw new Error("Service Account Key and Admin Email are required");
        }
        parseServiceAccount(serviceAccountKey);
        if (skipLiveCheck) return true;

        const token = await getAccessToken(serviceAccountKey, adminEmail, [
            "https://www.googleapis.com/auth/admin.directory.user.readonly"
        ]);
        await axios.get("https://admin.googleapis.com/admin/directory/v1/users", {
            headers: { Authorization: `Bearer ${token}` },
            params: { customer: customerId || "my_customer", maxResults: 1 }
        });
        return true;
    }

    static async _collect(fn, fallback = []) {
        try {
            return await fn();
        } catch {
            return fallback;
        }
    }

    static async getAssets(config) {
        const { serviceAccountKey, adminEmail, customerId } = extractConfig(config);
        if (!serviceAccountKey || !adminEmail) {
            throw new Error("Service Account Key and Admin Email are required for Google Workspace integration");
        }

        const token = await getAccessToken(serviceAccountKey, adminEmail, SCOPES);
        const headers = { Authorization: `Bearer ${token}` };
        const customer = customerId || "my_customer";
        const allAssets = [];

        // 1. Users
        const userEmails = [];
        await this._collect(async () => {
            let pageToken = null;
            do {
                const res = await axios.get("https://admin.googleapis.com/admin/directory/v1/users", {
                    headers,
                    params: { customer, maxResults: 500, orderBy: "email", ...(pageToken ? { pageToken } : {}) }
                });
                const users = res.data?.users || [];
                for (const u of users) {
                    if (u.primaryEmail) userEmails.push(u.primaryEmail);
                }
                allAssets.push(...GoogleParser.parseAssets(users.map((u) => ({ type: "employee", value: u.primaryEmail || u.id, adapterData: u }))));
                pageToken = res.data?.nextPageToken || null;
            } while (pageToken);
        });

        // 2. Groups + Members
        await this._collect(async () => {
            let pageToken = null;
            do {
                const res = await axios.get("https://admin.googleapis.com/admin/directory/v1/groups", {
                    headers,
                    params: { customer, maxResults: 200, ...(pageToken ? { pageToken } : {}) }
                });
                const groups = res.data?.groups || [];
                const enriched = await Promise.all(
                    groups.map(async (group) => {
                        const members = await this._collect(async () => {
                            let mToken = null;
                            const list = [];
                            do {
                                const mRes = await axios.get(
                                    `https://admin.googleapis.com/admin/directory/v1/groups/${encodeURIComponent(group.email)}/members`,
                                    { headers, params: { maxResults: 200, ...(mToken ? { pageToken: mToken } : {}) } }
                                );
                                for (const m of mRes.data?.members || []) {
                                    list.push({ email: m.email, role: m.role, type: m.type, status: m.status });
                                }
                                mToken = mRes.data?.nextPageToken || null;
                            } while (mToken);
                            return list;
                        }, []);
                        return { ...group, members };
                    })
                );
                allAssets.push(...GoogleParser.parseAssets(enriched.map((g) => ({ type: "employee_group", value: g.email || g.id, adapterData: g }))));
                pageToken = res.data?.nextPageToken || null;
            } while (pageToken);
        });

        // 3. Domains
        await this._collect(async () => {
            const res = await axios.get(`https://admin.googleapis.com/admin/directory/v1/customer/${encodeURIComponent(customer)}/domains`, { headers });
            const domains = res.data?.domains || [];
            allAssets.push(...GoogleParser.parseAssets(domains.map((d) => ({ type: "domain", value: d.domainName, adapterData: d }))));
        });

        // 4. Shared Drives
        await this._collect(async () => {
            let pageToken = null;
            do {
                const res = await axios.get("https://www.googleapis.com/drive/v3/drives", {
                    headers,
                    params: {
                        useDomainAdminAccess: true,
                        pageSize: 100,
                        fields: "nextPageToken,drives(id,name,createdTime,hidden,restrictions,orgUnitId,colorRgb,themeId)",
                        ...(pageToken ? { pageToken } : {})
                    }
                });
                const drives = res.data?.drives || [];
                allAssets.push(...GoogleParser.parseAssets(drives.map((d) => ({ type: "shared_drive", value: d.id, adapterData: d }))));
                pageToken = res.data?.nextPageToken || null;
            } while (pageToken);
        });

        // 5. OAuth Apps
        if (userEmails.length > 0) {
            await this._collect(async () => {
                const appsByClientId = new Map();
                await Promise.all(
                    userEmails.map(async (email) => {
                        const tokens = await this._collect(async () => {
                            const res = await axios.get(
                                `https://admin.googleapis.com/admin/directory/v1/users/${encodeURIComponent(email)}/tokens`,
                                { headers }
                            );
                            return res.data?.items || [];
                        }, []);

                        for (const t of tokens) {
                            if (!t.clientId) continue;
                            let app = appsByClientId.get(t.clientId);
                            if (!app) {
                                app = {
                                    clientId: t.clientId,
                                    displayText: t.displayText,
                                    nativeApp: t.nativeApp,
                                    anonymous: t.anonymous,
                                    scopes: new Set(),
                                    users: new Set()
                                };
                                appsByClientId.set(t.clientId, app);
                            }
                            (t.scopes || []).forEach((s) => app.scopes.add(s));
                            app.users.add(email);
                        }
                    })
                );

                const apps = Array.from(appsByClientId.values()).map((app) => ({
                    type: "oauth_app",
                    value: app.clientId,
                    adapterData: {
                        clientId: app.clientId,
                        displayText: app.displayText,
                        nativeApp: app.nativeApp,
                        anonymous: app.anonymous,
                        scopes: Array.from(app.scopes),
                        users: Array.from(app.users)
                    }
                }));
                allAssets.push(...GoogleParser.parseAssets(apps));
            });
        }

        return allAssets;
    }
}
