import { ScanningProvider } from "../scanning.provider.js";

export class TrivyProvider extends ScanningProvider {
    static providerName = "Trivy";
    static ingestionMode = "push";

    static async verifyIntegrationConfig() {
        return true;
    }

    static async fetchData(config = {}, params = {}) {
        const scanData = params.scanData ?? config.scanData;
        if (!scanData || typeof scanData !== "object") {
            throw new Error("Invalid Trivy payload: scanData object is required");
        }
        return { provider: "trivy", scanData };
    }
}
