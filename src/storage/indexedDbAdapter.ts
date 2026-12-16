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
      request.onerror = () => reject(request.error ?? new Error('No se pudo abrir IndexedDB'));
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
