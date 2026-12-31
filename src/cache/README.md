# Cache Module (`@snapsechq/core/cache`)

Unified caching, pub/sub, hash, and list-based queue client for Snapsec backend microservices. Supports both **Redis** (via `ioredis`) and an **In-Memory** driver behind a single `BaseCache` contract.

## Exports

Import from the subpath export (recommended) or the package root:

```javascript
// ESM
import cache, {
    createCache,
    Cache,
    redisService,
    BaseCache,
    RedisCache,
    MemoryCache,
    buildRedisUrl,
    serialize,
    deserialize,
} from "@snapsechq/core/cache";

// CommonJS
const {
    cache,
    createCache,
    Cache,
    redisService,
    BaseCache,
    RedisCache,
    MemoryCache,
    buildRedisUrl,
    serialize,
    deserialize,
} = require("@snapsechq/core/cache");
```

| Export | Description |
| --- | --- |
| `cache` (default) | Lazy `Proxy` wrapping the singleton instance from `Cache.getInstance()`. Connects automatically on first property access. |
| `redisService` | Alias of `cache` for backwards compatibility with existing services. |
| `createCache(config)` | Factory returning a `RedisCache` or `MemoryCache` instance based on `config.storage` or `CACHE_STORAGE`. |
| `Cache` | Static singleton manager (`create`, `getInstance`, `setInstance`, `resetInstance`). |
| `BaseCache` | Abstract base class defining the standardized async cache contract. |
| `RedisCache` | Redis driver backed by separate command and subscriber `ioredis` clients. |
| `MemoryCache` | In-memory `Map`-based driver implementing the full `BaseCache` interface. |
| `buildRedisUrl(config)` | Builds a `redis://` or `rediss://` URL from config options or environment variables. |
| `serialize(value)` | Serializes values for storage (objects/arrays via `JSON.stringify`, primitives via `String`). |
| `deserialize(value)` | Safely parses JSON strings back into JS values, returning raw strings on parse failure and `null` for `null`/`undefined`. |

---

## Quick Start

### Using the Default Singleton (`cache`)

```javascript
import cache from "@snapsechq/core/cache";

await cache.set("user:123", { id: 123, role: "admin" }, 300);
const user = await cache.get("user:123"); // { id: 123, role: "admin" }
await cache.del("user:123");
```

### Creating a Dedicated Instance (`createCache`)

```javascript
import { createCache } from "@snapsechq/core/cache";

const myCache = createCache({
    storage: "redis", // "redis" (default) | "memory"
    host: "127.0.0.1",
    port: 6379,
    db: 1,
});
```

### Managing the Global Singleton (`Cache`)

```javascript
import { Cache } from "@snapsechq/core/cache";

// Initialize once at startup with explicit config
Cache.getInstance({ storage: "redis", url: "redis://localhost:6379/0" });

// Swap the global instance (useful in tests or custom wiring)
Cache.setInstance(Cache.create({ storage: "memory" }));

// Close and clear the global instance on shutdown / test teardown
await Cache.resetInstance();
```

---

## Configuration & Environment Variables

### Factory Options (`createCache(config)`)

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `storage` | `"redis" \| "memory"` | `process.env.CACHE_STORAGE \|\| "redis"` | Selects `RedisCache` or `MemoryCache`. Case-insensitive. |
| `url` | `string` | — | Direct Redis connection URL override (e.g., `redis://:pass@host:6379/0`). |
| `protocol` | `string` | `process.env.REDIS_PROTOCOL \|\| "redis"` | URL protocol (`"redis"` or `"rediss"`). |
| `host` | `string` | `REDIS_HOST` / bare `REDIS_URL` / `"localhost"` | Redis server host. |
| `port` | `string \| number` | `process.env.REDIS_PORT \|\| 6379` | Redis server port. |
| `username` | `string` | `REDIS_USERNAME` / `REDIS_USER` / `""` | Redis ACL username. |
| `password` | `string` | `REDIS_PASSWORD` / `REDIS_PASS` / `""` | Redis password. |
| `db` | `string \| number` | `Number(process.env.REDIS_DB)` / `undefined` | Redis database index. |
| `logger` | `object` | `console` | Logger with `error` (and optional `info`, `warn`). |
| `autoConnect` | `boolean` | `true` | `RedisCache` only. Set `false` to defer calling `connect()`. |
| `lazyConnect` | `boolean` | `false` | `RedisCache` only. Passed through to `ioredis`. |
| `maxRetries` | `number \| null` | `8` | `RedisCache` only. Max connection retry attempts (`null` = retry forever). |
| `initialBackoffMs` | `number` | `1000` | `RedisCache` only. Base delay for exponential backoff (`base * 2^(times - 1) + jitter`). |
| `ioredisOptions` | `object` | `{}` | `RedisCache` only. Extra options merged into the `ioredis` constructor options. |
| `redisClient` | `Redis` | `null` | `RedisCache` only. Inject an existing command `ioredis` client. |
| `subscriberClient` | `Redis` | `null` | `RedisCache` only. Inject an existing subscriber `ioredis` client. |

