import { LRUCache } from 'lru-cache';

export interface CacheMetrics {
  hits: number;
  misses: number; // calls to upstream
}

export interface Cache<V> {
  get: (key: string) => Promise<V | undefined>;
  clear: () => void;
  metrics: () => CacheMetrics;
}

// Cache-aside in process: look in the cache, on a miss call load() and store the result.
export const createCache = <V extends object>(
  load: (key: string) => Promise<V | undefined>,
  options: { ttl: number; max: number }
): Cache<V> => {
  let requests = 0;
  let misses = 0;
  const cache = new LRUCache<string, V>({
    ...options,
    fetchMethod: async (key) => {
      misses++;
      return await load(key);
    },
  });
  return {
    get: async (key) => {
      requests++;
      return await cache.fetch(key);
    },
    clear: () => {
      cache.clear();
    },
    metrics: () => ({ hits: requests - misses, misses }),
  };
};
