const MEMORY_CACHE = new Map<string, { data: any; ts: number }>();
const PREFIX = 'task_ai7_cache_';

export function readCache<T>(key: string, maxAgeMs = 300_000): T | null {
  const mem = MEMORY_CACHE.get(key);
  if (mem && Date.now() - mem.ts < maxAgeMs) {
    return mem.data as T;
  }
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Date.now() - parsed.ts < maxAgeMs) {
      MEMORY_CACHE.set(key, parsed);
      return parsed.data as T;
    }
  } catch {
    // ignore
  }
  return null;
}

export function writeCache<T>(key: string, data: T): void {
  const entry = { data, ts: Date.now() };
  MEMORY_CACHE.set(key, entry);
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(PREFIX + key, JSON.stringify(entry));
  } catch {
    // ignore quota errors
  }
}

export function clearAllCache(): void {
  MEMORY_CACHE.clear();
  if (typeof window === 'undefined') return;
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(PREFIX)) sessionStorage.removeItem(k);
    }
  } catch {
    // ignore
  }
}
