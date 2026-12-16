import axios from "axios";
import { BaseProvider } from "../base.provider.js";
import { SlackParser } from "./parser.js";

function extractConfig(params) {
    if (!params) return {};
    if (params.slack) return { ...params.slack };
    if (params.config) return params.config.slack ? { ...params.config.slack } : { ...params.config };
    return { ...params };
}

function getHeaders(accessToken) {
    return {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
    };
}

export class SlackProvider extends BaseProvider {
    static providerName = "Slack";

    static {
        this.registerCapability("assets", "getAssets", {
            aliases: ["fetchassets", "fetch-assets", "employees", "users"],
            description: "Fetch workspace employees from Slack"
        });
    }

    static async verifyIntegrationConfig(config) {
        const { accessToken, skipLiveCheck } = extractConfig(config);
        if (!accessToken) {
            throw new Error("Access token is required");
        }
        if (skipLiveCheck) return true;

        const response = await axios.get("https://slack.com/api/auth.test", {
            headers: getHeaders(accessToken)
        });
        if (!response.data?.ok) {
            throw new Error(`Slack API error: ${response.data?.error || "Unknown error"}`);
        }
        return true;
    }

    static async getAssets(config) {
        const { accessToken } = extractConfig(config);
        if (!accessToken) {
            throw new Error("Access token is required for Slack integration");
        }

        let cursor = null;
        const allAssets = [];

        do {
            const response = await axios.get("https://slack.com/api/users.list", {
                headers: getHeaders(accessToken),
                params: cursor ? { cursor } : {}
            });

            if (!response.data?.ok) {
                throw new Error(`Slack API error: ${response.data?.error || "Unknown error"}`);
            }

            const members = response.data.members || [];
            allAssets.push(...SlackParser.parseAssets(members));
            cursor = response.data.response_metadata?.next_cursor || null;
        } while (cursor);

        return allAssets;
    }
}
