/**
 * 数据库查询缓存层
 * 支持：Upstash Redis（生产）/ 内存缓存（开发/降级）
 *
 * 用法：
 *   const data = await cachedQuery('home:stats', () => getStats(), 300);
 */

import { Redis } from '@upstash/redis';
import { withDbRetry } from './transient';

interface CacheEntry<T> {
  data: T;
  expiry: number;
}

// Next dev 会把 server action 与页面拆成不同的模块实例，模块级 Map 之间互不可见：
// action 里 invalidateCache 清不到页面那份缓存，保存后页面仍读到旧数据（封面最长
// 拖 120s 才更新）。挂到 globalThis 上，同一进程内所有模块实例共享同一份缓存。
const cacheGlobal = globalThis as typeof globalThis & {
  __bugooDbCache?: { mem: Map<string, CacheEntry<unknown>>; registry: Set<string> };
};
const cacheStore = (cacheGlobal.__bugooDbCache ??= { mem: new Map(), registry: new Set() });

const memCache = cacheStore.mem;
const keyRegistry = cacheStore.registry; // 追踪所有设置的缓存 key
const CACHE_TTL = 30_000;

// ── Upstash Redis（生产） ──────────────────────
// 在 Vercel 中设置环境变量：
//   UPSTASH_REDIS_REST_URL=https://xxx.upstash.io
//   UPSTASH_REDIS_REST_TOKEN=xxx
let redis: Redis | null = null;

function getRedis(): Redis | null {
  if (redis) return redis;
  if (
    process.env.UPSTASH_REDIS_REST_URL &&
    process.env.UPSTASH_REDIS_REST_TOKEN
  ) {
    redis = new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL,
      token: process.env.UPSTASH_REDIS_REST_TOKEN,
    });
    return redis;
  }
  return null;
}

// ── 内存缓存（开发/降级） ──────────────────────

function memGet<T>(key: string): T | null {
  const entry = memCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiry) {
    memCache.delete(key);
    return null;
  }
  return entry.data as T;
}

function memSet<T>(key: string, data: T, ttl: number): void {
  memCache.set(key, { data, expiry: Date.now() + ttl });
}

// ── 统一接口 ────────────────────────────────────

export async function cachedQuery<T>(
  key: string,
  queryFn: () => Promise<T>,
  ttlSeconds = 60,
): Promise<T> {
  const r = getRedis();
  const ttlMs = ttlSeconds * 1000;

  // 1. 尝试从缓存读取
  if (r) {
    try {
      const cached = await r.get<string>(key);
      if (cached) {
        return JSON.parse(cached) as T;
      }
    } catch {
      // Redis 失败，降级到内存
    }
  } else {
    const cached = memGet<T>(key);
    if (cached !== null) return cached;
  }

  // 2. 缓存未命中，执行查询
  //    Supabase Pooler 偶发断连（P1001/P1017/transaction not found）时重试一次，
  //    否则这一下抖动会让整页 RSC 渲染直接抛错，变成前台白屏错误页。
  const data = await withDbRetry(queryFn);

  // 3. 写入缓存
  if (r) {
    try {
      await r.set(key, JSON.stringify(data), { ex: ttlSeconds });
      keyRegistry.add(key);
    } catch { /* ignore */ }
  } else {
    memSet(key, data, ttlMs);
    keyRegistry.add(key);
  }

  return data;
}

/** 使某个前缀的所有缓存失效 */
export async function invalidateCache(prefix: string): Promise<void> {
  const r = getRedis();
  const matchingKeys = new Set(
    Array.from(keyRegistry).filter(k => k.startsWith(prefix)),
  );
  
  if (r) {
    try {
      // Most callers invalidate an exact detail key. Delete it first so a
      // temporary SCAN failure cannot leave the known stale value behind.
      await r.del(prefix);

      // Vercel 函数实例不共享 keyRegistry。必须从 Redis 自身扫描，
      // 否则写入发生在 A 实例、失效发生在 B 实例时会持续返回旧数据。
      let cursor = "0";
      do {
        const [nextCursor, keys] = await r.scan(cursor, {
          match: `${prefix}*`,
          count: 100,
        });
        keys.forEach((key) => matchingKeys.add(key));
        cursor = nextCursor;
      } while (cursor !== "0");

      matchingKeys.delete(prefix);
      if (matchingKeys.size > 0) {
        await r.del(...Array.from(matchingKeys));
      }
    } catch { /* ignore */ }
  }
  
  // 清理内存缓存和注册表
  for (const key of memCache.keys()) {
    if (key.startsWith(prefix)) memCache.delete(key);
  }
  for (const key of matchingKeys) {
    keyRegistry.delete(key);
  }
}
