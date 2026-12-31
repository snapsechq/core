import axios from "axios";
import { BaseProvider } from "../base.provider.js";
import { GithubParser } from "./parser.js";

function extractConfig(params) {
    if (!params) return {};
    let target = params;
    const skipLiveCheck = params.skipLiveCheck ?? params.skipNetworkCheck;
    const timeout = params.timeout;

    if (target.github) {
        target = { ...target.github };
    } else if (target.config) {
        target = target.config.github ? { ...target.config.github } : { ...target.config };
    } else {
        target = { ...target };
    }

    if (skipLiveCheck !== undefined && target.skipLiveCheck === undefined) {
        target.skipLiveCheck = skipLiveCheck;
    }
    if (timeout !== undefined && target.timeout === undefined) {
        target.timeout = timeout;
    }
    return target;
}

function extractToken(config) {
    const target = extractConfig(config);
    const token = target.pat || target.accessToken || target.access_token || target.token;
    return token && typeof token === "string" ? token.trim() : null;
}

function extractBaseUrl(config) {
    const target = extractConfig(config);
    return target.base_url || target.baseUrl || target.githubUrl || "https://api.github.com";
}

export class GithubProvider extends BaseProvider {
    static providerName = "GitHub";

    static {
        this.registerCapability("repos", "getRepositories", {
            aliases: ["repositories", "projects"],
            description: "List repositories accessible to the authenticated user or organization",
        });
        this.registerCapability("prs", "getPullRequests", {
            aliases: ["pull-requests", "pull_requests", "pulls"],
            description: "List pull requests for a repository or user",
        });
        this.registerCapability("branches", "getBranches", {
            aliases: ["branch-list"],
            description: "List branches for a repository",
        });
        this.registerCapability("commits", "getCommits", {
            aliases: ["commit-history"],
            description: "List commits for a repository",
        });
        this.registerCapability("repo", "getRepository", {
            aliases: ["repository", "repo-metadata"],
            description: "Fetch metadata for a single repository",
        });
        this.registerCapability("tree", "getTree", {
            aliases: ["git-tree"],
            description: "Fetch the git tree for a repository branch or ref",
        });
        this.registerCapability("file-content", "getFileContent", {
            aliases: ["contents", "file"],
            description: "Fetch and decode a file's contents from a repository",
        });
        this.registerCapability("pr-diff", "getPullRequestDiff", {
            aliases: ["pull-request-diff", "diff"],
            description: "Fetch the raw unified diff for a pull request",
        });
        this.registerCapability("pr-comment", "createPullRequestComment", {
            aliases: ["create-pr-comment", "comment"],
            description: "Create or update a comment on a pull request",
        });
        this.registerCapability("commit-status", "createCommitStatus", {
            aliases: ["status", "set-commit-status"],
            description: "Create a commit status check on a commit SHA",
        });
        this.registerCapability("create-webhook", "createWebhook", {
            aliases: ["register-webhook", "webhook"],
            description: "Register a pull_request webhook on a repository",
        });
        this.registerCapability("list-webhooks", "listWebhooks", {
            aliases: ["webhooks"],
            description: "List webhooks configured on a repository",
        });
    }

    static _getAuthHeaders(token) {
        const headers = {
            "Accept": "application/vnd.github.v3+json",
            "User-Agent": "SnapSec-Integration",
        };
        if (token && typeof token === "string" && token.trim()) {
            headers["Authorization"] = `token ${token.trim()}`;
        }
        return headers;
    }

