import axios from "axios";
import { BaseProvider } from "../base.provider.js";
import { HostingerParser } from "./parser.js";

function extractConfig(params) {
    if (!params) return {};
    if (params.hostinger) return { ...params.hostinger };
    if (params.config) return params.config.hostinger ? { ...params.config.hostinger } : { ...params.config };
    return { ...params };
}

function getHeaders(apiKey) {
    return {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
        "Content-Type": "application/json",
        "User-Agent": "SnapSec-Integration"
    };
}

export class HostingerProvider extends BaseProvider {
    static providerName = "Hostinger";

    static {
        this.registerCapability("assets", "getAssets", {
            aliases: ["fetchassets", "fetch-assets", "vps", "domains"],
            description: "Fetch VPS, domains, DNS records, and firewall policies from Hostinger"
        });
    }

    static async verifyIntegrationConfig(config) {
        const { apiKey } = extractConfig(config);
        if (!apiKey) {
            throw new Error("API Key is required");
        }
        return true;
    }

    static async _fetchFirewalls(apiKey) {
        try {
            let allFirewalls = [];
            let page = 1;
            let hasMore = true;
            while (hasMore) {
                const response = await axios.get(`https://developers.hostinger.com/api/vps/v1/firewall?page=${page}`, {
                    headers: getHeaders(apiKey)
                });
                const data = response.data?.data || [];
                const meta = response.data?.meta;
                allFirewalls = allFirewalls.concat(data);
                if (meta && meta.current_page * meta.per_page < meta.total) {
                    page++;
                } else {
                    hasMore = false;
                }
            }
            return allFirewalls;
        } catch {
            return [];
        }
    }

    static async _fetchList(apiKey, url) {
        try {
            const response = await axios.get(url, { headers: getHeaders(apiKey) });
            return response.data?.data || response.data || [];
        } catch {
            return [];
        }
    }

    static async getAssets(config) {
        const { apiKey } = extractConfig(config);
        if (!apiKey) {
            throw new Error("Hostinger API Key is missing");
        }

        const assets = [];
        const firewalls = await this._fetchFirewalls(apiKey);

        if (firewalls.length > 0) {
            assets.push(...HostingerParser.parseAssets(firewalls.map((fw) => ({ type: "policy", data: fw })), firewalls));
        }

        const vpsInstances = await this._fetchList(apiKey, "https://developers.hostinger.com/api/vps/v1/virtual-machines");
        if (vpsInstances.length > 0) {
            assets.push(...HostingerParser.parseAssets(vpsInstances.map((vps) => ({ type: "vps", data: vps })), firewalls));
        }

        const domains = await this._fetchList(apiKey, "https://developers.hostinger.com/api/domains/v1/portfolio");
        if (domains.length > 0) {
            assets.push(...HostingerParser.parseAssets(domains.map((domain) => ({ type: "domain", data: domain })), firewalls));

            for (const domain of domains) {
                const domainName = domain.name || domain.domain;
                if (!domainName) continue;
                const dnsRecords = await this._fetchList(apiKey, `https://developers.hostinger.com/api/dns/v1/zones/${domainName}`);
                if (dnsRecords.length > 0) {
                    assets.push(
                        ...HostingerParser.parseAssets(
                            dnsRecords.map((record) => ({ type: "dns", data: { domainName, record } })),
                            firewalls
                        )
                    );
                }
            }
        }

        return assets;
    }
}