### Redis URL Resolution Precedence

`buildRedisUrl(config)` resolves the URL in this order:

1. If `config` is a string, returns it as-is.
2. `config.url`
3. `process.env.REDIS_URL` when it starts with `redis://` or `rediss://`
4. Constructed from `protocol`, `username`, `password`, `host`, `port`, and `db` (falling back to the env vars listed above).

Credentials (`username` and `password`) are URL-encoded automatically.

---

## API Reference

All methods are `async` and return Promises.

### Key-Value Operations

| Method | Signature | Description |
| --- | --- | --- |
| `get` | `get(key)` | Returns deserialized value, or `null` if missing/expired. |
| `set` | `set(key, value, ttlSeconds = null)` | Stores serialized value with optional TTL in seconds. Returns `"OK"`. |
| `setnx` | `setnx(key, value, ttlSeconds = null)` | Sets key only if it does not exist, with optional TTL. Returns `1` (set) / `"OK"` (Redis `SET ... NX`) or `0` / `null` (already exists). |
| `del` | `del(...keys)` | Deletes one or more keys (accepts nested arrays). Returns count deleted. |
| `exists` | `exists(...keys)` | Counts how many of the given keys exist (accepts nested arrays). |
| `expire` | `expire(key, seconds)` | Sets a TTL on an existing key. Returns `1` if set, `0` if key does not exist. |
| `ttl` | `ttl(key)` | Returns remaining TTL in seconds, `-1` if no expiry, or `-2` if key does not exist. |
| `incr` | `incr(key)` | Increments numeric value by `1` (initializes to `0` if absent). Returns new value. |
| `incrby` | `incrby(key, count)` | Increments numeric value by `count`. Returns new value. |
| `decr` | `decr(key)` | Decrements numeric value by `1`. Returns new value. |
| `decrby` | `decrby(key, count)` | Decrements numeric value by `count`. Returns new value. |
| `mget` | `mget(...keys)` | Fetches multiple keys (accepts nested arrays). Returns array of deserialized values (`null` for misses). |
| `mset` | `mset(entries)` | Sets multiple keys from an object `{ k: v }` or array of pairs `[[k, v], ...]`. Returns `"OK"`. |

### Hash Operations

| Method | Signature | Description |
| --- | --- | --- |
| `hset` | `hset(key, fieldOrObject, value)` | Sets a single field `(key, field, value)` or multiple fields `(key, { f1: v1, f2: v2 })`. |
| `hget` | `hget(key, field)` | Returns deserialized field value, or `null` if missing. |
| `hgetall` | `hgetall(key)` | Returns object of all deserialized field/value pairs (`{}` if key is missing). |
| `hdel` | `hdel(key, ...fields)` | Deletes one or more hash fields (accepts nested arrays). Returns count deleted. |
| `hexists` | `hexists(key, field)` | Returns `1` if field exists in hash, `0` otherwise. |

### Pub/Sub Operations

| Method | Signature | Description |
| --- | --- | --- |
| `publish` | `publish(channel, message)` | Serializes and publishes `message` to `channel`. Returns subscriber count notified. |
| `subscribe` | `subscribe(channel, callback)` | Subscribes `callback(parsedMessage)` to `channel`. Returns an async `unsubscribe` function. |
| `unsubscribe` | `unsubscribe(channel, callback)` | Removes `callback` from `channel` (or all callbacks if omitted). Unsubscribes from Redis when no listeners remain. |