    static _parseRepoSlug(params = {}) {
        let owner = params.owner;
        let repo = params.repo || params.repository || params.repositoryName;

        if (owner && repo && !String(repo).includes("/")) {
            repo = `${owner}/${repo}`;
        }

        if (!repo) {
            throw new Error("Repository is required (e.g. 'owner/repo')");
        }

        const cleaned = String(repo)
            .trim()
            .replace(/^https?:\/\/[^/]+\//, "")
            .replace(/\.git$/, "")
            .replace(/^\/+|\/+$/g, "");

        const GITHUB_REPO_REGEX = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;
        if (!cleaned || cleaned.includes("..") || !GITHUB_REPO_REGEX.test(cleaned)) {
            throw new Error(`Invalid repository format for GitHub: '${repo}'`);
        }

        const [parsedOwner, parsedRepo] = cleaned.split("/");
        return { owner: parsedOwner, repo: parsedRepo, fullName: cleaned };
    }

    static _getApiUrl(baseUrl, endpoint) {
        let root = (baseUrl || "https://api.github.com").trim().replace(/\/+$/, "");
        if (root.endsWith("/api/v3")) {
            root = root.slice(0, -"/api/v3".length);
        }
        if (root !== "https://api.github.com" && !root.includes("api.github.com")) {
            root = `${root}/api/v3`;
        }
        const cleanedEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
        return `${root}${cleanedEndpoint}`;
    }

    /**
     * Verifies the GitHub integration configuration.
     * Checks token presence, URL format, and performs a live check against /user.
     */
    static async verifyIntegrationConfig(params) {
        const config = extractConfig(params);

        const token = config.pat || config.accessToken || config.access_token || config.token;
        const rawBaseUrl = config.base_url || config.baseUrl || config.githubUrl;

        if (!token || typeof token !== "string" || !token.trim()) {
            throw new Error("Personal Access Token (PAT) is required for GitHub Adapter");
        }

        if (rawBaseUrl && typeof rawBaseUrl === "string" && rawBaseUrl.trim()) {
            const trimmed = rawBaseUrl.trim();
            if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
                throw new Error("Base URL must be a valid HTTP or HTTPS URL");
            }
        }

        if (config.skipLiveCheck) {
            return true;
        }

        try {
            const apiUrl = this._getApiUrl(rawBaseUrl, "/user");
            const userResp = await axios.get(apiUrl, {
                headers: this._getAuthHeaders(token),
                timeout: config.timeout || 10000,
            });

            // Classic PATs return x-oauth-scopes; validate required permissions when present
            const rawScopes = userResp?.headers?.["x-oauth-scopes"] ?? userResp?.headers?.["X-OAuth-Scopes"];
            if (typeof rawScopes === "string" && !config.skipScopeCheck) {
                const scopes = rawScopes
                    .split(",")
                    .map((s) => s.trim().toLowerCase())
                    .filter(Boolean);

                const hasRepoScope = scopes.includes("repo") || scopes.includes("public_repo");
                if (!hasRepoScope) {
                    throw new Error("This token does not have repository permissions (missing 'repo' scope)");
                }

                const hasWebhookScope =
                    scopes.includes("admin:repo_hook") ||
                    scopes.includes("write:repo_hook") ||
                    scopes.includes("admin:org_hook");
                if (config.requireWebhookScope !== false && !hasWebhookScope) {
                    throw new Error("This token does not have webhook permissions (missing 'admin:repo_hook' or 'write:repo_hook' scope)");
                }

                const hasStatusScope = scopes.includes("repo") || scopes.includes("repo:status");
                if (!hasStatusScope) {
                    throw new Error("This token does not have commit status permissions (missing 'repo:status' or 'repo' scope)");
                }
            }

            return true;
        } catch (error) {
            if (error.message?.startsWith("This token does not have")) {
                throw new Error(`Invalid GitHub Configuration: ${error.message}`);
            }
            const status = error.response?.status;
            const reason = error.response?.data?.message || error.message;
            if (status === 401) {
                throw new Error(`Invalid GitHub Configuration: ${reason || "Authentication failed (invalid or expired token)"}`);
            }
            if (status === 403) {
                throw new Error(`Invalid GitHub Configuration: Insufficient token permissions (${reason})`);
            }
            throw new Error(`Invalid GitHub Configuration: ${reason}`);
        }
    }

