import {
  DB_SCHEMA_VERSION,
  type AppDatabaseSnapshot,
  type StorageAdapter,
  type StoreName,
  type StoreRecordMap,
} from './types.ts';

const DEFAULT_DB_NAME = 'workout-rpe-tracker-db';
const META_STORE = 'meta';

interface MetaRecord {
  key: string;
  value: unknown;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

/**
 * Adaptador real de IndexedDB para persistencia local offline en navegador / PWA.
 * Incluye índices por `profileId` en rutinas y sesiones para aislar cada perfil.
 */
export class IndexedDbStorageAdapter implements StorageAdapter {
  private readonly dbName: string;
  private dbPromise: Promise<IDBDatabase> | null = null;

  constructor(dbName = DEFAULT_DB_NAME) {
    this.dbName = dbName;
  }

  private openDb(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;

    this.dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB no está disponible en este entorno.'));
        return;
      }

      const request = indexedDB.open(this.dbName, DB_SCHEMA_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;

        if (!db.objectStoreNames.contains(META_STORE)) {
          db.createObjectStore(META_STORE, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('profiles')) {
          db.createObjectStore('profiles', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('exercises')) {
          const exStore = db.createObjectStore('exercises', { keyPath: 'id' });
          exStore.createIndex('muscleGroup', 'muscleGroup', { unique: false });
        }
        if (!db.objectStoreNames.contains('routines')) {
          const routineStore = db.createObjectStore('routines', { keyPath: 'id' });
          routineStore.createIndex('profileId', 'profileId', { unique: false });
        }
        if (!db.objectStoreNames.contains('sessions')) {
          const sessionStore = db.createObjectStore('sessions', { keyPath: 'id' });
          sessionStore.createIndex('profileId', 'profileId', { unique: false });
          sessionStore.createIndex('startedAt', 'startedAt', { unique: false });
        }
        if (!db.objectStoreNames.contains('watchWorkouts')) {
          const watchStore = db.createObjectStore('watchWorkouts', { keyPath: 'id' });
          watchStore.createIndex('profileId', 'profileId', { unique: false });
          watchStore.createIndex('startedAt', 'startedAt', { unique: false });
        }
        if (!db.objectStoreNames.contains('dailyHealth')) {
          const healthStore = db.createObjectStore('dailyHealth', { keyPath: 'id' });
          healthStore.createIndex('profileId', 'profileId', { unique: false });
          healthStore.createIndex('date', 'date', { unique: false });
        }
        if (!db.objectStoreNames.contains('dietPlans')) {
          const dietStore = db.createObjectStore('dietPlans', { keyPath: 'id' });
          dietStore.createIndex('profileId', 'profileId', { unique: false });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        this.dbPromise = null;
        reject(request.error ?? new Error('No se pudo abrir IndexedDB'));
      };
      request.onblocked = () => {
        this.dbPromise = null;
        reject(new Error('IndexedDB bloqueada por otra pestaña'));
      };
    });

    return this.dbPromise;
  }

  async getAll<K extends StoreName>(store: K): Promise<StoreRecordMap[K][]> {
    const db = await this.openDb();
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).getAll();
    const rows = (await requestToPromise(req)) as StoreRecordMap[K][];
    await transactionDone(tx);
    return rows;
  }

