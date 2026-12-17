import axios from "axios";
import { ScanningProvider } from "../scanning.provider.js";

export class CheckmarxProvider extends ScanningProvider {
    static providerName = "Checkmarx";
    static ingestionMode = "pull";

    static _buildApiUrl(cfg, endpoint) {
        const baseUrl = this.normalizeApiUrl(cfg.apiUrl);
        const basePath = cfg.basePath || "/cxrestapi";
        const cleanEndpoint = endpoint.replace(/^\/+/, "");
        return `${baseUrl}${basePath}/${cleanEndpoint}`;
    }

    static async _authenticate(cfg) {
        const authUrl = this._buildApiUrl(cfg, "auth/identity/connect/token");
        const body = new URLSearchParams({
            username: cfg.username,
            password: cfg.password,
            grant_type: "password",
            scope: "sast_rest_api",
            client_id: cfg.clientId || "resource_owner_client",
            client_secret: cfg.clientSecret || "014DF517-39D1-4453-B7B3-9930C563627C"
        });
        const response = await axios.post(authUrl, body.toString(), {
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            timeout: cfg.timeout || 30000
        });
        if (!response.data?.access_token) {
            throw new Error("Failed to obtain access token from Checkmarx");
        }
        return response.data.access_token;
    }

    static async verifyIntegrationConfig(config) {
        const cfg = this.extractConfig(config, "checkmarx");
        if (!cfg.apiUrl || !cfg.username || !cfg.password) {
            throw new Error("apiUrl, username, and password are required for Checkmarx");
        }
        if (cfg.skipLiveCheck) return true;

        await this._authenticate(cfg);
        return true;
    }

    static async fetchData(config) {
        const cfg = this.extractConfig(config, "checkmarx");
        await this.verifyIntegrationConfig({ ...cfg, skipLiveCheck: true });

        const token = await this._authenticate(cfg);
        const headers = { Authorization: `Bearer ${token}`, Accept: "application/json" };
        const timeout = cfg.timeout || 300000;

        const projectsRes = await axios.get(this._buildApiUrl(cfg, "projects"), { headers, timeout });
        let projects = Array.isArray(projectsRes.data) ? projectsRes.data : [];
        if (cfg.projectId) {
            const ids = Array.isArray(cfg.projectId) ? cfg.projectId.map(String) : [String(cfg.projectId)];
            projects = projects.filter((p) => ids.includes(String(p.id)));
        }

        const projectScans = [];
        for (const project of projects) {
            const scansRes = await axios.get(this._buildApiUrl(cfg, "sast/scans"), {
                params: { projectId: project.id, scanStatus: "Finished", last: 1 },
                headers,
                timeout
            });
            const scans = Array.isArray(scansRes.data) ? scansRes.data : [];
            if (scans.length === 0) continue;

            const latestScan = scans[0];
            const resultsRes = await axios.get(
                this._buildApiUrl(cfg, `sast/scans/${latestScan.id}/results`),
                { headers, timeout }
            ).catch(() => ({ data: [] }));

            projectScans.push({
                project,
                scanInfo: latestScan,
                results: Array.isArray(resultsRes.data) ? resultsRes.data : []
            });
        }

        return { provider: "checkmarx", projectScans };
    }
}
