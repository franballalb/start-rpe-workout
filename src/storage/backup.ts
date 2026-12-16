import { BASE_EXERCISE_CATALOG } from '../data/exerciseCatalog.ts';
import type {
  AppleWatchWorkout,
  DailyHealthEntry,
  DietPlan,
  Exercise,
  Profile,
  Routine,
  WorkoutSession,
} from '../domain/types.ts';
import {
  BACKUP_FORMAT_ID,
  DB_SCHEMA_VERSION,
  type BackupPayload,
  type ImportMode,
} from './types.ts';
import type { WorkoutRepository } from './workoutRepository.ts';

export type BackupValidationResult =
  | { ok: true; payload: BackupPayload }
  | { ok: false; errors: string[] };

export interface ImportBackupOptions {
  /** Por defecto: 'replace' si scope === 'all', o 'merge' si scope === 'profile'. */
  mode?: ImportMode;
  /**
   * En modo 'merge', si es true (default) reemplaza las rutinas, sesiones, planes de dieta y
   * registros de salud de los perfiles incluidos en el respaldo sin tocar los demás perfiles.
   */
  replaceProfileData?: boolean;
}

export interface ImportBackupSummary {
  scope: BackupPayload['scope'];
  mode: ImportMode;
  profilesImported: number;
  routinesImported: number;
  sessionsImported: number;
  exercisesImported: number;
  watchWorkoutsImported: number;
  dailyHealthImported: number;
  dietPlansImported: number;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function checkUniqueIds(items: unknown[], label: string, errors: string[]): Set<string> {
  const seen = new Set<string>();
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!isObject(item) || !isNonEmptyString(item.id)) {
      errors.push(`${label}[${i}] debe tener un "id" de texto no vacío.`);
      continue;
    }
    if (seen.has(item.id)) {
      errors.push(`ID duplicado en ${label}: "${item.id}".`);
    }
    seen.add(item.id);
  }
  return seen;
}

