import { promises as dns } from "node:dns";
import { BaseProvider } from "../base.provider.js";
import { DnsParser } from "./parser.js";

const RECORD_TYPES = ["A", "AAAA", "MX", "TXT", "CNAME", "NS", "SOA", "SRV", "CAA"];

function extractDomains(config = {}, params = {}) {
    const rawList = params.domains || params.assets || config.domains || config.assets || [];
    const list = Array.isArray(rawList) ? rawList : [rawList];
    const single = params.domain || config.domain;
    if (single) list.push(single);

    return [...new Set(
        list
            .map((item) => (typeof item === "string" ? item : item?.value))
            .filter((d) => typeof d === "string" && d.trim())
            .map((d) => d.trim())
    )];
}

export class DnsProvider extends BaseProvider {
    static providerName = "DNS Resolver";

    static {
        this.registerCapability("assets", "getAssets", {
            aliases: ["fetchassets", "fetch-assets", "resolve"],
            description: "Resolve DNS records for target domains and subdomains"
        });
    }

    static async verifyIntegrationConfig() {
        return true;
    }

    static async getAssets(config = {}, params = {}) {
        const domains = extractDomains(config, params);
        if (domains.length === 0) {
            return [];
        }

        const allAssets = [];
        for (const domain of domains) {
            const results = {};
            await Promise.allSettled(
                RECORD_TYPES.map(async (type) => {
                    try {
                        const records = await dns.resolve(domain, type);
                        results[type] = Array.isArray(records) ? records : [];
                    } catch {
                        // Ignore missing record types
                    }
                })
            );
            allAssets.push(...DnsParser.parseAssets(results, domain));
        }

        return allAssets;
    }
}
