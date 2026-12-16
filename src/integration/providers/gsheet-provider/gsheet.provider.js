import axios from "axios";
import { BaseProvider } from "../base.provider.js";
import { GsheetParser } from "./parser.js";

function extractConfig(params) {
    if (!params) return {};
    if (params.gsheet) return { ...params.gsheet };
    if (params.config) return params.config.gsheet ? { ...params.config.gsheet } : { ...params.config };
    return { ...params };
}

function toCsvExportUrl(sheetUrl) {
    const trimmed = String(sheetUrl || "").trim();
    const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    if (!match) {
        throw new Error("Invalid Google Sheets URL");
    }
    const gidMatch = trimmed.match(/[?&#]gid=(\d+)/);
    const gidParam = gidMatch ? `&gid=${gidMatch[1]}` : "";
    return `https://docs.google.com/spreadsheets/d/${match[1]}/export?format=csv${gidParam}`;
}

export class GsheetProvider extends BaseProvider {
    static providerName = "Google Sheets";

    static {
        this.registerCapability("assets", "getAssets", {
            aliases: ["fetchassets", "fetch-assets", "import"],
            description: "Import assets from a public Google Sheets URL"
        });
    }

    static async verifyIntegrationConfig(config) {
        const { sheetUrl, skipLiveCheck } = extractConfig(config);
        if (!sheetUrl || typeof sheetUrl !== "string") {
            throw new Error("Sheet URL is required");
        }
        const exportUrl = toCsvExportUrl(sheetUrl);
        if (skipLiveCheck) return true;

        await axios.get(exportUrl, { timeout: 30000 });
        return true;
    }

    static async getAssets(config) {
        const { sheetUrl } = extractConfig(config);
        const exportUrl = toCsvExportUrl(sheetUrl);
        const response = await axios.get(exportUrl, { timeout: 30000 });
        return GsheetParser.parseAssets(response.data);
    }
}