    /**
     * Capability: Fetch repositories and return normalized schema
     *
     * @param {Object} config - Integration config
     * @param {Object} [params={}] - Options (org, page, per_page, sort, direction, type)
     * @returns {Promise<Array>}
     */
    static async getRepositories(config, params = {}) {
        const token = extractToken(config);
        if (!token) throw new Error("Personal Access Token (PAT) is required");
        const baseUrl = extractBaseUrl(config);

        const endpoint = params.org
            ? `/orgs/${encodeURIComponent(params.org)}/repos`
            : "/user/repos";

        const apiUrl = this._getApiUrl(baseUrl, endpoint);

        const query = {
            page: parseInt(params.page) || 1,
            per_page: parseInt(params.per_page || params.limit) || 30,
            sort: params.sort || "updated",
            direction: params.direction || "desc",
        };
        if (params.type) query.type = params.type;
        if (params.visibility) query.visibility = params.visibility;
        if (params.affiliation) query.affiliation = params.affiliation;

        const response = await axios.get(apiUrl, {
            headers: this._getAuthHeaders(token),
            params: query,
            timeout: params.timeout || 15000,
        });

        return GithubParser.parseRepositories(response.data);
    }

    /**
     * Capability: Fetch pull requests and return normalized schema
     *
     * @param {Object} config - Integration config
     * @param {Object} [params={}] - Options (repo or owner+repo, state, sort, direction, page, per_page)
     * @returns {Promise<Array>}
     */
    static async getPullRequests(config, params = {}) {
        const token = extractToken(config);
        if (!token) throw new Error("Personal Access Token (PAT) is required");
        const baseUrl = extractBaseUrl(config);

        let owner = params.owner;
        let repo = params.repo || params.repository;
        if (repo && repo.includes("/") && !owner) {
            [owner, repo] = repo.split("/");
        }

        if (owner && repo) {
            const apiUrl = this._getApiUrl(baseUrl, `/repos/${owner}/${repo}/pulls`);
            const query = {
                state: params.state || "open",
                page: parseInt(params.page) || 1,
                per_page: parseInt(params.per_page || params.limit) || 30,
                sort: params.sort || "created",
                direction: params.direction || "desc",
            };
            if (params.head) query.head = params.head;
            if (params.base) query.base = params.base;

            const response = await axios.get(apiUrl, {
                headers: this._getAuthHeaders(token),
                params: query,
                timeout: params.timeout || 15000,
            });

            return GithubParser.parsePullRequests(response.data, { repository: `${owner}/${repo}` });
        }

        // Explicit search query fallback
        if (params.query) {
            const apiUrl = this._getApiUrl(baseUrl, "/search/issues");
            const response = await axios.get(apiUrl, {
                headers: this._getAuthHeaders(token),
                params: {
                    q: params.query,
                    page: parseInt(params.page) || 1,
                    per_page: parseInt(params.per_page || params.limit) || 30,
                    sort: params.sort || "updated",
                    order: params.direction || "desc",
                },
                timeout: params.timeout || 15000,
            });

            const items = response.data?.items || response.data;
            return GithubParser.parsePullRequests(items);
        }

        // Cross-repository pull request listing
        let repoSlugs = Array.isArray(params.repos)
            ? params.repos.map((r) => (typeof r === "string" ? r : r?.value || r?.properties?.fullName)).filter(Boolean)
            : [];

        if (repoSlugs.length === 0) {
            const maxRepos = parseInt(params.maxRepos) || 100;
            const repoList = [];
            let repoPage = 1;
            const perPage = Math.min(maxRepos, 100);
            while (repoList.length < maxRepos) {
                const batch = await this.getRepositories(config, {
                    org: params.org,
                    page: repoPage,
                    per_page: perPage,
                    type: params.type,
                    visibility: params.visibility,
                    affiliation: params.affiliation,
                    timeout: params.timeout,
                });
                if (!Array.isArray(batch) || batch.length === 0) break;
                repoList.push(...batch);
                if (batch.length < perPage) break;
                repoPage += 1;
            }
            repoSlugs = repoList.slice(0, maxRepos).map((r) => r.value).filter(Boolean);
        }

        const allPulls = [];
        const batchSize = 5;
        for (let i = 0; i < repoSlugs.length; i += batchSize) {
            const chunk = repoSlugs.slice(i, i + batchSize);
            const results = await Promise.all(
                chunk.map(async (slug) => {
                    try {
                        return await this.getPullRequests(config, {
                            repo: slug,
                            state: params.state || "open",
                            page: parseInt(params.page) || 1,
                            per_page: parseInt(params.per_page || params.limit) || 30,
                            sort: params.sort || "updated",
                            direction: params.direction || "desc",
                            timeout: params.timeout,
                        });
                    } catch {
                        return [];
                    }
                })
            );
            for (const list of results) {
                if (Array.isArray(list)) allPulls.push(...list);
            }
        }

        return allPulls.sort((a, b) => {
            const ta = new Date(a?.properties?.updatedAt || a?.properties?.createdAt || 0).getTime();
            const tb = new Date(b?.properties?.updatedAt || b?.properties?.createdAt || 0).getTime();
            return tb - ta;
        });
    }

