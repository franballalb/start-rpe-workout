import { IndexedDbStorageAdapter } from './indexedDbAdapter.ts';
import { MemoryStorageAdapter } from './memoryAdapter.ts';
import { WorkoutRepository } from './workoutRepository.ts';

export * from './backup.ts';
export * from './indexedDbAdapter.ts';
export * from './memoryAdapter.ts';
export * from './types.ts';
export * from './workoutRepository.ts';

/**
 * Crea el repositorio listo para el navegador: usa IndexedDB cuando está disponible
 * y cae de forma transparente a memoria si el entorno no expone IndexedDB.
 */
export function createBrowserWorkoutRepository(dbName?: string): WorkoutRepository {
  const adapter =
    typeof globalThis.indexedDB !== 'undefined'
      ? new IndexedDbStorageAdapter(dbName)
      : new MemoryStorageAdapter();
  return new WorkoutRepository(adapter);
}
