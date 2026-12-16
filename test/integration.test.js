import { describe, it, expect, vi, beforeEach } from "vitest";
import crypto from "crypto";
import { ObjectId } from "mongodb";

import axios from "axios";
import {
    Integration,
    decrypt,
    decryptConfig,
    Provider,
    ProviderRegistry,
    BaseProvider,
    capability,
    GcpProvider,
    AwsProvider,
    AzureProvider,
    OracleProvider,
    GithubProvider,
    GitlabProvider,
    ClaudeProvider,
    OpenAiProvider,
    GeminiProvider,
    DeepseekProvider,
    OpenrouterProvider,
    SnapiqProvider,
    supportedIntegrations,
    getSupportedIntegrations,
    getCategories,
    getIntegrationDefinition
} from "../src/integration/index.js";

// Helper to encrypt text using the same algorithm and key as integration.js
function encryptHelper(text, keyString = "your-secret-key-at-least-32-chars-long") {
    const iv = crypto.randomBytes(16);
    const key = crypto.createHash("sha256").update(keyString).digest();
    const cipher = crypto.createCipheriv("aes-256-cbc", key, iv);
    let encrypted = cipher.update(text, "utf8", "hex");
    encrypted += cipher.final("hex");
    return `${iv.toString("hex")}:${encrypted}`;
}