  async getById<K extends StoreName>(
    store: K,
    id: string,
  ): Promise<StoreRecordMap[K] | undefined> {
    const db = await this.openDb();
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).get(id);
    const row = (await requestToPromise(req)) as StoreRecordMap[K] | undefined;
    await transactionDone(tx);
    return row;
  }

  async put<K extends StoreName>(store: K, record: StoreRecordMap[K]): Promise<void> {
    const db = await this.openDb();
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(record);
    await transactionDone(tx);
  }

  async putMany<K extends StoreName>(store: K, records: StoreRecordMap[K][]): Promise<void> {
    if (records.length === 0) return;
    const db = await this.openDb();
    const tx = db.transaction(store, 'readwrite');
    const os = tx.objectStore(store);
    for (const record of records) {
      os.put(record);
    }
    await transactionDone(tx);
  }

  async delete(store: StoreName, id: string): Promise<void> {
    const db = await this.openDb();
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(id);
    await transactionDone(tx);
  }

  async clear(store: StoreName): Promise<void> {
    const db = await this.openDb();
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).clear();
    await transactionDone(tx);
  }

  async getMeta<T = unknown>(key: string): Promise<T | undefined> {
    const db = await this.openDb();
    const tx = db.transaction(META_STORE, 'readonly');
    const req = tx.objectStore(META_STORE).get(key);
    const record = (await requestToPromise(req)) as MetaRecord | undefined;
    await transactionDone(tx);
    return record ? (record.value as T) : undefined;
  }

  async setMeta<T = unknown>(key: string, value: T): Promise<void> {
    const db = await this.openDb();
    const tx = db.transaction(META_STORE, 'readwrite');
    tx.objectStore(META_STORE).put({ key, value } satisfies MetaRecord);
    await transactionDone(tx);
  }

  async replaceAll(snapshot: AppDatabaseSnapshot): Promise<void> {
    const db = await this.openDb();
    const tx = db.transaction(
      [
        'profiles',
        'exercises',
        'routines',
        'sessions',
        'watchWorkouts',
        'dailyHealth',
        'dietPlans',
        META_STORE,
      ],
      'readwrite',
    );

    const profilesStore = tx.objectStore('profiles');
    const exercisesStore = tx.objectStore('exercises');
    const routinesStore = tx.objectStore('routines');
    const sessionsStore = tx.objectStore('sessions');
    const watchStore = tx.objectStore('watchWorkouts');
    const healthStore = tx.objectStore('dailyHealth');
    const dietStore = tx.objectStore('dietPlans');
    const metaStore = tx.objectStore(META_STORE);

    profilesStore.clear();
    exercisesStore.clear();
    routinesStore.clear();
    sessionsStore.clear();
    watchStore.clear();
    healthStore.clear();
    dietStore.clear();

    for (const p of snapshot.profiles) profilesStore.put(p);
    for (const e of snapshot.exercises) exercisesStore.put(e);
    for (const r of snapshot.routines) routinesStore.put(r);
    for (const s of snapshot.sessions) sessionsStore.put(s);
    for (const w of snapshot.watchWorkouts ?? []) watchStore.put(w);
    for (const h of snapshot.dailyHealth ?? []) healthStore.put(h);
    for (const d of snapshot.dietPlans ?? []) dietStore.put(d);

    metaStore.put({ key: 'schemaVersion', value: snapshot.schemaVersion });
    metaStore.put({ key: 'activeProfileId', value: snapshot.activeProfileId });

    await transactionDone(tx);
  }
}

interface LocalFallbackBlob {
  stores: Record<StoreName, Record<string, unknown>>;
  meta: Record<string, unknown>;
}

function emptyFallbackBlob(): LocalFallbackBlob {
  return {
    stores: {
      profiles: {},
      exercises: {},
      routines: {},
      sessions: {},
      watchWorkouts: {},
      dailyHealth: {},
      dietPlans: {},
    },
    meta: {},
  };
}

/**
 * Fallback en localStorage + memoria para navegadores donde IndexedDB falle
 * (modo privado de Safari, WebViews integrados o bloqueos de versión).
 */
export class LocalStorageFallbackAdapter implements StorageAdapter {
  private readonly storageKey: string;
  private cache: LocalFallbackBlob;

  constructor(storageKey = `${DEFAULT_DB_NAME}:fallback`) {
    this.storageKey = storageKey;
    this.cache = this.load();
  }

  private load(): LocalFallbackBlob {
    try {
      if (typeof globalThis.localStorage !== 'undefined') {
        const raw = globalThis.localStorage.getItem(this.storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<LocalFallbackBlob>;
          const base = emptyFallbackBlob();
          return {
            stores: { ...base.stores, ...(parsed.stores ?? {}) },
            meta: { ...(parsed.meta ?? {}) },
          };
        }
      }
    } catch {
      // Si localStorage está bloqueado, opera en memoria sin romper la app.
    }
    return emptyFallbackBlob();
  }

  private persist(): void {
    try {
      if (typeof globalThis.localStorage !== 'undefined') {
        globalThis.localStorage.setItem(this.storageKey, JSON.stringify(this.cache));
      }
    } catch {
      // Ignora errores de cuota y conserva el estado en memoria.
    }
  }

  async getAll<K extends StoreName>(store: K): Promise<StoreRecordMap[K][]> {
    return Object.values(this.cache.stores[store]).map((item) =>
      structuredClone(item),
    ) as StoreRecordMap[K][];
  }

  async getById<K extends StoreName>(
    store: K,
    id: string,
  ): Promise<StoreRecordMap[K] | undefined> {
    const found = this.cache.stores[store][id];
    return found === undefined ? undefined : (structuredClone(found) as StoreRecordMap[K]);
  }

