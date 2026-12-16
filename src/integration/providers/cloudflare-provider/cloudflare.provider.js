import axios from "axios";
import { BaseProvider } from "../base.provider.js";
import { CloudflareParser } from "./parser.js";

function extractConfig(params) {
    if (!params) return {};
    if (params.cloudflare) return { ...params.cloudflare };
    if (params.config) return params.config.cloudflare ? { ...params.config.cloudflare } : { ...params.config };
    return { ...params };
}

function getHeaders(apiKey) {
    return {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
    };
}

function extractDomain(url) {
    if (!url) return null;
    const domain = url.replace(/(^\w+:|^)\/\//, "").replace(/\/$/, "");
    return domain.split("/")[0];
}

export class CloudflareProvider extends BaseProvider {
    static providerName = "Cloudflare";

    static {
        this.registerCapability("assets", "getAssets", {
            aliases: ["fetchassets", "fetch-assets", "dns", "zones"],
            description: "Discover DNS records, IPs, subdomains, users, and Access apps from Cloudflare"
        });
    }

    static async verifyIntegrationConfig(config) {
        const { apiKey, skipLiveCheck } = extractConfig(config);
        if (!apiKey) {
            throw new Error("API Key is required");
        }
        if (skipLiveCheck) return true;

        const response = await axios.get("https://api.cloudflare.com/client/v4/user/tokens/verify", {
            headers: getHeaders(apiKey)
        });
        if (!response.data?.success) {
            throw new Error(`Cloudflare API error: ${response.data?.errors?.[0]?.message || "Unknown error"}`);
        }
        return true;
    }

    static async _fetchZones(apiKey) {
        const zones = [];
        let page = 1;
        let totalPages = 1;

        do {
            const response = await axios.get("https://api.cloudflare.com/client/v4/zones", {
                headers: getHeaders(apiKey),
                params: { page, per_page: 50 }
            });
            if (!response.data?.success) {
                throw new Error(`Cloudflare API error: ${response.data?.errors?.[0]?.message || "Unknown error"}`);
            }
            zones.push(...(response.data.result || []));
            const info = response.data.result_info;
            totalPages = info?.total_count ? Math.ceil(info.total_count / 50) : 1;
            page++;
        } while (page <= totalPages);

        return zones;
    }

    static async _fetchDnsRecords(apiKey, zoneId) {
        const records = [];
        let page = 1;
        let totalPages = 1;

        try {
            do {
                const response = await axios.get(`https://api.cloudflare.com/client/v4/zones/${zoneId}/dns_records`, {
                    headers: getHeaders(apiKey),
                    params: { page, per_page: 100 }
                });
                if (!response.data?.success) return records;
                records.push(...(response.data.result || []));
                const info = response.data.result_info;
                totalPages = info?.total_count ? Math.ceil(info.total_count / 100) : 1;
                page++;
            } while (page <= totalPages);
        } catch {
            // Return partial/empty on per-zone failure
        }
        return records;
    }

    static async _fetchUsers(apiKey, accountId) {
        try {
            const response = await axios.get(`https://api.cloudflare.com/client/v4/accounts/${accountId}/access/users`, {
                headers: getHeaders(apiKey)
            });
            return response.data?.success ? (response.data.result || []) : [];
        } catch {
            return [];
        }
    }

    static async _fetchApplications(apiKey, accountId) {
        try {
            const response = await axios.get(`https://api.cloudflare.com/client/v4/accounts/${accountId}/access/apps`, {
                headers: getHeaders(apiKey)
            });
            return response.data?.success ? (response.data.result || []) : [];
        } catch {
            return [];
        }
    }

    static async getAssets(config) {
        const { apiKey, orgWebsite } = extractConfig(config);
        if (!apiKey) {
            throw new Error("API Key is required for Cloudflare integration");
        }

        const zones = await this._fetchZones(apiKey);
        const allAssets = [];

        for (const zone of zones) {
            const dnsRecords = await this._fetchDnsRecords(apiKey, zone.id);
            const rawBatch = dnsRecords.map((record) => ({
                type: "dns",
                value: record.content,
                adapterData: record
            }));
            allAssets.push(...CloudflareParser.parseAssets(rawBatch));
        }

        const accountIds = [...new Set(zones.map((z) => z.account?.id).filter(Boolean))];
        const orgDomain = extractDomain(orgWebsite);

        for (const accountId of accountIds) {
            const users = await this._fetchUsers(apiKey, accountId);
            allAssets.push(
                ...CloudflareParser.parseAssets(
                    users.map((user) => ({ type: "employee", value: user.email, adapterData: user }))
                )
            );

            const apps = await this._fetchApplications(apiKey, accountId);
            const processedApps = apps.map((app) => {
                let appType = app.app_type;
                if (!appType && orgDomain && app.domain) {
                    const appDomain = extractDomain(app.domain);
                    appType = (appDomain === orgDomain || appDomain.endsWith(`.${orgDomain}`)) ? "OnPrem" : "SaaS";
                } else if (!appType) {
                    appType = "Not Determined";
                }
                return { ...app, app_type: appType };
            });

            allAssets.push(
                ...CloudflareParser.parseAssets(
                    processedApps.map((app) => ({
                        type: "application",
                        value: app.domain || app.name || app.id,
                        adapterData: app
                    }))
                )
            );
        }

        return allAssets;
    }
}
