import type {
  AppleWatchWorkout,
  DailyHealthEntry,
  DietPlan,
  Exercise,
  Profile,
  Routine,
  WorkoutSession,
} from '../domain/types.ts';

export const DB_SCHEMA_VERSION = 3;
export const BACKUP_FORMAT_ID = 'rpe-progression-backup' as const;

export type StoreName =
  | 'profiles'
  | 'exercises'
  | 'routines'
  | 'sessions'
  | 'watchWorkouts'
  | 'dailyHealth'
  | 'dietPlans';

export interface StoreRecordMap {
  profiles: Profile;
  exercises: Exercise;
  routines: Routine;
  sessions: WorkoutSession;
  watchWorkouts: AppleWatchWorkout;
  dailyHealth: DailyHealthEntry;
  dietPlans: DietPlan;
}

export interface AppDatabaseSnapshot {
  schemaVersion: number;
  activeProfileId: string;
  profiles: Profile[];
  exercises: Exercise[];
  routines: Routine[];
  sessions: WorkoutSession[];
  watchWorkouts?: AppleWatchWorkout[];
  dailyHealth?: DailyHealthEntry[];
  dietPlans?: DietPlan[];
}

export type BackupScope = 'all' | 'profile';
export type ImportMode = 'replace' | 'merge';

export interface BackupPayload {
  format: typeof BACKUP_FORMAT_ID;
  schemaVersion: number;
  exportedAt: string;
  scope: BackupScope;
  profileId?: string;
  data: {
    activeProfileId?: string;
    profiles: Profile[];
    exercises: Exercise[];
    routines: Routine[];
    sessions: WorkoutSession[];
    watchWorkouts?: AppleWatchWorkout[];
    dailyHealth?: DailyHealthEntry[];
    dietPlans?: DietPlan[];
  };
}

export interface StorageAdapter {
  getAll<K extends StoreName>(store: K): Promise<StoreRecordMap[K][]>;
  getById<K extends StoreName>(store: K, id: string): Promise<StoreRecordMap[K] | undefined>;
  put<K extends StoreName>(store: K, record: StoreRecordMap[K]): Promise<void>;
  putMany<K extends StoreName>(store: K, records: StoreRecordMap[K][]): Promise<void>;
  delete(store: StoreName, id: string): Promise<void>;
  clear(store: StoreName): Promise<void>;
  getMeta<T = unknown>(key: string): Promise<T | undefined>;
  setMeta<T = unknown>(key: string, value: T): Promise<void>;
  replaceAll(snapshot: AppDatabaseSnapshot): Promise<void>;
}
