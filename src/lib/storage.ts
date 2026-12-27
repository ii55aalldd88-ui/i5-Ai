export const DB_NAME = 'rafeeq_db_v1';
export const DB_VERSION = 2;
export const KV_STORE = 'kv';
export const BLOB_STORE = 'media_blobs';

export const STORAGE_KEYS = {
  theme: 'rafeeq_theme',
  aiPrefs: 'rafeeq_ai_prefs_v1',
  chapters: 'rafeeq_chapters_v2',
  activeChapter: 'rafeeq_active_chapter_v2',
  tajmiat: 'rafeeq_tajmiat_v1',
  tajmiatSyncedQids: 'rafeeq_tajmiat_synced_qids_v1',
  telegramLibrary: 'rafeeq_telegram_library_v1',
  mistakes: 'rafeeq_mistakes_v1',
  pendingReview: 'rafeeq_pending_review_v1',
  globalAsk: 'rafeeq_global_ask_v1',
  freeState: 'rafeeq_free_v1',
} as const;

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(KV_STORE)) {
          db.createObjectStore(KV_STORE);
        }
        if (!db.objectStoreNames.contains(BLOB_STORE)) {
          db.createObjectStore(BLOB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function mirrorToLocalStorage(key: string, serialized: string): void {
  try {
    // Keep localStorage nimble: skip oversized blobs > 30KB if full or truncate large payloads
    if (serialized.length > 30_000) {
      try {
        localStorage.setItem(key, serialized);
      } catch {
        // Quota reached — keep full data in IndexedDB, remove stale mirror entry
        try {
          localStorage.removeItem(key);
        } catch {
          // ignore
        }
      }
      return;
    }
    localStorage.setItem(key, serialized);
  } catch {
    // Quota reached — IndexedDB holds the full copy
  }
}

export async function kvGet<T>(key: string, fallback: T): Promise<T> {
  const db = await openDb();
  if (db) {
    try {
      const idbVal = await new Promise<unknown>((resolve, reject) => {
        const tx = db.transaction(KV_STORE, 'readonly');
        const store = tx.objectStore(KV_STORE);
        const req = store.get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      if (idbVal !== undefined) {
        return idbVal as T;
      }
    } catch {
      // fall through to localStorage
    }
  }
  try {
    const raw = localStorage.getItem(key);
    if (raw !== null) {
      return JSON.parse(raw) as T;
    }
  } catch {
    // ignore parse error
  }
  return fallback;
}

export async function kvSet<T>(key: string, value: T): Promise<void> {
  let serialized = '';
  try {
    serialized = JSON.stringify(value);
  } catch {
    return;
  }

  mirrorToLocalStorage(key, serialized);

  const db = await openDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(KV_STORE, 'readwrite');
      tx.objectStore(KV_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore IDB write error
  }
}

export function kvGetSync<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    if (key === STORAGE_KEYS.theme || key === STORAGE_KEYS.activeChapter) {
      if (raw.startsWith('"')) return JSON.parse(raw) as T;
      return raw as unknown as T;
    }
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function saveMediaBlob(id: string, blob: Blob, meta?: { name: string; type: string; size: number }): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(BLOB_STORE, 'readwrite');
      tx.objectStore(BLOB_STORE).put(
        { id, blob, name: meta?.name || id, type: meta?.type || blob.type, size: meta?.size || blob.size, savedAt: Date.now() },
        id
      );
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore blob save failures
  }
}

export async function deleteMediaBlob(id: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(BLOB_STORE, 'readwrite');
      tx.objectStore(BLOB_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}
