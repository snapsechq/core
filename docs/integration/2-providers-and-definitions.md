# 2. Providers, Definitions & ConfigResolver

## Three Core Abstractions

1. **`Integration` (`src/integration/integration.js`)**
   - Manages a MongoDB connection pool (`MongoClient`) to the `integrations` database with exponential backoff reconnects.
   - Loads integration instances from the `integrations` collection by `_id` and decrypts AES-256-CBC credentials via `decryptConfig()`.
   - Acts as the factory entry point: `integration.getProvider(integrationId)`.

2. **`Provider`, `BaseProvider` & `ScanningProvider` (`src/integration/providers/provider.js`, `base.provider.js`, `scanning.provider.js`)**
   - Maintains the registry of supported providers and checks availability via `Provider.isProviderAvailable(integrationId)`.
   - Provider classes contain pure API/SDK communication and response parsing with zero dependency on Mongoose or HTTP layers:
     - **Cloud**: `aws-provider`, `azure-provider`, `gcp-provider`, `oracle-provider`
     - **VCS**: `github-provider`, `gitlab-provider`
     - **AI**: `openai-provider`, `claude-provider`, `gemini-provider`, `deepseek-provider`, `openrouter-provider`, `snapiq-provider`
     - **AssetIQ Ingress**: `crt-provider`, `censys-provider`, `hackertarget-provider`, `slack-provider`, `cloudflare-provider`, `hostinger-provider`, `google-provider`, `gsheet-provider`, `postman-provider`, `swagger-provider`, `dns-provider`, `sslcert-provider`
     - **UniRisk Scanning (`ScanningProvider`)**:
       - **Pull**: `qualys-provider`, `qualys-was-provider`, `tenable-nessus-provider`, `checkmarx-provider`
       - **Push (Webhook)**: `nuclei-provider`, `trivy-provider`, `npm-audit-provider`, `trufflehog-provider`

3. **`ConfigResolver` (`src/integration/config-resolver.js`)**
   - Wraps each provider instance in a JavaScript `Proxy` that intercepts method calls:
     - **Instance-based (`options.instanceId`)**: Fetches the stored integration document from MongoDB, decrypts its `config`, and injects it into the provider method.
     - **Direct-based (`options.config`)**: Forwards the provided `config` directly to the provider method without touching MongoDB (used during installation verification).

---

## Definitions (`src/integration/definitions/`)

`supported-integrations.json` and `definitions/index.js` export the canonical metadata catalog consumed by `integration-service` and other services:

- `supportedIntegrations`: Full catalog object (`categories` + `integrations` definitions).
- `getSupportedIntegrations(filter)`: Returns the supported integrations list (optionally filtered by `id`, `category`, or `product` such as `AUTO-PT`, `AUTOMATIONS`, `ASSETIQ`, or `UNIRISK`).
- `getCategories()`: Returns available integration categories (e.g., `cloud-infra`, `code-repo`, `AI`, `certificate-transparency`, `network-intelligence`, `dns-network`, `communication`, `identity-saas`, `data-import`).
- `getIntegrationDefinition(id)`: Looks up a single integration definition by ID.

---

[⬅️ Previous: 1. Overview & Architecture](./1-overview-and-architecture.md) | [Next: 3. Setup, Usage & API Reference ➡️](./3-usage-and-api.md)
