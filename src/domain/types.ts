export type WeightUnit = 'kg' | 'lb';

export type MuscleGroup =
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'rear_delts'
  | 'biceps'
  | 'triceps'
  | 'forearms'
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'adductors'
  | 'abductors'
  | 'calves'
  | 'abs'
  | 'lower_back'
  | 'neck';

export type Equipment =
  | 'barbell'
  | 'dumbbell'
  | 'cable'
  | 'machine'
  | 'bodyweight'
  | 'smith'
  | 'ez_bar'
  | 'rings'
  | 'plate';

export interface Profile {
  id: string;
  name: string;
  accentColor: string;
  weightUnit: WeightUnit;
  /** Tolerancia superior sobre targetRpe antes de frenar la progresión (default: 0.5). */
  rpeTolerance: number;
  /** Peso corporal de referencia para calcular carga total en calistenia lastrada (Q4 Beast Slayer). */
  bodyweight?: number;
  createdAt: string;
}

export interface Exercise {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
  equipment: Equipment;
  defaultIncrementKg: number;
  defaultIncrementLb: number;
  /** Si es true, suma peso corporal + lastre para trackear carga total real (Q4 Beast Slayer). */
  isWeightedCalisthenics?: boolean;
  isCustom?: boolean;
  notes?: string;
}

export type RaiderWaveType = 'press' | 'deadlift' | 'squat' | 'custom';

export type LinearPeriodizationTemplate =
  | 'strength_singles_10w'
  | 'bodybuilding_amrap_10w'
  | 'short_cycle_6w';

export interface TripleProgressionStrategy {
  type: 'triple_progression';
  minSets: number;
  maxSets: number;
  minReps: number;
  maxReps: number;
  targetRpe: number;
  /** Permite indicar que la última serie busca superar maxReps (ej. 8-12+). */
  plusLastSet?: boolean;
  /**
   * Si es true, al subir de series reinicia el objetivo explícito a minReps.
   * Si es false (default), mantiene el rango minReps..maxReps hasta volver a llenar maxReps.
   */
  resetRepsOnSetIncrease?: boolean;
  /**
   * En Beast Slayer (Q1), la 3ra dimensión incluye calidad de repeticiones:
   * si hay series marcadas como 'sloppy', consolida el peso antes de subir.
   */
  requireCleanReps?: boolean;
}

export interface DoubleProgressionStrategy {
  type: 'double_progression';
  minSets: number;
  maxSets: number;
  minReps: number;
  maxReps: number;
  targetRpe: number;
  /** Exige calidad limpia (ej. Neck Isolation: ALL CLEAN REPS). */
  requireCleanReps?: boolean;
  /** Nota opcional para máquinas tipo "Ride The Stack" (Standing Calf Raise). */
  rideTheStackOption?: boolean;
}

export interface TopSetBackoffStrategy {
  type: 'top_set_backoff';
  waveType: RaiderWaveType;
  /** Semana actual del ciclo (1..12 en Raider 2025). */
  currentWeek: number;
  /** Porcentaje del top set para back-offs (default: 0.85). */
  backoffPercent: number;
  minBackoffSets: number;
  maxBackoffSets: number;
  /** Solo usados cuando waveType === 'custom'. */
  customTargetReps?: number;
  customBackoffReps?: number;
  customTargetRpe?: number;
}

export interface DynamicDoubleProgressionStrategy {
  type: 'dynamic_double';
  minSets: number;
  maxSets: number;
  minReps: number;
  maxReps: number;
  targetRpe: number;
  /**
   * En Beast Slayer (Q1), Dynamic Double Progression sube el peso de forma independiente
   * por serie cuando esa serie específica alcanza maxReps (default: true).
   */
  perSetProgression?: boolean;
}

export interface LinearPeriodizationStrategy {
  type: 'linear_periodization';
  template: LinearPeriodizationTemplate;
  /** Semana actual (1..10 en ciclos largos, 1..6 en ciclo corto). */
  currentWeek: number;
  /** 1RM estimado en la unidad del perfil para calcular %1RM exacto. */
  estimated1RM?: number;
  /** Q7: En extensiones de tríceps, terminar en Semana 5 salvo confianza total en codos. */
  stopAtWeek5ForElbows?: boolean;
}

