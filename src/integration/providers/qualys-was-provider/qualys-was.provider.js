import axios from "axios";
import { ScanningProvider } from "../scanning.provider.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class QualysWasProvider extends ScanningProvider {
    static providerName = "Qualys WAS";
    static ingestionMode = "pull";

    static async verifyIntegrationConfig(config) {
        const { username, password, apiUrl, skipLiveCheck } = this.extractConfig(config, "qualys-was");
        if (!username || !password || !apiUrl) {
            throw new Error("username, password, and apiUrl are required for Qualys WAS");
        }
        if (skipLiveCheck) return true;

        const baseUrl = this.normalizeApiUrl(apiUrl);
        await axios.post(
            `${baseUrl}/qps/rest/3.0/search/was/finding`,
            `<ServiceRequest><preferences><startFromOffset>1</startFromOffset><limitResults>1</limitResults></preferences></ServiceRequest>`,
            {
                headers: { "Content-Type": "text/xml", Accept: "application/json" },
                auth: { username, password },
                timeout: 30000
            }
        );
        return true;
    }

    static async fetchData(config) {
        const cfg = this.extractConfig(config, "qualys-was");
        await this.verifyIntegrationConfig({ ...cfg, skipLiveCheck: true });

        const baseUrl = this.normalizeApiUrl(cfg.apiUrl);
        const limit = 100;
        let offset = 1;
        let hasMore = true;
        const findings = [];

        while (hasMore) {
            const response = await axios.post(
                `${baseUrl}/qps/rest/3.0/search/was/finding`,
                `<ServiceRequest>
                    <filters>
                        <Criteria field="status" operator="EQUALS">ACTIVE</Criteria>
                    </filters>
                    <preferences>
                        <startFromOffset>${offset}</startFromOffset>
                        <limitResults>${limit}</limitResults>
                    </preferences>
                </ServiceRequest>`,
                {
                    headers: { "Content-Type": "text/xml", Accept: "application/json" },
                    auth: { username: cfg.username, password: cfg.password },
                    timeout: cfg.timeout || 300000
                }
            );

            const raw = response.data?.ServiceResponse?.data || [];
            const list = Array.isArray(raw) ? raw : [raw];
            if (list.length === 0 || !list[0]) {
                hasMore = false;
                break;
            }

            findings.push(...list.map((f) => f.Finding).filter(Boolean));
            if (list.length < limit) {
                hasMore = false;
            } else {
                offset += limit;
                await sleep(1000);
            }
        }

        return { provider: "qualys-was", findings };
    }
}
