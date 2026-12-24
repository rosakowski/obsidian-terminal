import { getCache } from '@vercel/functions';

interface LocalEntry<T> {
  value: T;
  expiresAt: number;
  cachedAt: number;
}

const localStore = new Map<string, LocalEntry<unknown>>();
const isVercelRuntime = Boolean(process.env.VERCEL);

export interface CachedPayload<T> {
  data: T;
  cachedAt: number;
  fromCache: boolean;
}

/**
 * Two-tier cache helper:
 * - On Vercel deployments: uses Vercel Runtime Cache (`getCache()` from `@vercel/functions`),
 *   persisting across Fluid Compute instances in the region at $0 cost.
 * - Locally (`next dev`): falls back seamlessly to an in-process TTL Map.
 */
export async function getOrSetCache<T>(
  key: string,
  ttlSeconds: number,
  tags: string[],
  fetcher: () => Promise<T>,
  skipCache = false
): Promise<CachedPayload<T>> {
  if (skipCache) {
    const data = await fetcher();
    return { data, cachedAt: Date.now(), fromCache: false };
  }

  const now = Date.now();
  const namespacedKey = `obsidian:v1:${key}`;

  // 1. Fast in-process read (also serves local dev & Fluid Compute hot hits)
  const localHit = localStore.get(namespacedKey) as LocalEntry<T> | undefined;
  if (localHit && localHit.expiresAt > now) {
    return { data: localHit.value, cachedAt: localHit.cachedAt, fromCache: true };
  }

  // 2. Vercel Runtime Cache read (when deployed on Vercel)
  if (isVercelRuntime) {
    try {
      const runtimeCache = getCache({ namespace: 'obsidian-terminal' });
      const remoteHit = (await runtimeCache.get(namespacedKey)) as
        | { value: T; cachedAt: number }
        | null
        | undefined;
      if (remoteHit && remoteHit.value !== undefined) {
        localStore.set(namespacedKey, {
          value: remoteHit.value,
          cachedAt: remoteHit.cachedAt,
          expiresAt: now + ttlSeconds * 1000,
        });
        return {
          data: remoteHit.value,
          cachedAt: remoteHit.cachedAt,
          fromCache: true,
        };
      }
    } catch (err) {
      console.error('[cache] runtime cache read failed, continuing:', err);
    }
  }

  // 3. Cache miss -> fetch fresh data
  const data = await fetcher();
  const cachedAt = Date.now();

  // Keep local map bounded
  if (localStore.size > 400) {
    const firstKey = localStore.keys().next().value;
    if (firstKey) localStore.delete(firstKey);
  }
  localStore.set(namespacedKey, {
    value: data,
    cachedAt,
    expiresAt: cachedAt + ttlSeconds * 1000,
  });

  if (isVercelRuntime) {
    try {
      const runtimeCache = getCache({ namespace: 'obsidian-terminal' });
      await runtimeCache.set(
        namespacedKey,
        { value: data, cachedAt },
        { ttl: ttlSeconds, tags, name: key.slice(0, 64) }
      );
    } catch (err) {
      console.error('[cache] runtime cache write failed:', err);
    }
  }

  return { data, cachedAt, fromCache: false };
}
