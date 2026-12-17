import { describe, it, expect } from "vitest";
import { Provider, ScanningProvider } from "../src/integration/index.js";

const UNIRISK_PULL_IDS = ["qualys", "qualys-was", "tenable-nessus", "checkmarx"];
const UNIRISK_PUSH_IDS = ["nuclei", "trivy", "npm-audit", "trufflehog"];

describe("UniRisk Scanning Providers Registry & Capabilities", () => {
    it.each([...UNIRISK_PULL_IDS, ...UNIRISK_PUSH_IDS])(
        "registers %s with fetch-data capability",
        (id) => {
            expect(Provider.isProviderAvailable(id)).toBe(true);
            expect(Provider.hasCapability(id, "fetch-data")).toBe(true);
            expect(Provider.hasCapability(id, "vulnerabilities")).toBe(true);
            const cls = Provider.getProvider(id);
            expect(cls.prototype instanceof ScanningProvider).toBe(true);
        }
    );

    it("marks pull vs push ingestionMode accurately", () => {
        for (const id of UNIRISK_PULL_IDS) {
            expect(Provider.getProvider(id).ingestionMode).toBe("pull");
        }
        for (const id of UNIRISK_PUSH_IDS) {
            expect(Provider.getProvider(id).ingestionMode).toBe("push");
        }
    });
});

describe("UniRisk Pull Providers verifyIntegrationConfig", () => {
    it("validates required fields for qualys, qualys-was, tenable-nessus, checkmarx", async () => {
        await expect(Provider.verifyIntegrationConfig("qualys", {})).rejects.toThrow();
        await expect(
            Provider.verifyIntegrationConfig("qualys", {
                apiUrl: "qualysapi.qualys.com",
                username: "u",
                password: "p",
                skipLiveCheck: true
            })
        ).resolves.toBe(true);

        await expect(Provider.verifyIntegrationConfig("qualys-was", {})).rejects.toThrow();
        await expect(
            Provider.verifyIntegrationConfig("qualys-was", {
                apiUrl: "https://qualysapi.qualys.com",
                username: "u",
                password: "p",
                skipLiveCheck: true
            })
        ).resolves.toBe(true);

        await expect(Provider.verifyIntegrationConfig("tenable-nessus", {})).rejects.toThrow();
        await expect(
            Provider.verifyIntegrationConfig("tenable-nessus", {
                accessKey: "ak",
                accessSecret: "as",
                skipLiveCheck: true
            })
        ).resolves.toBe(true);

        await expect(Provider.verifyIntegrationConfig("checkmarx", {})).rejects.toThrow();
        await expect(
            Provider.verifyIntegrationConfig("checkmarx", {
                apiUrl: "https://cx.example.com",
                username: "u",
                password: "p",
                skipLiveCheck: true
            })
        ).resolves.toBe(true);
    });
});

describe("UniRisk Push Providers verifyIntegrationConfig & fetchData", () => {
    it("validates push providers and normalizes payloads", async () => {
        for (const id of UNIRISK_PUSH_IDS) {
            await expect(Provider.verifyIntegrationConfig(id, {})).resolves.toBe(true);
        }

        const nucleiRes = await Provider.executeCapability("nuclei", "fetch-data", {}, { scanData: [{ template: "cve" }] });
        expect(nucleiRes).toEqual({ provider: "nuclei", scanData: [{ template: "cve" }] });

        const trivyRes = await Provider.executeCapability("trivy", "fetch-data", {}, { scanData: { Results: [] } });
        expect(trivyRes).toEqual({ provider: "trivy", scanData: { Results: [] } });

        const npmRes = await Provider.executeCapability("npm-audit", "fetch-data", {}, { scanData: { vulnerabilities: {} } });
        expect(npmRes).toEqual({ provider: "npm-audit", scanData: { vulnerabilities: {} } });

        const thRes = await Provider.executeCapability("trufflehog", "fetch-data", {}, {
            scanData: '{"DetectorName":"AWS"}{"DetectorName":"GitHub"}'
        });
        expect(thRes.provider).toBe("trufflehog");
        expect(thRes.scanData).toHaveLength(2);
    });
});
