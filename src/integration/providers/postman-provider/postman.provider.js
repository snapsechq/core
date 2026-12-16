import axios from "axios";
import { BaseProvider } from "../base.provider.js";
import { PostmanParser } from "./parser.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function extractConfig(params) {
    if (!params) return {};
    if (params.postman) return { ...params.postman };
    if (params.config) return params.config.postman ? { ...params.config.postman } : { ...params.config };
    return { ...params };
}

async function makeRateLimitedRequest(requestFn, maxRetries = 3) {
    let attempt = 0;
    const baseDelay = 1000;

    while (attempt < maxRetries) {
        try {
            return await requestFn();
        } catch (error) {
            if (error.response?.status === 429) {
                attempt++;
                let retryAfter = baseDelay * Math.pow(2, attempt);
                const match = error.response.data?.message?.match?.(/retry after (\d+)/);
                if (match) {
                    const parsed = parseInt(match[1], 10) - Date.now();
                    if (parsed > 0) retryAfter = parsed;
                }
                await sleep(Math.min(retryAfter, 60000));
                continue;
            }
            throw error;
        }
    }
    throw new Error("Max retries exceeded for rate limited request");
}

function findVariableValue(variables, name) {
    if (!Array.isArray(variables)) return null;
    const variable = variables.find((v) => v.key === name);
    return variable ? variable.value : null;
}

function resolveUrlVariables(value, variables, environmentVariables = {}) {
    if (!value) return value;
    if (typeof value === "string") {
        return value.replace(/\{\{([^}]+)\}\}/g, (match, variable) => {
            const key = variable.trim();
            return environmentVariables[key] || findVariableValue(variables, key) || match;
        });
    }
    if (Array.isArray(value)) {
        return value.map((item) => resolveUrlVariables(item, variables, environmentVariables));
    }
    return value;
}

function getUrlFromRequest(request, variables, environmentVariables) {
    if (!request?.url) return null;
    if (typeof request.url === "string") {
        return resolveUrlVariables(request.url, variables, environmentVariables);
    }
    if (request.url.raw) {
        return resolveUrlVariables(request.url.raw, variables, environmentVariables);
    }
    if (Array.isArray(request.url.host) && Array.isArray(request.url.path)) {
        const host = resolveUrlVariables(request.url.host.join("."), variables, environmentVariables);
        const path = resolveUrlVariables(request.url.path.join("/"), variables, environmentVariables);
        return `${request.url.protocol || "https"}://${host}/${path}`;
    }
    return null;
}

function extractUrlParams(url) {
    if (!url || typeof url === "string") {
        return { queryParams: [], pathVariables: [], host: null, path: null };
    }
    return {
        queryParams: Array.isArray(url.query) ? url.query : [],
        pathVariables: Array.isArray(url.variable) ? url.variable : [],
        host: url.host || null,
        path: url.path || null
    };
}

function extractEndpointsFromCollection(items, context, parentFolder = "") {
    const endpoints = [];

    function processItem(item, currentPath) {
        if (!item) return;

        if (item.request) {
            const url = getUrlFromRequest(item.request, context.variables, context.environmentVariables);
            if (url) {
                endpoints.push({
                    type: "endpoint",
                    name: item.name || "Unnamed Endpoint",
                    method: item.request.method || "GET",
                    url,
                    path: currentPath || "/",
                    description: item.request.description || "",
                    headers: item.request.header || [],
                    request: {
                        headers: item.request.header || [],
                        params: extractUrlParams(item.request.url),
                        body: item.request.body || null,
                        auth: item.request.auth || null
                    },
                    responses: Array.isArray(item.response)
                        ? item.response.map((resp) => ({
                            code: resp.code || resp.status || 200,
                            body: resp.body || null,
                            headers: resp.header || []
                        }))
                        : [],
                    tests: {
                        preRequest: item.event?.find((e) => e.listen === "prerequest")?.script?.exec || [],
                        postRequest: item.event?.find((e) => e.listen === "test")?.script?.exec || []
                    },
                    context: {
                        workspaceInfo: { id: context.workspaceId, name: context.workspaceName },
                        collectionInfo: { id: context.collectionId, name: context.collectionName },
                        folderPath: currentPath || "/"
                    }
                });
            }
        }

        if (Array.isArray(item.item)) {
            const newPath = currentPath ? `${currentPath}/${item.name || "unnamed"}` : (item.name || "unnamed");
            item.item.forEach((subItem) => processItem(subItem, newPath));
        }
    }

    if (Array.isArray(items)) {
        items.forEach((item) => processItem(item, parentFolder));
    }

    return endpoints;
}

