# 1. Overview & Architecture

`@snapsechq/core/integration` provides a shared, decoupled runtime for interacting with third-party providers across all Snapsec backend microservices (Cloud, VCS, and AI providers).

## Core Flow

```text
Microservice (Controller / Worker / Service)
  │
  │  integration.getProvider("github")
  ▼
ConfigResolver (Proxy)
  ├── options.instanceId ──► Integration (MongoDB `integrations` lookup + AES decrypt)
  │                             │
  └── options.config ───────────┴──► Target Provider (e.g. GithubProvider)
                                        │
                                        ▼
                                     Provider Parser (normalized output)
```

---

## `integration-service` vs `@snapsechq/core/integration`

| Responsibility | `backend/integration-service` (Microservice) | `@snapsechq/core/integration` (Core SDK) |
|---|---|---|
| **Role** | HTTP API & lifecycle management | Shared execution runtime & provider catalog |
| **Database** | Owns `Integrations` & `IntegrationLogs` Mongoose models; encrypts credentials on write | Connects read-only to `integrations` collection and decrypts credentials on demand |
| **HTTP / Events** | Exposes REST endpoints (install, update, delete, refresh, logs, capabilities) & publishes RabbitMQ events | No Express routes or HTTP controllers |
| **Definitions** | Serves filtered catalogs to the UI | Source of truth for `supported-integrations.json`, categories, and provider schemas |
| **Provider Execution** | Calls `@snapsechq/core/integration` to verify configs and run capability queries | Implements all provider SDK/REST logic (`aws`, `github`, `openai`, etc.) |

### Concrete Examples

1. **Installing a GitHub Integration (`integration-service`)**:
   - A user submits a GitHub token in the UI.
   - `integration-service` validates the credentials using `@snapsechq/core/integration` (`ConfigResolver` with direct `config`), encrypts the config, stores the document in the `integrations` MongoDB collection, and writes an audit entry to `IntegrationLogs`.
2. **Fetching Repositories from Another Microservice (`@snapsechq/core/integration`)**:
   - `auto-pentest` or `vm` does not call `integration-service` over HTTP to talk to GitHub. Instead, it calls `integration.getProvider("github").getRepos({ instanceId })`.
   - `ConfigResolver` intercepts the call, loads and decrypts the `integrations` document by `instanceId`, passes the decrypted credentials to `GithubProvider`, and returns normalized repository data.
3. **Checking AI Connection Health (`@snapsechq/core/integration`)**:
   - `asm` or `integration-service` calls `Integration.isAiConnected({ orgId })` to check whether the organization has an active AI provider configured.

---

[⬅️ Previous: Table of Contents](./0-table-of-contents.md) | [Next: 2. Providers, Definitions & ConfigResolver ➡️](./2-providers-and-definitions.md)
