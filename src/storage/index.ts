import {
  LocalStorageFallbackAdapter,
  ResilientBrowserStorageAdapter,
} from './indexedDbAdapter.ts';
import { MemoryStorageAdapter } from './memoryAdapter.ts';
import { WorkoutRepository } from './workoutRepository.ts';

export * from './backup.ts';
export * from './indexedDbAdapter.ts';
export * from './memoryAdapter.ts';
export * from './types.ts';
export * from './workoutRepository.ts';

/**
 * Crea el repositorio listo para el navegador: usa IndexedDB con fallback automático
 * a localStorage/memoria si IndexedDB falla o no está disponible.
 */
export function createBrowserWorkoutRepository(dbName?: string): WorkoutRepository {
  const adapter =
    typeof globalThis.indexedDB !== 'undefined'
      ? new ResilientBrowserStorageAdapter(dbName)
      : typeof globalThis.localStorage !== 'undefined'
        ? new LocalStorageFallbackAdapter(dbName ? `${dbName}:fallback` : undefined)
        : new MemoryStorageAdapter();
  return new WorkoutRepository(adapter);
}
