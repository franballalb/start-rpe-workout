import { BASE_EXERCISE_CATALOG } from '../data/exerciseCatalog.ts';
import {
  createInitialProfiles,
  createInitialRoutines,
  PROFILE_1_ID,
  PROFILE_2_ID,
} from '../data/seedProfiles.ts';
import type {
  AppleWatchWorkout,
  DailyHealthEntry,
  DietPlan,
  Equipment,
  Exercise,
  MuscleGroup,
  PRRecord,
  Profile,
  ProgressionRecommendation,
  RepQuality,
  Routine,
  RoutineDay,
  RoutineExercise,
  SetLog,
  SetType,
  WeightUnit,
  WorkoutSession,
} from '../domain/types.ts';
import {
  classifySleepQuality,
  findBestSessionMatch,
  type ParsedAppleHealthImport,
  type ParsedDailyHealthDraft,
  type ParsedWatchWorkoutDraft,
} from '../engine/appleHealthImport.ts';
import { getNextLpWeek } from '../engine/beastSlayerWaves.ts';
import type { ParsedDietPlanDraft } from '../engine/dietParser.ts';
import { computePrScoreboard } from '../engine/prScoreboard.ts';
import { evaluateProgression } from '../engine/progressionEngine.ts';
import { getNextRaiderWeek } from '../engine/raiderWaves.ts';
import {
  DB_SCHEMA_VERSION,
  type AppDatabaseSnapshot,
  type StorageAdapter,
} from './types.ts';

