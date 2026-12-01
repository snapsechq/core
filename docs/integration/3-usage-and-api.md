# 3. Setup, Usage & API Reference

## Installation & Imports

```bash
npm install @snapsechq/core
```

```javascript
// ESM
import Integration, {
    Provider,
    supportedIntegrations,
    getSupportedIntegrations,
    getCategories,
    getIntegrationDefinition,
    decrypt,
    decryptConfig
} from "@snapsechq/core/integration";
```

---

## Initialization

Initialize a single shared `Integration` instance during service startup:

```javascript
const integration = new Integration({
    MONGODB_URI: process.env.MONGODB_URI,
    ENCRYPTION_KEY: process.env.ENCRYPTION_KEY,
    dbName: "integrations" // optional
});

await integration.init();
```

---

## Executing Provider Methods

### Instance-Based (Stored Integration)
Pass `instanceId` so `ConfigResolver` loads and decrypts credentials from MongoDB:

```javascript
const github = integration.getProvider("github");
const repos = await github.getRepos({ instanceId: "665f1a2b..." });
```

### Direct-Based (Validation / Unsaved Config)
Pass `config` directly to bypass MongoDB lookup (for example, when verifying credentials before saving in `integration-service`):

```javascript
const github = integration.getProvider("github");
const isValid = await github.verifyConfig({ config: { token: "ghp_..." } });
```

### Graceful Shutdown

```javascript
await integration.close();
```

---

[⬅️ Previous: 2. Providers, Definitions & ConfigResolver](./2-providers-and-definitions.md) | [Back to Start: 0. Table of Contents ➡️](./0-table-of-contents.md)
