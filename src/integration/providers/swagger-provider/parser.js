export class SwaggerParser {
    static parseAssets(data) {
        if (!Array.isArray(data)) return [];

        return data.map((item) => {
            if (item.type === "api") {
                return {
                    type: "api",
                    value: item.name,
                    links: [],
                    metadata: {
                        name: item.name,
                        version: item.version,
                        description: item.description,
                        url: item.url
                    }
                };
            }

            return {
                type: "endpoint",
                value: `${item.method} ${item.url}`,
                links: item.context?.apiInfo?.name
                    ? [{ type: "api", value: item.context.apiInfo.name, adapter: "swagger" }]
                    : [],
                metadata: {
                    method: item.method,
                    path: item.path,
                    description: item.description,
                    apiName: item.context?.apiInfo?.name,
                    apiVersion: item.context?.apiInfo?.version,
                    request: {
                        headers: item.request?.headers || [],
                        params: item.request?.params || {},
                        body: item.request?.body || null
                    },
                    responses: item.responses || []
                }
            };
        });
    }
}
