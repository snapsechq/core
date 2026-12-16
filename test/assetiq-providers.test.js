import { describe, it, expect } from "vitest";
import {
    Provider,
    CrtParser,
    CensysParser,
    HackerTargetParser,
    SlackParser,
    CloudflareParser,
    HostingerParser,
    PostmanParser,
    SwaggerParser,
    GsheetParser,
    DnsParser,
    SslcertParser,
    GoogleParser
} from "../src/integration/index.js";

const ASSETIQ_PROVIDER_IDS = [
    "crt",
    "censys",
    "hackertarget",
    "slack",
    "cloudflare",
    "hostinger",
    "postman",
    "swagger",
    "gsheet",
    "dns",
    "sslcert",
    "google"
];

describe("AssetIQ Providers Registry & Capabilities", () => {
    it.each(ASSETIQ_PROVIDER_IDS)("registers %s provider with assets capability", (id) => {
        expect(Provider.isProviderAvailable(id)).toBe(true);
        expect(Provider.hasCapability(id, "assets")).toBe(true);
        expect(Provider.hasCapability(id, "fetchAssets")).toBe(true);
    });
});

describe("AssetIQ Providers verifyIntegrationConfig", () => {
    it("validates required fields for crt, censys, hackertarget, hostinger", async () => {
        await expect(Provider.verifyIntegrationConfig("crt", {})).rejects.toThrow("Domain is required");
        await expect(Provider.verifyIntegrationConfig("crt", { domain: "example.com" })).resolves.toBe(true);

        await expect(Provider.verifyIntegrationConfig("censys", { domain: "example.com" })).rejects.toThrow();
        await expect(
            Provider.verifyIntegrationConfig("censys", { domain: "example.com", apiId: "id", apiSecret: "sec" })
        ).resolves.toBe(true);

        await expect(Provider.verifyIntegrationConfig("hackertarget", {})).rejects.toThrow("Domain is required");
        await expect(Provider.verifyIntegrationConfig("hackertarget", { domain: "example.com" })).resolves.toBe(true);

        await expect(Provider.verifyIntegrationConfig("hostinger", {})).rejects.toThrow("API Key is required");
        await expect(Provider.verifyIntegrationConfig("hostinger", { apiKey: "h_key" })).resolves.toBe(true);
    });

    it("validates required fields with skipLiveCheck for slack, cloudflare, postman, swagger, gsheet, google", async () => {
        await expect(Provider.verifyIntegrationConfig("slack", {})).rejects.toThrow();
        await expect(Provider.verifyIntegrationConfig("slack", { accessToken: "xoxb-123", skipLiveCheck: true })).resolves.toBe(true);

        await expect(Provider.verifyIntegrationConfig("cloudflare", {})).rejects.toThrow();
        await expect(Provider.verifyIntegrationConfig("cloudflare", { apiKey: "cf-key", skipLiveCheck: true })).resolves.toBe(true);

        await expect(Provider.verifyIntegrationConfig("postman", {})).rejects.toThrow();
        await expect(Provider.verifyIntegrationConfig("postman", { apiKey: "pm-key", skipLiveCheck: true })).resolves.toBe(true);

        await expect(Provider.verifyIntegrationConfig("swagger", {})).rejects.toThrow();
        await expect(Provider.verifyIntegrationConfig("swagger", { swaggerUrl: "https://api.example.com/openapi.json", skipLiveCheck: true })).resolves.toBe(true);

        await expect(Provider.verifyIntegrationConfig("gsheet", { sheetUrl: "https://invalid" })).rejects.toThrow();
        await expect(
            Provider.verifyIntegrationConfig("gsheet", {
                sheetUrl: "https://docs.google.com/spreadsheets/d/abc123/edit",
                skipLiveCheck: true
            })
        ).resolves.toBe(true);

        await expect(Provider.verifyIntegrationConfig("google", {})).rejects.toThrow();
        await expect(
            Provider.verifyIntegrationConfig("google", {
                serviceAccountKey: JSON.stringify({ client_email: "sa@test.iam.gserviceaccount.com", private_key: "key" }),
                adminEmail: "admin@example.com",
                skipLiveCheck: true
            })
        ).resolves.toBe(true);
    });

    it("validates dns and sslcert without required config fields", async () => {
        await expect(Provider.verifyIntegrationConfig("dns", {})).resolves.toBe(true);
        await expect(Provider.verifyIntegrationConfig("sslcert", {})).resolves.toBe(true);
    });
});

