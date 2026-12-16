import axios from "axios";
import { BaseProvider } from "../base.provider.js";
import { CensysParser } from "./parser.js";

const MAX_RETRIES = 3;
const BASE_RETRY_DELAY_MS = 2000;
const RETRYABLE_STATUS_CODES = [429, 500, 502, 503, 504];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function extractConfig(params) {
    if (!params) return {};
    if (params.censys) return { ...params.censys };
    if (params.config) return params.config.censys ? { ...params.config.censys } : { ...params.config };
    return { ...params };
}

async function fetchWithRetry(url, auth, maxRetries = MAX_RETRIES) {
    let lastError;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            return await axios.get(url, {
                timeout: 60000,
                headers: {
                    Authorization: `Basic ${auth}`,
                    Accept: "application/json",
                    "User-Agent": "SnapSec-Integration"
                }
            });
        } catch (error) {
            lastError = error;
            const statusCode = error.response?.status;
            if (statusCode && RETRYABLE_STATUS_CODES.includes(statusCode) && attempt < maxRetries) {
                await sleep(BASE_RETRY_DELAY_MS * Math.pow(2, attempt - 1));
            } else {
                throw error;
            }
        }
    }
    throw lastError;
}

export class CensysProvider extends BaseProvider {
    static providerName = "Censys";

    static {
        this.registerCapability("assets", "getAssets", {
            aliases: ["fetchassets", "fetch-assets", "certificates", "subdomains"],
            description: "Discover certificates and subdomains from Censys internet scanning data"
        });
    }

    static async verifyIntegrationConfig(config) {
        const { domain, apiId, apiSecret } = extractConfig(config);
        if (!domain) throw new Error("Domain is required");
        if (!apiId) throw new Error("Censys API ID is required");
        if (!apiSecret) throw new Error("Censys API Secret is required");
        return true;
    }

    static async getAssets(config) {
        const { domain, apiId, apiSecret } = extractConfig(config);
        await this.verifyIntegrationConfig({ domain, apiId, apiSecret });

        const url = `https://search.censys.io/api/v2/certificates/search?q=names%3A%20${encodeURIComponent(domain)}&per_page=100`;
        const auth = Buffer.from(`${apiId}:${apiSecret}`).toString("base64");
        const response = await fetchWithRetry(url, auth);
        const hits = response.data?.result?.hits || [];
        return CensysParser.parseAssets(hits);
    }
}
