import type {
  AppDatabaseSnapshot,
  StorageAdapter,
  StoreName,
  StoreRecordMap,
} from './types.ts';

function clone<T>(value: T): T {
  return structuredClone(value);
}

/**
 * Adaptador en memoria que implementa exactamente el mismo contrato asíncrono que IndexedDB.
 * Se usa en pruebas unitarias (Node 22) y como respaldo seguro si IndexedDB no está disponible.
 */
export class MemoryStorageAdapter implements StorageAdapter {
  private readonly stores: {
    [K in StoreName]: Map<string, StoreRecordMap[K]>;
  } = {
    profiles: new Map(),
    exercises: new Map(),
    routines: new Map(),
    sessions: new Map(),
    watchWorkouts: new Map(),
    dailyHealth: new Map(),
    dietPlans: new Map(),
  };

  private readonly meta = new Map<string, unknown>();

  async getAll<K extends StoreName>(store: K): Promise<StoreRecordMap[K][]> {
    return Array.from(this.stores[store].values()).map((item) => clone(item));
  }

  async getById<K extends StoreName>(
    store: K,
    id: string,
  ): Promise<StoreRecordMap[K] | undefined> {
    const found = this.stores[store].get(id);
    return found ? clone(found) : undefined;
  }

  async put<K extends StoreName>(store: K, record: StoreRecordMap[K]): Promise<void> {
    this.stores[store].set(record.id, clone(record));
  }

  async putMany<K extends StoreName>(store: K, records: StoreRecordMap[K][]): Promise<void> {
    for (const record of records) {
      this.stores[store].set(record.id, clone(record));
    }
  }

  async delete(store: StoreName, id: string): Promise<void> {
    this.stores[store].delete(id);
  }

  async clear(store: StoreName): Promise<void> {
    this.stores[store].clear();
  }

  async getMeta<T = unknown>(key: string): Promise<T | undefined> {
    const val = this.meta.get(key);
    return val !== undefined ? clone(val as T) : undefined;
  }

  async setMeta<T = unknown>(key: string, value: T): Promise<void> {
    this.meta.set(key, clone(value));
  }

  async replaceAll(snapshot: AppDatabaseSnapshot): Promise<void> {
    this.stores.profiles.clear();
    this.stores.exercises.clear();
    this.stores.routines.clear();
    this.stores.sessions.clear();
    this.stores.watchWorkouts.clear();
    this.stores.dailyHealth.clear();
    this.stores.dietPlans.clear();

    for (const p of snapshot.profiles) this.stores.profiles.set(p.id, clone(p));
    for (const e of snapshot.exercises) this.stores.exercises.set(e.id, clone(e));
    for (const r of snapshot.routines) this.stores.routines.set(r.id, clone(r));
    for (const s of snapshot.sessions) this.stores.sessions.set(s.id, clone(s));
    for (const w of snapshot.watchWorkouts ?? []) this.stores.watchWorkouts.set(w.id, clone(w));
    for (const h of snapshot.dailyHealth ?? []) this.stores.dailyHealth.set(h.id, clone(h));
    for (const d of snapshot.dietPlans ?? []) this.stores.dietPlans.set(d.id, clone(d));

    this.meta.set('schemaVersion', snapshot.schemaVersion);
    this.meta.set('activeProfileId', snapshot.activeProfileId);
  }
}