describe("AssetIQ Parsers Normalized Schema ({ type, value, metadata })", () => {
    it("CrtParser normalizes subdomains", () => {
        const assets = CrtParser.parseAssets([
            { id: 1, name_value: "*.api.example.com\napp.example.com", common_name: "example.com", serial_number: "123" }
        ]);
        expect(assets).toHaveLength(2);
        expect(assets[0]).toMatchObject({ type: "subdomain", value: "api.example.com" });
        expect(assets[0].metadata.crt_id).toBe(1);
    });

    it("CensysParser normalizes certificates and subdomains", () => {
        const assets = CensysParser.parseAssets([
            {
                fingerprint_sha256: "fp1",
                names: ["*.sub.example.com"],
                parsed: { serial_number: "sn1", issuer: "Let's Encrypt", subject: { common_name: ["sub.example.com"] } }
            }
        ]);
        expect(assets.some((a) => a.type === "certificate" && a.value === "sn1")).toBe(true);
        expect(assets.some((a) => a.type === "subdomain" && a.value === "sub.example.com")).toBe(true);
    });

    it("HackerTargetParser normalizes hostsearch CSV lines", () => {
        const assets = HackerTargetParser.parseAssets("api.example.com,1.2.3.4\nother.org,5.6.7.8", "example.com");
        expect(assets).toEqual([
            { type: "subdomain", value: "api.example.com", links: [], metadata: { ip: "1.2.3.4" } }
        ]);
    });

    it("SlackParser normalizes workspace members", () => {
        const assets = SlackParser.parseAssets([
            { id: "U1", name: "alice", real_name: "Alice", profile: { email: "alice@example.com" } }
        ]);
        expect(assets[0]).toMatchObject({ type: "employee", value: "alice@example.com" });
        expect(assets[0].metadata.userId).toBe("U1");
    });

    it("CloudflareParser normalizes DNS, IP, subdomain, employee, and application", () => {
        const assets = CloudflareParser.parseAssets([
            { type: "dns", value: "1.1.1.1", adapterData: { id: "r1", type: "A", name: "www.example.com", content: "1.1.1.1", zone_name: "example.com" } },
            { type: "employee", value: "bob@example.com", adapterData: { id: "u1", email: "bob@example.com" } },
            { type: "application", value: "app.example.com", adapterData: { id: "a1", name: "App", domain: "app.example.com", app_type: "OnPrem" } }
        ]);
        expect(assets.map((a) => a.type)).toEqual(["dns", "ip", "subdomain", "employee", "application"]);
    });

    it("HostingerParser normalizes VPS, IP, domain, DNS, and firewall policy", () => {
        const assets = HostingerParser.parseAssets([
            { type: "policy", data: { id: 10, name: "web-fw", rules: [] } },
            { type: "vps", data: { id: 1, hostname: "web1.example.com", ip: "9.9.9.9", firewall_group_id: 10 } },
            { type: "domain", data: { id: 2, name: "example.com", status: "active" } }
        ], [{ id: 10, name: "web-fw" }]);
        expect(assets.map((a) => a.type)).toEqual(["policy", "server", "ip", "subdomain"]);
    });

    it("PostmanParser & SwaggerParser normalize API and endpoint assets", () => {
        const pm = PostmanParser.parseAssets([
            { type: "api", name: "Orders API", uid: "c1" },
            { type: "endpoint", method: "GET", url: "https://api.example.com/orders", path: "/orders", context: { collectionInfo: { name: "Orders API" } } }
        ]);
        expect(pm[0]).toMatchObject({ type: "api", value: "Orders API" });
        expect(pm[1]).toMatchObject({ type: "endpoint", value: "GET https://api.example.com/orders" });

        const sw = SwaggerParser.parseAssets([
            { type: "api", name: "Users API", version: "1.0.0" },
            { type: "endpoint", method: "POST", url: "https://api.example.com/users", path: "/users", context: { apiInfo: { name: "Users API", version: "1.0.0" } } }
        ]);
        expect(sw[0]).toMatchObject({ type: "api", value: "Users API" });
        expect(sw[1]).toMatchObject({ type: "endpoint", value: "POST https://api.example.com/users" });
    });

    it("GsheetParser normalizes CSV rows", () => {
        const assets = GsheetParser.parseAssets("type,value,owner\nsubdomain,portal.example.com,sec");
        expect(assets).toEqual([
            { type: "subdomain", value: "portal.example.com", links: [], metadata: { type: "subdomain", value: "portal.example.com", owner: "sec" } }
        ]);
    });

    it("DnsParser & SslcertParser normalize DNS records and TLS certificates", () => {
        const dnsAssets = DnsParser.parseAssets({ A: ["1.2.3.4"], TXT: [["v=spf1 ~all"]] }, "api.example.com");
        expect(dnsAssets).toHaveLength(2);
        expect(dnsAssets[0]).toMatchObject({ type: "dns", value: "1.2.3.4" });
        expect(dnsAssets[0].metadata.record_type).toBe("A");

        const sslAssets = SslcertParser.parseAssets([
            {
                subdomain: "api.example.com",
                certificate: {
                    serialNumber: "AA:BB",
                    subject: { CN: "api.example.com" },
                    subjectaltname: "DNS:api.example.com",
                    issuer: { O: "Let's Encrypt" },
                    valid_from: "Jan 1 2026",
                    valid_to: "Apr 1 2026"
                }
            }
        ]);
        expect(sslAssets[0]).toMatchObject({ type: "certificate", value: "AA:BB" });
        expect(sslAssets[0].metadata.common_name).toBe("api.example.com");
    });

    it("GoogleParser normalizes employees, groups, domains, drives, and oauth apps", () => {
        const assets = GoogleParser.parseAssets([
            { type: "employee", value: "alice@example.com", adapterData: { id: "1", primaryEmail: "alice@example.com" } },
            { type: "employee_group", value: "eng@example.com", adapterData: { id: "g1", email: "eng@example.com", members: [] } },
            { type: "domain", value: "example.com", adapterData: { domainName: "example.com", isPrimary: true } },
            { type: "shared_drive", value: "d1", adapterData: { id: "d1", name: "Security" } },
            { type: "oauth_app", value: "c1", adapterData: { clientId: "c1", displayText: "Slack", scopes: ["email"], users: ["alice@example.com"] } }
        ]);
        expect(assets.map((a) => a.type)).toEqual([
            "employee",
            "employee_group",
            "subdomain",
            "shared_drive",
            "oauth_app"
        ]);
    });
});