    /**
     * Capability: Fetch repository branches and return normalized schema
     *
     * @param {Object} config - Integration config
     * @param {Object} params - Options (repo or owner+repo, protected, page, per_page)
     * @returns {Promise<Array>}
     */
    static async getBranches(config, params = {}) {
        const token = extractToken(config);
        if (!token) throw new Error("Personal Access Token (PAT) is required");
        const baseUrl = extractBaseUrl(config);

        let owner = params.owner;
        let repo = params.repo || params.repository;
        if (repo && repo.includes("/") && !owner) {
            [owner, repo] = repo.split("/");
        }

        if (!owner || !repo) {
            throw new Error("Repository is required to fetch branches (e.g. ?repo=owner/name or ?owner=owner&repo=name)");
        }

        const apiUrl = this._getApiUrl(baseUrl, `/repos/${owner}/${repo}/branches`);
        const query = {
            page: parseInt(params.page) || 1,
            per_page: parseInt(params.per_page || params.limit) || 30,
        };
        if (params.protected !== undefined) {
            query.protected = params.protected === "true" || params.protected === true;
        }

        const response = await axios.get(apiUrl, {
            headers: this._getAuthHeaders(token),
            params: query,
            timeout: params.timeout || 15000,
        });

        return GithubParser.parseBranches(response.data, { repository: `${owner}/${repo}` });
    }

    /**
     * Capability: Fetch repository commits and return normalized schema
     *
     * @param {Object} config - Integration config
     * @param {Object} params - Options (repo or owner+repo, sha, path, author, since, until, page, per_page)
     * @returns {Promise<Array>}
     */
    static async getCommits(config, params = {}) {
        const token = extractToken(config);
        if (!token) throw new Error("Personal Access Token (PAT) is required");
        const baseUrl = extractBaseUrl(config);

        let owner = params.owner;
        let repo = params.repo || params.repository;
        if (repo && repo.includes("/") && !owner) {
            [owner, repo] = repo.split("/");
        }

        if (!owner || !repo) {
            throw new Error("Repository is required to fetch commits (e.g. ?repo=owner/name or ?owner=owner&repo=name)");
        }

        const apiUrl = this._getApiUrl(baseUrl, `/repos/${owner}/${repo}/commits`);
        const query = {
            page: parseInt(params.page) || 1,
            per_page: parseInt(params.per_page || params.limit) || 30,
        };
        if (params.sha || params.branch) query.sha = params.sha || params.branch;
        if (params.path) query.path = params.path;
        if (params.author) query.author = params.author;
        if (params.since) query.since = params.since;
        if (params.until) query.until = params.until;

        const response = await axios.get(apiUrl, {
            headers: this._getAuthHeaders(token),
            params: query,
            timeout: params.timeout || 15000,
        });

        return GithubParser.parseCommits(response.data, { repository: `${owner}/${repo}` });
    }

    /**
     * Capability: Fetch metadata for a single repository and return normalized schema
     *
     * @param {Object} config - Integration config (optional for public repositories)
     * @param {Object} params - Options (repo, repository, repositoryName, or owner+repo)
     * @returns {Promise<Object|null>}
     */
    static async getRepository(config, params = {}) {
        const { owner, repo } = this._parseRepoSlug(params);
        const token = extractToken(config);
        const baseUrl = extractBaseUrl(config);

        const apiUrl = this._getApiUrl(baseUrl, `/repos/${owner}/${repo}`);
        const response = await axios.get(apiUrl, {
            headers: this._getAuthHeaders(token),
            timeout: params.timeout || 10000,
        });

        return GithubParser.parseRepository(response.data);
    }