function generateId(prefix: string): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}-${globalThis.crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export interface CreateProfileInput {
  name: string;
  accentColor?: string;
  weightUnit?: WeightUnit;
  rpeTolerance?: number;
  bodyweight?: number;
}

export interface UpdateProfilePatch {
  name?: string;
  accentColor?: string;
  weightUnit?: WeightUnit;
  rpeTolerance?: number;
  bodyweight?: number;
}

export interface ExerciseFilter {
  search?: string;
  muscleGroup?: MuscleGroup;
  equipment?: Equipment;
}

export interface CreateExerciseInput {
  name: string;
  muscleGroup: MuscleGroup;
  equipment: Equipment;
  defaultIncrementKg: number;
  defaultIncrementLb: number;
  isWeightedCalisthenics?: boolean;
  notes?: string;
}

export interface CreateRoutineInput {
  name: string;
  description?: string;
  scheduleNote?: string;
  active?: boolean;
  days?: RoutineDay[];
}

export interface UpdateRoutinePatch {
  name?: string;
  description?: string;
  scheduleNote?: string;
  active?: boolean;
  days?: RoutineDay[];
}

export interface StartSessionInput {
  profileId: string;
  routineId: string;
  routineDayId: string;
  unit?: WeightUnit;
  cycleWeek?: number;
  isDeload?: boolean;
  startedAt?: string;
  notes?: string;
}

export interface LogSetInput {
  routineExerciseId: string;
  exerciseId: string;
  type: SetType;
  weight: number;
  bodyweight?: number;
  addedWeight?: number;
  reps: number;
  rpe?: number;
  repQuality?: RepQuality;
  durationSeconds?: number;
  setIndex?: number;
  notes?: string;
  completedAt?: string;
}

export interface ListSessionsOptions {
  routineId?: string;
  routineDayId?: string;
  completedOnly?: boolean;
  limit?: number;
}

export interface CompleteSessionOptions {
  completedAt?: string;
  elapsedSeconds?: number;
  isDeload?: boolean;
  notes?: string;
  /** Si es true, avanza automáticamente la semana en ejercicios top_set_backoff y linear_periodization completados. */
  advanceTopSetWeeks?: boolean;
}

export class WorkoutRepository {
  readonly adapter: StorageAdapter;

  constructor(adapter: StorageAdapter) {
    this.adapter = adapter;
  }

  /**
   * Inicializa la base de datos de forma idempotente:
   * - Si está vacía, precarga únicamente el perfil "Isa" con sus 3 rutinas ACSM 2026 y el catálogo base.
   * - Si ya contiene datos, migra una sola vez para dejar únicamente el perfil "Isa" conservando su historial.
   */
  async initialize(nowIso = new Date().toISOString()): Promise<void> {
    let existingProfiles = await this.adapter.getAll('profiles');

    if (existingProfiles.length === 0) {
      const profiles = createInitialProfiles(nowIso);
      const routines = createInitialRoutines(nowIso);
      const exercises = BASE_EXERCISE_CATALOG.map((ex) => ({ ...ex }));

      await this.adapter.replaceAll({
        schemaVersion: DB_SCHEMA_VERSION,
        activeProfileId: PROFILE_2_ID,
        profiles,
        exercises,
        routines,
        sessions: [],
        watchWorkouts: [],
        dailyHealth: [],
        dietPlans: [],
      });
      await this.adapter.setMeta('seededDietP1', true);
      await this.adapter.setMeta('migratedBeastSlayerAcsm2026', true);
      await this.adapter.setMeta('migratedAllRoutinesAcsm2026', true);
      await this.adapter.setMeta('migratedSingleProfileIsa', true);
      return;
    }

    // Asegura que el catálogo base esté presente sin sobrescribir cambios del usuario
    const existingExercises = await this.adapter.getAll('exercises');
    const existingIds = new Set(existingExercises.map((e) => e.id));
    const missingBase = BASE_EXERCISE_CATALOG.filter((e) => !existingIds.has(e.id));
    if (missingBase.length > 0) {
      await this.adapter.putMany(
        'exercises',
        missingBase.map((e) => ({ ...e })),
      );
    }

    // Migración única Web PWA: elimina Perfil 1 y deja únicamente el perfil "Isa" (profile-2)
    // conservando intactos los entrenamientos, PRs y rutinas de Isa.
    const migratedSingleIsa = await this.adapter.getMeta<boolean>('migratedSingleProfileIsa');
    if (!migratedSingleIsa) {
      let isaProfile = existingProfiles.find((p) => p.id === PROFILE_2_ID);
      if (!isaProfile) {
        const defaultIsa = createInitialProfiles(nowIso)[0]!;
        await this.adapter.put('profiles', defaultIsa);
        isaProfile = defaultIsa;
        const isaRoutines = createInitialRoutines(nowIso);
        await this.adapter.putMany('routines', isaRoutines);
      } else if (isaProfile.name !== 'Isa') {
        await this.adapter.put('profiles', { ...isaProfile, name: 'Isa' });
      }

      if (existingProfiles.some((p) => p.id === PROFILE_1_ID)) {
        await this.deleteProfile(PROFILE_1_ID);
      }

      await this.adapter.setMeta('activeProfileId', PROFILE_2_ID);
      await this.adapter.setMeta('migratedSingleProfileIsa', true);
      existingProfiles = await this.adapter.getAll('profiles');
    }

    // Migración única ACSM 2026: actualiza las rutinas precargadas preservando estado activo y sesiones
    const migratedAllAcsm = await this.adapter.getMeta<boolean>('migratedAllRoutinesAcsm2026');
    if (!migratedAllAcsm) {
      const freshBuiltins = createInitialRoutines(nowIso);
      const existingProfileIds = new Set(existingProfiles.map((p) => p.id));
      for (const fresh of freshBuiltins) {
        if (!existingProfileIds.has(fresh.profileId)) continue;
        const existing = await this.adapter.getById('routines', fresh.id);
        if (existing) {
          await this.adapter.put('routines', {
            ...fresh,
            active: existing.active,
            createdAt: existing.createdAt,
          });
        }
      }
      await this.adapter.setMeta('migratedBeastSlayerAcsm2026', true);
      await this.adapter.setMeta('migratedAllRoutinesAcsm2026', true);
    }

    const activeProfileId = await this.adapter.getMeta<string>('activeProfileId');
    if (!activeProfileId || !existingProfiles.some((p) => p.id === activeProfileId)) {
      await this.adapter.setMeta('activeProfileId', existingProfiles[0]!.id);
    }
  }

  // ==================== PROFILES ====================

  async listProfiles(): Promise<Profile[]> {
    const profiles = await this.adapter.getAll('profiles');
    return profiles.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async getProfile(profileId: string): Promise<Profile | undefined> {
    return this.adapter.getById('profiles', profileId);
  }

  async getActiveProfileId(): Promise<string> {
    const activeId = await this.adapter.getMeta<string>('activeProfileId');
    const profiles = await this.listProfiles();
    if (activeId && profiles.some((p) => p.id === activeId)) {
      return activeId;
    }
    if (profiles.length === 0) {
      throw new Error('No hay perfiles inicializados. Llama a initialize() primero.');
    }
    const fallbackId = profiles[0]!.id;
    await this.adapter.setMeta('activeProfileId', fallbackId);
    return fallbackId;
  }

  async getActiveProfile(): Promise<Profile> {
    const id = await this.getActiveProfileId();
    const profile = await this.getProfile(id);
    if (!profile) {
      throw new Error(`Perfil activo no encontrado: ${id}`);
    }
    return profile;
  }

  async setActiveProfile(profileId: string): Promise<Profile> {
    const profile = await this.getProfile(profileId);
    if (!profile) {
      throw new Error(`El perfil "${profileId}" no existe.`);
    }
    await this.adapter.setMeta('activeProfileId', profileId);
    return profile;
  }

  async createProfile(input: CreateProfileInput): Promise<Profile> {
    const trimmedName = input.name.trim();
    if (!trimmedName) {
      throw new Error('El nombre del perfil es obligatorio.');
    }

    const profile: Profile = {
      id: generateId('profile'),
      name: trimmedName,
      accentColor: input.accentColor ?? '#8b5cf6',
      weightUnit: input.weightUnit ?? 'kg',
      rpeTolerance: input.rpeTolerance ?? 0.5,
      bodyweight: input.bodyweight,
      createdAt: new Date().toISOString(),
    };

    await this.adapter.put('profiles', profile);
    return profile;
  }

  async updateProfile(profileId: string, patch: UpdateProfilePatch): Promise<Profile> {
    const existing = await this.getProfile(profileId);
    if (!existing) {
      throw new Error(`El perfil "${profileId}" no existe.`);
    }

    const updated: Profile = {
      ...existing,
      ...patch,
      name: patch.name !== undefined ? patch.name.trim() || existing.name : existing.name,
    };

    await this.adapter.put('profiles', updated);
    return updated;
  }

  async deleteProfile(profileId: string): Promise<void> {
    const profiles = await this.listProfiles();
    if (profiles.length <= 1) {
      throw new Error('No se puede eliminar el último perfil existente.');
    }
    if (!profiles.some((p) => p.id === profileId)) {
      throw new Error(`El perfil "${profileId}" no existe.`);
    }

    // Borrado en cascada aislado al perfil eliminado
    const [routines, sessions, watchWorkouts, dailyHealth, dietPlans] = await Promise.all([
      this.adapter.getAll('routines'),
      this.adapter.getAll('sessions'),
      this.adapter.getAll('watchWorkouts'),
      this.adapter.getAll('dailyHealth'),
      this.adapter.getAll('dietPlans'),
    ]);

    for (const r of routines) {
      if (r.profileId === profileId) {
        await this.adapter.delete('routines', r.id);
      }
    }
    for (const s of sessions) {
      if (s.profileId === profileId) {
        await this.adapter.delete('sessions', s.id);
      }
    }
    for (const w of watchWorkouts) {
      if (w.profileId === profileId) {
        await this.adapter.delete('watchWorkouts', w.id);
      }
    }
    for (const h of dailyHealth) {
      if (h.profileId === profileId) {
        await this.adapter.delete('dailyHealth', h.id);
      }
    }
    for (const d of dietPlans) {
      if (d.profileId === profileId) {
        await this.adapter.delete('dietPlans', d.id);
      }
    }
    await this.adapter.delete('profiles', profileId);

    const activeId = await this.adapter.getMeta<string>('activeProfileId');
    if (activeId === profileId) {
      const nextActive = profiles.find((p) => p.id !== profileId)!;
      await this.adapter.setMeta('activeProfileId', nextActive.id);
    }
  }

  // ==================== EXERCISES (SHARED CATALOG) ====================

  async listExercises(filter?: ExerciseFilter): Promise<Exercise[]> {
    const all = await this.adapter.getAll('exercises');
    const search = filter?.search?.trim().toLowerCase();

    return all
      .filter((ex) => {
        if (filter?.muscleGroup && ex.muscleGroup !== filter.muscleGroup) return false;
        if (filter?.equipment && ex.equipment !== filter.equipment) return false;
        if (search && !ex.name.toLowerCase().includes(search)) return false;
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async getExercise(exerciseId: string): Promise<Exercise | undefined> {
    return this.adapter.getById('exercises', exerciseId);
  }

  async createCustomExercise(input: CreateExerciseInput): Promise<Exercise> {
    const trimmed = input.name.trim();
    if (!trimmed) {
      throw new Error('El nombre del ejercicio es obligatorio.');
    }

    const exercise: Exercise = {
      id: generateId('ex-custom'),
      name: trimmed,
      muscleGroup: input.muscleGroup,
      equipment: input.equipment,
      defaultIncrementKg: input.defaultIncrementKg,
      defaultIncrementLb: input.defaultIncrementLb,
      isWeightedCalisthenics: input.isWeightedCalisthenics,
      isCustom: true,
      notes: input.notes,
    };

    await this.adapter.put('exercises', exercise);
    return exercise;
  }

  async updateExercise(
    exerciseId: string,
    patch: Partial<Omit<Exercise, 'id'>>,
  ): Promise<Exercise> {
    const existing = await this.getExercise(exerciseId);
    if (!existing) {
      throw new Error(`Ejercicio no encontrado: "${exerciseId}"`);
    }
    const updated: Exercise = {
      ...existing,
      ...patch,
      id: existing.id,
    };
    await this.adapter.put('exercises', updated);
    return updated;
  }

  async deleteCustomExercise(exerciseId: string): Promise<void> {
    const existing = await this.getExercise(exerciseId);
    if (!existing) return;
    if (!existing.isCustom) {
      throw new Error('No se pueden eliminar ejercicios del catálogo base compartido.');
    }
    await this.adapter.delete('exercises', exerciseId);
  }

  // ==================== ROUTINES (PER PROFILE) ====================

  async listRoutinesByProfile(profileId: string): Promise<Routine[]> {
    const all = await this.adapter.getAll('routines');
    return all
      .filter((r) => r.profileId === profileId)
      .sort((a, b) => {
        if (a.active !== b.active) return a.active ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }

  async getActiveRoutine(profileId: string): Promise<Routine | undefined> {
    const routines = await this.listRoutinesByProfile(profileId);
    return routines.find((r) => r.active) ?? routines[0];
  }

  async getRoutine(routineId: string): Promise<Routine | undefined> {
    return this.adapter.getById('routines', routineId);
  }

  private async deactivateOtherRoutines(profileId: string, exceptRoutineId: string): Promise<void> {
    const siblings = await this.listRoutinesByProfile(profileId);
    const nowIso = new Date().toISOString();
    for (const r of siblings) {
      if (r.id !== exceptRoutineId && r.active) {
        await this.adapter.put('routines', { ...r, active: false, updatedAt: nowIso });
      }
    }
  }

  async createRoutine(profileId: string, input: CreateRoutineInput): Promise<Routine> {
    const profile = await this.getProfile(profileId);
    if (!profile) {
      throw new Error(`El perfil "${profileId}" no existe.`);
    }
    const trimmed = input.name.trim();
    if (!trimmed) {
      throw new Error('El nombre de la rutina es obligatorio.');
    }

    const nowIso = new Date().toISOString();
    const existingForProfile = await this.listRoutinesByProfile(profileId);
    const shouldBeActive = input.active ?? existingForProfile.length === 0;

    const routine: Routine = {
      id: generateId('routine'),
      profileId,
      name: trimmed,
      description: input.description,
      scheduleNote: input.scheduleNote,
      active: shouldBeActive,
      days: input.days ?? [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    if (shouldBeActive) {
      await this.deactivateOtherRoutines(profileId, routine.id);
    }

    await this.adapter.put('routines', routine);
    return routine;
  }

  async updateRoutine(routineId: string, patch: UpdateRoutinePatch): Promise<Routine> {
    const existing = await this.getRoutine(routineId);
    if (!existing) {
      throw new Error(`Rutina no encontrada: "${routineId}"`);
    }

    const updated: Routine = {
      ...existing,
      ...patch,
      name: patch.name !== undefined ? patch.name.trim() || existing.name : existing.name,
      updatedAt: new Date().toISOString(),
    };

    if (patch.active === true) {
      await this.deactivateOtherRoutines(existing.profileId, routineId);
    }

    await this.adapter.put('routines', updated);
    return updated;
  }

  async deleteRoutine(routineId: string): Promise<void> {
    await this.adapter.delete('routines', routineId);
  }

  async cloneRoutineToProfile(
    routineId: string,
    targetProfileId: string,
    newName?: string,
  ): Promise<Routine> {
    const source = await this.getRoutine(routineId);
    if (!source) {
      throw new Error(`Rutina origen no encontrada: "${routineId}"`);
    }
    const targetProfile = await this.getProfile(targetProfileId);
    if (!targetProfile) {
      throw new Error(`Perfil destino no encontrado: "${targetProfileId}"`);
    }

    const clonedDays: RoutineDay[] = source.days.map((day) => ({
      ...day,
      id: generateId('day'),
      exercises: day.exercises.map((ex) => ({
        ...ex,
        id: generateId('re'),
        progression: { ...ex.progression },
      })),
    }));

    return this.createRoutine(targetProfileId, {
      name: newName ?? `${source.name} (copia)`,
      description: source.description,
      scheduleNote: source.scheduleNote,
      days: clonedDays,
    });
  }

  async upsertRoutineDay(
    routineId: string,
    day: Omit<RoutineDay, 'id' | 'order'> & { id?: string; order?: number },
  ): Promise<Routine> {
    const routine = await this.getRoutine(routineId);
    if (!routine) {
      throw new Error(`Rutina no encontrada: "${routineId}"`);
    }

    const existingIdx = day.id ? routine.days.findIndex((d) => d.id === day.id) : -1;
    const nextDays = [...routine.days];

    if (existingIdx >= 0) {
      const current = nextDays[existingIdx]!;
      nextDays[existingIdx] = {
        ...current,
        ...day,
        id: current.id,
        order: day.order ?? current.order,
      };
    } else {
      nextDays.push({
        id: day.id ?? generateId('day'),
        name: day.name.trim(),
        order: day.order ?? routine.days.length + 1,
        exercises: day.exercises,
      });
    }

    nextDays.sort((a, b) => a.order - b.order);
    return this.updateRoutine(routineId, { days: nextDays });
  }

  async deleteRoutineDay(routineId: string, dayId: string): Promise<Routine> {
    const routine = await this.getRoutine(routineId);
    if (!routine) {
      throw new Error(`Rutina no encontrada: "${routineId}"`);
    }
    const filtered = routine.days
      .filter((d) => d.id !== dayId)
      .map((d, idx) => ({ ...d, order: idx + 1 }));
    return this.updateRoutine(routineId, { days: filtered });
  }

  async upsertRoutineExercise(
    routineId: string,
    dayId: string,
    exercise: Omit<RoutineExercise, 'id' | 'order'> & { id?: string; order?: number },
  ): Promise<Routine> {
    const routine = await this.getRoutine(routineId);
    if (!routine) {
      throw new Error(`Rutina no encontrada: "${routineId}"`);
    }

    const dayIdx = routine.days.findIndex((d) => d.id === dayId);
    if (dayIdx < 0) {
      throw new Error(`Día "${dayId}" no encontrado en rutina "${routineId}".`);
    }

    const day = routine.days[dayIdx]!;
    const existingIdx = exercise.id
      ? day.exercises.findIndex((e) => e.id === exercise.id)
      : -1;
    const nextExercises = [...day.exercises];

    if (existingIdx >= 0) {
      const current = nextExercises[existingIdx]!;
      nextExercises[existingIdx] = {
        ...current,
        ...exercise,
        id: current.id,
        order: exercise.order ?? current.order,
      };
    } else {
      nextExercises.push({
        ...exercise,
        id: exercise.id ?? generateId('re'),
        order: exercise.order ?? day.exercises.length + 1,
      });
    }

    nextExercises.sort((a, b) => a.order - b.order);
    const nextDays = [...routine.days];
    nextDays[dayIdx] = { ...day, exercises: nextExercises };
    return this.updateRoutine(routineId, { days: nextDays });
  }

  async deleteRoutineExercise(
    routineId: string,
    dayId: string,
    routineExerciseId: string,
  ): Promise<Routine> {
    const routine = await this.getRoutine(routineId);
    if (!routine) {
      throw new Error(`Rutina no encontrada: "${routineId}"`);
    }
    const dayIdx = routine.days.findIndex((d) => d.id === dayId);
    if (dayIdx < 0) {
      throw new Error(`Día "${dayId}" no encontrado en rutina "${routineId}".`);
    }
    const day = routine.days[dayIdx]!;
    const filtered = day.exercises
      .filter((e) => e.id !== routineExerciseId)
      .map((e, idx) => ({ ...e, order: idx + 1 }));

    const nextDays = [...routine.days];
    nextDays[dayIdx] = { ...day, exercises: filtered };
    return this.updateRoutine(routineId, { days: nextDays });
  }

  async moveRoutineExercise(
    routineId: string,
    dayId: string,
    routineExerciseId: string,
    direction: -1 | 1,
  ): Promise<Routine> {
    const routine = await this.getRoutine(routineId);
    if (!routine) {
      throw new Error(`Rutina no encontrada: "${routineId}"`);
    }
    const dayIdx = routine.days.findIndex((d) => d.id === dayId);
    if (dayIdx < 0) {
      throw new Error(`Día "${dayId}" no encontrado en rutina "${routineId}".`);
    }
    const day = routine.days[dayIdx]!;
    const ordered = [...day.exercises].sort((a, b) => a.order - b.order);
    const idx = ordered.findIndex((e) => e.id === routineExerciseId);
    if (idx < 0) return routine;
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= ordered.length) return routine;

    const currentItem = ordered[idx]!;
    const swapItem = ordered[targetIdx]!;
    ordered[idx] = swapItem;
    ordered[targetIdx] = currentItem;

    const renumbered = ordered.map((e, i) => ({ ...e, order: i + 1 }));
    const nextDays = [...routine.days];
    nextDays[dayIdx] = { ...day, exercises: renumbered };
    return this.updateRoutine(routineId, { days: nextDays });
  }

  async swapRoutineExercise(
    routineId: string,
    dayId: string,
    routineExerciseId: string,
    newExerciseId: string,
    customLabel?: string,
  ): Promise<Routine> {
    const routine = await this.getRoutine(routineId);
    if (!routine) {
      throw new Error(`Rutina no encontrada: "${routineId}"`);
    }
    const dayIdx = routine.days.findIndex((d) => d.id === dayId);
    if (dayIdx < 0) {
      throw new Error(`Día "${dayId}" no encontrado en rutina "${routineId}".`);
    }
    const catalogExercise = await this.getExercise(newExerciseId);
    const day = routine.days[dayIdx]!;
    const nextExercises = day.exercises.map((e) => {
      if (e.id !== routineExerciseId) return e;
      return {
        ...e,
        exerciseId: newExerciseId,
        customLabel: customLabel ?? catalogExercise?.name ?? e.customLabel,
        initialWeightKg: undefined,
        initialWeightLb: undefined,
      };
    });
    const nextDays = [...routine.days];
    nextDays[dayIdx] = { ...day, exercises: nextExercises };
    return this.updateRoutine(routineId, { days: nextDays });
  }

  // ==================== WORKOUT SESSIONS & LOGGING ====================

  async listSessionsByProfile(
    profileId: string,
    options?: ListSessionsOptions,
  ): Promise<WorkoutSession[]> {
    const all = await this.adapter.getAll('sessions');
    const filtered = all
      .filter((s) => {
        if (s.profileId !== profileId) return false;
        if (options?.routineId && s.routineId !== options.routineId) return false;
        if (options?.routineDayId && s.routineDayId !== options.routineDayId) return false;
        if (options?.completedOnly && !s.completedAt) return false;
        return true;
      })
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));

    return options?.limit ? filtered.slice(0, options.limit) : filtered;
  }

  async getSession(sessionId: string): Promise<WorkoutSession | undefined> {
    return this.adapter.getById('sessions', sessionId);
  }

  async startSession(input: StartSessionInput): Promise<WorkoutSession> {
    const [profile, routine] = await Promise.all([
      this.getProfile(input.profileId),
      this.getRoutine(input.routineId),
    ]);

    if (!profile) {
      throw new Error(`Perfil no encontrado: "${input.profileId}"`);
    }
    if (!routine || routine.profileId !== input.profileId) {
      throw new Error(
        `La rutina "${input.routineId}" no pertenece al perfil "${input.profileId}".`,
      );
    }
    if (!routine.days.some((d) => d.id === input.routineDayId)) {
      throw new Error(
        `El día "${input.routineDayId}" no existe en la rutina "${routine.name}".`,
      );
    }

    const session: WorkoutSession = {
      id: generateId('session'),
      profileId: input.profileId,
      routineId: input.routineId,
      routineDayId: input.routineDayId,
      startedAt: input.startedAt ?? new Date().toISOString(),
      unit: input.unit ?? profile.weightUnit,
      cycleWeek: input.cycleWeek,
      isDeload: input.isDeload,
      notes: input.notes,
      sets: [],
    };

    await this.adapter.put('sessions', session);
    return session;
  }

  async logSet(sessionId: string, input: LogSetInput): Promise<SetLog> {
    const session = await this.getSession(sessionId);
    if (!session) {
      throw new Error(`Sesión no encontrada: "${sessionId}"`);
    }

    const existingForExercise = session.sets.filter(
      (s) => s.routineExerciseId === input.routineExerciseId,
    );
    const nextIndex = input.setIndex ?? existingForExercise.length + 1;

    const effectiveWeight =
      typeof input.bodyweight === 'number' && typeof input.addedWeight === 'number'
        ? Number((input.bodyweight + input.addedWeight).toFixed(2))
        : input.weight;

    const setLog: SetLog = {
      id: generateId('set'),
      routineExerciseId: input.routineExerciseId,
      exerciseId: input.exerciseId,
      setIndex: nextIndex,
      type: input.type,
      weight: effectiveWeight,
      bodyweight: input.bodyweight,
      addedWeight: input.addedWeight,
      reps: input.reps,
      rpe: input.rpe,
      repQuality: input.repQuality,
      durationSeconds: input.durationSeconds,
      notes: input.notes,
      completedAt: input.completedAt ?? new Date().toISOString(),
    };

    await this.adapter.put('sessions', {
      ...session,
      sets: [...session.sets, setLog],
    });
    return setLog;
  }

  /**
   * Registra múltiples series en una sola transacción atómica para evitar
   * docenas de escrituras secuenciales en IndexedDB móvil.
   */
  async logSets(sessionId: string, inputs: readonly LogSetInput[]): Promise<SetLog[]> {
    if (inputs.length === 0) return [];
    const session = await this.getSession(sessionId);
    if (!session) {
      throw new Error(`Sesión no encontrada: "${sessionId}"`);
    }

    const countsByRe = new Map<string, number>();
    for (const s of session.sets) {
      countsByRe.set(s.routineExerciseId, (countsByRe.get(s.routineExerciseId) ?? 0) + 1);
    }

    const nowIso = new Date().toISOString();
    const created: SetLog[] = inputs.map((input) => {
      const prevCount = countsByRe.get(input.routineExerciseId) ?? 0;
      const nextIndex = input.setIndex ?? prevCount + 1;
      countsByRe.set(input.routineExerciseId, Math.max(prevCount + 1, nextIndex));

      const effectiveWeight =
        typeof input.bodyweight === 'number' && typeof input.addedWeight === 'number'
          ? Number((input.bodyweight + input.addedWeight).toFixed(2))
          : input.weight;

      return {
        id: generateId('set'),
        routineExerciseId: input.routineExerciseId,
        exerciseId: input.exerciseId,
        setIndex: nextIndex,
        type: input.type,
        weight: effectiveWeight,
        bodyweight: input.bodyweight,
        addedWeight: input.addedWeight,
        reps: input.reps,
        rpe: input.rpe,
        repQuality: input.repQuality,
        durationSeconds: input.durationSeconds,
        notes: input.notes,
        completedAt: input.completedAt ?? nowIso,
      };
    });

    await this.adapter.put('sessions', {
      ...session,
      sets: [...session.sets, ...created],
    });
    return created;
  }

  async updateSet(
    sessionId: string,
    setId: string,
    patch: Partial<Omit<SetLog, 'id'>>,
  ): Promise<SetLog> {
    const session = await this.getSession(sessionId);
    if (!session) {
      throw new Error(`Sesión no encontrada: "${sessionId}"`);
    }
    const idx = session.sets.findIndex((s) => s.id === setId);
    if (idx < 0) {
      throw new Error(`Serie "${setId}" no encontrada en sesión "${sessionId}".`);
    }

    const updatedSet: SetLog = { ...session.sets[idx]!, ...patch, id: setId };
    const nextSets = [...session.sets];
    nextSets[idx] = updatedSet;

    await this.adapter.put('sessions', { ...session, sets: nextSets });
    return updatedSet;
  }

  async deleteSet(sessionId: string, setId: string): Promise<void> {
    const session = await this.getSession(sessionId);
    if (!session) return;
    await this.adapter.put('sessions', {
      ...session,
      sets: session.sets.filter((s) => s.id !== setId),
    });
  }

  async completeSession(
    sessionId: string,
    options?: CompleteSessionOptions,
  ): Promise<WorkoutSession> {
    const session = await this.getSession(sessionId);
    if (!session) {
      throw new Error(`Sesión no encontrada: "${sessionId}"`);
    }

    const completed: WorkoutSession = {
      ...session,
      completedAt: options?.completedAt ?? new Date().toISOString(),
      elapsedSeconds: options?.elapsedSeconds ?? session.elapsedSeconds,
      isDeload: options?.isDeload ?? session.isDeload,
      notes: options?.notes ?? session.notes,
    };
    await this.adapter.put('sessions', completed);

    if (options?.advanceTopSetWeeks) {
      const routine = await this.getRoutine(session.routineId);
      if (routine) {
        let changed = false;
        const nextDays = routine.days.map((day) => {
          if (day.id !== session.routineDayId) return day;
          const nextExercises = day.exercises.map((re) => {
            const loggedWorking = completed.sets.some(
              (s) =>
                s.routineExerciseId === re.id &&
                (s.type === 'top_set' || s.type === 'working'),
            );
            if (!loggedWorking) return re;

            if (re.progression.type === 'top_set_backoff') {
              changed = true;
              return {
                ...re,
                progression: {
                  ...re.progression,
                  currentWeek: getNextRaiderWeek(re.progression.currentWeek),
                },
              };
            }
            if (re.progression.type === 'linear_periodization') {
              changed = true;
              return {
                ...re,
                progression: {
                  ...re.progression,
                  currentWeek: getNextLpWeek(
                    re.progression.template,
                    re.progression.currentWeek,
                    re.progression.stopAtWeek5ForElbows,
                  ),
                },
              };
            }
            return re;
          });
          return { ...day, exercises: nextExercises };
        });

        if (changed) {
          await this.updateRoutine(routine.id, { days: nextDays });
        }
      }
    }

    return completed;
  }

  async deleteSession(sessionId: string): Promise<void> {
    await this.adapter.delete('sessions', sessionId);
    // Desvincula cualquier workout de Apple Watch que apuntara a esta sesión eliminada
    const allWatch = await this.adapter.getAll('watchWorkouts');
    for (const w of allWatch) {
      if (w.linkedSessionId === sessionId) {
        await this.adapter.put('watchWorkouts', {
          ...w,
          linkedSessionId: undefined,
        });
      }
    }
  }

  // ==================== HEALTHHUB (APPLE WATCH & DAILY HEALTH) ====================

  async listWatchWorkoutsByProfile(profileId: string): Promise<AppleWatchWorkout[]> {
    const all = await this.adapter.getAll('watchWorkouts');
    return all
      .filter((w) => w.profileId === profileId)
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  async upsertWatchWorkout(
    profileId: string,
    draft: ParsedWatchWorkoutDraft,
    options?: { autoMatch?: boolean; linkedSessionId?: string; nowIso?: string },
  ): Promise<{ workout: AppleWatchWorkout; created: boolean; matchedSessionId?: string }> {
    const profile = await this.getProfile(profileId);
    if (!profile) {
      throw new Error(`El perfil "${profileId}" no existe.`);
    }

    const nowIso = options?.nowIso ?? new Date().toISOString();
    const existingList = await this.listWatchWorkoutsByProfile(profileId);
    const existing = draft.externalId
      ? existingList.find((w) => w.externalId === draft.externalId)
      : undefined;

    let linkedSessionId = options?.linkedSessionId ?? existing?.linkedSessionId;
    let matchedSessionId: string | undefined;

    if (!linkedSessionId && (options?.autoMatch ?? true)) {
      const sessions = await this.listSessionsByProfile(profileId);
      const alreadyLinked = new Set(
        existingList
          .filter((w) => w.id !== existing?.id && Boolean(w.linkedSessionId))
          .map((w) => w.linkedSessionId!),
      );
      const match = findBestSessionMatch(draft, sessions, alreadyLinked);
      if (match) {
        linkedSessionId = match.sessionId;
        matchedSessionId = match.sessionId;
      }
    }

    const record: AppleWatchWorkout = {
      id: existing?.id ?? generateId('watch'),
      profileId,
      externalId: draft.externalId,
      activityType: draft.activityType,
      startedAt: draft.startedAt,
      endedAt: draft.endedAt ?? existing?.endedAt,
      durationSeconds: draft.durationSeconds,
      activeCalories: draft.activeCalories ?? existing?.activeCalories,
      totalCalories: draft.totalCalories ?? existing?.totalCalories,
      avgHeartRate: draft.avgHeartRate ?? existing?.avgHeartRate,
      maxHeartRate: draft.maxHeartRate ?? existing?.maxHeartRate,
      minHeartRate: draft.minHeartRate ?? existing?.minHeartRate,
      distanceKm: draft.distanceKm ?? existing?.distanceKm,
      sourceName: draft.sourceName ?? existing?.sourceName ?? 'Apple Watch',
      linkedSessionId,
      notes: draft.notes ?? existing?.notes,
      importedAt: existing?.importedAt ?? nowIso,
    };

    await this.adapter.put('watchWorkouts', record);
    return {
      workout: record,
      created: !existing,
      matchedSessionId,
    };
  }

  async linkWatchWorkoutToSession(
    profileId: string,
    watchWorkoutId: string,
    sessionId: string | null,
  ): Promise<AppleWatchWorkout> {
    const watchWorkout = await this.adapter.getById('watchWorkouts', watchWorkoutId);
    if (!watchWorkout || watchWorkout.profileId !== profileId) {
      throw new Error(`El entrenamiento de Apple Watch "${watchWorkoutId}" no pertenece a este perfil.`);
    }

    if (sessionId !== null) {
      const session = await this.adapter.getById('sessions', sessionId);
      if (!session || session.profileId !== profileId) {
        throw new Error(`La sesión "${sessionId}" no pertenece a este perfil.`);
      }

      // Garantiza relación 1 a 1 dentro del perfil
      const allProfileWatch = await this.listWatchWorkoutsByProfile(profileId);
      for (const other of allProfileWatch) {
        if (other.id !== watchWorkoutId && other.linkedSessionId === sessionId) {
          await this.adapter.put('watchWorkouts', {
            ...other,
            linkedSessionId: undefined,
          });
        }
      }
    }

    const updated: AppleWatchWorkout = {
      ...watchWorkout,
      linkedSessionId: sessionId ?? undefined,
    };
    await this.adapter.put('watchWorkouts', updated);
    return updated;
  }

  async autoLinkWatchWorkouts(profileId: string): Promise<number> {
    const [watchWorkouts, sessions] = await Promise.all([
      this.listWatchWorkoutsByProfile(profileId),
      this.listSessionsByProfile(profileId),
    ]);

    const alreadyLinked = new Set(
      watchWorkouts.filter((w) => Boolean(w.linkedSessionId)).map((w) => w.linkedSessionId!),
    );

    let linkedCount = 0;
    for (const w of watchWorkouts) {
      if (w.linkedSessionId) continue;
      const match = findBestSessionMatch(w, sessions, alreadyLinked);
      if (!match) continue;
      alreadyLinked.add(match.sessionId);
      await this.adapter.put('watchWorkouts', {
        ...w,
        linkedSessionId: match.sessionId,
      });
      linkedCount++;
    }
    return linkedCount;
  }

  async deleteWatchWorkout(watchWorkoutId: string): Promise<void> {
    await this.adapter.delete('watchWorkouts', watchWorkoutId);
  }

  async listDailyHealthByProfile(profileId: string): Promise<DailyHealthEntry[]> {
    const all = await this.adapter.getAll('dailyHealth');
    return all
      .filter((h) => h.profileId === profileId)
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  async upsertDailyHealth(
    profileId: string,
    draft: ParsedDailyHealthDraft,
    nowIso = new Date().toISOString(),
  ): Promise<DailyHealthEntry> {
    const profile = await this.getProfile(profileId);
    if (!profile) {
      throw new Error(`El perfil "${profileId}" no existe.`);
    }

    const existingList = await this.listDailyHealthByProfile(profileId);
    const existing = existingList.find((h) => h.date === draft.date);

    const sleepDurationMinutes = draft.sleepDurationMinutes ?? existing?.sleepDurationMinutes;
    const merged: DailyHealthEntry = {
      id: existing?.id ?? `health:${profileId}:${draft.date}`,
      profileId,
      date: draft.date,
      sleepDurationMinutes,
      sleepInBedMinutes: draft.sleepInBedMinutes ?? existing?.sleepInBedMinutes,
      sleepDeepMinutes: draft.sleepDeepMinutes ?? existing?.sleepDeepMinutes,
      sleepRemMinutes: draft.sleepRemMinutes ?? existing?.sleepRemMinutes,
      sleepCoreMinutes: draft.sleepCoreMinutes ?? existing?.sleepCoreMinutes,
      sleepAwakeMinutes: draft.sleepAwakeMinutes ?? existing?.sleepAwakeMinutes,
      sleepQuality:
        draft.sleepQuality ?? existing?.sleepQuality ?? classifySleepQuality(sleepDurationMinutes),
      restingHeartRate: draft.restingHeartRate ?? existing?.restingHeartRate,
      hrvMs: draft.hrvMs ?? existing?.hrvMs,
      steps: draft.steps ?? existing?.steps,
      activeCalories: draft.activeCalories ?? existing?.activeCalories,
      bodyweight: draft.bodyweight ?? existing?.bodyweight,
      bodyweightUnit:
        draft.bodyweight !== undefined ? profile.weightUnit : existing?.bodyweightUnit,
      completedMealIds: existing?.completedMealIds,
      completedSupplements: existing?.completedSupplements,
      waterLiters: existing?.waterLiters,
      isFreeDay: existing?.isFreeDay,
      sourceName: draft.sourceName ?? existing?.sourceName ?? 'Apple Watch',
      notes: draft.notes ?? existing?.notes,
      updatedAt: nowIso,
    };

    await this.adapter.put('dailyHealth', merged);
    return merged;
  }

  async deleteDailyHealth(entryId: string): Promise<void> {
    await this.adapter.delete('dailyHealth', entryId);
  }

  async importAppleHealthData(
    profileId: string,
    parsed: ParsedAppleHealthImport,
    options?: { autoMatch?: boolean; nowIso?: string },
  ): Promise<{
    workoutsAdded: number;
    workoutsUpdated: number;
    workoutsAutoLinked: number;
    dailyHealthUpserted: number;
  }> {
    const nowIso = options?.nowIso ?? new Date().toISOString();
    let workoutsAdded = 0;
    let workoutsUpdated = 0;
    let workoutsAutoLinked = 0;

    for (const wDraft of parsed.workouts) {
      const res = await this.upsertWatchWorkout(profileId, wDraft, {
        autoMatch: options?.autoMatch ?? true,
        nowIso,
      });
      if (res.created) workoutsAdded++;
      else workoutsUpdated++;
      if (res.matchedSessionId) workoutsAutoLinked++;
    }

    let dailyHealthUpserted = 0;
    for (const hDraft of parsed.dailyHealth) {
      await this.upsertDailyHealth(profileId, hDraft, nowIso);
      dailyHealthUpserted++;
    }

    return {
      workoutsAdded,
      workoutsUpdated,
      workoutsAutoLinked,
      dailyHealthUpserted,
    };
  }

  // ==================== PHASE 6B: DIET PDF & NUTRITION ADHERENCE ====================

  async listDietPlansByProfile(profileId: string): Promise<DietPlan[]> {
    const all = await this.adapter.getAll('dietPlans');
    return all
      .filter((d) => d.profileId === profileId)
      .sort((a, b) => {
        if (a.active !== b.active) return a.active ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }

  async getActiveDietPlan(profileId: string): Promise<DietPlan | undefined> {
    const plans = await this.listDietPlansByProfile(profileId);
    return plans.find((p) => p.active) ?? plans[0];
  }

  async saveDietPlan(
    profileId: string,
    draft: ParsedDietPlanDraft,
    options?: { setActive?: boolean; nowIso?: string },
  ): Promise<DietPlan> {
    const profile = await this.getProfile(profileId);
    if (!profile) {
      throw new Error(`El perfil "${profileId}" no existe.`);
    }

    const nowIso = options?.nowIso ?? new Date().toISOString();
    const shouldActivate = options?.setActive ?? true;

    if (shouldActivate) {
      const existing = await this.listDietPlansByProfile(profileId);
      for (const plan of existing) {
        if (plan.active) {
          await this.adapter.put('dietPlans', { ...plan, active: false, updatedAt: nowIso });
        }
      }
    }

    const record: DietPlan = {
      id: generateId('diet'),
      profileId,
      name: draft.name.trim() || 'Plan de Alimentación',
      fileName: draft.fileName,
      nutritionist: draft.nutritionist,
      planDate: draft.planDate,
      durationWeeks: draft.durationWeeks,
      goalType: draft.goalType,
      goalLabel: draft.goalLabel,
      targetCalories: draft.targetCalories,
      proteinGrams: draft.proteinGrams,
      carbsGrams: draft.carbsGrams,
      fatGrams: draft.fatGrams,
      macrosEstimatedFromEquivalents: draft.macrosEstimatedFromEquivalents,
      waterTargetLiters: draft.waterTargetLiters ?? 2.5,
      meals: draft.meals,
      supplements: draft.supplements,
      freeFoods: draft.freeFoods,
      guidelines: draft.guidelines,
      labStudiesNote: draft.labStudiesNote,
      anthropometry: draft.anthropometry,
      rawExtractedText: draft.rawExtractedText,
      active: shouldActivate,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await this.adapter.put('dietPlans', record);
    return record;
  }

  async updateDietPlan(
    planId: string,
    patch: Partial<Omit<DietPlan, 'id' | 'profileId' | 'createdAt'>>,
  ): Promise<DietPlan> {
    const existing = await this.adapter.getById('dietPlans', planId);
    if (!existing) {
      throw new Error(`Plan nutricional "${planId}" no encontrado.`);
    }

    const updated: DietPlan = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    await this.adapter.put('dietPlans', updated);
    return updated;
  }

  async setActiveDietPlan(profileId: string, planId: string): Promise<DietPlan> {
    const plans = await this.listDietPlansByProfile(profileId);
    const target = plans.find((p) => p.id === planId);
    if (!target) {
      throw new Error(`El plan nutricional "${planId}" no pertenece a este perfil.`);
    }
    const nowIso = new Date().toISOString();
    for (const plan of plans) {
      const nextActive = plan.id === planId;
      if (plan.active !== nextActive) {
        await this.adapter.put('dietPlans', { ...plan, active: nextActive, updatedAt: nowIso });
      }
    }
    return { ...target, active: true, updatedAt: nowIso };
  }

  async deleteDietPlan(planId: string): Promise<void> {
    const existing = await this.adapter.getById('dietPlans', planId);
    await this.adapter.delete('dietPlans', planId);
    if (existing?.active) {
      const remaining = await this.listDietPlansByProfile(existing.profileId);
      if (remaining.length > 0 && !remaining.some((p) => p.active)) {
        await this.adapter.put('dietPlans', {
          ...remaining[0]!,
          active: true,
          updatedAt: new Date().toISOString(),
        });
      }
    }
  }

  private async ensureDailyHealthEntry(
    profileId: string,
    date: string,
    nowIso = new Date().toISOString(),
  ): Promise<DailyHealthEntry> {
    const existingList = await this.listDailyHealthByProfile(profileId);
    const existing = existingList.find((h) => h.date === date);
    if (existing) return existing;
    return {
      id: `health:${profileId}:${date}`,
      profileId,
      date,
      sourceName: 'HealthHub',
      updatedAt: nowIso,
    };
  }

  async toggleDailyMeal(
    profileId: string,
    date: string,
    mealId: string,
    nowIso = new Date().toISOString(),
  ): Promise<DailyHealthEntry> {
    const entry = await this.ensureDailyHealthEntry(profileId, date, nowIso);
    const current = new Set(entry.completedMealIds ?? []);
    if (current.has(mealId)) current.delete(mealId);
    else current.add(mealId);
    const updated: DailyHealthEntry = {
      ...entry,
      completedMealIds: Array.from(current),
      updatedAt: nowIso,
    };
    await this.adapter.put('dailyHealth', updated);
    return updated;
  }

  async toggleDailySupplement(
    profileId: string,
    date: string,
    supplement: string,
    nowIso = new Date().toISOString(),
  ): Promise<DailyHealthEntry> {
    const entry = await this.ensureDailyHealthEntry(profileId, date, nowIso);
    const current = new Set(entry.completedSupplements ?? []);
    if (current.has(supplement)) current.delete(supplement);
    else current.add(supplement);
    const updated: DailyHealthEntry = {
      ...entry,
      completedSupplements: Array.from(current),
      updatedAt: nowIso,
    };
    await this.adapter.put('dailyHealth', updated);
    return updated;
  }

  async setDailyWaterLiters(
    profileId: string,
    date: string,
    waterLiters: number,
    nowIso = new Date().toISOString(),
  ): Promise<DailyHealthEntry> {
    const entry = await this.ensureDailyHealthEntry(profileId, date, nowIso);
    const safeLiters = Math.max(0, Math.min(10, Number(waterLiters.toFixed(2))));
    const updated: DailyHealthEntry = {
      ...entry,
      waterLiters: safeLiters,
      updatedAt: nowIso,
    };
    await this.adapter.put('dailyHealth', updated);
    return updated;
  }

  async toggleDailyFreeDay(
    profileId: string,
    date: string,
    nowIso = new Date().toISOString(),
  ): Promise<DailyHealthEntry> {
    const entry = await this.ensureDailyHealthEntry(profileId, date, nowIso);
    const updated: DailyHealthEntry = {
      ...entry,
      isFreeDay: !entry.isFreeDay,
      updatedAt: nowIso,
    };
    await this.adapter.put('dailyHealth', updated);
    return updated;
  }

  // ==================== PROGRESSION & PR INTEGRATION ====================

  /**
   * Calcula la recomendación de progresión para un ejercicio específico de un perfil,
   * consultando únicamente el historial de sesiones de ese perfil.
   */
  async getExerciseRecommendation(
    profileId: string,
    routineId: string,
    routineDayId: string,
    routineExerciseId: string,
    options?: { excludeSessionId?: string; completedOnly?: boolean; sessionDeload?: boolean },
  ): Promise<ProgressionRecommendation> {
    const [profile, routine] = await Promise.all([
      this.getProfile(profileId),
      this.getRoutine(routineId),
    ]);

    if (!profile) {
      throw new Error(`Perfil no encontrado: "${profileId}"`);
    }
    if (!routine || routine.profileId !== profileId) {
      throw new Error(`Rutina "${routineId}" no pertenece al perfil "${profileId}".`);
    }

    const day = routine.days.find((d) => d.id === routineDayId);
    const routineExercise = day?.exercises.find((e) => e.id === routineExerciseId);
    if (!routineExercise) {
      throw new Error(`Ejercicio de rutina "${routineExerciseId}" no encontrado.`);
    }

    const [exercise, profileSessions] = await Promise.all([
      this.getExercise(routineExercise.exerciseId),
      this.listSessionsByProfile(profileId, {
        completedOnly: options?.completedOnly ?? true,
      }),
    ]);

    const recentSessions: SetLog[][] = [];
    for (const session of profileSessions) {
      if (options?.excludeSessionId && session.id === options.excludeSessionId) continue;
      // Ignora sesiones de descarga puntual para no distorsionar la progresión normal (Q6)
      if (session.isDeload) continue;

      const byRoutineEx = session.sets.filter(
        (s) =>
          s.routineExerciseId === routineExercise.id &&
          s.exerciseId === routineExercise.exerciseId &&
          s.type !== 'warmup',
      );
      if (byRoutineEx.length > 0) {
        recentSessions.push(byRoutineEx);
        continue;
      }

      // Fallback dentro del mismo perfil si cambió la rutina o el slot pero usó el mismo ejercicio
      const byExerciseId = session.sets.filter(
        (s) => s.exerciseId === routineExercise.exerciseId && s.type !== 'warmup',
      );
      if (byExerciseId.length > 0) {
        recentSessions.push(byExerciseId);
      }
    }

    return evaluateProgression({
      routineExercise,
      exercise,
      unit: profile.weightUnit,
      rpeTolerance: profile.rpeTolerance,
      sessionDeload: options?.sessionDeload,
      profileBodyweight: profile.bodyweight,
      recentSessions,
    });
  }

  async getProfilePrScoreboard(profileId: string): Promise<PRRecord[]> {
    const sessions = await this.listSessionsByProfile(profileId);
    return computePrScoreboard(sessions, profileId);
  }

  // ==================== SNAPSHOT HELPERS ====================

  async getSnapshot(): Promise<AppDatabaseSnapshot> {
    const [
      profiles,
      exercises,
      routines,
      sessions,
      watchWorkouts,
      dailyHealth,
      dietPlans,
      activeProfileId,
    ] = await Promise.all([
      this.listProfiles(),
      this.adapter.getAll('exercises'),
      this.adapter.getAll('routines'),
      this.adapter.getAll('sessions'),
      this.adapter.getAll('watchWorkouts'),
      this.adapter.getAll('dailyHealth'),
      this.adapter.getAll('dietPlans'),
      this.getActiveProfileId(),
    ]);

    return {
      schemaVersion: DB_SCHEMA_VERSION,
      activeProfileId,
      profiles,
      exercises,
      routines,
      sessions,
      watchWorkouts,
      dailyHealth,
      dietPlans,
    };
  }

  async replaceSnapshot(snapshot: AppDatabaseSnapshot): Promise<void> {
    await this.adapter.replaceAll(snapshot);
  }
}
