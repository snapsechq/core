import axios from "axios";
import { BaseProvider } from "../base.provider.js";
import { CrtParser } from "./parser.js";

const MAX_RETRIES = 3;
const BASE_RETRY_DELAY_MS = 2000;
const RETRYABLE_STATUS_CODES = [429, 500, 502, 503, 504];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function extractConfig(params) {
    if (!params) return {};
    if (params.crt) return { ...params.crt };
    if (params.config) return params.config.crt ? { ...params.config.crt } : { ...params.config };
    return { ...params };
}

async function fetchWithRetry(url, maxRetries = MAX_RETRIES) {
    let lastError;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            return await axios.get(url, {
                timeout: 60000,
                headers: {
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

export class CrtProvider extends BaseProvider {
    static providerName = "CRT";

    static {
        this.registerCapability("assets", "getAssets", {
            aliases: ["fetchassets", "fetch-assets", "subdomains"],
            description: "Fetch subdomains from crt.sh certificate transparency logs"
        });
    }

    static async verifyIntegrationConfig(config) {
        const { domain } = extractConfig(config);
        if (!domain || typeof domain !== "string" || !domain.trim()) {
            throw new Error("Domain is required");
        }
        return true;
    }

    static async getAssets(config) {
        const { domain } = extractConfig(config);
        if (!domain || typeof domain !== "string" || !domain.trim()) {
            throw new Error("Domain is required");
        }

        const url = `https://crt.sh/?q=${encodeURIComponent(domain.trim())}&output=json`;
        const response = await fetchWithRetry(url);
        return CrtParser.parseAssets(response.data);
    }
}