    /**
     * Capability: Fetch git tree entries for a repository branch or ref
     *
     * @param {Object} config - Integration config (optional for public repositories)
     * @param {Object} params - Options (repo/repository/repositoryName, branch/ref, recursive)
     * @returns {Promise<Array>}
     */
    static async getTree(config, params = {}) {
        const { owner, repo } = this._parseRepoSlug(params);
        const token = extractToken(config);
        const baseUrl = extractBaseUrl(config);
        const ref = params.branch || params.ref || "main";
        const recursive = params.recursive === false ? 0 : 1;

        const apiUrl = this._getApiUrl(baseUrl, `/repos/${owner}/${repo}/git/trees/${encodeURIComponent(ref)}`);
        const response = await axios.get(apiUrl, {
            headers: this._getAuthHeaders(token),
            params: { recursive },
            timeout: params.timeout || 10000,
        });

        return Array.isArray(response.data?.tree) ? response.data.tree : [];
    }

    /**
     * Capability: Fetch and decode a file's contents from a repository
     *
     * @param {Object} config - Integration config (optional for public repositories)
     * @param {Object} params - Options (repo/repository/repositoryName, path, branch/ref)
     * @returns {Promise<Object>}
     */
    static async getFileContent(config, params = {}) {
        const { owner, repo } = this._parseRepoSlug(params);
        if (!params.path) {
            throw new Error("File path is required to fetch file content");
        }

        const token = extractToken(config);
        const baseUrl = extractBaseUrl(config);
        const ref = params.ref || params.branch;

        const encodedPath = String(params.path)
            .split("/")
            .map(segment => encodeURIComponent(segment))
            .join("/");
        const apiUrl = this._getApiUrl(baseUrl, `/repos/${owner}/${repo}/contents/${encodedPath}`);
        const query = ref ? { ref } : undefined;

        const response = await axios.get(apiUrl, {
            headers: this._getAuthHeaders(token),
            params: query,
            timeout: params.timeout || 10000,
        });

        const data = response.data || {};
        const encoded = data.content;
        const rawContent = encoded
            ? Buffer.from(encoded, "base64").toString("utf-8")
            : null;

        return {
            path: data.path || params.path,
            sha: data.sha ?? null,
            size: data.size ?? 0,
            encoding: data.encoding ?? null,
            content: encoded ?? null,
            rawContent,
        };
    }

    /**
     * Capability: Fetch unified diff for a pull request
     */
    static async getPullRequestDiff(config, params = {}) {
        const token = extractToken(config);
        if (!token) throw new Error("Personal Access Token (PAT) is required");
        const { owner, repo } = this._parseRepoSlug(params);
        const prNumber = params.prNumber || params.number || params.pull_number;
        if (!prNumber) throw new Error("Pull request number (prNumber) is required");

        const baseUrl = extractBaseUrl(config);
        const apiUrl = this._getApiUrl(baseUrl, `/repos/${owner}/${repo}/pulls/${prNumber}`);
        const response = await axios.get(apiUrl, {
            headers: {
                ...this._getAuthHeaders(token),
                Accept: "application/vnd.github.v3.diff",
            },
            timeout: params.timeout || 20000,
        });

        return typeof response.data === "string" ? response.data : String(response.data || "");
    }

    /**
     * Capability: Create or update a comment on a pull request
     */
    static async createPullRequestComment(config, params = {}) {
        const token = extractToken(config);
        if (!token) throw new Error("Personal Access Token (PAT) is required");
        const { owner, repo } = this._parseRepoSlug(params);
        const prNumber = params.prNumber || params.number || params.pull_number;
        if (!prNumber && !params.commentId) throw new Error("Pull request number (prNumber) is required");
        if (!params.body) throw new Error("Comment body is required");

        const baseUrl = extractBaseUrl(config);
        if (params.commentId) {
            const apiUrl = this._getApiUrl(baseUrl, `/repos/${owner}/${repo}/issues/comments/${params.commentId}`);
            const response = await axios.patch(
                apiUrl,
                { body: params.body },
                { headers: this._getAuthHeaders(token), timeout: params.timeout || 15000 }
            );
            return response.data;
        }

        const apiUrl = this._getApiUrl(baseUrl, `/repos/${owner}/${repo}/issues/${prNumber}/comments`);
        const response = await axios.post(
            apiUrl,
            { body: params.body },
            { headers: this._getAuthHeaders(token), timeout: params.timeout || 15000 }
        );
        return response.data;
    }

