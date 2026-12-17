import { ScanningProvider } from "../scanning.provider.js";

export class NpmAuditProvider extends ScanningProvider {
    static providerName = "npm audit";
    static ingestionMode = "push";

    static async verifyIntegrationConfig() {
        return true;
    }

    static async fetchData(config = {}, params = {}) {
        const scanData = params.scanData ?? config.scanData;
        if (!scanData || typeof scanData !== "object") {
            throw new Error("Invalid npm audit payload: scanData object is required");
        }
        return { provider: "npm-audit", scanData };
    }
}
