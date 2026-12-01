# Integration Module (`@snapsechq/core/integration`)

This section documents the architecture, provider abstractions, definitions, and microservice usage for **`@snapsechq/core/integration`**.

It explains the separation of responsibilities between **`@snapsechq/core/integration`** (shared runtime SDK) and **`integration-service`** (management microservice), how `ConfigResolver` resolves encrypted credentials, and how microservices consume providers.

---

## Documentation Topics

1. **[1. Overview & Architecture](./1-overview-and-architecture.md)**: Purpose of `@snapsechq/core/integration`, request/execution flow, and how it differs from `integration-service` (with examples).
2. **[2. Providers, Definitions & ConfigResolver](./2-providers-and-definitions.md)**: Supported provider catalog (`definitions/`), provider classes (`providers/`), and the `ConfigResolver` proxy.
3. **[3. Setup, Usage & API Reference](./3-usage-and-api.md)**: Installation, `Integration` initialization, `instanceId` vs direct `config` execution, and decryption helpers.

---

[Next: 1. Overview & Architecture ➡️](./1-overview-and-architecture.md)
