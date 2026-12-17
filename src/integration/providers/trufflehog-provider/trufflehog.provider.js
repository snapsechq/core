import { ScanningProvider } from "../scanning.provider.js";

export class TrufflehogProvider extends ScanningProvider {
    static providerName = "TruffleHog";
    static ingestionMode = "push";

    static async verifyIntegrationConfig() {
        return true;
    }

    static async fetchData(config = {}, params = {}) {
        let scanData = params.scanData ?? config.scanData;
        if (!scanData) {
            throw new Error("Invalid TruffleHog payload: scanData is required");
        }

        if (typeof scanData === "string") {
            const normalized = scanData.replace(/}\s*{/g, "}\n{");
            const lines = normalized.split("\n").map((l) => l.trim()).filter(Boolean);
            const parsed = [];
            for (const line of lines) {
                try {
                    parsed.push(JSON.parse(line));
                } catch {
                    // skip malformed NDJSON line
                }
            }
            if (parsed.length === 0 && lines.length > 0) {
                scanData = JSON.parse(scanData);
            } else {
                scanData = parsed;
            }
        }

        const findings = Array.isArray(scanData) ? scanData : (scanData?.vulnerabilities || []);
        return { provider: "trufflehog", scanData: findings };
    }
}