export class PostmanProvider extends BaseProvider {
    static providerName = "Postman";

    static {
        this.registerCapability("assets", "getAssets", {
            aliases: ["fetchassets", "fetch-assets", "apis", "endpoints", "collections"],
            description: "Fetch Postman workspaces, collections, and API endpoints"
        });
    }

    static async verifyIntegrationConfig(config) {
        const { apiKey, skipLiveCheck } = extractConfig(config);
        if (!apiKey) {
            throw new Error("API Key is required");
        }
        if (skipLiveCheck) return true;

        try {
            await axios.get("https://api.getpostman.com/me", {
                headers: { "X-Api-Key": apiKey }
            });
            return true;
        } catch {
            throw new Error("Invalid Postman API Key");
        }
    }

    static async _getEnvironmentVariables(apiKey, workspaceId) {
        try {
            const response = await makeRateLimitedRequest(() =>
                axios.get(`https://api.getpostman.com/environments?workspace=${workspaceId}`, {
                    headers: { "X-Api-Key": apiKey }
                })
            );

            const environments = response.data?.environments;
            if (!Array.isArray(environments)) return {};

            const envVars = {};
            const envDetails = await Promise.all(
                environments.map(async (env) => {
                    try {
                        const detail = await makeRateLimitedRequest(() =>
                            axios.get(`https://api.getpostman.com/environments/${env.uid}`, {
                                headers: { "X-Api-Key": apiKey }
                            })
                        );
                        return detail.data?.environment;
                    } catch {
                        return null;
                    }
                })
            );

            for (const env of envDetails) {
                if (env && Array.isArray(env.values)) {
                    for (const v of env.values) {
                        if (v.enabled !== false) {
                            envVars[v.key] = v.value;
                        }
                    }
                }
            }
            return envVars;
        } catch {
            return {};
        }
    }

    static async getAssets(config) {
        const { apiKey } = extractConfig(config);
        if (!apiKey) {
            throw new Error("API Key is required");
        }

        const workspacesResponse = await makeRateLimitedRequest(() =>
            axios.get("https://api.getpostman.com/workspaces", {
                headers: { "X-Api-Key": apiKey }
            })
        );

        const workspaces = workspacesResponse.data?.workspaces;
        if (!Array.isArray(workspaces)) {
            throw new Error("Failed to fetch workspaces from Postman.");
        }

        const rawAssets = [];

        for (const workspace of workspaces) {
            const environmentVariables = await this._getEnvironmentVariables(apiKey, workspace.id);
            const collectionsResponse = await makeRateLimitedRequest(() =>
                axios.get(`https://api.getpostman.com/collections?workspace=${workspace.id}`, {
                    headers: { "X-Api-Key": apiKey }
                })
            );

            const collections = collectionsResponse.data?.collections;
            if (!Array.isArray(collections)) continue;

            const BATCH_SIZE = 5;
            for (let i = 0; i < collections.length; i += BATCH_SIZE) {
                const batch = collections.slice(i, i + BATCH_SIZE);
                const batchResults = await Promise.all(
                    batch.map(async (collection) => {
                        try {
                            const detailResponse = await makeRateLimitedRequest(() =>
                                axios.get(`https://api.getpostman.com/collections/${collection.uid}`, {
                                    headers: { "X-Api-Key": apiKey }
                                })
                            );
                            const collectionDetail = detailResponse.data?.collection;
                            if (!collectionDetail) return [];

                            const endpoints = collectionDetail.item
                                ? extractEndpointsFromCollection(collectionDetail.item, {
                                    workspaceName: workspace.name || "Unknown Workspace",
                                    workspaceId: workspace.id,
                                    collectionName: collection.name || "Unknown Collection",
                                    collectionId: collection.uid,
                                    variables: collectionDetail.variable || [],
                                    environmentVariables
                                })
                                : [];

                            const collectionAsset = {
                                type: "api",
                                name: collection.name || "Unknown Collection",
                                uid: collection.uid,
                                description: collectionDetail.info?.description || "",
                                workspaceInfo: { id: workspace.id, name: workspace.name }
                            };

                            return [collectionAsset, ...endpoints];
                        } catch {
                            return [];
                        }
                    })
                );

                rawAssets.push(...batchResults.flat());
            }
        }

        return PostmanParser.parseAssets(rawAssets);
    }
}
