import { describe, it, expect, vi, beforeEach } from "vitest";
import axios from "axios";
import { GithubProvider } from "../src/integration/providers/github-provider/github.provider.js";

vi.mock("axios");

describe("GithubProvider PR & Permission Capabilities", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe("verifyIntegrationConfig", () => {
        it("passes when token has repo, admin:repo_hook, and repo:status scopes", async () => {
            axios.get.mockResolvedValueOnce({
                data: { login: "alice" },
                headers: { "x-oauth-scopes": "repo, admin:repo_hook" },
            });

            const res = await GithubProvider.verifyIntegrationConfig({ pat: "ghp_valid" });
            expect(res).toBe(true);
        });

        it("throws clear error when token lacks webhook permissions", async () => {
            axios.get.mockResolvedValueOnce({
                data: { login: "alice" },
                headers: { "x-oauth-scopes": "repo" },
            });

            await expect(
                GithubProvider.verifyIntegrationConfig({ pat: "ghp_no_hook" })
            ).rejects.toThrow(/does not have webhook permissions/i);
        });

        it("throws clear error when token lacks repo scope", async () => {
            axios.get.mockResolvedValueOnce({
                data: { login: "alice" },
                headers: { "x-oauth-scopes": "read:user" },
            });

            await expect(
                GithubProvider.verifyIntegrationConfig({ pat: "ghp_no_repo" })
            ).rejects.toThrow(/does not have repository permissions/i);
        });

        it("allows fine-grained PATs without x-oauth-scopes header", async () => {
            axios.get.mockResolvedValueOnce({
                data: { login: "alice" },
                headers: {},
            });

            const res = await GithubProvider.verifyIntegrationConfig({ pat: "github_pat_fine" });
            expect(res).toBe(true);
        });
    });

    describe("getPullRequests (cross-repository)", () => {
        it("lists pull requests across accessible repositories when no repo is specified", async () => {
            // 1. getRepositories call
            axios.get.mockResolvedValueOnce({
                data: [
                    { id: 1, name: "repo-a", full_name: "org/repo-a", owner: { login: "org" } },
                    { id: 2, name: "repo-b", full_name: "org/repo-b", owner: { login: "org" } },
                ],
            });
            // 2. pulls for repo-a
            axios.get.mockResolvedValueOnce({
                data: [
                    { id: 10, number: 5, title: "PR A", state: "open", updated_at: "2026-12-01T10:00:00Z" },
                ],
            });
            // 3. pulls for repo-b
            axios.get.mockResolvedValueOnce({
                data: [
                    { id: 11, number: 8, title: "PR B", state: "open", updated_at: "2026-12-02T10:00:00Z" },
                ],
            });

            const prs = await GithubProvider.getPullRequests({ pat: "ghp_valid" }, { state: "open" });
            expect(prs).toHaveLength(2);
            expect(prs[0].value).toBe("org/repo-b#8");
            expect(prs[1].value).toBe("org/repo-a#5");
        });
    });

    describe("PR write & webhook capabilities", () => {
        it("fetches PR diff", async () => {
            axios.get.mockResolvedValueOnce({ data: "diff --git a/a.js b/a.js" });
            const diff = await GithubProvider.getPullRequestDiff(
                { pat: "ghp_valid" },
                { repo: "org/repo-a", prNumber: 5 }
            );
            expect(diff).toContain("diff --git");
        });

        it("posts a PR comment", async () => {
            axios.post.mockResolvedValueOnce({ data: { id: 99, body: "Scan failed" } });
            const res = await GithubProvider.createPullRequestComment(
                { pat: "ghp_valid" },
                { repo: "org/repo-a", prNumber: 5, body: "Scan failed" }
            );
            expect(res.id).toBe(99);
            expect(axios.post).toHaveBeenCalledWith(
                "https://api.github.com/repos/org/repo-a/issues/5/comments",
                { body: "Scan failed" },
                expect.any(Object)
            );
        });

        it("creates a commit status", async () => {
            axios.post.mockResolvedValueOnce({ data: { id: 101, state: "failure" } });
            const res = await GithubProvider.createCommitStatus(
                { pat: "ghp_valid" },
                { repo: "org/repo-a", sha: "abc123", state: "failure", description: "2 critical findings" }
            );
            expect(res.state).toBe("failure");
            expect(axios.post).toHaveBeenCalledWith(
                "https://api.github.com/repos/org/repo-a/statuses/abc123",
                expect.objectContaining({ state: "failure", context: "Snapsec PR Security" }),
                expect.any(Object)
            );
        });

        it("registers a webhook and throws clear error on 403", async () => {
            axios.post.mockRejectedValueOnce({
                response: { status: 403, data: { message: "Resource not accessible by personal access token" } },
            });

            await expect(
                GithubProvider.createWebhook(
                    { pat: "ghp_valid" },
                    { repo: "org/repo-a", url: "https://api.snapsec.co/webhooks/123", secret: "sec" }
                )
            ).rejects.toThrow(/does not have webhook permissions/i);
        });
    });
});
