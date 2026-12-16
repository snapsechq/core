export class PostmanParser {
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
                        uid: item.uid,
                        description: item.description,
                        workspaceName: item.workspaceInfo?.name,
                        workspaceId: item.workspaceInfo?.id
                    }
                };
            }

            return {
                type: "endpoint",
                value: `${item.method} ${item.url}`,
                links: item.context?.collectionInfo?.name
                    ? [{ type: "api", value: item.context.collectionInfo.name, adapter: "postman" }]
                    : [],
                metadata: {
                    method: item.method,
                    path: item.path,
                    headers: item.headers,
                    workspaceName: item.context?.workspaceInfo?.name,
                    workspaceId: item.context?.workspaceInfo?.id,
                    collectionName: item.context?.collectionInfo?.name,
                    collectionId: item.context?.collectionInfo?.id,
                    folderPath: item.context?.folderPath,
                    request: {
                        headers: item.request?.headers || [],
                        params: {
                            ...item.request?.params,
                            host: Array.isArray(item.request?.params?.host)
                                ? item.request.params.host.join(".")
                                : item.request?.params?.host,
                            path: Array.isArray(item.request?.params?.path)
                                ? item.request.params.path.join("/")
                                : item.request?.params?.path
                        },
                        body: item.request?.body || null,
                        auth: item.request?.auth || null
                    },
                    responses: item.responses || [],
                    tests: {
                        preRequest: item.tests?.preRequest || [],
                        postRequest: item.tests?.postRequest || []
                    }
                }
            };
        });
    }
}