describe("@snapsechq/core - Integration Module", () => {
    describe("Module Exports", () => {
        it("exports Integration class as named and default export", async () => {
            const defaultExport = (await import("../src/integration/index.js")).default;
            expect(Integration).toBeDefined();
            expect(typeof Integration).toBe("function");
            expect(defaultExport).toBe(Integration);
        });

        it("exports encryption and decryption utilities", () => {
            expect(typeof decrypt).toBe("function");
            expect(typeof decryptConfig).toBe("function");
        });

        it("exports Provider class and ProviderRegistry", () => {
            expect(Provider).toBeDefined();
            expect(typeof Provider.isProviderAvailable).toBe("function");
            expect(typeof Provider.getProvider).toBe("function");

            expect(ProviderRegistry).toBeDefined();
            expect(ProviderRegistry.aws).toBe(AwsProvider);
            expect(ProviderRegistry.azure).toBe(AzureProvider);
            expect(ProviderRegistry.gcp).toBe(GcpProvider);
            expect(ProviderRegistry.oracle).toBe(OracleProvider);
            expect(ProviderRegistry.github).toBe(GithubProvider);
            expect(ProviderRegistry.gitlab).toBe(GitlabProvider);
        });

        it("exports all specific provider classes", () => {
            expect(AwsProvider).toBeDefined();
            expect(AzureProvider).toBeDefined();
            expect(GcpProvider).toBeDefined();
            expect(OracleProvider).toBeDefined();
            expect(GithubProvider).toBeDefined();
            expect(GitlabProvider).toBeDefined();
        });
    });

    describe("Decryption Utilities (decrypt & decryptConfig)", () => {
        const testKey = "test-secret-key-32-characters-ok!";

        beforeEach(() => {
            Integration.init({ encryptionKey: "your-secret-key-at-least-32-chars-long" });
        });

        it("decrypts AES-256-CBC encrypted string when key is configured via Integration.init", () => {
            const secret = "super-secret-aws-token";
            const customKey = "my-secret-key-at-least-32-chars-long";
            Integration.init({ encryptionKey: customKey });
            const encrypted = encryptHelper(secret, customKey);
            const decrypted = decrypt(encrypted);
            expect(decrypted).toBe(secret);
        });

        it("throws when encryption key is missing for decryption", () => {
            Integration.reset();
            const encrypted = "0123456789abcdef0123456789abcdef:123456";
            expect(() => decrypt(encrypted)).toThrow("Encryption key is required for decryption");
        });

        it("decrypts string with a custom key", () => {
            const secret = "custom-key-secret-12345";
            const encrypted = encryptHelper(secret, testKey);
            const decrypted = decrypt(encrypted, testKey);
            expect(decrypted).toBe(secret);
        });

        it("returns original text if input is not a string", () => {
            expect(decrypt(null)).toBeNull();
            expect(decrypt(undefined)).toBeUndefined();
            expect(decrypt(12345)).toBe(12345);
            expect(decrypt({ foo: "bar" })).toEqual({ foo: "bar" });
        });

        it("returns original text if format does not match iv:ciphertext", () => {
            expect(decrypt("plaintext-string")).toBe("plaintext-string");
            expect(decrypt("too:many:colons:here")).toBe("too:many:colons:here");
            expect(decrypt(":missing-iv")).toBe(":missing-iv");
            expect(decrypt("missing-cipher:")).toBe("missing-cipher:");
            expect(decrypt("shortiv:abc1234")).toBe("shortiv:abc1234");
        });

        it("returns original text on decryption decipher error", () => {
            // Valid 32-char hex IV, but corrupted hex ciphertext
            const invalidCipher = "0123456789abcdef0123456789abcdef:not-valid-hex-ciphertext";
            expect(decrypt(invalidCipher)).toBe(invalidCipher);
        });

        it("decryptConfig recursively decrypts nested configuration objects", () => {
            const config = {
                appName: "test-app",
                aws: {
                    accessKeyId: encryptHelper("AKIA123456789"),
                    secretAccessKey: encryptHelper("SECRET987654321"),
                    region: "us-east-1", // unencrypted string stays unchanged
                    port: 443,
                    enabled: true,
                },
                metadata: {
                    tags: [encryptHelper("tag1"), "tag2"],
                },
            };

            const decrypted = decryptConfig(config);
            expect(decrypted.appName).toBe("test-app");
            expect(decrypted.aws.accessKeyId).toBe("AKIA123456789");
            expect(decrypted.aws.secretAccessKey).toBe("SECRET987654321");
            expect(decrypted.aws.region).toBe("us-east-1");
            expect(decrypted.aws.port).toBe(443);
            expect(decrypted.aws.enabled).toBe(true);
            expect(decrypted.metadata.tags).toEqual(["tag1", "tag2"]);
        });

        it("decryptConfig supports Mongoose toObject conversion", () => {
            const mockDoc = {
                toObject: () => ({
                    apiKey: encryptHelper("api-key-value"),
                    num: 42,
                }),
            };

            const decrypted = decryptConfig(mockDoc);
            expect(decrypted).toEqual({
                apiKey: "api-key-value",
                num: 42,
            });
        });

        it("decryptConfig handles null, undefined, arrays, and primitives gracefully", () => {
            expect(decryptConfig(null)).toBeNull();
            expect(decryptConfig(undefined)).toBeUndefined();
            expect(decryptConfig(123)).toBe(123);
            expect(decryptConfig("string")).toBe("string");

            const arr = [encryptHelper("val1"), encryptHelper("val2")];
            const decryptedArr = decryptConfig(arr);
            expect(decryptedArr).toEqual(["val1", "val2"]);
        });
    });

    describe("Provider Registry & Base Provider", () => {
        it("isProviderAvailable returns true for supported providers (case-insensitive)", () => {
            expect(Provider.isProviderAvailable("aws")).toBe(true);
            expect(Provider.isProviderAvailable("AWS")).toBe(true);
            expect(Provider.isProviderAvailable("gcp")).toBe(true);
            expect(Provider.isProviderAvailable("GCP")).toBe(true);
            expect(Provider.isProviderAvailable("azure")).toBe(true);
            expect(Provider.isProviderAvailable("Azure")).toBe(true);
            expect(Provider.isProviderAvailable("oracle")).toBe(true);
            expect(Provider.isProviderAvailable("ORACLE")).toBe(true);
            expect(Provider.isProviderAvailable("github")).toBe(true);
            expect(Provider.isProviderAvailable("GITHUB")).toBe(true);
            expect(Provider.isProviderAvailable("gitlab")).toBe(true);
            expect(Provider.isProviderAvailable("GITLAB")).toBe(true);
        });

        it("isProviderAvailable returns false for unsupported or invalid inputs", () => {
            expect(Provider.isProviderAvailable("digitalocean")).toBe(false);
            expect(Provider.isProviderAvailable("")).toBe(false);
            expect(Provider.isProviderAvailable(null)).toBe(false);
            expect(Provider.isProviderAvailable(undefined)).toBe(false);
            expect(Provider.isProviderAvailable(123)).toBe(false);
        });

        it("getProvider returns provider class for valid integrationId", () => {
            expect(Provider.getProvider("aws")).toBe(AwsProvider);
            expect(Provider.getProvider("azure")).toBe(AzureProvider);
            expect(Provider.getProvider("gcp")).toBe(GcpProvider);
            expect(Provider.getProvider("oracle")).toBe(OracleProvider);
            expect(Provider.getProvider("github")).toBe(GithubProvider);
            expect(Provider.getProvider("gitlab")).toBe(GitlabProvider);
        });

        it("getProvider throws for unsupported integrationId", () => {
            expect(() => Provider.getProvider("unknown-cloud"))
                .toThrow("unknown-cloud is not supported.");
        });

        it("Provider executeCapability proxies to corresponding provider", async () => {
            const mockRepos = [{ id: 1, name: "core" }];
            vi.spyOn(axios, "get").mockResolvedValue({ status: 200, data: mockRepos });

            const res1 = await Provider.executeCapability("github", "repos", { pat: "test-token" });
            expect(res1[0]).toEqual(expect.objectContaining({
                type: "respository",
                value: "core",
                properties: expect.objectContaining({ id: 1, name: "core" })
            }));
        });
    });

    describe("AwsProvider", () => {
        it("validates successfully with accessKeyId, secretAccessKey, and region", async () => {
            const result = await AwsProvider.verifyIntegrationConfig({
                accessKeyId: "AKIAIOSFODNN7EXAMPLE",
                secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
                region: "eu-central-1",
            });
            expect(result).toBe(true);
        });

        it("validates successfully when region is omitted (backward compatible)", async () => {
            const result = await AwsProvider.verifyIntegrationConfig({
                accessKeyId: "AKIAIOSFODNN7EXAMPLE",
                secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
            });
            expect(result).toBe(true);
        });

        it("accepts nested config under { aws: { ... } }", async () => {
            const result = await AwsProvider.verifyIntegrationConfig({
                aws: {
                    accessKeyId: "AKIA12345",
                    secretAccessKey: "SEC12345",
                    region: "us-west-2",
                },
            });
            expect(result).toBe(true);
        });

        it("accepts alternative field aliases for credentials", async () => {
            const res1 = await AwsProvider.verifyIntegrationConfig({
                access_key: "AKIA12345",
                secret_access_key: "SEC12345",
            });
            expect(res1).toBe(true);

            const res2 = await AwsProvider.verifyIntegrationConfig({
                accessKey: "AKIA12345",
                secretKey: "SEC12345",
            });
            expect(res2).toBe(true);
        });

        it("throws when accessKeyId is missing or blank", async () => {
            await expect(AwsProvider.verifyIntegrationConfig({ secretAccessKey: "valid-secret" }))
                .rejects.toThrow("Access Key ID is required for AWS Adapter");

            await expect(AwsProvider.verifyIntegrationConfig({ accessKeyId: "  ", secretAccessKey: "valid-secret" }))
                .rejects.toThrow("Access Key ID is required for AWS Adapter");

            await expect(AwsProvider.verifyIntegrationConfig({}))
                .rejects.toThrow("Access Key ID is required for AWS Adapter");
        });

        it("throws when secretAccessKey is missing or blank", async () => {
            await expect(AwsProvider.verifyIntegrationConfig({ accessKeyId: "valid-key" }))
                .rejects.toThrow("Secret Access Key is required for AWS Adapter");

            await expect(AwsProvider.verifyIntegrationConfig({ accessKeyId: "valid-key", secretAccessKey: "  " }))
                .rejects.toThrow("Secret Access Key is required for AWS Adapter");
        });
    });

    describe("AzureProvider", () => {
        const validAzure = {
            ApplicationID: "app-id-123",
            KeyValue: "client-secret-xyz",
            DirectoryID: "dir-tenant-456",
            SubscriptionID: "sub-id-789",
        };

        it("validates successfully with all required Azure fields", async () => {
            const result = await AzureProvider.verifyIntegrationConfig(validAzure);
            expect(result).toBe(true);
        });

        it("accepts nested config under { azure: { ... } }", async () => {
            const result = await AzureProvider.verifyIntegrationConfig({ azure: validAzure });
            expect(result).toBe(true);
        });

        it("accepts alternative camelCase and snake_case aliases", async () => {
            const result = await AzureProvider.verifyIntegrationConfig({
                application_id: "app-1",
                key_value: "key-1",
                directory_id: "dir-1",
                subscription_id: "sub-1",
            });
            expect(result).toBe(true);
        });

        it("throws when ApplicationID is missing or blank", async () => {
            const { ApplicationID, ...rest } = validAzure;
            await expect(AzureProvider.verifyIntegrationConfig(rest))
                .rejects.toThrow("Application ID is required for Azure Adapter");
            await expect(AzureProvider.verifyIntegrationConfig({ ...rest, ApplicationID: "   " }))
                .rejects.toThrow("Application ID is required for Azure Adapter");
        });

        it("throws when KeyValue is missing or blank", async () => {
            const { KeyValue, ...rest } = validAzure;
            await expect(AzureProvider.verifyIntegrationConfig(rest))
                .rejects.toThrow("Key Value (Client Secret) is required for Azure Adapter");
        });

        it("throws when DirectoryID is missing or blank", async () => {
            const { DirectoryID, ...rest } = validAzure;
            await expect(AzureProvider.verifyIntegrationConfig(rest))
                .rejects.toThrow("Directory ID is required for Azure Adapter");
        });

        it("throws when SubscriptionID is missing or blank", async () => {
            const { SubscriptionID, ...rest } = validAzure;
            await expect(AzureProvider.verifyIntegrationConfig(rest))
                .rejects.toThrow("Subscription ID is required for Azure Adapter");
        });
    });

    describe("GcpProvider", () => {
        const validServiceAccount = {
            type: "service_account",
            project_id: "test-gcp-project",
            private_key_id: "key-123",
            private_key: "-----BEGIN PRIVATE KEY-----\nMIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQC...\n-----END PRIVATE KEY-----\n",
            client_email: "test-sa@test-gcp-project.iam.gserviceaccount.com",
            client_id: "1234567890",
        };

        it("throws when serviceAccountKey is missing", async () => {
            await expect(GcpProvider.verifyIntegrationConfig({}))
                .rejects.toThrow("Service Account Key (JSON) is required for GCP Adapter");
        });

        it("throws when serviceAccountKey is not valid JSON string", async () => {
            await expect(GcpProvider.verifyIntegrationConfig({ serviceAccountKey: "{ not-json" }))
                .rejects.toThrow("Service Account Key must be valid JSON");
        });

        it("throws when serviceAccountKey is missing client_email or private_key", async () => {
            await expect(GcpProvider.verifyIntegrationConfig({
                serviceAccountKey: JSON.stringify({ client_email: "a@b.com" }),
            })).rejects.toThrow("Service Account Key is missing required fields (client_email or private_key)");

            await expect(GcpProvider.verifyIntegrationConfig({
                serviceAccountKey: JSON.stringify({ private_key: "some-key" }),
            })).rejects.toThrow("Service Account Key is missing required fields (client_email or private_key)");
        });

        it("throws when projectId is missing from both config and serviceAccountKey", async () => {
            const saWithoutProject = {
                client_email: "sa@example.com",
                private_key: "key-content",
            };
            await expect(GcpProvider.verifyIntegrationConfig({
                serviceAccountKey: saWithoutProject,
            })).rejects.toThrow("Project ID is required");
        });

        it("validates successfully with serviceAccountKey object and projectId", async () => {
            const result = await GcpProvider.verifyIntegrationConfig({
                serviceAccountKey: validServiceAccount,
                projectId: "test-gcp-project",
            });
            expect(result).toBe(true);
        });

        it("validates successfully with serviceAccountKey JSON string and inherited project_id", async () => {
            const result = await GcpProvider.verifyIntegrationConfig({
                gcp: {
                    serviceAccountKey: JSON.stringify(validServiceAccount),
                },
            });
            expect(result).toBe(true);
        });
    });

    describe("OracleProvider", () => {
        const validOracle = {
            tenancyId: "ocid1.tenancy.oc1..aaaaaaaaxxx",
            userId: "ocid1.user.oc1..aaaaaaayyy",
            keyFingerprint: "20:3b:97:13:55:1c:5b:0d:d3:37:d8:50:4e:c5:3a:34",
            keyValue: "-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEAt...\n-----END RSA PRIVATE KEY-----",
            region: "us-ashburn-1",
        };

        it("validates successfully with all required Oracle parameters", async () => {
            const result = await OracleProvider.verifyIntegrationConfig(validOracle);
            expect(result).toBe(true);
        });

        it("accepts nested config under { oracle: { ... } }", async () => {
            const result = await OracleProvider.verifyIntegrationConfig({ oracle: validOracle });
            expect(result).toBe(true);
        });

        it("accepts snake_case aliases and works without region", async () => {
            const result = await OracleProvider.verifyIntegrationConfig({
                tenancy_id: validOracle.tenancyId,
                user_id: validOracle.userId,
                key_fingerprint: validOracle.keyFingerprint,
                key_value: validOracle.keyValue,
            });
            expect(result).toBe(true);
        });

        it("throws when tenancyId is missing or blank", async () => {
            const { tenancyId, ...rest } = validOracle;
            await expect(OracleProvider.verifyIntegrationConfig(rest))
                .rejects.toThrow("Tenancy ID is required for Oracle OCI Adapter");
        });

        it("throws when userId is missing or blank", async () => {
            const { userId, ...rest } = validOracle;
            await expect(OracleProvider.verifyIntegrationConfig(rest))
                .rejects.toThrow("User ID is required for Oracle OCI Adapter");
        });

        it("throws when keyFingerprint is missing or blank", async () => {
            const { keyFingerprint, ...rest } = validOracle;
            await expect(OracleProvider.verifyIntegrationConfig(rest))
                .rejects.toThrow("Key Fingerprint is required for Oracle OCI Adapter");
        });

        it("throws when keyValue is missing or blank", async () => {
            const { keyValue, ...rest } = validOracle;
            await expect(OracleProvider.verifyIntegrationConfig(rest))
                .rejects.toThrow("Key Value (Private Key) is required for Oracle OCI Adapter");
        });
    });

    describe("GithubProvider", () => {
        beforeEach(() => {
            vi.restoreAllMocks();
        });

        it("throws when Personal Access Token (PAT) is missing or blank", async () => {
            await expect(GithubProvider.verifyIntegrationConfig({}))
                .rejects.toThrow("Personal Access Token (PAT) is required for GitHub Adapter");

            await expect(GithubProvider.verifyIntegrationConfig({ pat: "   " }))
                .rejects.toThrow("Personal Access Token (PAT) is required for GitHub Adapter");
        });

        it("throws when base_url is an invalid URL format", async () => {
            await expect(GithubProvider.verifyIntegrationConfig({
                pat: "ghp_validToken12345",
                base_url: "not-a-valid-url",
            })).rejects.toThrow("Base URL must be a valid HTTP or HTTPS URL");
        });

        it("succeeds with skipLiveCheck flag", async () => {
            const result = await GithubProvider.verifyIntegrationConfig({
                pat: "ghp_anyToken",
                skipLiveCheck: true,
            });
            expect(result).toBe(true);
        });

        it("accepts nested config under { github: { pat } } or { config: { pat } }", async () => {
            const res1 = await GithubProvider.verifyIntegrationConfig({
                github: { pat: "ghp_nested" },
                skipLiveCheck: true,
            });
            expect(res1).toBe(true);

            const res2 = await GithubProvider.verifyIntegrationConfig({
                config: { pat: "ghp_config_wrapper" },
                skipLiveCheck: true,
            });
            expect(res2).toBe(true);
        });

        it("accepts accessToken, token, and access_token aliases", async () => {
            const res1 = await GithubProvider.verifyIntegrationConfig({
                accessToken: "ghp_token_1",
                skipLiveCheck: true,
            });
            expect(res1).toBe(true);

            const res2 = await GithubProvider.verifyIntegrationConfig({
                token: "ghp_token_2",
                skipLiveCheck: true,
            });
            expect(res2).toBe(true);

            const res3 = await GithubProvider.verifyIntegrationConfig({
                access_token: "ghp_token_3",
                skipLiveCheck: true,
            });
            expect(res3).toBe(true);
        });

        it("performs live API verification against https://api.github.com/user", async () => {
            const mockGet = vi.spyOn(axios, "get").mockResolvedValue({
                status: 200,
                data: { login: "octocat", id: 1 },
            });

            const result = await GithubProvider.verifyIntegrationConfig({
                pat: "ghp_valid_mock_token",
            });

            expect(result).toBe(true);
            expect(mockGet).toHaveBeenCalledWith(
                "https://api.github.com/user",
                expect.objectContaining({
                    headers: expect.objectContaining({
                        Authorization: "token ghp_valid_mock_token",
                        Accept: "application/vnd.github.v3+json",
                    }),
                })
            );
        });

        it("formats Enterprise Server URL with /api/v3/user", async () => {
            const mockGet = vi.spyOn(axios, "get").mockResolvedValue({
                status: 200,
                data: { login: "enterprise_user" },
            });

            const result = await GithubProvider.verifyIntegrationConfig({
                pat: "ghp_enterprise_token",
                base_url: "https://ghe.company.internal",
            });

            expect(result).toBe(true);
            expect(mockGet).toHaveBeenCalledWith(
                "https://ghe.company.internal/api/v3/user",
                expect.any(Object)
            );
        });

        it("throws formatted error when GitHub API returns an error", async () => {
            vi.spyOn(axios, "get").mockRejectedValue({
                response: {
                    status: 401,
                    data: { message: "Bad credentials" },
                },
            });

            await expect(GithubProvider.verifyIntegrationConfig({
                pat: "ghp_bad_token",
            })).rejects.toThrow("Invalid GitHub Configuration: Bad credentials");
        });

        it("lists registered capabilities on GithubProvider without user and orgs", () => {
            const capabilities = GithubProvider.getCapabilities();
            const slugs = capabilities.map(c => c.slug);
            expect(slugs).toContain("repos");
            expect(slugs).toContain("prs");
            expect(slugs).toContain("branches");
            expect(slugs).toContain("commits");
            expect(slugs).not.toContain("user");
            expect(slugs).not.toContain("orgs");

            expect(GithubProvider.hasCapability("repos")).toBe(true);
            expect(GithubProvider.hasCapability("pull-requests")).toBe(true);
            expect(GithubProvider.hasCapability("user")).toBe(false);
            expect(GithubProvider.hasCapability("orgs")).toBe(false);
            expect(GithubProvider.hasCapability("unknown")).toBe(false);
        });

        it("executes getRepositories capability and returns normalized schema", async () => {
            const mockRepos = [{
                id: 101,
                name: "repo-alpha",
                full_name: "org/repo-alpha",
                description: "Alpha repo",
                private: false,
                default_branch: "main",
                stargazers_count: 5,
            }];
            const mockGet = vi.spyOn(axios, "get").mockResolvedValue({
                status: 200,
                data: mockRepos,
            });

            const data = await GithubProvider.executeCapability("repos", {
                pat: "ghp_mock_token",
            }, { page: 2, per_page: 15 });

            expect(data).toHaveLength(1);
            expect(data[0]).toEqual({
                type: "respository",
                value: "org/repo-alpha",
                properties: expect.objectContaining({
                    id: 101,
                    name: "repo-alpha",
                    fullName: "org/repo-alpha",
                    description: "Alpha repo",
                    defaultBranch: "main",
                    starsCount: 5,
                }),
            });
            expect(mockGet).toHaveBeenCalledWith(
                "https://api.github.com/user/repos",
                expect.objectContaining({
                    headers: expect.objectContaining({ Authorization: "token ghp_mock_token" }),
                    params: expect.objectContaining({ page: 2, per_page: 15 }),
                })
            );
        });

        it("executes getPullRequests capability and returns normalized schema", async () => {
            const mockPRs = [{
                id: 501,
                title: "Feature X",
                number: 12,
                state: "open",
                draft: false,
            }];
            const mockGet = vi.spyOn(axios, "get").mockResolvedValue({
                status: 200,
                data: mockPRs,
            });

            const data = await GithubProvider.executeCapability("prs", {
                pat: "ghp_mock_token",
            }, { repo: "snapsechq/core", state: "open" });

            expect(data).toHaveLength(1);
            expect(data[0]).toEqual({
                type: "pull_request",
                value: "snapsechq/core#12",
                properties: expect.objectContaining({
                    id: 501,
                    number: 12,
                    title: "Feature X",
                    state: "open",
                    repository: "snapsechq/core",
                }),
            });
            expect(mockGet).toHaveBeenCalledWith(
                "https://api.github.com/repos/snapsechq/core/pulls",
                expect.objectContaining({
                    params: expect.objectContaining({ state: "open" }),
                })
            );
        });

        it("executes getBranches capability and returns normalized schema", async () => {
            const mockBranches = [
                { name: "main", protected: true, commit: { sha: "abc1234", url: "https://api.github.com/commits/abc1234" } },
                { name: "develop", protected: false, commit: { sha: "def5678", url: "https://api.github.com/commits/def5678" } }
            ];
            const mockGet = vi.spyOn(axios, "get").mockResolvedValue({
                status: 200,
                data: mockBranches,
            });

            const data = await GithubProvider.executeCapability("branches", {
                pat: "ghp_mock_token",
            }, { repo: "snapsechq/core" });

            expect(data).toHaveLength(2);
            expect(data[0]).toEqual({
                type: "branch",
                value: "snapsechq/core:main",
                properties: expect.objectContaining({
                    name: "main",
                    repository: "snapsechq/core",
                    isProtected: true,
                    commit: { sha: "abc1234", url: "https://api.github.com/commits/abc1234" },
                }),
            });
            expect(mockGet).toHaveBeenCalledWith(
                "https://api.github.com/repos/snapsechq/core/branches",
                expect.any(Object)
            );
        });

        it("throws when branch capability is missing repository parameter", async () => {
            await expect(GithubProvider.executeCapability("branches", { pat: "ghp_mock" }))
                .rejects.toThrow("Repository is required to fetch branches");
        });

        it("throws descriptive error when unsupported capability requested", async () => {
            await expect(GithubProvider.executeCapability("non-existent-method", { pat: "ghp_mock" }))
                .rejects.toThrow("Capability 'non-existent-method' is not supported for GitHub");
        });

        it("executes getRepository capability and returns normalized repository schema", async () => {
            const mockGet = vi.spyOn(axios, "get").mockResolvedValue({
                data: {
                    id: 42,
                    name: "core",
                    full_name: "snapsechq/core",
                    description: "Core utilities",
                    private: true,
                    default_branch: "main",
                },
            });

            const data = await GithubProvider.executeCapability("repo", { pat: "ghp_mock" }, {
                repositoryName: "https://github.com/snapsechq/core.git",
            });

            expect(data).toMatchObject({
                value: "snapsechq/core",
                properties: {
                    id: 42,
                    name: "core",
                    fullName: "snapsechq/core",
                    description: "Core utilities",
                    isPrivate: true,
                    defaultBranch: "main",
                },
            });
            expect(mockGet).toHaveBeenCalledWith(
                "https://api.github.com/repos/snapsechq/core",
                expect.objectContaining({
                    headers: expect.objectContaining({ Authorization: "token ghp_mock" }),
                })
            );
        });

        it("executes getTree capability without token for public repositories", async () => {
            const mockGet = vi.spyOn(axios, "get").mockResolvedValue({
                data: {
                    tree: [
                        { path: "package.json", type: "blob", size: 120 },
                    ],
                },
            });

            const tree = await GithubProvider.executeCapability("tree", null, {
                repositoryName: "snapsechq/core",
                branch: "main",
            });

            expect(tree).toEqual([{ path: "package.json", type: "blob", size: 120 }]);
            const callOpts = mockGet.mock.calls[0][1];
            expect(callOpts.headers.Authorization).toBeUndefined();
            expect(mockGet).toHaveBeenCalledWith(
                "https://api.github.com/repos/snapsechq/core/git/trees/main",
                expect.objectContaining({ params: { recursive: 1 } })
            );
        });

        it("executes getFileContent capability and decodes base64 content", async () => {
            const encoded = Buffer.from('{"name":"demo"}', "utf-8").toString("base64");
            const mockGet = vi.spyOn(axios, "get").mockResolvedValue({
                data: {
                    path: "sub/package.json",
                    sha: "abc123",
                    size: 15,
                    encoding: "base64",
                    content: encoded,
                },
            });

            const file = await GithubProvider.executeCapability("file-content", { pat: "ghp_mock" }, {
                repositoryName: "snapsechq/core",
                path: "sub/package.json",
                branch: "main",
            });

            expect(file).toMatchObject({
                path: "sub/package.json",
                sha: "abc123",
                size: 15,
                encoding: "base64",
                rawContent: '{"name":"demo"}',
            });
            expect(mockGet).toHaveBeenCalledWith(
                "https://api.github.com/repos/snapsechq/core/contents/sub/package.json",
                expect.objectContaining({ params: { ref: "main" } })
            );
        });
    });

    describe("GitlabProvider", () => {
        beforeEach(() => {
            vi.restoreAllMocks();
        });

        it("throws when Personal Access Token (PAT) is missing or blank", async () => {
            await expect(GitlabProvider.verifyIntegrationConfig({}))
                .rejects.toThrow("Personal Access Token (PAT) is required for GitLab Adapter");

            await expect(GitlabProvider.verifyIntegrationConfig({ pat: "   " }))
                .rejects.toThrow("Personal Access Token (PAT) is required for GitLab Adapter");
        });

        it("throws when base_url is an invalid URL format", async () => {
            await expect(GitlabProvider.verifyIntegrationConfig({
                pat: "glpat-validToken",
                base_url: "ftp://gitlab.internal",
            })).rejects.toThrow("Base URL must be a valid HTTP or HTTPS URL");
        });

        it("succeeds with skipLiveCheck flag", async () => {
            const result = await GitlabProvider.verifyIntegrationConfig({
                pat: "glpat-anyToken",
                skipLiveCheck: true,
            });
            expect(result).toBe(true);
        });

        it("accepts nested config under { gitlab: { pat } } or { config: { pat } }", async () => {
            const res1 = await GitlabProvider.verifyIntegrationConfig({
                gitlab: { pat: "glpat-nested" },
                skipLiveCheck: true,
            });
            expect(res1).toBe(true);

            const res2 = await GitlabProvider.verifyIntegrationConfig({
                config: { pat: "glpat-config-wrapper" },
                skipLiveCheck: true,
            });
            expect(res2).toBe(true);
        });

        it("accepts accessToken, token, and gitlabUrl aliases", async () => {
            const res1 = await GitlabProvider.verifyIntegrationConfig({
                accessToken: "glpat-token-alias",
                gitlabUrl: "https://gitlab.example.org",
                skipLiveCheck: true,
            });
            expect(res1).toBe(true);

            const res2 = await GitlabProvider.verifyIntegrationConfig({
                token: "glpat-token-direct",
                skipLiveCheck: true,
            });
            expect(res2).toBe(true);
        });

        it("performs live API verification against https://gitlab.com/api/v4/user", async () => {
            const mockGet = vi.spyOn(axios, "get").mockResolvedValue({
                status: 200,
                data: { username: "gitlab_user", id: 42 },
            });

            const result = await GitlabProvider.verifyIntegrationConfig({
                pat: "glpat-mock-token",
            });

            expect(result).toBe(true);
            expect(mockGet).toHaveBeenCalledWith(
                "https://gitlab.com/api/v4/user",
                expect.objectContaining({
                    headers: expect.objectContaining({
                        "PRIVATE-TOKEN": "glpat-mock-token",
                        Accept: "application/json",
                    }),
                })
            );
        });

        it("cleans trailing slashes and /api/v4 suffix for self-hosted instances", async () => {
            const mockGet = vi.spyOn(axios, "get").mockResolvedValue({
                status: 200,
                data: { username: "self_hosted_user" },
            });

            const result = await GitlabProvider.verifyIntegrationConfig({
                pat: "glpat-self-hosted",
                base_url: "https://gitlab.mycorp.com/api/v4/",
            });

            expect(result).toBe(true);
            expect(mockGet).toHaveBeenCalledWith(
                "https://gitlab.mycorp.com/api/v4/user",
                expect.any(Object)
            );
        });

        it("throws formatted error when GitLab API returns an error", async () => {
            vi.spyOn(axios, "get").mockRejectedValue({
                response: {
                    status: 401,
                    data: { message: "401 Unauthorized" },
                },
            });

            await expect(GitlabProvider.verifyIntegrationConfig({
                pat: "glpat-invalid",
            })).rejects.toThrow("Invalid GitLab Configuration: 401 Unauthorized");
        });

        it("lists registered capabilities on GitlabProvider without user and groups", () => {
            const capabilities = GitlabProvider.getCapabilities();
            const slugs = capabilities.map(c => c.slug);
            expect(slugs).toContain("repos");
            expect(slugs).toContain("prs");
            expect(slugs).toContain("branches");
            expect(slugs).toContain("commits");
            expect(slugs).not.toContain("user");
            expect(slugs).not.toContain("groups");

            expect(GitlabProvider.hasCapability("repos")).toBe(true);
            expect(GitlabProvider.hasCapability("merge-requests")).toBe(true);
            expect(GitlabProvider.hasCapability("mrs")).toBe(true);
            expect(GitlabProvider.hasCapability("user")).toBe(false);
            expect(GitlabProvider.hasCapability("groups")).toBe(false);
            expect(GitlabProvider.hasCapability("unknown")).toBe(false);
        });

        it("executes getProjects capability via executeCapability and returns normalized schema", async () => {
            const mockProjects = [{
                id: 99,
                name: "gitlab-repo",
                path_with_namespace: "org/gitlab-repo",
                web_url: "https://gitlab.com/org/gitlab-repo",
                visibility: "public",
                default_branch: "main",
            }];
            const mockGet = vi.spyOn(axios, "get").mockResolvedValue({
                status: 200,
                data: mockProjects,
            });

            const data = await GitlabProvider.executeCapability("repos", {
                pat: "glpat-mock-token",
            }, { page: 1, per_page: 25 });

            expect(data).toHaveLength(1);
            expect(data[0]).toEqual({
                type: "respository",
                value: "org/gitlab-repo",
                properties: expect.objectContaining({
                    id: 99,
                    name: "gitlab-repo",
                    fullName: "org/gitlab-repo",
                    htmlUrl: "https://gitlab.com/org/gitlab-repo",
                    defaultBranch: "main",
                }),
            });
            expect(mockGet).toHaveBeenCalledWith(
                "https://gitlab.com/api/v4/projects",
                expect.objectContaining({
                    headers: expect.objectContaining({ "PRIVATE-TOKEN": "glpat-mock-token" }),
                    params: expect.objectContaining({ page: 1, per_page: 25 }),
                })
            );
        });

        it("executes getMergeRequests capability for a project and returns normalized schema", async () => {
            const mockMRs = [{
                id: 301,
                iid: 15,
                title: "Resolve issue 1",
                state: "opened",
                web_url: "https://gitlab.com/group/project/-/merge_requests/15",
            }];
            const mockGet = vi.spyOn(axios, "get").mockResolvedValue({
                status: 200,
                data: mockMRs,
            });

            const data = await GitlabProvider.executeCapability("prs", {
                pat: "glpat-mock-token",
            }, { projectId: "group/project", state: "opened" });

            expect(data).toHaveLength(1);
            expect(data[0]).toEqual({
                type: "pull_request",
                value: "group/project#15",
                properties: expect.objectContaining({
                    id: 301,
                    number: 15,
                    title: "Resolve issue 1",
                    state: "open",
                    repository: "group/project",
                }),
            });
            expect(mockGet).toHaveBeenCalledWith(
                "https://gitlab.com/api/v4/projects/group%2Fproject/merge_requests",
                expect.objectContaining({
                    params: expect.objectContaining({ state: "opened" }),
                })
            );
        });

        it("executes getBranches capability for project and returns normalized schema", async () => {
            const mockBranches = [
                { name: "main", protected: true, commit: { id: "git123", web_url: "https://gitlab.com/commit/git123" } },
                { name: "patch-1", protected: false, commit: { id: "git456", web_url: "https://gitlab.com/commit/git456" } }
            ];
            const mockGet = vi.spyOn(axios, "get").mockResolvedValue({
                status: 200,
                data: mockBranches,
            });

            const data = await GitlabProvider.executeCapability("branches", {
                pat: "glpat-mock-token",
            }, { projectId: "group/my-project" });

            expect(data).toHaveLength(2);
            expect(data[0]).toEqual({
                type: "branch",
                value: "group/my-project:main",
                properties: expect.objectContaining({
                    name: "main",
                    repository: "group/my-project",
                    isProtected: true,
                    commit: { sha: "git123", url: "https://gitlab.com/commit/git123" },
                }),
            });
            expect(mockGet).toHaveBeenCalledWith(
                "https://gitlab.com/api/v4/projects/group%2Fmy-project/repository/branches",
                expect.any(Object)
            );
        });

        it("throws when branch capability is missing project parameter", async () => {
            await expect(GitlabProvider.executeCapability("branches", { pat: "glpat-mock" }))
                .rejects.toThrow("Project ID or path is required to fetch branches");
        });
    });

    describe("Integration Class", () => {
        it("leaves uri null when no parameters provided", () => {
            const integration = new Integration();
            expect(integration.uri).toBeNull();
            expect(integration.dbName).toBe("integrations");
        });

        it("uses explicit MONGODB_URI when provided", () => {
            const customUri = "mongodb+srv://cluster0.example.mongodb.net/prod_integrations";
            const integration = new Integration({
                MONGODB_URI: customUri,
                INTEGRATIONS_DB: "prod_integrations",
            });
            expect(integration.uri).toBe(customUri);
            expect(integration.dbName).toBe("prod_integrations");
        });

        it("builds MongoDB URI from discrete host and port", () => {
            const integration = new Integration({
                MONGODB_HOST: "mongo.internal",
                MONGODB_PORT: 27018,
                INTEGRATIONS_DB: "custom_db",
            });
            expect(integration.uri).toBe("mongodb://mongo.internal:27018/custom_db");
        });

        it("builds authenticated MongoDB URI with query parameters", () => {
            const integration = new Integration({
                MONGODB_HOST: "mongo.internal",
                MONGODB_PORT: 27017,
                MONGODB_USER: "myuser",
                MONGODB_PASS: "p@ss:word",
                AUTH_SOURCE: "admin",
                REPLICA_SET: "rs0",
                INTEGRATIONS_DB: "testdb",
            });
            expect(integration.uri).toContain("mongodb://myuser:p%40ss%3Aword@mongo.internal:27017/testdb");
            expect(integration.uri).toContain("authSource=admin");
            expect(integration.uri).toContain("replicaSet=rs0");
        });

        it("isConnected returns false when client is not initialized or topology destroyed", () => {
            const integration = new Integration();
            expect(integration.isConnected()).toBe(false);

            integration.client = {
                topology: {
                    isDestroyed: () => true,
                },
            };
            expect(integration.isConnected()).toBe(false);

            integration.client.topology.isDestroyed = () => false;
            expect(integration.isConnected()).toBe(true);
        });

        it("getClient, getConnection, and getDb throw if not connected", () => {
            const integration = new Integration();
            expect(() => integration.getClient()).toThrow("Client is not connected. Call connect() first.");
            expect(() => integration.getConnection()).toThrow("Client is not connected. Call connect() first.");
            expect(() => integration.getDb()).toThrow("Database is not initialized. Call connect() first.");
        });

        it("getClient and getDb return client and db when connected", () => {
            const integration = new Integration();
            const mockClient = {
                topology: { isDestroyed: () => false },
            };
            const mockDb = { name: "integrations" };

            integration.client = mockClient;
            integration.db = mockDb;

            expect(integration.getClient()).toBe(mockClient);
            expect(integration.getConnection()).toBe(mockClient);
            expect(integration.getDb()).toBe(mockDb);
        });

        it("initializes singleton via Integration.init with uri and database rewriting", () => {
            const customUrl = "mongodb://admin:secret123@mongo-cluster:27017/automations?authSource=admin&replicaSet=rs0";
            const inst = Integration.init({
                uri: customUrl,
                dbName: "integrations"
            });
            expect(inst.uri).toBe("mongodb://admin:secret123@mongo-cluster:27017/integrations?authSource=admin&replicaSet=rs0");
            expect(Integration.getDefaultInstance()).toBe(inst);
        });

        it("initializes singleton via Integration.init or setClient with direct Mongo client", () => {
            const mockClient = {
                topology: { isDestroyed: () => false },
                db: vi.fn((name) => ({ dbName: name }))
            };
            const inst = Integration.init({
                client: mockClient,
                dbName: "integrations",
                encryptionKey: "test-encryption-key-123456789012"
            });
            expect(inst.client).toBe(mockClient);
            expect(inst.encryptionKey).toBe("test-encryption-key-123456789012");
            expect(inst.isConnected()).toBe(true);
            expect(Integration.getDefaultInstance()).toBe(inst);

            Integration.setClient(mockClient, "custom_integrations");
            expect(Integration.getDefaultInstance().dbName).toBe("custom_integrations");
        });

        it("getCollection delegates to db.collection", () => {
            const integration = new Integration();
            const mockCollection = { find: vi.fn() };
            const mockDb = {
                collection: vi.fn().mockReturnValue(mockCollection),
            };

            integration.client = { topology: { isDestroyed: () => false } };
            integration.db = mockDb;

            const col = integration.getCollection("custom_collection");
            expect(mockDb.collection).toHaveBeenCalledWith("custom_collection");
            expect(col).toBe(mockCollection);
        });

        it("disconnect closes client and resets internal references", async () => {
            const integration = new Integration();
            const closeFn = vi.fn().mockResolvedValue(true);
            integration.client = { close: closeFn };
            integration.connection = integration.client;
            integration.db = { collection: vi.fn() };

            await integration.disconnect();

            expect(closeFn).toHaveBeenCalled();
            expect(integration.client).toBeNull();
            expect(integration.connection).toBeNull();
            expect(integration.db).toBeNull();
        });

        it("getProvider returns provider proxy and executes capability with config", async () => {
            const integration = new Integration();
            const mockRepos = [{ id: 1, name: "core" }];
            vi.spyOn(axios, "get").mockResolvedValue({ status: 200, data: mockRepos });

            const github = await integration.getProvider("github");
            expect(github).toBeDefined();

            const res = await github.getRepositories({ config: { pat: "test-token" } });
            expect(res[0]).toEqual(expect.objectContaining({
                type: "respository",
                value: "core",
                properties: expect.objectContaining({ id: 1, name: "core" })
            }));
        });

        it("getIntegration queries database and decrypts config", async () => {
            const integration = new Integration({ encryptionKey: "your-secret-key-at-least-32-chars-long" });
            const testId = new ObjectId().toString();
            const rawSecret = "super-secret-pat";
            const mockDoc = {
                _id: new ObjectId(testId),
                name: "My Integration",
                integrationId: "github",
                config: {
                    github: {
                        pat: encryptHelper(rawSecret),
                    },
                },
            };

            const mockFindOne = vi.fn().mockResolvedValue(mockDoc);
            integration.client = { topology: { isDestroyed: () => false } };
            integration.db = { collection: vi.fn().mockReturnValue({ findOne: mockFindOne }) };

            const result = await integration.getIntegration({ id: testId });

            expect(mockFindOne).toHaveBeenCalledWith({ _id: new ObjectId(testId) });
            expect(result.config.github.pat).toBe(rawSecret);
        });

        describe("isAiConnected", () => {
            const orgId = new ObjectId().toString();

            it("returns false if orgId is missing or falsy", async () => {
                const integration = new Integration();
                const res = await integration.isAiConnected({ orgId: "" });
                expect(res).toBe(false);
            });

            it("returns true when an active OpenAI adapter is found in adapterconfigs", async () => {
                const integration = new Integration();
                const mockFind = vi.fn().mockReturnValue({
                    toArray: vi.fn().mockResolvedValue([
                        { orgId, type: "openai", apiKey: "sk-mock-key-12345", status: "active" }
                    ])
                });
                integration.client = {
                    topology: { isDestroyed: () => false },
                    db: vi.fn().mockReturnValue({
                        collection: vi.fn().mockReturnValue({ find: mockFind })
                    })
                };

                const res = await integration.isAiConnected({ orgId });
                expect(res).toBe(true);
            });

            it("returns true when SnapIQ is configured with masterKey and endpoint", async () => {
                const integration = new Integration();
                const mockFind = vi.fn().mockReturnValue({
                    toArray: vi.fn().mockResolvedValue([
                        { orgId, type: "snapiq", masterKey: "snapiq-secret", endpoint: "https://snapiq.local", status: "active" }
                    ])
                });
                integration.client = {
                    topology: { isDestroyed: () => false },
                    db: vi.fn().mockReturnValue({
                        collection: vi.fn().mockReturnValue({ find: mockFind })
                    })
                };

                const res = await integration.isAiConnected({ orgId });
                expect(res).toBe(true);
            });

            it("returns false when adapter is disabled or has no apiKey", async () => {
                const integration = new Integration();
                const mockFindAuto = vi.fn().mockReturnValue({
                    toArray: vi.fn().mockResolvedValue([
                        { orgId, type: "openai", apiKey: "sk-mock", status: "disabled" },
                        { orgId, type: "claude", apiKey: "", status: "active" }
                    ])
                });
                const mockFindInt = vi.fn().mockReturnValue({
                    toArray: vi.fn().mockResolvedValue([])
                });

                integration.client = {
                    topology: { isDestroyed: () => false },
                    db: vi.fn().mockReturnValue({
                        collection: vi.fn().mockReturnValue({ find: mockFindAuto })
                    })
                };
                integration.db = {
                    collection: vi.fn().mockReturnValue({ find: mockFindInt })
                };

                const res = await integration.isAiConnected({ orgId });
                expect(res).toBe(false);
            });

            it("returns true when an AI integration is found in integrations collection", async () => {
                const integration = new Integration();
                const mockFindAuto = vi.fn().mockReturnValue({
                    toArray: vi.fn().mockResolvedValue([])
                });
                const mockFindInt = vi.fn().mockReturnValue({
                    toArray: vi.fn().mockResolvedValue([
                        { orgId, integrationId: "openai", status: "installed", config: { apiKey: "sk-test" } }
                    ])
                });

                integration.client = {
                    topology: { isDestroyed: () => false },
                    db: vi.fn().mockReturnValue({
                        collection: vi.fn().mockReturnValue({ find: mockFindAuto })
                    })
                };
                integration.db = {
                    collection: vi.fn().mockReturnValue({ find: mockFindInt })
                };

                const res = await integration.isAiConnected({ orgId });
                expect(res).toBe(true);
            });

            it("works via static Integration.isAiConnected", async () => {
                const integration = new Integration();
                const mockFind = vi.fn().mockReturnValue({
                    toArray: vi.fn().mockResolvedValue([
                        { orgId, type: "claude", apiKey: "anthropic-key", status: "active" }
                    ])
                });
                integration.client = {
                    topology: { isDestroyed: () => false },
                    db: vi.fn().mockReturnValue({
                        collection: vi.fn().mockReturnValue({ find: mockFind })
                    })
                };

                const res = await Integration.isAiConnected({ orgId, client: integration });
                expect(res).toBe(true);
            });
        });

        describe("getAiIntegrations & getAiModelConfig", () => {
            const orgId = new ObjectId().toString();

            it("returns decrypted AI integrations for organization", async () => {
                const integration = new Integration({ encryptionKey: "your-secret-key-at-least-32-chars-long" });
                const encryptedKey = encryptHelper("sk-openai-secret-12345");
                const mockFind = vi.fn().mockReturnValue({
                    sort: vi.fn().mockReturnValue({
                        toArray: vi.fn().mockResolvedValue([
                            {
                                orgId,
                                integrationId: "openai",
                                name: "My OpenAI",
                                category: ["AI"],
                                status: "installed",
                                config: { openai: { apiKey: encryptedKey, model: "gpt-6-astra" } }
                            }
                        ])
                    })
                });

                integration.client = {
                    topology: { isDestroyed: () => false }
                };
                integration.db = {
                    collection: vi.fn().mockReturnValue({ find: mockFind })
                };

                const res = await integration.getAiIntegrations({ orgId });
                expect(res).toHaveLength(1);
                expect(res[0].integrationId).toBe("openai");
                expect(res[0].config.openai.apiKey).toBe("sk-openai-secret-12345");
            });

            it("resolves specific AI model configuration via getAiModelConfig", async () => {
                const integration = new Integration({ encryptionKey: "your-secret-key-at-least-32-chars-long" });
                const encryptedKey = encryptHelper("sk-deepseek-key");
                const mockFind = vi.fn().mockReturnValue({
                    sort: vi.fn().mockReturnValue({
                        toArray: vi.fn().mockResolvedValue([
                            {
                                orgId,
                                integrationId: "deepseek",
                                name: "DeepSeek Primary",
                                category: ["AI"],
                                status: "installed",
                                config: { deepseek: { apiKey: encryptedKey, model: "deepseek-flash" } }
                            }
                        ])
                    })
                });

                integration.client = {
                    topology: { isDestroyed: () => false }
                };
                integration.db = {
                    collection: vi.fn().mockReturnValue({ find: mockFind })
                };

                const conf = await integration.getAiModelConfig({ orgId, provider: "deepseek" });
                expect(conf).toBeTruthy();
                expect(conf.apiKey).toBe("sk-deepseek-key");
                expect(conf.model).toBe("deepseek-flash");
                expect(conf.type).toBe("deepseek");
            });
        });
    });

    describe("AI Providers Verification", () => {
        describe("ClaudeProvider", () => {
            it("throws when API key is missing", async () => {
                await expect(ClaudeProvider.verifyIntegrationConfig({})).rejects.toThrow("API Key is required");
            });

            it("succeeds with skipLiveCheck flag", async () => {
                const res = await ClaudeProvider.verifyIntegrationConfig({ apiKey: "sk-ant-test", skipLiveCheck: true });
                expect(res).toBe(true);
            });
        });

        describe("OpenAiProvider", () => {
            it("throws when API key is missing", async () => {
                await expect(OpenAiProvider.verifyIntegrationConfig({})).rejects.toThrow("API Key is required");
            });

            it("succeeds with skipLiveCheck flag", async () => {
                const res = await OpenAiProvider.verifyIntegrationConfig({ apiKey: "sk-test", skipLiveCheck: true });
                expect(res).toBe(true);
            });
        });

        describe("GeminiProvider", () => {
            it("throws when API key is missing", async () => {
                await expect(GeminiProvider.verifyIntegrationConfig({})).rejects.toThrow("API Key is required");
            });

            it("succeeds with skipLiveCheck flag", async () => {
                const res = await GeminiProvider.verifyIntegrationConfig({ apiKey: "AIzaTest", skipLiveCheck: true });
                expect(res).toBe(true);
            });
        });

        describe("DeepseekProvider", () => {
            it("throws when API key is missing", async () => {
                await expect(DeepseekProvider.verifyIntegrationConfig({})).rejects.toThrow("API Key is required");
            });

            it("succeeds with skipLiveCheck flag", async () => {
                const res = await DeepseekProvider.verifyIntegrationConfig({ apiKey: "sk-deepseek-test", skipLiveCheck: true });
                expect(res).toBe(true);
            });
        });

        describe("OpenrouterProvider", () => {
            it("throws when API key is missing", async () => {
                await expect(OpenrouterProvider.verifyIntegrationConfig({})).rejects.toThrow("API Key is required");
            });

            it("succeeds with skipLiveCheck flag", async () => {
                const res = await OpenrouterProvider.verifyIntegrationConfig({ apiKey: "sk-or-test", skipLiveCheck: true });
                expect(res).toBe(true);
            });
        });

        describe("SnapiqProvider", () => {
            it("throws when endpoint or masterKey is missing", async () => {
                await expect(SnapiqProvider.verifyIntegrationConfig({})).rejects.toThrow("Endpoint URL is required");
                await expect(SnapiqProvider.verifyIntegrationConfig({ endpoint: "http://snapiq:4000" })).rejects.toThrow("Master Key is required");
            });

            it("succeeds with skipLiveCheck flag", async () => {
                const res = await SnapiqProvider.verifyIntegrationConfig({
                    endpoint: "http://snapiq:4000",
                    masterKey: "secret-master-key",
                    skipLiveCheck: true,
                    models: [{ label: "llama-3.3-70b-instruct", value: "llama-3.3-70b-instruct" }]
                });
                expect(res.valid).toBe(true);
                expect(res.endpoint).toBe("http://snapiq:4000");
                expect(res.models).toHaveLength(1);
            });
        });
    });

    describe("Integration Definitions & Catalogs", () => {
        it("returns all categories including AI", () => {
            const categories = getCategories();
            expect(categories.length).toBeGreaterThan(0);
            expect(categories.some(c => c.value === "AI")).toBe(true);
            expect(categories.some(c => c.value === "cloud-infra")).toBe(true);
            expect(categories.some(c => c.value === "code-repo")).toBe(true);
        });

        it("filters integrations by category 'AI'", () => {
            const aiIntegrations = getSupportedIntegrations({ category: "AI" });
            expect(aiIntegrations.length).toBeGreaterThanOrEqual(6);
            const ids = aiIntegrations.map(i => i.id);
            expect(ids).toContain("openai");
            expect(ids).toContain("claude");
            expect(ids).toContain("gemini");
            expect(ids).toContain("deepseek");
            expect(ids).toContain("openrouter");
            expect(ids).toContain("snapiq");
        });

        it("fetches single integration definition by id", () => {
            const openaiDef = getIntegrationDefinition("openai");
            expect(openaiDef).toBeTruthy();
            expect(openaiDef.title).toBe("OpenAI");
            expect(openaiDef.category).toContain("AI");
            expect(openaiDef.models.length).toBeGreaterThan(0);
        });

        it("is registered in ProviderRegistry and Provider.isProviderAvailable", () => {
            expect(Provider.isProviderAvailable("openai")).toBe(true);
            expect(Provider.isProviderAvailable("claude")).toBe(true);
            expect(Provider.isProviderAvailable("gemini")).toBe(true);
            expect(Provider.isProviderAvailable("deepseek")).toBe(true);
            expect(Provider.isProviderAvailable("openrouter")).toBe(true);
            expect(Provider.isProviderAvailable("snapiq")).toBe(true);
            expect(Provider.isProviderAvailable("unknown-provider")).toBe(false);
        });
    });

    describe("Integration verifyAiCredentials & updateIntegrationStatus", () => {
        let mockCollection;
        let mockDb;
        let integration;

        beforeEach(() => {
            Integration.reset();
            mockCollection = {
                find: vi.fn(),
                updateOne: vi.fn().mockResolvedValue({ acknowledged: true, modifiedCount: 1 }),
            };
            mockDb = {
                collection: vi.fn().mockReturnValue(mockCollection),
            };
            integration = Integration.init({
                client: {
                    topology: { isDestroyed: () => false },
                    db: vi.fn().mockReturnValue(mockDb)
                },
                dbName: "integrations",
                encryptionKey: "test-secret-key-at-least-32-chars"
            });
            integration.db = mockDb;
        });

        it("updateIntegrationStatus updates status and errMessage in integrations collection", async () => {
            await integration.updateIntegrationStatus({
                orgId: "org-123",
                integrationId: "deepseek",
                status: "failed",
                errMessage: "API key invalid or revoked"
            });

            expect(mockCollection.updateOne).toHaveBeenCalledWith(
                expect.objectContaining({
                    orgId: "org-123",
                    $or: [{ integrationId: "deepseek" }, { type: "deepseek" }]
                }),
                expect.objectContaining({
                    $set: expect.objectContaining({
                        status: "failed",
                        errMessage: "API key invalid or revoked"
                    })
                })
            );
        });

        it("verifyAiCredentials succeeds when provider verification passes", async () => {
            mockCollection.find.mockReturnValue({
                sort: vi.fn().mockReturnValue({
                    toArray: vi.fn().mockResolvedValue([
                        {
                            integrationId: "deepseek",
                            category: ["AI"],
                            status: "installed",
                            config: { deepseek: { apiKey: "sk-valid-key", skipLiveCheck: true } }
                        }
                    ])
                })
            });

            const result = await Integration.verifyAiCredentials({ orgId: "org-123", provider: "deepseek" });
            expect(result).toBe(true);
            expect(mockCollection.updateOne).not.toHaveBeenCalled();
        });

        it("verifyAiCredentials updates status to failed and throws when credentials are revoked/invalid", async () => {
            mockCollection.find.mockReturnValue({
                sort: vi.fn().mockReturnValue({
                    toArray: vi.fn().mockResolvedValue([
                        {
                            integrationId: "deepseek",
                            category: ["AI"],
                            status: "installed",
                            config: { deepseek: { apiKey: "" } } // missing key causes Provider to throw
                        }
                    ])
                })
            });

            await expect(
                Integration.verifyAiCredentials({ orgId: "org-123", provider: "deepseek" })
            ).rejects.toThrow(/AI provider 'deepseek' credentials are invalid or revoked/);

            expect(mockCollection.updateOne).toHaveBeenCalledWith(
                expect.objectContaining({
                    orgId: "org-123"
                }),
                expect.objectContaining({
                    $set: expect.objectContaining({
                        status: "failed"
                    })
                })
            );
        });
    });
});

