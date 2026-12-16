import axios from "axios";
import { BaseProvider } from "../base.provider.js";
import { SwaggerParser } from "./parser.js";

const HTTP_METHODS = new Set(["get", "post", "put", "patch", "delete", "head", "options", "trace"]);

function extractConfig(params) {
    if (!params) return {};
    if (params.swagger) return { ...params.swagger };
    if (params.config) return params.config.swagger ? { ...params.config.swagger } : { ...params.config };
    return { ...params };
}

function getBaseServerUrl(spec) {
    if (Array.isArray(spec.servers) && spec.servers[0]?.url) {
        return spec.servers[0].url;
    }
    if (spec.host) {
        const scheme = Array.isArray(spec.schemes) && spec.schemes[0] ? spec.schemes[0] : "https";
        const basePath = spec.basePath || "";
        return `${scheme}://${spec.host}${basePath}`;
    }
    return "";
}

export class SwaggerProvider extends BaseProvider {
    static providerName = "Swagger";

    static {
        this.registerCapability("assets", "getAssets", {
            aliases: ["fetchassets", "fetch-assets", "apis", "endpoints"],
            description: "Parse OpenAPI / Swagger specification into APIs and endpoints"
        });
    }

    static async verifyIntegrationConfig(config) {
        const { swaggerUrl, skipLiveCheck } = extractConfig(config);
        if (!swaggerUrl || typeof swaggerUrl !== "string" || !swaggerUrl.trim()) {
            throw new Error("Swagger URL is required");
        }
        if (skipLiveCheck) return true;

        const response = await axios.get(swaggerUrl.trim(), { timeout: 30000 });
        const spec = response.data;
        if (!spec || typeof spec !== "object" || (!spec.openapi && !spec.swagger && !spec.paths)) {
            throw new Error("Invalid Swagger/OpenAPI specification");
        }
        return true;
    }

    static async getAssets(config) {
        const { swaggerUrl } = extractConfig(config);
        if (!swaggerUrl || typeof swaggerUrl !== "string" || !swaggerUrl.trim()) {
            throw new Error("Swagger URL is required");
        }

        const response = await axios.get(swaggerUrl.trim(), { timeout: 30000 });
        const api = response.data;
        if (!api || typeof api !== "object" || !api.paths) {
            throw new Error("Invalid Swagger/OpenAPI specification");
        }

        const baseUrl = getBaseServerUrl(api);
        const apiTitle = api.info?.title || "Unknown API";
        const apiVersion = api.info?.version || "1.0.0";

        const apiAsset = {
            type: "api",
            name: apiTitle,
            version: apiVersion,
            description: api.info?.description || "",
            url: swaggerUrl.trim()
        };

        const endpoints = [];
        for (const [path, methods] of Object.entries(api.paths || {})) {
            if (!methods || typeof methods !== "object") continue;
            for (const [method, detail] of Object.entries(methods)) {
                if (!HTTP_METHODS.has(method.toLowerCase()) || !detail || typeof detail !== "object") continue;

                const params = Array.isArray(detail.parameters) ? detail.parameters : [];
                endpoints.push({
                    type: "endpoint",
                    name: detail.summary || detail.operationId || `${method.toUpperCase()} ${path}`,
                    method: method.toUpperCase(),
                    url: `${baseUrl}${path}`,
                    path,
                    description: detail.description || detail.summary || "",
                    headers: [],
                    request: {
                        headers: [],
                        params: {
                            queryParams: params.filter((p) => p.in === "query"),
                            pathVariables: params.filter((p) => p.in === "path"),
                            host: baseUrl,
                            path
                        },
                        body: detail.requestBody || null
                    },
                    responses: Object.entries(detail.responses || {}).map(([code, resp]) => ({
                        code,
                        description: resp?.description || ""
                    })),
                    context: {
                        apiInfo: { name: apiTitle, version: apiVersion }
                    }
                });
            }
        }

        return SwaggerParser.parseAssets([apiAsset, ...endpoints]);
    }
}
