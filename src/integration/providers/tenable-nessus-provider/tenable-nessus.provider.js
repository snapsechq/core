import axios from "axios";
import { ScanningProvider } from "../scanning.provider.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class TenableNessusProvider extends ScanningProvider {
    static providerName = "Tenable Nessus";
    static ingestionMode = "pull";

    static _getHeaders(cfg) {
        return {
            "X-ApiKeys": `accessKey=${cfg.accessKey}; secretKey=${cfg.accessSecret};`,
            "Content-Type": "application/json",
            Accept: "application/json"
        };
    }

    static async verifyIntegrationConfig(config) {
        const cfg = this.extractConfig(config, "tenable-nessus");
        if (!cfg.accessKey || !cfg.accessSecret) {
            throw new Error("accessKey and accessSecret are required for Tenable Nessus");
        }
        if (cfg.skipLiveCheck) return true;

        const baseUrl = this.normalizeApiUrl(cfg.apiUrl, "https://cloud.tenable.com");
        const headers = this._getHeaders(cfg);
        try {
            await axios.get(`${baseUrl}/session`, { headers, timeout: 30000 });
        } catch {
            await axios.get(`${baseUrl}/scans`, { headers, timeout: 30000 });
        }
        return true;
    }

    static async fetchData(config) {
        const cfg = this.extractConfig(config, "tenable-nessus");
        await this.verifyIntegrationConfig({ ...cfg, skipLiveCheck: true });

        const baseUrl = this.normalizeApiUrl(cfg.apiUrl, "https://cloud.tenable.com");
        const headers = this._getHeaders(cfg);
        const timeout = cfg.timeout || 300000;

        const scansRes = await axios.get(`${baseUrl}/scans`, { headers, timeout });
        const scans = scansRes.data?.scans || (Array.isArray(scansRes.data) ? scansRes.data : []);
        const completedScans = scans.filter((s) => {
            const st = String(s.status || "").toLowerCase();
            return st === "completed" || st === "imported";
        });

        const scanExports = [];
        for (const scan of completedScans) {
            try {
                const exportRes = await axios.post(
                    `${baseUrl}/scans/${scan.id}/export`,
                    { format: "nessus" },
                    { headers, timeout }
                );
                const fileId = exportRes.data?.file || exportRes.data?.token || exportRes.data?.id;
                if (!fileId) {
                    const details = await axios.get(`${baseUrl}/scans/${scan.id}`, { headers, timeout });
                    scanExports.push({ scanId: scan.id, name: scan.name, data: details.data });
                    continue;
                }

                let ready = false;
                for (let attempt = 0; attempt < 30 && !ready; attempt++) {
                    await sleep(2000);
                    const statusRes = await axios.get(
                        `${baseUrl}/scans/${scan.id}/export/${fileId}/status`,
                        { headers, timeout }
                    );
                    const st = String(statusRes.data?.status || "").toLowerCase();
                    if (st === "ready") ready = true;
                    else if (st === "error" || st === "canceled") {
                        throw new Error(`Export failed with status: ${st}`);
                    }
                }

                if (ready) {
                    const dl = await axios.get(
                        `${baseUrl}/scans/${scan.id}/export/${fileId}/download`,
                        { headers, responseType: "text", timeout }
                    );
                    scanExports.push({ scanId: scan.id, name: scan.name, data: dl.data });
                }
            } catch {
                // Continue with remaining scans
            }
        }

        return { provider: "tenable-nessus", scans: scanExports };
    }
}