    /**
     * Capability: Create a commit status check on a specific commit SHA
     * Works with PATs (`repo` or `repo:status` scope) and enforces GitHub Branch Protection.
     */
    static async createCommitStatus(config, params = {}) {
        const token = extractToken(config);
        if (!token) throw new Error("Personal Access Token (PAT) is required");
        const { owner, repo } = this._parseRepoSlug(params);
        const sha = params.sha || params.headSha;
        if (!sha) throw new Error("Commit SHA is required to set commit status");

        const state = params.state || "pending"; // error | failure | pending | success
        const baseUrl = extractBaseUrl(config);
        const apiUrl = this._getApiUrl(baseUrl, `/repos/${owner}/${repo}/statuses/${sha}`);
        const payload = {
            state,
            context: params.context || "Snapsec PR Security",
            description: String(params.description || "").slice(0, 140),
        };
        if (params.targetUrl || params.target_url) {
            payload.target_url = params.targetUrl || params.target_url;
        }

        const response = await axios.post(apiUrl, payload, {
            headers: this._getAuthHeaders(token),
            timeout: params.timeout || 15000,
        });
        return response.data;
    }

    /**
     * Capability: List webhooks configured on a repository
     */
    static async listWebhooks(config, params = {}) {
        const token = extractToken(config);
        if (!token) throw new Error("Personal Access Token (PAT) is required");
        const { owner, repo } = this._parseRepoSlug(params);
        const baseUrl = extractBaseUrl(config);
        const apiUrl = this._getApiUrl(baseUrl, `/repos/${owner}/${repo}/hooks`);

        try {
            const response = await axios.get(apiUrl, {
                headers: this._getAuthHeaders(token),
                timeout: params.timeout || 15000,
            });
            return Array.isArray(response.data) ? response.data : [];
        } catch (error) {
            if (error.response?.status === 403 || error.response?.status === 404) {
                throw new Error(`This token does not have webhook permissions for '${owner}/${repo}'`);
            }
            throw error;
        }
    }

    /**
     * Capability: Register a pull_request webhook on a repository (idempotent)
     */
    static async createWebhook(config, params = {}) {
        const token = extractToken(config);
        if (!token) throw new Error("Personal Access Token (PAT) is required");
        const { owner, repo } = this._parseRepoSlug(params);
        const webhookUrl = params.url || params.webhookUrl;
        if (!webhookUrl) throw new Error("Webhook URL is required");

        const baseUrl = extractBaseUrl(config);
        const apiUrl = this._getApiUrl(baseUrl, `/repos/${owner}/${repo}/hooks`);

        const payload = {
            name: "web",
            active: true,
            events: Array.isArray(params.events) && params.events.length > 0 ? params.events : ["pull_request"],
            config: {
                url: webhookUrl,
                content_type: "json",
                insecure_ssl: params.insecureSsl ? "1" : "0",
                ...(params.secret ? { secret: params.secret } : {}),
            },
        };

        try {
            const response = await axios.post(apiUrl, payload, {
                headers: this._getAuthHeaders(token),
                timeout: params.timeout || 15000,
            });
            return response.data;
        } catch (error) {
            const status = error.response?.status;
            const msg = error.response?.data?.message || error.message;
            // 422 "Hook already exists on this repository" -> return existing hook
            if (status === 422) {
                const existing = await this.listWebhooks(config, { owner, repo }).catch(() => []);
                const match = existing.find((h) => h?.config?.url === webhookUrl);
                if (match) return match;
            }
            if (status === 403 || status === 404) {
                throw new Error(`This token does not have webhook permissions to register webhooks on '${owner}/${repo}' (${msg})`);
            }
            throw error;
        }
    }
}

export { GithubParser };
export default GithubProvider;
