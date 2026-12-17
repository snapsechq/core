import { BaseProvider, capability } from "./base.provider.js";
import { ScanningProvider } from "./scanning.provider.js";
import { ConfigResolver } from "../config-resolver.js";
import { GcpProvider } from "./gcp-provider/gcp.provider.js";
import { AwsProvider } from "./aws-provider/aws.provider.js";
import { AzureProvider } from "./azure-provider/azure.provider.js";
import { OracleProvider } from "./oracle-provider/oracle.provider.js";
import { GithubProvider, GithubParser } from "./github-provider/index.js";
import { GitlabProvider, GitlabParser } from "./gitlab-provider/index.js";
import { ClaudeProvider } from "./claude-provider/claude.provider.js";
import { OpenAiProvider } from "./openai-provider/openai.provider.js";
import { GeminiProvider } from "./gemini-provider/gemini.provider.js";
import { DeepseekProvider } from "./deepseek-provider/deepseek.provider.js";
import { OpenrouterProvider } from "./openrouter-provider/openrouter.provider.js";
import { SnapiqProvider } from "./snapiq-provider/snapiq.provider.js";
import { CrtProvider, CrtParser } from "./crt-provider/index.js";
import { CensysProvider, CensysParser } from "./censys-provider/index.js";
import { HackerTargetProvider, HackerTargetParser } from "./hackertarget-provider/index.js";
import { SlackProvider, SlackParser } from "./slack-provider/index.js";
import { CloudflareProvider, CloudflareParser } from "./cloudflare-provider/index.js";
import { HostingerProvider, HostingerParser } from "./hostinger-provider/index.js";
import { PostmanProvider, PostmanParser } from "./postman-provider/index.js";
import { SwaggerProvider, SwaggerParser } from "./swagger-provider/index.js";
import { GsheetProvider, GsheetParser } from "./gsheet-provider/index.js";
import { DnsProvider, DnsParser } from "./dns-provider/index.js";
import { SslcertProvider, SslcertParser } from "./sslcert-provider/index.js";
import { GoogleProvider, GoogleParser } from "./google-provider/index.js";
import { QualysProvider } from "./qualys-provider/index.js";
import { QualysWasProvider } from "./qualys-was-provider/index.js";
import { TenableNessusProvider } from "./tenable-nessus-provider/index.js";
import { CheckmarxProvider } from "./checkmarx-provider/index.js";
import { NucleiProvider } from "./nuclei-provider/index.js";
import { TrivyProvider } from "./trivy-provider/index.js";
import { NpmAuditProvider } from "./npm-audit-provider/index.js";
import { TrufflehogProvider } from "./trufflehog-provider/index.js";

const ProviderRegistry = {
    "gcp": GcpProvider,
    "aws": AwsProvider,
    "azure": AzureProvider,
    "oracle": OracleProvider,
    "github": GithubProvider,
    "gitlab": GitlabProvider,
    "claude": ClaudeProvider,
    "openai": OpenAiProvider,
    "gemini": GeminiProvider,
    "deepseek": DeepseekProvider,
    "openrouter": OpenrouterProvider,
    "snapiq": SnapiqProvider,
    "crt": CrtProvider,
    "censys": CensysProvider,
    "hackertarget": HackerTargetProvider,
    "slack": SlackProvider,
    "cloudflare": CloudflareProvider,
    "hostinger": HostingerProvider,
    "postman": PostmanProvider,
    "swagger": SwaggerProvider,
    "gsheet": GsheetProvider,
    "dns": DnsProvider,
    "sslcert": SslcertProvider,
    "google": GoogleProvider,
    "qualys": QualysProvider,
    "qualys-was": QualysWasProvider,
    "tenable-nessus": TenableNessusProvider,
    "checkmarx": CheckmarxProvider,
    "nuclei": NucleiProvider,
    "trivy": TrivyProvider,
    "npm-audit": NpmAuditProvider,
    "trufflehog": TrufflehogProvider,
};

