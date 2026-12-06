const DB_NAME = 'co-surfer';
const DB_VERSION = 1;

export const STORES = { attachments: 'attachments', chunks: 'chunks' } as const;

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore(STORES.attachments, { keyPath: 'id' });
      const chunks = db.createObjectStore(STORES.chunks, { keyPath: ['attachmentId', 'index'] });
      chunks.createIndex('byAttachment', 'attachmentId');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function db(): Promise<IDBDatabase> {
  dbPromise ??= open();
  return dbPromise;
}

// Test hook: lets each test start from a fresh database.
export function resetDbHandle(): void {
  dbPromise = null;
}

function wrap<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function run<T>(
  stores: string[],
  mode: IDBTransactionMode,
  fn: (tx: IDBTransaction) => Promise<T> | T,
): Promise<T> {
  const d = await db();
  const tx = d.transaction(stores, mode);
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  const result = await fn(tx);
  await done;
  return result;
}

export { wrap };