export interface ClusterSetStrategy {
  type: 'cluster_set';
  /** Duración total del bloque de clusters (3-5 min / "una canción"). */
  durationMinutes: number;
  /** Rango inicial de RM para el set de arranque (10-15 RM). */
  initialRepMaxRange: { min: number; max: number };
  /** Mini-clusters de 3-5 reps con 5-10 s de descanso entre clusters. */
  clusterRepsRange: { min: number; max: number };
  intraRestSeconds: { min: number; max: number };
  targetRpe: number;
}

export interface TimedRepsChallengeStrategy {
  type: 'timed_reps';
  /** Ej. 30-40 o 30-50 reps totales lo más rápido posible. */
  minTotalReps: number;
  maxTotalReps: number;
  /** Tiempo de referencia en segundos (ej. 85s en Leg Extension, 106s en Lateral Raise). */
  targetTimeSeconds?: number;
  targetRpe: number;
}

export interface BeatTheBooksStrategy {
  type: 'beat_the_books';
  sets: number;
  targetReps: number;
  targetRpe: number;
}

export interface AscendingSetsStrategy {
  type: 'ascending_sets';
  minSets: number;
  maxSets: number;
  targetReps: number;
  /** Q11: Pump Blast = series ascendentes con descansos cortos hasta congestión. */
  isPumpBlast?: boolean;
  targetRpe: number;
}

export interface AmrapSetsStrategy {
  type: 'amrap_sets';
  sets: number;
  /** Referencia opcional de reps mínimas objetivo por serie (ej. 10). */
  minTargetReps?: number;
  targetRpe: number;
}

export interface AmrapTwoThirdsStrategy {
  type: 'amrap_two_thirds';
  sets: number;
  /** Referencia inicial para el AMRAP de la serie 1 (ej. 12 RM). */
  initialAmrapTargetReps: number;
  /** Marca AMRAP de semana 1 que deben igualar las series 2 y 3 para subir peso. */
  baselineAmrapReps?: number;
  targetRpe: number;
}

export interface MyorepMatchStrategy {
  type: 'myorep_match';
  topSets: number;
  matchSets: number;
  minReps: number;
  maxReps: number;
  targetRpe: number;
}

export type ProgressionStrategy =
  | TripleProgressionStrategy
  | DoubleProgressionStrategy
  | TopSetBackoffStrategy
  | DynamicDoubleProgressionStrategy
  | LinearPeriodizationStrategy
  | ClusterSetStrategy
  | TimedRepsChallengeStrategy
  | BeatTheBooksStrategy
  | AscendingSetsStrategy
  | AmrapSetsStrategy
  | AmrapTwoThirdsStrategy
  | MyorepMatchStrategy;

export interface RoutineExercise {
  id: string;
  exerciseId: string;
  /** Nombre personalizado opcional (ej. "Press plano con pausa" o variante elegida). */
  customLabel?: string;
  section?: string;
  order: number;
  progression: ProgressionStrategy;
  /** Incremento de peso personalizado; si se omite usa el del catálogo según unidad. */
  weightIncrement?: number;
  /** Peso inicial de referencia (kg/lb) precargado si aún no hay historial de sesiones. */
  initialWeightKg?: number;
  initialWeightLb?: number;
  /** Reps iniciales registradas en la plantilla (ej. hoja personal Beast Slayer). */
  initialRepsPreset?: number;
  /** Tiempo inicial de referencia en segundos para retos timed_reps. */
  initialTimeSeconds?: number;
  restSeconds: number;
  supersetGroup?: string;
  /** Ejercicios Floater: superserie libre con cualquier ejercicio excepto Bench/Squat. */
  isFloater?: boolean;
  floaterRestriction?: string;
  /** Parte de un circuito sin descanso entre ejercicios (ej. Day 3 Pecasaurus Rex / Sharms). */
  isCircuit?: boolean;
  /** Si es true, invita a cronometrar y anotar el tiempo total del circuito. */
  trackCircuitTime?: boolean;
  /** Mostrar recordatorio de rehidratación / nutrición intra-entreno antes de este ejercicio. */
  rehydrateBefore?: boolean;
  /** Opciones alternativas de progresión documentadas en la hoja (ej. "DDP o LP"). */
  alternativeProgression?: string;
  /** Enlace de referencia de técnica (YouTube) extraído de la rutina. */
  videoUrl?: string;
  notes?: string;
}