export class Provider {

    static isProviderAvailable(integrationId) {
        if (!integrationId || typeof integrationId !== "string") {
            return false;
        }

        const providers = Object.keys(ProviderRegistry);
        return providers.includes(integrationId.toLowerCase());
    }

    static getProvider(integrationId, options = {})  {
        const { integration } = options;
        if (!this.isProviderAvailable(integrationId)) {
            throw new Error(`${integrationId} is not supported.`);
        }

        const provider = ProviderRegistry[integrationId.toLowerCase()];

        if (integration)
            return ConfigResolver.create(provider, { integration }); // resolves the config from the provided instanceId if not, then passes through the config
        else
            return provider;
    }

    /**
     * Get list of capabilities supported by an integration.
     *
     * @param {string} integrationId
     * @returns {Array<{ slug: string, method: string, aliases: string[], description: string }>}
     */
    static getCapabilities(integrationId) {
        const provider = this.getProvider(integrationId);
        if (typeof provider.getCapabilities === "function") {
            return provider.getCapabilities();
        }
        return [];
    }

    /**
     * Check if a specific capability is supported by an integration.
     *
     * @param {string} integrationId
     * @param {string} methodSlug
     * @returns {boolean}
     */
    static hasCapability(integrationId, methodSlug) {
        const provider = this.getProvider(integrationId);
        if (typeof provider.hasCapability === "function") {
            return provider.hasCapability(methodSlug);
        }
        return false;
    }

    /**
     * Executes a capability on a supported provider.
     *
     * @param {string} integrationId - Integration identifier (e.g. "github", "gitlab")
     * @param {string} methodSlug - Capability method slug or alias (e.g. "repos", "prs", "branches")
     * @param {Object} config - Decrypted configuration credentials
     * @param {Object} [params={}] - Options and query/body parameters
     * @returns {Promise<any>}
     */
    static async executeCapability(integrationId, methodSlug, config, params = {}) {
        const provider = this.getProvider(integrationId);
        if (typeof provider.executeCapability !== "function") {
            throw new Error(`Provider for integration ${integrationId} does not support executing capabilities.`);
        }
        return await provider.executeCapability(methodSlug, config, params);
    }

    /**
     * Verify credentials/configuration for a supported integration provider.
     *
     * @param {string} integrationId
     * @param {Object} config
     * @returns {Promise<any>}
     */
    static async verifyIntegrationConfig(integrationId, config) {
        const provider = this.getProvider(integrationId);
        if (typeof provider.verifyIntegrationConfig !== "function") {
            throw new Error(`Provider for integration ${integrationId} does not implement verifyIntegrationConfig.`);
        }
        return await provider.verifyIntegrationConfig(config);
    }

}

export {
    BaseProvider,
    ScanningProvider,
    capability,
    ProviderRegistry,
    GcpProvider,
    AwsProvider,
    AzureProvider,
    OracleProvider,
    GithubProvider,
    GithubParser,
    GitlabProvider,
    GitlabParser,
    ClaudeProvider,
    OpenAiProvider,
    GeminiProvider,
    DeepseekProvider,
    OpenrouterProvider,
    SnapiqProvider,
    CrtProvider,
    CrtParser,
    CensysProvider,
    CensysParser,
    HackerTargetProvider,
    HackerTargetParser,
    SlackProvider,
    SlackParser,
    CloudflareProvider,
    CloudflareParser,
    HostingerProvider,
    HostingerParser,
    PostmanProvider,
    PostmanParser,
    SwaggerProvider,
    SwaggerParser,
    GsheetProvider,
    GsheetParser,
    DnsProvider,
    DnsParser,
    SslcertProvider,
    SslcertParser,
    GoogleProvider,
    GoogleParser,
    QualysProvider,
    QualysWasProvider,
    TenableNessusProvider,
    CheckmarxProvider,
    NucleiProvider,
    TrivyProvider,
    NpmAuditProvider,
    TrufflehogProvider,
};
