/** Keeps the best moments in this browser. Without storage, as in private browsing, they last until the page closes. */
import type { Clip } from './moments.ts';

const NAME = 'levelflight-replays', STORE = 'clips', VERSION = 1;
/** Clips kept. Each takes a few hundred kilobytes. */
const ROOM = 16;

const settled = <T>(r: IDBRequest<T>): Promise<T> => new Promise((yes, no) => { r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
export class Shelf {
  private db: Promise<IDBDatabase | null> | null = null; private queue: Promise<unknown> = Promise.resolve();
  private open(): Promise<IDBDatabase | null> {
    return (this.db ??= new Promise((done) => {
      try { const r = indexedDB.open(NAME, VERSION); r.onupgradeneeded = () => { r.result.createObjectStore(STORE, { keyPath: 'id' }); }; r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); this.db = null; }; done(r.result); }; r.onerror = r.onblocked = () => done(null); } catch { done(null); }
    }));
  }
  /** One after the other, so that clips made in quick succession do not push out the wrong one. */
  private then<T>(work: (s: (mode: IDBTransactionMode) => IDBObjectStore) => Promise<T>, otherwise: T): Promise<T> {
    const p = this.queue.then(async () => { const db = await this.open(); if (!db) return otherwise; return work((mode) => db.transaction(STORE, mode).objectStore(STORE)); }).catch(() => otherwise); this.queue = p; return p;
  }
  all(): Promise<Clip[]> { return this.then(async (s) => (await settled(s('readonly').getAll())) as Clip[], []); }
  /** The least special ones make room, and among equals the oldest. */
  add(c: Clip): Promise<void> {
    return this.then(async (s) => { await settled(s('readwrite').put(c)); const all = (await settled(s('readonly').getAll())) as Clip[], extra = all.sort((a, b) => a.worth - b.worth || a.id - b.id).slice(0, Math.max(0, all.length - ROOM)); if (extra.length) { const w = s('readwrite'); await Promise.all(extra.map((o) => settled(w.delete(o.id)))); } }, undefined);
  }
  remove(id: number): Promise<void> { return this.then(async (s) => { await settled(s('readwrite').delete(id)); }, undefined); }
}
