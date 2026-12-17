import axios from "axios";
import { ScanningProvider } from "../scanning.provider.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class QualysProvider extends ScanningProvider {
    static providerName = "Qualys";
    static ingestionMode = "pull";

    static async verifyIntegrationConfig(config) {
        const { username, password, apiUrl, skipLiveCheck } = this.extractConfig(config, "qualys");
        if (!username || !password || !apiUrl) {
            throw new Error("username, password, and apiUrl are required for Qualys");
        }
        if (skipLiveCheck) return true;

        const baseUrl = this.normalizeApiUrl(apiUrl);
        await axios.get(`${baseUrl}/api/2.0/fo/asset/host/`, {
            params: { action: "list", truncation_limit: 1 },
            auth: { username, password },
            headers: { "X-Requested-With": "SnapSec-Integration" },
            timeout: 30000
        });
        return true;
    }

    static async _makeQualysRequest(baseUrl, path, params, auth, timeout = 300000) {
        const form = new URLSearchParams(params);
        return await axios.post(`${baseUrl}${path}`, form.toString(), {
            auth,
            headers: {
                "Content-Type": "application/x-www-form-urlencoded",
                "X-Requested-With": "SnapSec-Integration"
            },
            timeout
        });
    }

    static async fetchData(config) {
        const cfg = this.extractConfig(config, "qualys");
        await this.verifyIntegrationConfig({ ...cfg, skipLiveCheck: true });

        const baseUrl = this.normalizeApiUrl(cfg.apiUrl);
        const auth = { username: cfg.username, password: cfg.password };
        const timeout = cfg.timeout || 300000;

        const hostResponses = [];
        let lastHostId = 1;
        let hasMoreHosts = true;
        while (hasMoreHosts) {
            const res = await this._makeQualysRequest(
                baseUrl,
                "/api/2.0/fo/asset/host/",
                { action: "list", truncation_limit: 1000, show_tags: 1, id_min: lastHostId },
                auth,
                timeout
            );
            hostResponses.push(res.data);
            hasMoreHosts = typeof res.data === "string" && res.data.includes("truncated");
            if (hasMoreHosts) {
                const ids = [...res.data.matchAll(/<ID>(\d+)<\/ID>/g)].map((m) => parseInt(m[1], 10));
                if (ids.length === 0) break;
                lastHostId = Math.max(...ids) + 1;
                await sleep(1000);
            }
        }

        const detectionResponses = [];
        let lastDetId = 1;
        let hasMoreDetections = true;
        while (hasMoreDetections) {
            const res = await this._makeQualysRequest(
                baseUrl,
                "/api/2.0/fo/asset/host/vm/detection/",
                { action: "list", truncation_limit: 2000, show_results: 1, output_format: "XML", id_min: lastDetId },
                auth,
                timeout
            );
            detectionResponses.push(res.data);
            hasMoreDetections = typeof res.data === "string" && res.data.includes("truncated");
            if (hasMoreDetections) {
                const ids = [...res.data.matchAll(/<ID>(\d+)<\/ID>/g)].map((m) => parseInt(m[1], 10));
                if (ids.length === 0) break;
                lastDetId = Math.max(...ids) + 1;
                await sleep(1000);
            }
        }

        return {
            provider: "qualys",
            hostXmlPages: hostResponses,
            detectionXmlPages: detectionResponses
        };
    }
}