  async put<K extends StoreName>(store: K, record: StoreRecordMap[K]): Promise<void> {
    const bucket: Record<string, unknown> = this.cache.stores[store];
    bucket[record.id] = structuredClone(record);
    this.persist();
  }

  async putMany<K extends StoreName>(store: K, records: StoreRecordMap[K][]): Promise<void> {
    const bucket: Record<string, unknown> = this.cache.stores[store];
    for (const record of records) {
      bucket[record.id] = structuredClone(record);
    }
    this.persist();
  }

  async delete(store: StoreName, id: string): Promise<void> {
    delete this.cache.stores[store][id];
    this.persist();
  }

  async clear(store: StoreName): Promise<void> {
    this.cache.stores[store] = {};
    this.persist();
  }

  async getMeta<T = unknown>(key: string): Promise<T | undefined> {
    const val = this.cache.meta[key];
    return val === undefined ? undefined : (structuredClone(val) as T);
  }

  async setMeta<T = unknown>(key: string, value: T): Promise<void> {
    this.cache.meta[key] = structuredClone(value);
    this.persist();
  }

  async replaceAll(snapshot: AppDatabaseSnapshot): Promise<void> {
    const next = emptyFallbackBlob();
    for (const p of snapshot.profiles) next.stores.profiles[p.id] = structuredClone(p);
    for (const e of snapshot.exercises) next.stores.exercises[e.id] = structuredClone(e);
    for (const r of snapshot.routines) next.stores.routines[r.id] = structuredClone(r);
    for (const s of snapshot.sessions) next.stores.sessions[s.id] = structuredClone(s);
    for (const w of snapshot.watchWorkouts ?? [])
      next.stores.watchWorkouts[w.id] = structuredClone(w);
    for (const h of snapshot.dailyHealth ?? [])
      next.stores.dailyHealth[h.id] = structuredClone(h);
    for (const d of snapshot.dietPlans ?? []) next.stores.dietPlans[d.id] = structuredClone(d);
    next.meta.schemaVersion = snapshot.schemaVersion;
    next.meta.activeProfileId = snapshot.activeProfileId;
    this.cache = next;
    this.persist();
  }
}

/**
 * Adaptador resiliente: usa IndexedDB por defecto y conmuta automáticamente
 * a LocalStorageFallbackAdapter si IndexedDB falla en el dispositivo.
 */
export class ResilientBrowserStorageAdapter implements StorageAdapter {
  private readonly primary: IndexedDbStorageAdapter;
  private readonly fallback: LocalStorageFallbackAdapter;
  private useFallback = false;

  constructor(dbName = DEFAULT_DB_NAME) {
    this.primary = new IndexedDbStorageAdapter(dbName);
    this.fallback = new LocalStorageFallbackAdapter(`${dbName}:fallback`);
  }

  private async run<T>(op: (adapter: StorageAdapter) => Promise<T>): Promise<T> {
    if (this.useFallback) return op(this.fallback);
    try {
      return await op(this.primary);
    } catch {
      this.useFallback = true;
      return op(this.fallback);
    }
  }

  getAll<K extends StoreName>(store: K): Promise<StoreRecordMap[K][]> {
    return this.run((a) => a.getAll(store));
  }
  getById<K extends StoreName>(store: K, id: string): Promise<StoreRecordMap[K] | undefined> {
    return this.run((a) => a.getById(store, id));
  }
  put<K extends StoreName>(store: K, record: StoreRecordMap[K]): Promise<void> {
    return this.run((a) => a.put(store, record));
  }
  putMany<K extends StoreName>(store: K, records: StoreRecordMap[K][]): Promise<void> {
    return this.run((a) => a.putMany(store, records));
  }
  delete(store: StoreName, id: string): Promise<void> {
    return this.run((a) => a.delete(store, id));
  }
  clear(store: StoreName): Promise<void> {
    return this.run((a) => a.clear(store));
  }
  getMeta<T = unknown>(key: string): Promise<T | undefined> {
    return this.run((a) => a.getMeta<T>(key));
  }
  setMeta<T = unknown>(key: string, value: T): Promise<void> {
    return this.run((a) => a.setMeta(key, value));
  }
  replaceAll(snapshot: AppDatabaseSnapshot): Promise<void> {
    return this.run((a) => a.replaceAll(snapshot));
  }
}
