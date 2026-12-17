import { ScanningProvider } from "../scanning.provider.js";

export class NucleiProvider extends ScanningProvider {
    static providerName = "Nuclei";
    static ingestionMode = "push";

    static async verifyIntegrationConfig() {
        return true;
    }

    static async fetchData(config = {}, params = {}) {
        const scanData = params.scanData ?? config.scanData;
        if (!scanData || !Array.isArray(scanData)) {
            throw new Error("Invalid Nuclei payload: scanData array is required");
        }
        return { provider: "nuclei", scanData };
    }
}
