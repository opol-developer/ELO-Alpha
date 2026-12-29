export interface Rec { id: string; name: string; bytes: Uint8Array; etag?: string }
const db = new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('elo', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('v', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const t = (await db).transaction('v', mode), r = f(t.objectStore('v'));
  return new Promise((ok, no) => { t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); });
}
export const all = () => tx<Rec[]>('readonly', s => s.getAll());
export const put = (r: Rec) => tx('readwrite', s => s.put(r));
export const del = (id: string) => tx('readwrite', s => s.delete(id));