export interface RoutineDay {
  id: string;
  name: string;
  order: number;
  /** Duración objetivo del cronómetro de sesión tras calentar (Tip 1 Beast Slayer: 60-90 min). */
  targetDurationMinutes?: { min: number; max: number };
  /** Días de descanso sugeridos después de esta sesión. */
  restDaysAfter?: number;
  /** Indicaciones de cardio final (ej. "Cardio más largo de lo normal: Zona 2"). */
  cardioNote?: string;
  exercises: RoutineExercise[];
}

export interface Routine {
  id: string;
  profileId: string;
  name: string;
  description?: string;
  scheduleNote?: string;
  active: boolean;
  days: RoutineDay[];
  createdAt: string;
  updatedAt: string;
}

export type SetType =
  | 'warmup'
  | 'working'
  | 'top_set'
  | 'backoff'
  | 'myorep_match'
  | 'cluster'
  | 'timed_challenge';

export type RepQuality = 'clean' | 'sloppy';

export interface SetLog {
  id: string;
  routineExerciseId: string;
  exerciseId: string;
  setIndex: number;
  type: SetType;
  /** Peso efectivo total (en calistenia lastrada equivale a bodyweight + addedWeight). */
  weight: number;
  /** Peso corporal usado en esta serie (si es calistenia lastrada, Q4). */
  bodyweight?: number;
  /** Lastre añadido en cinturón/chaleco (si es calistenia lastrada, Q4). */
  addedWeight?: number;
  reps: number;
  /** Escala 6.0 - 10.0 en incrementos de 0.5. */
  rpe?: number;
  /** Calidad técnica de la serie (Q1 Triple Progression & ALL CLEAN REPS). */
  repQuality?: RepQuality;
  /** Duración en segundos para timed_reps (30-40/30-50 rápido) o cluster_set (3-5 min). */
  durationSeconds?: number;
  notes?: string;
  completedAt: string;
}

export interface WorkoutSession {
  id: string;
  profileId: string;
  routineId: string;
  routineDayId: string;
  startedAt: string;
  completedAt?: string;
  unit: WeightUnit;
  cycleWeek?: number;
  /** Modo Descarga puntual (-10% carga y menos series, Q6 Beast Slayer). */
  isDeload?: boolean;
  /** Tiempo total cronometrado tras calentamiento en segundos (Tip 1 Beast Slayer). */
  elapsedSeconds?: number;
  notes?: string;
  sets: SetLog[];
}

export type ProgressionAction =
  | 'start_baseline'
  | 'increase_reps'
  | 'increase_sets'
  | 'increase_weight'
  | 'increase_weight_per_set'
  | 'improve_rep_quality'
  | 'beat_time'
  | 'fast_track_weight'
  | 'advance_week'
  | 'hold'
  | 'deload';

export interface SessionRpeMetrics {
  avgRpe: number | null;
  maxRpe: number | null;
  lastSetRpe: number | null;
  workingSetsCount: number;
  minRepsHit: number | null;
  maxRepsHit: number | null;
  totalReps: number;
  rpe10BrakeTriggered: boolean;
  hasSloppyReps?: boolean;
  bestDurationSeconds?: number | null;
}

export interface ProgressionRecommendation {
  action: ProgressionAction;
  strategy: ProgressionStrategy['type'];
  suggestedWeight: number | null;
  /** Para Dynamic Double Progression: peso sugerido individual para cada serie (Q1). */
  suggestedPerSetWeights?: number[];
  suggestedBackoffWeight?: number | null;
  suggestedSets: number;
  suggestedBackoffSets?: number;
  suggestedRepRange: { min: number; max: number };
  suggestedBackoffReps?: number;
  suggestedTargetRpe: number;
  suggestedPercent1RM?: number;
  suggestedDurationSeconds?: number;
  nextWeek?: number;
  isDeloadApplied?: boolean;
  /** Indica estancamiento reciente: sugiere pasar el checklist de auditoría de 7 puntos (Q3). */
  suggestVolumeAudit?: boolean;
  metrics: SessionRpeMetrics;
  reason: string;
  coachNote?: string;
}