export function validateBackupPayload(input: string | unknown): BackupValidationResult {
  let parsed: unknown = input;
  if (typeof input === 'string') {
    try {
      parsed = JSON.parse(input);
    } catch {
      return { ok: false, errors: ['El archivo no contiene un JSON válido.'] };
    }
  }

  const errors: string[] = [];
  if (!isObject(parsed)) {
    return { ok: false, errors: ['El respaldo debe ser un objeto JSON.'] };
  }

  if (parsed.format !== BACKUP_FORMAT_ID) {
    errors.push(`Formato no reconocido: se esperaba "${BACKUP_FORMAT_ID}".`);
  }

  if (
    typeof parsed.schemaVersion !== 'number' ||
    !Number.isInteger(parsed.schemaVersion) ||
    parsed.schemaVersion < 1 ||
    parsed.schemaVersion > DB_SCHEMA_VERSION
  ) {
    errors.push(
      `Versión de esquema incompatible: se esperaba 1..${DB_SCHEMA_VERSION}, se recibió ${String(parsed.schemaVersion)}.`,
    );
  }

  if (parsed.scope !== 'all' && parsed.scope !== 'profile') {
    errors.push('El campo "scope" debe ser "all" o "profile".');
  }

  if (!isObject(parsed.data)) {
    errors.push('Falta el objeto "data" en el respaldo.');
    return { ok: false, errors };
  }

  const { profiles, exercises, routines, sessions, watchWorkouts, dailyHealth, dietPlans } =
    parsed.data;
  if (!Array.isArray(profiles) || profiles.length === 0) {
    errors.push('"data.profiles" debe contener al menos un perfil.');
  }
  if (!Array.isArray(exercises)) {
    errors.push('"data.exercises" debe ser una lista.');
  }
  if (!Array.isArray(routines)) {
    errors.push('"data.routines" debe ser una lista.');
  }
  if (!Array.isArray(sessions)) {
    errors.push('"data.sessions" debe ser una lista.');
  }
  if (watchWorkouts !== undefined && !Array.isArray(watchWorkouts)) {
    errors.push('"data.watchWorkouts" debe ser una lista si se incluye.');
  }
  if (dailyHealth !== undefined && !Array.isArray(dailyHealth)) {
    errors.push('"data.dailyHealth" debe ser una lista si se incluye.');
  }
  if (dietPlans !== undefined && !Array.isArray(dietPlans)) {
    errors.push('"data.dietPlans" debe ser una lista si se incluye.');
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const profileIds = checkUniqueIds(profiles as unknown[], 'profiles', errors);
  checkUniqueIds(exercises as unknown[], 'exercises', errors);
  checkUniqueIds(routines as unknown[], 'routines', errors);
  checkUniqueIds(sessions as unknown[], 'sessions', errors);
  if (Array.isArray(watchWorkouts)) {
    checkUniqueIds(watchWorkouts as unknown[], 'watchWorkouts', errors);
  }
  if (Array.isArray(dailyHealth)) {
    checkUniqueIds(dailyHealth as unknown[], 'dailyHealth', errors);
  }
  if (Array.isArray(dietPlans)) {
    checkUniqueIds(dietPlans as unknown[], 'dietPlans', errors);
  }

  for (const rawProfile of profiles as unknown[]) {
    if (!isObject(rawProfile)) continue;
    if (!isNonEmptyString(rawProfile.name)) {
      errors.push(`Perfil "${String(rawProfile.id)}" debe tener un nombre válido.`);
    }
    if (rawProfile.weightUnit !== 'kg' && rawProfile.weightUnit !== 'lb') {
      errors.push(`Perfil "${String(rawProfile.id)}" tiene una unidad inválida (usa "kg" o "lb").`);
    }
  }

  if (parsed.scope === 'profile') {
    if (!isNonEmptyString(parsed.profileId) || !profileIds.has(parsed.profileId)) {
      errors.push('En un respaldo por perfil, "profileId" debe existir dentro de "data.profiles".');
    }
  }

  for (const rawRoutine of routines as unknown[]) {
    if (!isObject(rawRoutine)) continue;
    if (!isNonEmptyString(rawRoutine.profileId) || !profileIds.has(rawRoutine.profileId)) {
      errors.push(
        `Rutina "${String(rawRoutine.id)}" referencia un profileId inexistente: "${String(rawRoutine.profileId)}".`,
      );
    }
    if (!Array.isArray(rawRoutine.days)) {
      errors.push(`Rutina "${String(rawRoutine.id)}" debe incluir la lista "days".`);
    }
  }

  for (const rawSession of sessions as unknown[]) {
    if (!isObject(rawSession)) continue;
    if (!isNonEmptyString(rawSession.profileId) || !profileIds.has(rawSession.profileId)) {
      errors.push(
        `Sesión "${String(rawSession.id)}" referencia un profileId inexistente: "${String(rawSession.profileId)}".`,
      );
    }
    if (!Array.isArray(rawSession.sets)) {
      errors.push(`Sesión "${String(rawSession.id)}" debe incluir la lista "sets".`);
    }
  }

  if (Array.isArray(watchWorkouts)) {
    for (const rawWatch of watchWorkouts as unknown[]) {
      if (!isObject(rawWatch)) continue;
      if (!isNonEmptyString(rawWatch.profileId) || !profileIds.has(rawWatch.profileId)) {
        errors.push(
          `Workout Apple Watch "${String(rawWatch.id)}" referencia un profileId inexistente: "${String(rawWatch.profileId)}".`,
        );
      }
    }
  }

  if (Array.isArray(dailyHealth)) {
    for (const rawHealth of dailyHealth as unknown[]) {
      if (!isObject(rawHealth)) continue;
      if (!isNonEmptyString(rawHealth.profileId) || !profileIds.has(rawHealth.profileId)) {
        errors.push(
          `Registro de salud "${String(rawHealth.id)}" referencia un profileId inexistente: "${String(rawHealth.profileId)}".`,
        );
      }
    }
  }

  if (Array.isArray(dietPlans)) {
    for (const rawDiet of dietPlans as unknown[]) {
      if (!isObject(rawDiet)) continue;
      if (!isNonEmptyString(rawDiet.profileId) || !profileIds.has(rawDiet.profileId)) {
        errors.push(
          `Plan de dieta "${String(rawDiet.id)}" referencia un profileId inexistente: "${String(rawDiet.profileId)}".`,
        );
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, payload: parsed as unknown as BackupPayload };
}

export async function exportAllBackup(
  repo: WorkoutRepository,
  exportedAt = new Date().toISOString(),
): Promise<BackupPayload> {
  const snapshot = await repo.getSnapshot();
  return {
    format: BACKUP_FORMAT_ID,
    schemaVersion: DB_SCHEMA_VERSION,
    exportedAt,
    scope: 'all',
    data: {
      activeProfileId: snapshot.activeProfileId,
      profiles: snapshot.profiles,
      exercises: snapshot.exercises,
      routines: snapshot.routines,
      sessions: snapshot.sessions,
      watchWorkouts: snapshot.watchWorkouts ?? [],
      dailyHealth: snapshot.dailyHealth ?? [],
      dietPlans: snapshot.dietPlans ?? [],
    },
  };
}

export async function exportProfileBackup(
  repo: WorkoutRepository,
  profileId: string,
  exportedAt = new Date().toISOString(),
): Promise<BackupPayload> {
  const profile = await repo.getProfile(profileId);
  if (!profile) {
    throw new Error(`No se puede exportar: el perfil "${profileId}" no existe.`);
  }

  const [routines, sessions, watchWorkouts, dailyHealth, dietPlans, allExercises] =
    await Promise.all([
      repo.listRoutinesByProfile(profileId),
      repo.listSessionsByProfile(profileId),
      repo.listWatchWorkoutsByProfile(profileId),
      repo.listDailyHealthByProfile(profileId),
      repo.listDietPlansByProfile(profileId),
      repo.listExercises(),
    ]);

  const referencedExerciseIds = new Set<string>();
  for (const routine of routines) {
    for (const day of routine.days) {
      for (const re of day.exercises) {
        referencedExerciseIds.add(re.exerciseId);
      }
    }
  }
  for (const session of sessions) {
    for (const set of session.sets) {
      referencedExerciseIds.add(set.exerciseId);
    }
  }

  const exercises = allExercises.filter(
    (ex) => ex.isCustom || referencedExerciseIds.has(ex.id),
  );

  return {
    format: BACKUP_FORMAT_ID,
    schemaVersion: DB_SCHEMA_VERSION,
    exportedAt,
    scope: 'profile',
    profileId,
    data: {
      profiles: [profile],
      exercises,
      routines,
      sessions,
      watchWorkouts,
      dailyHealth,
      dietPlans,
    },
  };
}

export function serializeBackup(payload: BackupPayload): string {
  return JSON.stringify(payload, null, 2);
}

function mergeExercisesWithCatalog(
  existing: Exercise[],
  incoming: Exercise[],
): Exercise[] {
  const map = new Map<string, Exercise>();
  for (const base of BASE_EXERCISE_CATALOG) map.set(base.id, { ...base });
  for (const ex of existing) map.set(ex.id, ex);
  for (const ex of incoming) map.set(ex.id, ex);
  return Array.from(map.values());
}

export async function importBackup(
  repo: WorkoutRepository,
  input: string | BackupPayload,
  options?: ImportBackupOptions,
): Promise<ImportBackupSummary> {
  const validation = validateBackupPayload(input);
  if (!validation.ok) {
    throw new Error(`Respaldo inválido:\n- ${validation.errors.join('\n- ')}`);
  }

  const { payload } = validation;
  const mode: ImportMode = options?.mode ?? (payload.scope === 'all' ? 'replace' : 'merge');
  const incomingWatchWorkouts: AppleWatchWorkout[] = payload.data.watchWorkouts ?? [];
  const incomingDailyHealth: DailyHealthEntry[] = payload.data.dailyHealth ?? [];
  const incomingDietPlans: DietPlan[] = payload.data.dietPlans ?? [];

  if (mode === 'replace') {
    const mergedExercises = mergeExercisesWithCatalog([], payload.data.exercises);
    const activeProfileId =
      payload.data.activeProfileId &&
      payload.data.profiles.some((p) => p.id === payload.data.activeProfileId)
        ? payload.data.activeProfileId
        : payload.data.profiles[0]!.id;

    await repo.replaceSnapshot({
      schemaVersion: DB_SCHEMA_VERSION,
      activeProfileId,
      profiles: payload.data.profiles,
      exercises: mergedExercises,
      routines: payload.data.routines,
      sessions: payload.data.sessions,
      watchWorkouts: incomingWatchWorkouts,
      dailyHealth: incomingDailyHealth,
      dietPlans: incomingDietPlans,
    });

    return {
      scope: payload.scope,
      mode,
      profilesImported: payload.data.profiles.length,
      routinesImported: payload.data.routines.length,
      sessionsImported: payload.data.sessions.length,
      exercisesImported: payload.data.exercises.length,
      watchWorkoutsImported: incomingWatchWorkouts.length,
      dailyHealthImported: incomingDailyHealth.length,
      dietPlansImported: incomingDietPlans.length,
    };
  }

  // Modo 'merge': actualiza únicamente los perfiles incluidos en el respaldo sin afectar otros perfiles
  const current = await repo.getSnapshot();
  const importedProfileIds = new Set(payload.data.profiles.map((p) => p.id));
  const replaceProfileData = options?.replaceProfileData ?? true;

  const profileMap = new Map<string, Profile>(current.profiles.map((p) => [p.id, p]));
  for (const p of payload.data.profiles) {
    profileMap.set(p.id, p);
  }

  const keptRoutines: Routine[] = replaceProfileData
    ? current.routines.filter((r) => !importedProfileIds.has(r.profileId))
    : [...current.routines];
  const routineMap = new Map<string, Routine>(keptRoutines.map((r) => [r.id, r]));
  for (const r of payload.data.routines) {
    routineMap.set(r.id, r);
  }

  const keptSessions: WorkoutSession[] = replaceProfileData
    ? current.sessions.filter((s) => !importedProfileIds.has(s.profileId))
    : [...current.sessions];
  const sessionMap = new Map<string, WorkoutSession>(keptSessions.map((s) => [s.id, s]));
  for (const s of payload.data.sessions) {
    sessionMap.set(s.id, s);
  }

  const currentWatch = current.watchWorkouts ?? [];
  const keptWatch: AppleWatchWorkout[] = replaceProfileData
    ? currentWatch.filter((w) => !importedProfileIds.has(w.profileId))
    : [...currentWatch];
  const watchMap = new Map<string, AppleWatchWorkout>(keptWatch.map((w) => [w.id, w]));
  for (const w of incomingWatchWorkouts) {
    watchMap.set(w.id, w);
  }

  const currentHealth = current.dailyHealth ?? [];
  const keptHealth: DailyHealthEntry[] = replaceProfileData
    ? currentHealth.filter((h) => !importedProfileIds.has(h.profileId))
    : [...currentHealth];
  const healthMap = new Map<string, DailyHealthEntry>(keptHealth.map((h) => [h.id, h]));
  for (const h of incomingDailyHealth) {
    healthMap.set(h.id, h);
  }

  const currentDiets = current.dietPlans ?? [];
  const keptDiets: DietPlan[] = replaceProfileData
    ? currentDiets.filter((d) => !importedProfileIds.has(d.profileId))
    : [...currentDiets];
  const dietMap = new Map<string, DietPlan>(keptDiets.map((d) => [d.id, d]));
  for (const d of incomingDietPlans) {
    dietMap.set(d.id, d);
  }

  const mergedExercises = mergeExercisesWithCatalog(current.exercises, payload.data.exercises);
  const nextProfiles = Array.from(profileMap.values());
  const activeProfileId = nextProfiles.some((p) => p.id === current.activeProfileId)
    ? current.activeProfileId
    : nextProfiles[0]!.id;

  await repo.replaceSnapshot({
    schemaVersion: DB_SCHEMA_VERSION,
    activeProfileId,
    profiles: nextProfiles,
    exercises: mergedExercises,
    routines: Array.from(routineMap.values()),
    sessions: Array.from(sessionMap.values()),
    watchWorkouts: Array.from(watchMap.values()),
    dailyHealth: Array.from(healthMap.values()),
    dietPlans: Array.from(dietMap.values()),
  });

  return {
    scope: payload.scope,
    mode,
    profilesImported: payload.data.profiles.length,
    routinesImported: payload.data.routines.length,
    sessionsImported: payload.data.sessions.length,
    exercisesImported: payload.data.exercises.length,
    watchWorkoutsImported: incomingWatchWorkouts.length,
    dailyHealthImported: incomingDailyHealth.length,
    dietPlansImported: incomingDietPlans.length,
  };
}