### Queue Operations (List-Based)

Queues use FIFO semantics (`LPUSH` to enqueue, `BRPOP` / `RPOP` to dequeue).

| Method | Signature | Description |
| --- | --- | --- |
| `enqueue` | `enqueue(queue, message)` | Pushes serialized `message` to the head of `queue`. Returns new queue length. |
| `dequeue` | `dequeue(queue, callback, timeout = 0)` | Starts a background worker loop calling `await callback(parsedMessage)` for each item. Returns a synchronous `stop()` function. |
| `dequeueOnce` | `dequeueOnce(queue, timeout = 0)` | Pops a single item, blocking up to `timeout` seconds. Returns deserialized value or `null`. |

### Utility & Lifecycle Operations

| Method | Signature | Description |
| --- | --- | --- |
| `keys` | `keys(pattern = "*")` | Lists keys matching glob pattern (`*`, `?`). |
| `flush` | `flush()` | Clears all data in the current DB / memory store. Returns `"OK"`. |
| `flushdb` | `flushdb()` | Alias of `flush()`. |
| `clear` | `clear()` | Alias of `flush()`. |
| `ping` | `ping()` | Health check. Returns `"PONG"`. |
| `disconnect` | `disconnect()` | Stops active dequeue workers and closes Redis connections (`quit`, falling back to `disconnect`). |
| `close` | `close()` | Alias of `disconnect()`. |

---

## Common Usage Patterns

### Read-Through Caching with TTL

```javascript
async function getOrgSettings(orgId) {
    const key = `org:${orgId}:settings`;
    const cached = await cache.get(key);
    if (cached !== null) return cached;

    const settings = await db.findOrgSettings(orgId);
    await cache.set(key, settings, 600); // 10 minutes
    return settings;
}
```

### Pub/Sub with Clean Unsubscribe

```javascript
const unsubscribe = await cache.subscribe("org:updated", (event) => {
    console.log("Org updated:", event);
});

await cache.publish("org:updated", { orgId: "abc-123" });

// Later, during cleanup:
await unsubscribe();
```

### Background Queue Worker

```javascript
// Producer
await cache.enqueue("jobs:email", { to: "user@example.com", template: "welcome" });

// Consumer
const stopWorker = await cache.dequeue("jobs:email", async (job) => {
    await sendEmail(job);
}, 5);

// On graceful shutdown:
stopWorker();
await cache.disconnect();
```

### Unit Testing with `MemoryCache`

```javascript
import { Cache, MemoryCache, cache } from "@snapsechq/core/cache";

beforeEach(() => {
    Cache.setInstance(new MemoryCache());
});

afterEach(async () => {
    await Cache.resetInstance();
});

test("stores and retrieves objects", async () => {
    await cache.set("item", { ok: true }, 60);
    expect(await cache.get("item")).toEqual({ ok: true });
});
```

---

## Notes & Gotchas

- **Automatic JSON deserialization**: `deserialize()` calls `JSON.parse()` on any string value, so strings like `"123"` or `"true"` are returned as `123` and `true`.
- **Separate Redis connections**: `RedisCache` opens two `ioredis` connections—`client` for commands and `subscriber` for Pub/Sub—with `maxRetriesPerRequest: null`.
- **Blocking queue pops share `client`**: `RedisCache.dequeue()` and `dequeueOnce()` run `BRPOP` on `this.client`. For high-throughput workers, create a dedicated `createCache()` instance so blocking pops do not stall regular `get`/`set` commands.
- **`setnx` return values differ by driver**: `RedisCache.setnx()` returns ioredis's `SET ... NX` response (`"OK"` or `null`), whereas `MemoryCache.setnx()` returns `1` or `0`.
- **Lazy expiration in `MemoryCache`**: Expired keys are evicted on access (`get`, `setnx`, `exists`, `expire`, `ttl`, `incrby`, `mget`, `keys`), not via background timers.
- **`keys(pattern)` in production**: `RedisCache.keys()` executes Redis `KEYS`, which is `O(N)` and can block large Redis instances. Use with narrow patterns or avoid on hot paths.