export const PR_REP_BENCHMARKS = [1, 2, 3, 4, 5, 8, 10, 12, 15, 20] as const;
export type PrRepBenchmark = (typeof PR_REP_BENCHMARKS)[number];

export interface PRRecord {
  profileId: string;
  exerciseId: string;
  reps: PrRepBenchmark;
  weight: number;
  unit: WeightUnit;
  date: string;
  sessionId: string;
  estimated1RM: number;
}

// ==================== PHASE 6A: HEALTHHUB (APPLE WATCH & SLEEP) ====================

export type SleepQuality = 'poor' | 'fair' | 'good' | 'optimal';

export type HealthImportSource =
  | 'apple_shortcuts'
  | 'health_auto_export'
  | 'apple_health_xml'
  | 'csv'
  | 'manual';

export interface AppleWatchWorkout {
  id: string;
  profileId: string;
  /** Clave determinista para evitar duplicados al re-importar desde Apple Watch / Atajos. */
  externalId?: string;
  /** Tipo de actividad (ej. "Traditional Strength Training", "HIIT", "Walking"). */
  activityType: string;
  startedAt: string;
  endedAt?: string;
  durationSeconds: number;
  activeCalories?: number;
  totalCalories?: number;
  avgHeartRate?: number;
  maxHeartRate?: number;
  minHeartRate?: number;
  distanceKm?: number;
  sourceName?: string;
  /** ID de la sesión de START RPE dentro del mismo perfil con la que se relaciona. */
  linkedSessionId?: string;
  notes?: string;
  importedAt: string;
}

export interface DailyHealthEntry {
  id: string;
  profileId: string;
  /** Fecha local YYYY-MM-DD (clave única por perfil). */
  date: string;
  /** Minutos totales dormidos (Apple Watch / Apple Salud). */
  sleepDurationMinutes?: number;
  sleepInBedMinutes?: number;
  sleepDeepMinutes?: number;
  sleepRemMinutes?: number;
  sleepCoreMinutes?: number;
  sleepAwakeMinutes?: number;
  sleepQuality?: SleepQuality;
  /** Frecuencia cardíaca en reposo (bpm). */
  restingHeartRate?: number;
  /** Variabilidad de la frecuencia cardíaca SDNN (ms). */
  hrvMs?: number;
  steps?: number;
  activeCalories?: number;
  bodyweight?: number;
  bodyweightUnit?: WeightUnit;
  /** Fase 6B: adherencia diaria del plan nutricional activo. */
  completedMealIds?: string[];
  completedSupplements?: string[];
  waterLiters?: number;
  isFreeDay?: boolean;
  sourceName?: string;
  notes?: string;
  updatedAt: string;
}

// ==================== PHASE 6B: DIET PDF & NUTRITION PLAN ====================

export type DietGoalType = 'fat_loss' | 'maintenance' | 'muscle_gain' | 'recomp';

export interface DietEquivalents {
  vegetables?: number;
  fruits?: number;
  cereals?: number;
  protein?: number;
  fats?: number;
}

export interface DietMeal {
  id: string;
  order: number;
  name: string;
  timeWindow?: string;
  equivalents?: DietEquivalents;
  items: string[];
  notes?: string;
}

export interface AnthropometrySnapshot {
  date?: string;
  waistCm?: number;
  quadCm?: number;
  hipCm?: number;
  armFlexCm?: number;
  weightKg?: number;
  skinfoldsMm?: Record<string, number>;
}

export interface DietPlan {
  id: string;
  profileId: string;
  name: string;
  fileName?: string;
  nutritionist?: string;
  planDate?: string;
  durationWeeks?: number;
  goalType: DietGoalType;
  goalLabel: string;
  targetCalories?: number;
  /** Macros objetivo en gramos (extraídos o estimados de equivalentes SMAE; siempre editables). */
  proteinGrams?: number;
  carbsGrams?: number;
  fatGrams?: number;
  macrosEstimatedFromEquivalents?: boolean;
  waterTargetLiters?: number;
  meals: DietMeal[];
  supplements: string[];
  freeFoods?: string[];
  guidelines?: string[];
  labStudiesNote?: string;
  anthropometry?: AnthropometrySnapshot;
  rawExtractedText?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}


