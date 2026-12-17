import { BaseProvider } from "./base.provider.js";

/**
 * Shared base class for UniRisk (VM) scanning integrations (both pull and push).
 */
export class ScanningProvider extends BaseProvider {
    static ingestionMode = "pull";

    static {
        this.registerCapability("fetch-data", "fetchData", {
            aliases: ["fetchdata", "vulnerabilities", "scans", "scan-data"],
            description: "Fetch or normalize scanning data for UniRisk vulnerability ingestion"
        });
    }

    static extractConfig(params, providerKey) {
        if (!params) return {};
        let target = params;
        const skipLiveCheck = params.skipLiveCheck ?? params.skipNetworkCheck;
        const timeout = params.timeout;

        if (providerKey && target[providerKey] && typeof target[providerKey] === "object") {
            target = { ...target[providerKey] };
        } else if (target.config && typeof target.config === "object") {
            target = (providerKey && target.config[providerKey])
                ? { ...target.config[providerKey] }
                : { ...target.config };
        } else {
            target = { ...target };
        }

        if (skipLiveCheck !== undefined && target.skipLiveCheck === undefined) {
            target.skipLiveCheck = skipLiveCheck;
        }
        if (timeout !== undefined && target.timeout === undefined) {
            target.timeout = timeout;
        }
        return target;
    }

    static normalizeApiUrl(url, defaultUrl = "") {
        const raw = (url || defaultUrl || "").trim();
        if (!raw) return "";
        const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
        return withScheme.replace(/\/+$/, "");
    }

    static async verifyIntegrationConfig() {
        return true;
    }

    static async fetchData() {
        throw new Error(`${this.providerName || this.name} must implement fetchData`);
    }
}
