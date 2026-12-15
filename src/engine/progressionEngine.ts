import {
  calculateBackoffWeight,
  defaultRoundingStep,
  estimate1RM,
  normalizeRpe,
  roundToStep,
} from '../domain/rpe.ts';
import type {
  AmrapSetsStrategy,
  AmrapTwoThirdsStrategy,
  AscendingSetsStrategy,
  BeatTheBooksStrategy,
  ClusterSetStrategy,
  DoubleProgressionStrategy,
  DynamicDoubleProgressionStrategy,
  Exercise,
  LinearPeriodizationStrategy,
  MyorepMatchStrategy,
  ProgressionRecommendation,
  RoutineExercise,
  SessionRpeMetrics,
  SetLog,
  TimedRepsChallengeStrategy,
  TopSetBackoffStrategy,
  TripleProgressionStrategy,
  WeightUnit,
} from '../domain/types.ts';
import {
  getLinearPeriodizationPrescription,
  getNextLpWeek,
} from './beastSlayerWaves.ts';
import { getNextRaiderWeek, getRaiderWavePrescription } from './raiderWaves.ts';

export interface ProgressionInput {
  routineExercise: RoutineExercise;
  exercise?: Exercise;
  unit: WeightUnit;
  /** Tolerancia superior sobre targetRpe antes de bloquear progresión (default: 0.5). */
  rpeTolerance?: number;
  /** Si es true, aplica Modo Descarga de Beast Slayer (Q6: -10% peso y menos series). */
  sessionDeload?: boolean;
  /** Peso corporal de referencia del perfil para calistenia lastrada (Q4). */
  profileBodyweight?: number;
  /**
   * Historial de sesiones recientes para este ejercicio ordenadas de la más reciente [0]
   * a la más antigua [n-1]. Cada elemento contiene los SetLog de esa sesión.
   */
  recentSessions: SetLog[][];
}

const DEFAULT_RPE_TOLERANCE = 0.5;
const FAST_TRACK_RPE_MARGIN = 1.5;
const DELOAD_FACTOR = 0.9; // Q6 Beast Slayer: ~10% de descarga redondeada al incremento

/**
 * Q4 Beast Slayer: en calistenia lastrada combina peso corporal + lastre para
 * reflejar la carga total real frente a fluctuaciones de peso corporal.
 */
export function getEffectiveSetWeight(set: SetLog): number {
  if (typeof set.bodyweight === 'number' && typeof set.addedWeight === 'number') {
    return Number((set.bodyweight + set.addedWeight).toFixed(2));
  }
  return set.weight;
}

function getEffectiveSets(sets: SetLog[]): SetLog[] {
  return sets
    .filter((s) => s.type !== 'warmup')
    .sort((a, b) => a.setIndex - b.setIndex);
}

export function computeSessionRpeMetrics(
  sets: SetLog[],
  targetRpe: number,
): SessionRpeMetrics {
  const working = getEffectiveSets(sets);
  if (working.length === 0) {
    return {
      avgRpe: null,
      maxRpe: null,
      lastSetRpe: null,
      workingSetsCount: 0,
      minRepsHit: null,
      maxRepsHit: null,
      totalReps: 0,
      rpe10BrakeTriggered: false,
      hasSloppyReps: false,
      bestDurationSeconds: null,
    };
  }

  const rpeValues = working
    .map((s) => (typeof s.rpe === 'number' ? normalizeRpe(s.rpe) : null))
    .filter((v): v is number => v !== null);

  const avgRpe =
    rpeValues.length > 0
      ? Number((rpeValues.reduce((acc, v) => acc + v, 0) / rpeValues.length).toFixed(2))
      : null;

  const maxRpe = rpeValues.length > 0 ? Math.max(...rpeValues) : null;
  const lastSet = working[working.length - 1];
  const lastSetRpe =
    lastSet && typeof lastSet.rpe === 'number' ? normalizeRpe(lastSet.rpe) : null;

  const repsList = working.map((s) => s.reps);
  const minRepsHit = Math.min(...repsList);
  const maxRepsHit = Math.max(...repsList);
  const totalReps = repsList.reduce((acc, r) => acc + r, 0);

  // Regla de seguridad: freno si la última serie efectiva toca RPE 10 (salvo que el objetivo sea RPE 10)
  const rpe10BrakeTriggered =
    targetRpe < 10 && lastSetRpe !== null && lastSetRpe >= 10;

  const hasSloppyReps = working.some((s) => s.repQuality === 'sloppy');
  const durations = working
    .map((s) => s.durationSeconds)
    .filter((d): d is number => typeof d === 'number' && d > 0);
  const bestDurationSeconds = durations.length > 0 ? Math.min(...durations) : null;

  return {
    avgRpe,
    maxRpe,
    lastSetRpe,
    workingSetsCount: working.length,
    minRepsHit,
    maxRepsHit,
    totalReps,
    rpe10BrakeTriggered,
    hasSloppyReps,
    bestDurationSeconds,
  };
}

function resolveIncrement(
  routineExercise: RoutineExercise,
  exercise: Exercise | undefined,
  unit: WeightUnit,
): number {
  if (typeof routineExercise.weightIncrement === 'number' && routineExercise.weightIncrement > 0) {
    return routineExercise.weightIncrement;
  }
  if (exercise) {
    return unit === 'kg' ? exercise.defaultIncrementKg : exercise.defaultIncrementLb;
  }
  return defaultRoundingStep(unit);
}

function resolveInitialWeight(
  routineExercise: RoutineExercise,
  unit: WeightUnit,
  exercise?: Exercise,
  profileBodyweight?: number,
): number | null {
  let base: number | null = null;
  if (unit === 'kg') {
    if (typeof routineExercise.initialWeightKg === 'number') base = routineExercise.initialWeightKg;
    else if (typeof routineExercise.initialWeightLb === 'number') {
      base = roundToStep(routineExercise.initialWeightLb * 0.453592, 2.5);
    }
  } else {
    if (typeof routineExercise.initialWeightLb === 'number') base = routineExercise.initialWeightLb;
    else if (typeof routineExercise.initialWeightKg === 'number') {
      base = roundToStep(routineExercise.initialWeightKg * 2.20462, 5);
    }
  }

  if (exercise?.isWeightedCalisthenics && typeof profileBodyweight === 'number' && profileBodyweight > 0) {
    return Number((profileBodyweight + (base ?? 0)).toFixed(2));
  }
  return base;
}

function getWorkingWeight(workingSets: SetLog[]): number {
  return Math.max(...workingSets.map((s) => getEffectiveSetWeight(s)));
}

function hasConsecutiveOvershoot(
  recentSessions: SetLog[][],
  targetRpe: number,
  tolerance: number,
): boolean {
  if (recentSessions.length < 2) return false;
  const firstTwo = recentSessions.slice(0, 2);
  return firstTwo.every((sessionSets) => {
    const m = computeSessionRpeMetrics(sessionSets, targetRpe);
    if (m.workingSetsCount === 0) return false;
    const avgOver = m.avgRpe !== null && m.avgRpe > targetRpe + tolerance;
    return avgOver || m.rpe10BrakeTriggered;
  });
}

function detectStagnation(recentSessions: SetLog[][]): boolean {
  if (recentSessions.length < 2) return false;
  const latest = getEffectiveSets(recentSessions[0] ?? []);
  const prev = getEffectiveSets(recentSessions[1] ?? []);
  if (latest.length === 0 || prev.length === 0) return false;

  const latestMaxW = getWorkingWeight(latest);
  const prevMaxW = getWorkingWeight(prev);
  const latestReps = latest.reduce((acc, s) => acc + s.reps, 0);
  const prevReps = prev.reduce((acc, s) => acc + s.reps, 0);

  return latestMaxW <= prevMaxW && latestReps <= prevReps;
}

function computeDeloadWeight(
  currentWeight: number,
  increment: number,
  unit: WeightUnit,
): number {
  const step = Math.min(increment, defaultRoundingStep(unit)) || defaultRoundingStep(unit);
  const reduced = roundToStep(currentWeight * DELOAD_FACTOR, step);
  if (reduced >= currentWeight && currentWeight > 0) {
    return Math.max(0, Number((currentWeight - increment).toFixed(2)));
  }
  return reduced;
}

function applySessionDeloadModifier(
  rec: ProgressionRecommendation,
  input: ProgressionInput,
): ProgressionRecommendation {
  if (!input.sessionDeload) return rec;
  const increment = resolveIncrement(input.routineExercise, input.exercise, input.unit);
  const deloadWeight =
    rec.suggestedWeight !== null && rec.suggestedWeight > 0
      ? computeDeloadWeight(rec.suggestedWeight, increment, input.unit)
      : rec.suggestedWeight;

  const deloadPerSetWeights = rec.suggestedPerSetWeights?.map((w) =>
    w > 0 ? computeDeloadWeight(w, increment, input.unit) : w,
  );

  const deloadSets = Math.max(1, rec.suggestedSets > 2 ? rec.suggestedSets - 1 : rec.suggestedSets);

  return {
    ...rec,
    action: 'deload',
    suggestedWeight: deloadWeight,
    suggestedPerSetWeights: deloadPerSetWeights,
    suggestedSets: deloadSets,
    suggestedTargetRpe: Math.min(rec.suggestedTargetRpe, 7.0),
    isDeloadApplied: true,
    reason: `Modo Descarga activo (-10% carga y menos series): trabaja con ${deloadWeight ?? 'carga reducida'}${deloadWeight !== null ? ` ${input.unit}` : ''} × ${deloadSets} serie(s) a RPE ~6–7.`,
    coachNote:
      'Q6 Beast Slayer: descarga solo las sesiones que se sientan pesadas o molestas, sin necesidad de descargar toda la semana.',
  };
}

function evaluateTripleProgression(
  strategy: TripleProgressionStrategy,
  input: ProgressionInput,
): ProgressionRecommendation {
  const tolerance = input.rpeTolerance ?? DEFAULT_RPE_TOLERANCE;
  const increment = resolveIncrement(input.routineExercise, input.exercise, input.unit);
  const latestRaw = input.recentSessions[0] ?? [];
  const working = getEffectiveSets(latestRaw);
  const metrics = computeSessionRpeMetrics(latestRaw, strategy.targetRpe);

  if (working.length === 0) {
    const baselineWeight = resolveInitialWeight(
      input.routineExercise,
      input.unit,
      input.exercise,
      input.profileBodyweight,
    );
    return {
      action: 'start_baseline',
      strategy: strategy.type,
      suggestedWeight: baselineWeight,
      suggestedSets: strategy.minSets,
      suggestedRepRange: { min: strategy.minReps, max: strategy.maxReps },
      suggestedTargetRpe: strategy.targetRpe,
      metrics,
      reason:
        baselineWeight !== null
          ? `Sesión inicial: empieza con ${baselineWeight} ${input.unit} × ${strategy.minSets} series de ${strategy.minReps}–${strategy.maxReps}${strategy.plusLastSet ? '+' : ''} reps a RPE ${strategy.targetRpe}.`
          : `Sesión inicial: busca un peso que te permita ${strategy.minSets} series de ${strategy.minReps}–${strategy.maxReps}${strategy.plusLastSet ? '+' : ''} reps a RPE ${strategy.targetRpe}.`,
    };
  }

  const currentWeight = getWorkingWeight(working);
  const currentSets = Math.min(strategy.maxSets, Math.max(strategy.minSets, working.length));
  const minRepsHit = metrics.minRepsHit ?? 0;
  const stalled = detectStagnation(input.recentSessions);

  // 1. Descarga puntual por fatiga severa o 2 sesiones seguidas excediendo RPE
  const severeFatigue =
    metrics.avgRpe !== null && metrics.avgRpe >= 9.5 && minRepsHit < strategy.minReps;
  const repeatedOvershoot = hasConsecutiveOvershoot(
    input.recentSessions,
    strategy.targetRpe,
    tolerance,
  );

  if (severeFatigue || repeatedOvershoot) {
    const deloadWeight = computeDeloadWeight(currentWeight, increment, input.unit);
    return {
      action: 'deload',
      strategy: strategy.type,
      suggestedWeight: deloadWeight,
      suggestedSets: strategy.minSets,
      suggestedRepRange: { min: strategy.minReps, max: strategy.maxReps },
      suggestedTargetRpe: strategy.targetRpe,
      suggestVolumeAudit: stalled,
      metrics,
      reason: severeFatigue
        ? `Fatiga alta (RPE promedio ${metrics.avgRpe} sin alcanzar ${strategy.minReps} reps). Descarga puntual a ${deloadWeight} ${input.unit} × ${strategy.minSets} series para recuperar calidad.`
        : `Dos sesiones seguidas por encima del RPE objetivo (${strategy.targetRpe}). Descarga puntual a ${deloadWeight} ${input.unit} × ${strategy.minSets} series.`,
      coachNote: stalled
        ? 'Antes de añadir volumen, revisa el checklist de auditoría de 7 puntos (comida, sueño, agua, esfuerzo y frescura de la variante).'
        : undefined,
    };
  }

  // 2. Freno de seguridad: última serie efectiva en RPE 10
  if (metrics.rpe10BrakeTriggered) {
    return {
      action: 'hold',
      strategy: strategy.type,
      suggestedWeight: currentWeight,
      suggestedSets: currentSets,
      suggestedRepRange: { min: strategy.minReps, max: strategy.maxReps },
      suggestedTargetRpe: strategy.targetRpe,
      suggestVolumeAudit: stalled,
      metrics,
      reason: `Freno de seguridad: la última serie llegó a RPE 10. Mantén ${currentWeight} ${input.unit} × ${currentSets} series hasta completarlo con al menos 1–2 reps en recámara.`,
    };
  }

  // 3. Salto acelerado si el peso quedó demasiado ligero (RPE <= objetivo - 1.5)
  if (
    metrics.avgRpe !== null &&
    metrics.avgRpe <= strategy.targetRpe - FAST_TRACK_RPE_MARGIN &&
    minRepsHit >= strategy.minReps &&
    !metrics.hasSloppyReps
  ) {
    const nextWeight = Number((currentWeight + increment).toFixed(2));
    return {
      action: 'fast_track_weight',
      strategy: strategy.type,
      suggestedWeight: nextWeight,
      suggestedSets: currentSets,
      suggestedRepRange: { min: strategy.minReps, max: strategy.maxReps },
      suggestedTargetRpe: strategy.targetRpe,
      metrics,
      reason: `RPE promedio muy bajo (${metrics.avgRpe} vs objetivo ${strategy.targetRpe}): el peso quedó ligero. Sube directo a ${nextWeight} ${input.unit}.`,
    };
  }

  // 4. Consolidar si se excedió el RPE promedio o no se alcanzó el piso de reps
  if (
    (metrics.avgRpe !== null && metrics.avgRpe > strategy.targetRpe + tolerance) ||
    minRepsHit < strategy.minReps
  ) {
    return {
      action: 'hold',
      strategy: strategy.type,
      suggestedWeight: currentWeight,
      suggestedSets: currentSets,
      suggestedRepRange: { min: strategy.minReps, max: strategy.maxReps },
      suggestedTargetRpe: strategy.targetRpe,
      suggestVolumeAudit: stalled,
      metrics,
      reason:
        minRepsHit < strategy.minReps
          ? `Al menos una serie quedó por debajo del mínimo (${minRepsHit} < ${strategy.minReps} reps). Repite ${currentWeight} ${input.unit} × ${currentSets} series.`
          : `RPE promedio (${metrics.avgRpe}) por encima del rango objetivo (≤ ${strategy.targetRpe + tolerance}). Consolida ${currentWeight} ${input.unit} × ${currentSets} series antes de progresar.`,
      coachNote: stalled
        ? 'Llevas 2+ sesiones sin subir reps/peso: pasa la auditoría de 7 puntos antes de añadir +1 serie.'
        : undefined,
    };
  }

  // 5. En zona óptima de RPE: aplicar Triple Progresión (Reps -> Calidad/Series -> Peso)
  const allSetsAtCeiling = minRepsHit >= strategy.maxReps;

  // Paso 1: Subir repeticiones dentro del rango
  if (!allSetsAtCeiling) {
    return {
      action: 'increase_reps',
      strategy: strategy.type,
      suggestedWeight: currentWeight,
      suggestedSets: currentSets,
      suggestedRepRange: { min: strategy.minReps, max: strategy.maxReps },
      suggestedTargetRpe: strategy.targetRpe,
      suggestVolumeAudit: stalled,
      metrics,
      reason: `Buen control de RPE${metrics.avgRpe !== null ? ` (${metrics.avgRpe})` : ''}. Mantén ${currentWeight} ${input.unit} × ${currentSets} series y busca sumar +1 rep en las series que aún no llegan a ${strategy.maxReps}.`,
    };
  }

  // Paso 1.5 (Q1 Beast Slayer — Calidad de repetición como eje de Triple Progresión)
  if (metrics.hasSloppyReps) {
    return {
      action: 'improve_rep_quality',
      strategy: strategy.type,
      suggestedWeight: currentWeight,
      suggestedSets: currentSets,
      suggestedRepRange: { min: strategy.minReps, max: strategy.maxReps },
      suggestedTargetRpe: strategy.targetRpe,
      metrics,
      reason: `Llegaste al techo de ${strategy.maxReps} reps con ${currentWeight} ${input.unit}, pero marcaste reps con técnica sucia. Repite este peso y limpia la calidad antes de subir.`,
      coachNote: 'Q1 Triple Progresión: progresar la calidad técnica en el techo de reps cuenta como sobrecarga real.',
    };
  }

  // Paso 2: Todas las series alcanzaron maxReps y todavía caben más series
  if (currentSets < strategy.maxSets) {
    const nextSets = currentSets + 1;
    const nextRepRange = strategy.resetRepsOnSetIncrease
      ? { min: strategy.minReps, max: strategy.minReps }
      : { min: strategy.minReps, max: strategy.maxReps };

    return {
      action: 'increase_sets',
      strategy: strategy.type,
      suggestedWeight: currentWeight,
      suggestedSets: nextSets,
      suggestedRepRange: nextRepRange,
      suggestedTargetRpe: strategy.targetRpe,
      metrics,
      reason: `Completaste ${currentSets}×${strategy.maxReps}${strategy.plusLastSet ? '+' : ''} en RPE objetivo${metrics.avgRpe !== null ? ` (${metrics.avgRpe})` : ''}. Sube a ${nextSets} series con ${currentWeight} ${input.unit}.`,
    };
  }

  // Paso 3: Máximo de series y reps completados -> Subir peso y reiniciar a minSets
  const nextWeight = Number((currentWeight + increment).toFixed(2));
  return {
    action: 'increase_weight',
    strategy: strategy.type,
    suggestedWeight: nextWeight,
    suggestedSets: strategy.minSets,
    suggestedRepRange: { min: strategy.minReps, max: strategy.maxReps },
    suggestedTargetRpe: strategy.targetRpe,
    metrics,
    reason: `Dominaste ${strategy.maxSets}×${strategy.maxReps} con ${currentWeight} ${input.unit}. Sube carga a ${nextWeight} ${input.unit} y reinicia en ${strategy.minSets} series de ${strategy.minReps}–${strategy.maxReps} reps.`,
  };
}

function evaluateDoubleProgression(
  strategy: DoubleProgressionStrategy,
  input: ProgressionInput,
): ProgressionRecommendation {
  // Double Progression clásica: fija series activas y sube peso cuando TODAS las series llenan maxReps limpiamente
  const asTriple: TripleProgressionStrategy = {
    type: 'triple_progression',
    minSets: strategy.minSets,
    maxSets: strategy.minSets,
    minReps: strategy.minReps,
    maxReps: strategy.maxReps,
    targetRpe: strategy.targetRpe,
    requireCleanReps: strategy.requireCleanReps,
  };
  const base = evaluateTripleProgression(asTriple, input);
  let coachNote = base.coachNote;
  if (strategy.requireCleanReps && !coachNote) {
    coachNote = 'Todas las repeticiones deben ser limpias y controladas (ALL CLEAN REPS) antes de subir peso.';
  } else if (strategy.rideTheStackOption && !coachNote) {
    coachNote = 'Opción alternativa: "Ride The Stack" si ya dominas el bloque de placas.';
  }
  return {
    ...base,
    strategy: strategy.type,
    coachNote,
  };
}

/**
 * Q1 Beast Slayer: Dynamic Double Progression real por serie.
 * Cada serie individual sube de peso por separado en cuanto esa serie alcanza maxReps
 * (manteniendo el freno de seguridad RPE 10 y calidad técnica).
 */
function evaluateDynamicDouble(
  strategy: DynamicDoubleProgressionStrategy,
  input: ProgressionInput,
): ProgressionRecommendation {
  const perSet = strategy.perSetProgression !== false;
  if (!perSet) {
    const asDouble: DoubleProgressionStrategy = {
      type: 'double_progression',
      minSets: strategy.minSets,
      maxSets: strategy.maxSets,
      minReps: strategy.minReps,
      maxReps: strategy.maxReps,
      targetRpe: strategy.targetRpe,
    };
    return { ...evaluateDoubleProgression(asDouble, input), strategy: strategy.type };
  }

  const tolerance = input.rpeTolerance ?? DEFAULT_RPE_TOLERANCE;
  const increment = resolveIncrement(input.routineExercise, input.exercise, input.unit);
  const latestRaw = input.recentSessions[0] ?? [];
  const working = getEffectiveSets(latestRaw);
  const metrics = computeSessionRpeMetrics(latestRaw, strategy.targetRpe);

  if (working.length === 0) {
    const baselineWeight = resolveInitialWeight(
      input.routineExercise,
      input.unit,
      input.exercise,
      input.profileBodyweight,
    );
    const perSetWeights =
      baselineWeight !== null ? Array.from({ length: strategy.minSets }, () => baselineWeight) : undefined;
    return {
      action: 'start_baseline',
      strategy: strategy.type,
      suggestedWeight: baselineWeight,
      suggestedPerSetWeights: perSetWeights,
      suggestedSets: strategy.minSets,
      suggestedRepRange: { min: strategy.minReps, max: strategy.maxReps },
      suggestedTargetRpe: strategy.targetRpe,
      metrics,
      reason:
        baselineWeight !== null
          ? `Sesión inicial DDP: empieza con ${baselineWeight} ${input.unit} × ${strategy.minSets} series de ${strategy.minReps}–${strategy.maxReps} reps (deja 1–2 reps en recámara en semana 1).`
          : `Sesión inicial DDP: elige un peso para ${strategy.minSets} series de ${strategy.minReps}–${strategy.maxReps} reps a RPE ${strategy.targetRpe}.`,
      coachNote: 'Cada serie subirá de peso de forma independiente en cuanto alcance el techo de repeticiones.',
    };
  }

  const currentSets = Math.min(strategy.maxSets, Math.max(strategy.minSets, working.length));
  const currentWeights = working.map((s) => getEffectiveSetWeight(s));
  const topWeight = Math.max(...currentWeights);
  const minRepsHit = metrics.minRepsHit ?? 0;
  const stalled = detectStagnation(input.recentSessions);

  // 1. Descarga por fatiga severa o doble overshoot
  const severeFatigue =
    metrics.avgRpe !== null && metrics.avgRpe >= 9.5 && minRepsHit < strategy.minReps;
  const repeatedOvershoot = hasConsecutiveOvershoot(
    input.recentSessions,
    strategy.targetRpe,
    tolerance,
  );
  if (severeFatigue || repeatedOvershoot) {
    const deloadWeight = computeDeloadWeight(topWeight, increment, input.unit);
    return {
      action: 'deload',
      strategy: strategy.type,
      suggestedWeight: deloadWeight,
      suggestedPerSetWeights: currentWeights.map((w) => computeDeloadWeight(w, increment, input.unit)),
      suggestedSets: strategy.minSets,
      suggestedRepRange: { min: strategy.minReps, max: strategy.maxReps },
      suggestedTargetRpe: strategy.targetRpe,
      suggestVolumeAudit: stalled,
      metrics,
      reason: `Fatiga acumulada o doble exceso de RPE. Descarga puntual (~10%) a ${deloadWeight} ${input.unit} × ${strategy.minSets} series.`,
    };
  }

  // 2. Freno de seguridad RPE 10
  if (metrics.rpe10BrakeTriggered) {
    return {
      action: 'hold',
      strategy: strategy.type,
      suggestedWeight: topWeight,
      suggestedPerSetWeights: currentWeights,
      suggestedSets: currentSets,
      suggestedRepRange: { min: strategy.minReps, max: strategy.maxReps },
      suggestedTargetRpe: strategy.targetRpe,
      suggestVolumeAudit: stalled,
      metrics,
      reason: `Freno de seguridad: última serie en RPE 10. Mantén tus cargas actuales (${currentWeights.join(' / ')} ${input.unit}) hasta controlarlas con RIR 1–2.`,
    };
  }

  // 3. Salto acelerado si toda la sesión fue demasiado ligera
  if (
    metrics.avgRpe !== null &&
    metrics.avgRpe <= strategy.targetRpe - FAST_TRACK_RPE_MARGIN &&
    minRepsHit >= strategy.minReps &&
    !metrics.hasSloppyReps
  ) {
    const bumpedAll = currentWeights.map((w) => Number((w + increment).toFixed(2)));
    return {
      action: 'fast_track_weight',
      strategy: strategy.type,
      suggestedWeight: Math.max(...bumpedAll),
      suggestedPerSetWeights: bumpedAll,
      suggestedSets: currentSets,
      suggestedRepRange: { min: strategy.minReps, max: strategy.maxReps },
      suggestedTargetRpe: strategy.targetRpe,
      metrics,
      reason: `RPE promedio muy bajo (${metrics.avgRpe} vs ${strategy.targetRpe}). Sube +${increment} ${input.unit} en todas las series (${bumpedAll.join(' / ')} ${input.unit}).`,
    };
  }

  // 4. Evaluar CADA serie individualmente (Q1 Beast Slayer)
  const nextPerSetWeights: number[] = [];
  const bumpedIndices: number[] = [];
  const sloppyCeilingIndices: number[] = [];

  working.forEach((set, idx) => {
    const w = getEffectiveSetWeight(set);
    const setRpe = typeof set.rpe === 'number' ? normalizeRpe(set.rpe) : null;
    const withinRpe = setRpe === null || setRpe <= strategy.targetRpe + tolerance;

    if (set.reps >= strategy.maxReps && withinRpe) {
      if (set.repQuality === 'sloppy') {
        nextPerSetWeights.push(w);
        sloppyCeilingIndices.push(idx + 1);
      } else {
        nextPerSetWeights.push(Number((w + increment).toFixed(2)));
        bumpedIndices.push(idx + 1);
      }
    } else {
      nextPerSetWeights.push(w);
    }
  });

  if (bumpedIndices.length === working.length) {
    const nextMax = Math.max(...nextPerSetWeights);
    return {
      action: 'increase_weight',
      strategy: strategy.type,
      suggestedWeight: nextMax,
      suggestedPerSetWeights: nextPerSetWeights,
      suggestedSets: currentSets,
      suggestedRepRange: { min: strategy.minReps, max: strategy.maxReps },
      suggestedTargetRpe: strategy.targetRpe,
      metrics,
      reason: `Todas las series alcanzaron ${strategy.maxReps} reps limpias. Sube peso en todas: ${nextPerSetWeights.join(' / ')} ${input.unit}.`,
    };
  }

  if (bumpedIndices.length > 0) {
    const nextMax = Math.max(...nextPerSetWeights);
    const labelSets = bumpedIndices.map((i) => `S${i}`).join(', ');
    return {
      action: 'increase_weight_per_set',
      strategy: strategy.type,
      suggestedWeight: nextMax,
      suggestedPerSetWeights: nextPerSetWeights,
      suggestedSets: currentSets,
      suggestedRepRange: { min: strategy.minReps, max: strategy.maxReps },
      suggestedTargetRpe: strategy.targetRpe,
      metrics,
      reason: `DDP por serie: ${labelSets} llegó a ${strategy.maxReps} reps. Sube peso solo ahí → ${nextPerSetWeights.join(' / ')} ${input.unit} y busca más reps en el resto.`,
      coachNote: 'Q1 Dynamic Double Progression: cada serie avanza a su propio ritmo.',
    };
  }

  if (sloppyCeilingIndices.length > 0) {
    return {
      action: 'improve_rep_quality',
      strategy: strategy.type,
      suggestedWeight: topWeight,
      suggestedPerSetWeights: currentWeights,
      suggestedSets: currentSets,
      suggestedRepRange: { min: strategy.minReps, max: strategy.maxReps },
      suggestedTargetRpe: strategy.targetRpe,
      metrics,
      reason: `Alcanzaste ${strategy.maxReps} reps en S${sloppyCeilingIndices.join(', S')} pero con técnica sucia. Repite ${currentWeights.join(' / ')} ${input.unit} y limpia las reps.`,
    };
  }

  if (
    (metrics.avgRpe !== null && metrics.avgRpe > strategy.targetRpe + tolerance) ||
    minRepsHit < strategy.minReps
  ) {
    return {
      action: 'hold',
      strategy: strategy.type,
      suggestedWeight: topWeight,
      suggestedPerSetWeights: currentWeights,
      suggestedSets: currentSets,
      suggestedRepRange: { min: strategy.minReps, max: strategy.maxReps },
      suggestedTargetRpe: strategy.targetRpe,
      suggestVolumeAudit: stalled,
      metrics,
      reason:
        minRepsHit < strategy.minReps
          ? `Alguna serie quedó debajo de ${strategy.minReps} reps. Consolida ${currentWeights.join(' / ')} ${input.unit}.`
          : `RPE promedio (${metrics.avgRpe}) por encima del objetivo. Consolida ${currentWeights.join(' / ')} ${input.unit}.`,
    };
  }

  return {
    action: 'increase_reps',
    strategy: strategy.type,
    suggestedWeight: topWeight,
    suggestedPerSetWeights: currentWeights,
    suggestedSets: currentSets,
    suggestedRepRange: { min: strategy.minReps, max: strategy.maxReps },
    suggestedTargetRpe: strategy.targetRpe,
    suggestVolumeAudit: stalled,
    metrics,
    reason: `Mantén ${currentWeights.join(' / ')} ${input.unit} y busca añadir +1 rep en cualquier serie hasta llegar a ${strategy.maxReps}.`,
  };
}

function evaluateLinearPeriodization(
  strategy: LinearPeriodizationStrategy,
  input: ProgressionInput,
): ProgressionRecommendation {
  const increment = resolveIncrement(input.routineExercise, input.exercise, input.unit);
  const step = defaultRoundingStep(input.unit);
  const latestRaw = input.recentSessions[0] ?? [];
  const working = getEffectiveSets(latestRaw);
  const rx = getLinearPeriodizationPrescription(
    strategy.template,
    strategy.currentWeek,
    strategy.stopAtWeek5ForElbows,
  );
  const metrics = computeSessionRpeMetrics(latestRaw, rx.targetRpe);

  // Determinar 1RM estimado desde la estrategia, historial o peso inicial
  let ref1RM = strategy.estimated1RM;
  if (!ref1RM && working.length > 0) {
    const best = working.reduce((max, s) => Math.max(max, estimate1RM(getEffectiveSetWeight(s), s.reps)), 0);
    if (best > 0) ref1RM = best;
  }
  const initialWeight = resolveInitialWeight(
    input.routineExercise,
    input.unit,
    input.exercise,
    input.profileBodyweight,
  );
  if (!ref1RM && initialWeight !== null && initialWeight > 0) {
    // Asume peso inicial cercano al 70% 1RM (~10-12 RM)
    ref1RM = roundToStep(initialWeight / 0.7, step);
  }

  const targetWeek = working.length === 0 ? strategy.currentWeek : getNextLpWeek(strategy.template, strategy.currentWeek, strategy.stopAtWeek5ForElbows);
  const targetRx = getLinearPeriodizationPrescription(
    strategy.template,
    targetWeek,
    strategy.stopAtWeek5ForElbows,
  );

  let suggestedWeight: number | null = initialWeight;
  let suggestedBackoffWeight: number | null | undefined;

  if (targetRx.percent1RM && ref1RM) {
    const mainPct = targetRx.topSinglePercent1RM ?? targetRx.percent1RM;
    suggestedWeight = roundToStep(ref1RM * mainPct, step);
    if (targetRx.topSinglePercent1RM && targetRx.percent1RM) {
      suggestedBackoffWeight = roundToStep(ref1RM * targetRx.percent1RM, step);
    } else if (targetRx.backoffDropPercent) {
      suggestedBackoffWeight = calculateBackoffWeight(
        suggestedWeight,
        input.unit,
        1 - targetRx.backoffDropPercent,
      );
    }
  } else if (working.length > 0) {
    const lastWeight = getWorkingWeight(working);
    suggestedWeight =
      targetWeek === 1
        ? Number((lastWeight + increment).toFixed(2))
        : Number((lastWeight + increment).toFixed(2));
    if (targetRx.backoffDropPercent) {
      suggestedBackoffWeight = calculateBackoffWeight(
        suggestedWeight,
        input.unit,
        1 - targetRx.backoffDropPercent,
      );
    }
  }

  return {
    action: working.length === 0 ? 'start_baseline' : 'advance_week',
    strategy: strategy.type,
    suggestedWeight,
    suggestedBackoffWeight,
    suggestedSets: targetRx.sets,
    suggestedBackoffSets: targetRx.backoffSets,
    suggestedRepRange: targetRx.repRange,
    suggestedTargetRpe: targetRx.targetRpe,
    suggestedPercent1RM: targetRx.topSinglePercent1RM ?? targetRx.percent1RM,
    nextWeek: targetWeek,
    metrics,
    reason: `LP Semana ${targetWeek}: ${targetRx.note}${suggestedWeight !== null ? ` (~${suggestedWeight} ${input.unit})` : ''}`,
    coachNote:
      strategy.stopAtWeek5ForElbows && targetWeek === 5
        ? 'Q7: Cierra el ciclo en Semana 5 para extensiones de tríceps salvo confianza total en tus codos.'
        : 'Q7 Linear Periodization: al repetir el ciclo busca superar reps, peso o series respecto a la vuelta anterior.',
  };
}

function evaluateClusterSet(
  strategy: ClusterSetStrategy,
  input: ProgressionInput,
): ProgressionRecommendation {
  const increment = resolveIncrement(input.routineExercise, input.exercise, input.unit);
  const latestRaw = input.recentSessions[0] ?? [];
  const working = getEffectiveSets(latestRaw);
  const metrics = computeSessionRpeMetrics(latestRaw, strategy.targetRpe);

  if (working.length === 0) {
    const initialWeight = resolveInitialWeight(
      input.routineExercise,
      input.unit,
      input.exercise,
      input.profileBodyweight,
    );
    return {
      action: 'start_baseline',
      strategy: strategy.type,
      suggestedWeight: initialWeight,
      suggestedSets: 1,
      suggestedRepRange: strategy.initialRepMaxRange,
      suggestedTargetRpe: strategy.targetRpe,
      suggestedDurationSeconds: strategy.durationMinutes * 60,
      metrics,
      reason: `Cluster Set (${strategy.durationMinutes} min): haz 1 serie inicial de ${strategy.initialRepMaxRange.min}–${strategy.initialRepMaxRange.max} RM, descansa 1 min y encadena mini-sets de ${strategy.clusterRepsRange.min}–${strategy.clusterRepsRange.max} reps con ${strategy.intraRestSeconds.min}–${strategy.intraRestSeconds.max}s de pausa hasta completar ${strategy.durationMinutes} min.`,
      coachNote: 'Q10 Beast Slayer: pon una canción de 3–5 min, haz 1 bloque por ejercicio y progresa sumando reps totales.',
    };
  }

  const currentWeight = getWorkingWeight(working);
  const totalReps = metrics.totalReps;
  // Si supera un volumen alto de reps totales (ej. >= 45 reps), sugiere re-testear peso con +increment
  if (totalReps >= 45 && !metrics.hasSloppyReps) {
    const nextWeight = Number((currentWeight + increment).toFixed(2));
    return {
      action: 'increase_weight',
      strategy: strategy.type,
      suggestedWeight: nextWeight,
      suggestedSets: 1,
      suggestedRepRange: strategy.initialRepMaxRange,
      suggestedTargetRpe: strategy.targetRpe,
      suggestedDurationSeconds: strategy.durationMinutes * 60,
      metrics,
      reason: `Excelente densidad (${totalReps} reps totales en el Cluster Set). Re-testea tu 10–15 RM subiendo a ${nextWeight} ${input.unit}.`,
    };
  }

  return {
    action: 'increase_reps',
    strategy: strategy.type,
    suggestedWeight: currentWeight,
    suggestedSets: 1,
    suggestedRepRange: { min: totalReps + 1, max: Math.max(totalReps + 5, 45) },
    suggestedTargetRpe: strategy.targetRpe,
    suggestedDurationSeconds: strategy.durationMinutes * 60,
    metrics,
    reason: `Último Cluster Set: ${totalReps} reps totales con ${currentWeight} ${input.unit}. Mantén el peso y supera ${totalReps} reps dentro de los ${strategy.durationMinutes} min.`,
    coachNote: 'Q10: Re-testea periódicamente tu 10–15 RM para autorregular la carga.',
  };
}

function evaluateTimedReps(
  strategy: TimedRepsChallengeStrategy,
  input: ProgressionInput,
): ProgressionRecommendation {
  const increment = resolveIncrement(input.routineExercise, input.exercise, input.unit);
  const latestRaw = input.recentSessions[0] ?? [];
  const working = getEffectiveSets(latestRaw);
  const metrics = computeSessionRpeMetrics(latestRaw, strategy.targetRpe);
  const refTime = strategy.targetTimeSeconds ?? input.routineExercise.initialTimeSeconds;

  if (working.length === 0) {
    const initialWeight = resolveInitialWeight(
      input.routineExercise,
      input.unit,
      input.exercise,
      input.profileBodyweight,
    );
    return {
      action: 'start_baseline',
      strategy: strategy.type,
      suggestedWeight: initialWeight,
      suggestedSets: 1,
      suggestedRepRange: { min: strategy.minTotalReps, max: strategy.maxTotalReps },
      suggestedTargetRpe: strategy.targetRpe,
      suggestedDurationSeconds: refTime,
      metrics,
      reason: `Reto cronometrado: completa ${strategy.minTotalReps}–${strategy.maxTotalReps} reps lo más rápido posible${initialWeight !== null ? ` con ${initialWeight} ${input.unit}` : ''}${refTime ? ` (marca ref: ${refTime}s)` : ''}.`,
    };
  }

  const currentWeight = getWorkingWeight(working);
  const totalReps = metrics.totalReps;
  const lastDuration = metrics.bestDurationSeconds ?? refTime ?? null;

  // Si alcanzó el techo de reps en <= 75s (muy rápido), subir peso
  if (
    totalReps >= strategy.maxTotalReps &&
    lastDuration !== null &&
    lastDuration <= 75 &&
    !metrics.hasSloppyReps
  ) {
    const nextWeight = Number((currentWeight + increment).toFixed(2));
    return {
      action: 'increase_weight',
      strategy: strategy.type,
      suggestedWeight: nextWeight,
      suggestedSets: 1,
      suggestedRepRange: { min: strategy.minTotalReps, max: strategy.maxTotalReps },
      suggestedTargetRpe: strategy.targetRpe,
      suggestedDurationSeconds: lastDuration,
      metrics,
      reason: `Completaste ${totalReps} reps en solo ${lastDuration}s con ${currentWeight} ${input.unit}. Sube a ${nextWeight} ${input.unit} y registra tu nuevo tiempo.`,
    };
  }

  if (totalReps >= strategy.minTotalReps) {
    return {
      action: 'beat_time',
      strategy: strategy.type,
      suggestedWeight: currentWeight,
      suggestedSets: 1,
      suggestedRepRange: { min: strategy.minTotalReps, max: strategy.maxTotalReps },
      suggestedTargetRpe: strategy.targetRpe,
      suggestedDurationSeconds: lastDuration ? Math.max(30, lastDuration - 5) : undefined,
      metrics,
      reason: lastDuration
        ? `Completaste ${totalReps} reps en ${lastDuration}s con ${currentWeight} ${input.unit}. Próxima sesión: supera tu tiempo (< ${lastDuration}s) o sube hacia ${strategy.maxTotalReps} reps.`
        : `Completaste ${totalReps} reps con ${currentWeight} ${input.unit}. Registra el tiempo en segundos e intenta reducirlo la próxima sesión.`,
    };
  }

  return {
    action: 'increase_reps',
    strategy: strategy.type,
    suggestedWeight: currentWeight,
    suggestedSets: 1,
    suggestedRepRange: { min: strategy.minTotalReps, max: strategy.maxTotalReps },
    suggestedTargetRpe: strategy.targetRpe,
    suggestedDurationSeconds: lastDuration ?? undefined,
    metrics,
    reason: `Llegaste a ${totalReps} reps (objetivo ${strategy.minTotalReps}–${strategy.maxTotalReps}). Mantén ${currentWeight} ${input.unit} hasta completar el rango completo.`,
  };
}

function evaluateBeatTheBooks(
  strategy: BeatTheBooksStrategy,
  input: ProgressionInput,
): ProgressionRecommendation {
  const increment = resolveIncrement(input.routineExercise, input.exercise, input.unit);
  const latestRaw = input.recentSessions[0] ?? [];
  const working = getEffectiveSets(latestRaw);
  const metrics = computeSessionRpeMetrics(latestRaw, strategy.targetRpe);

  if (working.length === 0) {
    const initialWeight = resolveInitialWeight(
      input.routineExercise,
      input.unit,
      input.exercise,
      input.profileBodyweight,
    );
    return {
      action: 'start_baseline',
      strategy: strategy.type,
      suggestedWeight: initialWeight,
      suggestedSets: strategy.sets,
      suggestedRepRange: { min: strategy.targetReps, max: strategy.targetReps },
      suggestedTargetRpe: strategy.targetRpe,
      metrics,
      reason: `Beat the Books: registra tu marca base de ${strategy.sets}×${strategy.targetReps}${initialWeight !== null ? ` con ${initialWeight} ${input.unit}` : ''} y supérala cada sesión.`,
    };
  }

  const currentWeight = getWorkingWeight(working);
  const bestReps = metrics.maxRepsHit ?? 0;

  if (bestReps >= strategy.targetReps + 2 && !metrics.rpe10BrakeTriggered) {
    const nextWeight = Number((currentWeight + increment).toFixed(2));
    return {
      action: 'increase_weight',
      strategy: strategy.type,
      suggestedWeight: nextWeight,
      suggestedSets: strategy.sets,
      suggestedRepRange: { min: strategy.targetReps, max: strategy.targetReps },
      suggestedTargetRpe: strategy.targetRpe,
      metrics,
      reason: `Superaste el objetivo (${bestReps} reps con ${currentWeight} ${input.unit}). Sube a ${nextWeight} ${input.unit} y bate tu cuaderno.`,
    };
  }

  return {
    action: 'increase_reps',
    strategy: strategy.type,
    suggestedWeight: currentWeight,
    suggestedSets: strategy.sets,
    suggestedRepRange: { min: bestReps + 1, max: Math.max(strategy.targetReps, bestReps + 2) },
    suggestedTargetRpe: strategy.targetRpe,
    metrics,
    reason: `Beat the Books: tu última marca fue ${bestReps} reps con ${currentWeight} ${input.unit}. Supera al menos ${bestReps + 1} reps o añade +${increment} ${input.unit}.`,
  };
}

function evaluateAscendingSets(
  strategy: AscendingSetsStrategy,
  input: ProgressionInput,
): ProgressionRecommendation {
  const increment = resolveIncrement(input.routineExercise, input.exercise, input.unit);
  const latestRaw = input.recentSessions[0] ?? [];
  const working = getEffectiveSets(latestRaw);
  const metrics = computeSessionRpeMetrics(latestRaw, strategy.targetRpe);

  if (working.length === 0) {
    const initialWeight = resolveInitialWeight(
      input.routineExercise,
      input.unit,
      input.exercise,
      input.profileBodyweight,
    );
    return {
      action: 'start_baseline',
      strategy: strategy.type,
      suggestedWeight: initialWeight,
      suggestedSets: strategy.minSets,
      suggestedRepRange: { min: strategy.targetReps, max: strategy.targetReps },
      suggestedTargetRpe: strategy.targetRpe,
      metrics,
      reason: strategy.isPumpBlast
        ? `Pump Blast: sube peso en ${strategy.minSets}–${strategy.maxSets} series ascendentes de ${strategy.targetReps} reps con descansos cortos hasta máxima congestión.`
        : `Series Ascendentes (Q9): escala peso en ${strategy.minSets}–${strategy.maxSets} series de ${strategy.targetReps} reps hasta un top set exigente.`,
    };
  }

  const topWeight = getWorkingWeight(working);
  const lastSet = working[working.length - 1]!;
  if (lastSet.reps >= strategy.targetReps && !metrics.rpe10BrakeTriggered) {
    const nextTop = Number((topWeight + increment).toFixed(2));
    return {
      action: 'increase_weight',
      strategy: strategy.type,
      suggestedWeight: nextTop,
      suggestedSets: Math.min(strategy.maxSets, working.length),
      suggestedRepRange: { min: strategy.targetReps, max: strategy.targetReps },
      suggestedTargetRpe: strategy.targetRpe,
      metrics,
      reason: `Completaste ${lastSet.reps} reps en la serie más pesada (${topWeight} ${input.unit}). Escala hasta un nuevo techo de ${nextTop} ${input.unit}.`,
    };
  }

  return {
    action: 'hold',
    strategy: strategy.type,
    suggestedWeight: topWeight,
    suggestedSets: Math.min(strategy.maxSets, Math.max(strategy.minSets, working.length)),
    suggestedRepRange: { min: strategy.targetReps, max: strategy.targetReps },
    suggestedTargetRpe: strategy.targetRpe,
    metrics,
    reason: `Repite la escalera hasta ${topWeight} ${input.unit} y completa las ${strategy.targetReps} reps limpias en el tope.`,
  };
}

function evaluateTopSetBackoff(
  strategy: TopSetBackoffStrategy,
  input: ProgressionInput,
): ProgressionRecommendation {
  const tolerance = input.rpeTolerance ?? DEFAULT_RPE_TOLERANCE;
  const increment = resolveIncrement(input.routineExercise, input.exercise, input.unit);
  const currentRx =
    strategy.waveType === 'custom'
      ? {
          week: strategy.currentWeek,
          topSetReps: strategy.customTargetReps ?? 8,
          targetRpe: strategy.customTargetRpe ?? 8,
          backoffReps: strategy.customBackoffReps ?? strategy.customTargetReps ?? 8,
        }
      : getRaiderWavePrescription(strategy.waveType, strategy.currentWeek);

  const latestRaw = input.recentSessions[0] ?? [];
  const working = getEffectiveSets(latestRaw);
  const topSet = working.find((s) => s.type === 'top_set') ?? working[0];
  const metrics = computeSessionRpeMetrics(latestRaw, currentRx.targetRpe);

  if (!topSet) {
    const initialWeight = resolveInitialWeight(
      input.routineExercise,
      input.unit,
      input.exercise,
      input.profileBodyweight,
    );
    const backoffWeight =
      initialWeight !== null
        ? calculateBackoffWeight(initialWeight, input.unit, strategy.backoffPercent)
        : null;
    return {
      action: 'start_baseline',
      strategy: strategy.type,
      suggestedWeight: initialWeight,
      suggestedBackoffWeight: backoffWeight,
      suggestedSets: 1,
      suggestedBackoffSets: strategy.minBackoffSets,
      suggestedRepRange: { min: currentRx.topSetReps, max: currentRx.topSetReps },
      suggestedBackoffReps: currentRx.backoffReps,
      suggestedTargetRpe: currentRx.targetRpe,
      nextWeek: currentRx.week,
      metrics,
      reason: `Semana ${currentRx.week}: Top Set de ${currentRx.topSetReps} reps @ RPE ${currentRx.targetRpe} + ${strategy.minBackoffSets}–${strategy.maxBackoffSets} back-offs al ${Math.round(strategy.backoffPercent * 100)}%.`,
      coachNote: currentRx.note,
    };
  }

  const nextWeek = getNextRaiderWeek(strategy.currentWeek);
  const nextRx =
    strategy.waveType === 'custom'
      ? { ...currentRx, week: nextWeek }
      : getRaiderWavePrescription(strategy.waveType, nextWeek);

  const topSetWeight = getEffectiveSetWeight(topSet);
  const topSetRpe = typeof topSet.rpe === 'number' ? normalizeRpe(topSet.rpe) : null;
  let suggestedWeight = topSetWeight;
  let coachNote = nextRx.note;

  const rpeDelta = topSetRpe !== null ? topSetRpe - currentRx.targetRpe : 0;
  const repsDropped = nextRx.topSetReps < currentRx.topSetReps;
  const targetRpeIncreased = nextRx.targetRpe > currentRx.targetRpe;
  const targetRpeDecreased = nextRx.targetRpe < currentRx.targetRpe;

  if (topSet.reps >= currentRx.topSetReps && (rpeDelta <= tolerance || topSetRpe === null)) {
    if (repsDropped || targetRpeIncreased) {
      const steps = topSetRpe !== null && rpeDelta <= -FAST_TRACK_RPE_MARGIN ? 2 : 1;
      suggestedWeight = Number((topSetWeight + increment * steps).toFixed(2));
    } else if (targetRpeDecreased && nextRx.topSetReps === currentRx.topSetReps) {
      suggestedWeight = computeDeloadWeight(topSetWeight, increment, input.unit);
    } else if (topSetRpe !== null && rpeDelta <= -1) {
      suggestedWeight = Number((topSetWeight + increment).toFixed(2));
    }
  } else if (topSetRpe !== null && rpeDelta > tolerance) {
    coachNote =
      'Te pasaste de RPE en el Top Set: mantén el peso conservador y haz los back-offs un poco más ligeros si notas fatiga.';
  } else if (topSetRpe !== null && rpeDelta <= -1) {
    coachNote =
      'Te quedaste por debajo del RPE objetivo: puedes apretar ligeramente los back-offs o subir el peso en el siguiente Top Set.';
  }

  const suggestedBackoffWeight = calculateBackoffWeight(
    suggestedWeight,
    input.unit,
    strategy.backoffPercent,
  );

  return {
    action: 'advance_week',
    strategy: strategy.type,
    suggestedWeight,
    suggestedBackoffWeight,
    suggestedSets: 1,
    suggestedBackoffSets: strategy.minBackoffSets,
    suggestedRepRange: { min: nextRx.topSetReps, max: nextRx.topSetReps },
    suggestedBackoffReps: nextRx.backoffReps,
    suggestedTargetRpe: nextRx.targetRpe,
    nextWeek,
    metrics,
    reason: `Avanza a Semana ${nextWeek}: Top Set ${nextRx.topSetReps} @ RPE ${nextRx.targetRpe} (~${suggestedWeight} ${input.unit}) + ${strategy.minBackoffSets}–${strategy.maxBackoffSets} back-offs de ${nextRx.backoffReps} reps @ ${suggestedBackoffWeight} ${input.unit} (${Math.round(strategy.backoffPercent * 100)}%).`,
    coachNote,
  };
}

function evaluateAmrapTwoThirds(
  strategy: AmrapTwoThirdsStrategy,
  input: ProgressionInput,
): ProgressionRecommendation {
  const tolerance = input.rpeTolerance ?? DEFAULT_RPE_TOLERANCE;
  const increment = resolveIncrement(input.routineExercise, input.exercise, input.unit);
  const latestRaw = input.recentSessions[0] ?? [];
  const working = getEffectiveSets(latestRaw);
  const metrics = computeSessionRpeMetrics(latestRaw, strategy.targetRpe);

  if (working.length === 0) {
    const initialWeight = resolveInitialWeight(
      input.routineExercise,
      input.unit,
      input.exercise,
      input.profileBodyweight,
    );
    const twoThirds = Math.max(1, Math.round((strategy.initialAmrapTargetReps * 2) / 3));
    return {
      action: 'start_baseline',
      strategy: strategy.type,
      suggestedWeight: initialWeight,
      suggestedSets: strategy.sets,
      suggestedRepRange: { min: twoThirds, max: strategy.initialAmrapTargetReps },
      suggestedTargetRpe: strategy.targetRpe,
      metrics,
      reason: `Serie 1 AMRAP (~${strategy.initialAmrapTargetReps} RM) y series 2–${strategy.sets} a 2/3 de esas reps (~${twoThirds} reps).`,
    };
  }

  const currentWeight = getWorkingWeight(working);
  const baselineTarget = strategy.baselineAmrapReps ?? working[0]!.reps;
  const allMatchBaseline =
    working.length >= strategy.sets && working.every((s) => s.reps >= baselineTarget);

  if (
    allMatchBaseline &&
    !metrics.rpe10BrakeTriggered &&
    (metrics.avgRpe === null || metrics.avgRpe <= strategy.targetRpe + tolerance)
  ) {
    const nextWeight = Number((currentWeight + increment).toFixed(2));
    return {
      action: 'increase_weight',
      strategy: strategy.type,
      suggestedWeight: nextWeight,
      suggestedSets: strategy.sets,
      suggestedRepRange: {
        min: Math.max(1, Math.round((strategy.initialAmrapTargetReps * 2) / 3)),
        max: strategy.initialAmrapTargetReps,
      },
      suggestedTargetRpe: strategy.targetRpe,
      metrics,
      reason: `Las ${strategy.sets} series igualaron tu marca AMRAP (${baselineTarget} reps). Sube a ${nextWeight} ${input.unit} y establece un nuevo AMRAP en la serie 1.`,
    };
  }

  return {
    action: metrics.rpe10BrakeTriggered ? 'hold' : 'increase_reps',
    strategy: strategy.type,
    suggestedWeight: currentWeight,
    suggestedSets: strategy.sets,
    suggestedRepRange: {
      min: Math.max(1, Math.round((baselineTarget * 2) / 3)),
      max: baselineTarget,
    },
    suggestedTargetRpe: strategy.targetRpe,
    metrics,
    reason: metrics.rpe10BrakeTriggered
      ? `Freno de RPE 10 en la última serie. Mantén ${currentWeight} ${input.unit} y consolida calidad antes de subir.`
      : `Mantén ${currentWeight} ${input.unit} y busca superar las reps en las series 2–${strategy.sets} hasta igualar ${baselineTarget} reps en todas.`,
  };
}

function evaluateMyorepMatch(
  strategy: MyorepMatchStrategy,
  input: ProgressionInput,
): ProgressionRecommendation {
  const tolerance = input.rpeTolerance ?? DEFAULT_RPE_TOLERANCE;
  const increment = resolveIncrement(input.routineExercise, input.exercise, input.unit);
  const latestRaw = input.recentSessions[0] ?? [];
  const working = getEffectiveSets(latestRaw);
  const metrics = computeSessionRpeMetrics(latestRaw, strategy.targetRpe);
  const totalSets = strategy.topSets + strategy.matchSets;

  if (working.length === 0) {
    const initialWeight = resolveInitialWeight(
      input.routineExercise,
      input.unit,
      input.exercise,
      input.profileBodyweight,
    );
    return {
      action: 'start_baseline',
      strategy: strategy.type,
      suggestedWeight: initialWeight,
      suggestedSets: totalSets,
      suggestedRepRange: { min: strategy.minReps, max: strategy.maxReps },
      suggestedTargetRpe: strategy.targetRpe,
      metrics,
      reason: `${strategy.topSets} serie principal (${strategy.minReps}–${strategy.maxReps} reps) + ${strategy.matchSets} series Myorep Match igualando las reps con rest-pause.`,
    };
  }

  const currentWeight = getWorkingWeight(working);
  const allNearCeiling =
    working.length >= totalSets && working.every((s) => s.reps >= strategy.maxReps - 1);

  if (
    allNearCeiling &&
    !metrics.rpe10BrakeTriggered &&
    (metrics.avgRpe === null || metrics.avgRpe <= strategy.targetRpe + tolerance)
  ) {
    const nextWeight = Number((currentWeight + increment).toFixed(2));
    return {
      action: 'increase_weight',
      strategy: strategy.type,
      suggestedWeight: nextWeight,
      suggestedSets: totalSets,
      suggestedRepRange: { min: strategy.minReps, max: strategy.maxReps },
      suggestedTargetRpe: strategy.targetRpe,
      metrics,
      reason: `Alcanzaste ~${strategy.maxReps} reps (±1) en la serie principal y los Myorep Match. Sube a ${nextWeight} ${input.unit}.`,
    };
  }

  return {
    action: metrics.rpe10BrakeTriggered ? 'hold' : 'increase_reps',
    strategy: strategy.type,
    suggestedWeight: currentWeight,
    suggestedSets: totalSets,
    suggestedRepRange: { min: strategy.minReps, max: strategy.maxReps },
    suggestedTargetRpe: strategy.targetRpe,
    metrics,
    reason: `Mantén ${currentWeight} ${input.unit}, apunta a ${strategy.maxReps} reps en la serie principal e iguálalas en los ${strategy.matchSets} Myorep Match.`,
  };
}

function evaluateAmrapSets(
  strategy: AmrapSetsStrategy,
  input: ProgressionInput,
): ProgressionRecommendation {
  const increment = resolveIncrement(input.routineExercise, input.exercise, input.unit);
  const latestRaw = input.recentSessions[0] ?? [];
  const working = getEffectiveSets(latestRaw);
  const metrics = computeSessionRpeMetrics(latestRaw, strategy.targetRpe);

  if (working.length === 0) {
    const initialWeight = resolveInitialWeight(
      input.routineExercise,
      input.unit,
      input.exercise,
      input.profileBodyweight,
    );
    return {
      action: 'start_baseline',
      strategy: strategy.type,
      suggestedWeight: initialWeight,
      suggestedSets: strategy.sets,
      suggestedRepRange: {
        min: strategy.minTargetReps ?? 10,
        max: (strategy.minTargetReps ?? 10) + 5,
      },
      suggestedTargetRpe: strategy.targetRpe,
      metrics,
      reason: `AMRAP (${strategy.sets} series): haz el máximo de repeticiones limpias en cada serie y registra tu total para superarlo la próxima sesión.`,
    };
  }

  const currentWeight = getWorkingWeight(working);
  const totalReps = metrics.totalReps;
  const minHit = metrics.minRepsHit ?? 0;

  if (metrics.hasSloppyReps) {
    return {
      action: 'improve_rep_quality',
      strategy: strategy.type,
      suggestedWeight: currentWeight,
      suggestedSets: strategy.sets,
      suggestedRepRange: { min: minHit, max: Math.max(minHit + 2, metrics.maxRepsHit ?? minHit) },
      suggestedTargetRpe: strategy.targetRpe,
      metrics,
      reason: `Total anterior: ${totalReps} reps AMRAP, pero con técnica sucia. Mantén ${currentWeight} ${input.unit} y mejora la calidad antes de añadir lastre.`,
    };
  }

  // Si todas las series superan cómodamente 20+ reps limpias con carga o lastre, sugiere subir carga
  if (minHit >= 20 && currentWeight > 0) {
    const nextWeight = Number((currentWeight + increment).toFixed(2));
    return {
      action: 'increase_weight',
      strategy: strategy.type,
      suggestedWeight: nextWeight,
      suggestedSets: strategy.sets,
      suggestedRepRange: { min: strategy.minTargetReps ?? 12, max: 20 },
      suggestedTargetRpe: strategy.targetRpe,
      metrics,
      reason: `Todas las series AMRAP superaron 20 reps limpias (${totalReps} totales). Sube carga a ${nextWeight} ${input.unit}.`,
    };
  }

  return {
    action: 'increase_reps',
    strategy: strategy.type,
    suggestedWeight: currentWeight,
    suggestedSets: strategy.sets,
    suggestedRepRange: { min: minHit + 1, max: Math.max(minHit + 3, (metrics.maxRepsHit ?? minHit) + 1) },
    suggestedTargetRpe: strategy.targetRpe,
    metrics,
    reason: `Último AMRAP: ${totalReps} reps totales (${working.map((s) => s.reps).join(' / ')}). Supera ${totalReps + 1} reps totales manteniendo técnica limpia.`,
  };
}

/**
 * Función pura principal del motor de progresión.
 * Evalúa el historial reciente de un ejercicio y devuelve la recomendación para la próxima sesión.
 */
export function evaluateProgression(input: ProgressionInput): ProgressionRecommendation {
  const { progression } = input.routineExercise;

  let rec: ProgressionRecommendation;
  switch (progression.type) {
    case 'triple_progression':
      rec = evaluateTripleProgression(progression, input);
      break;
    case 'double_progression':
      rec = evaluateDoubleProgression(progression, input);
      break;
    case 'top_set_backoff':
      rec = evaluateTopSetBackoff(progression, input);
      break;
    case 'dynamic_double':
      rec = evaluateDynamicDouble(progression, input);
      break;
    case 'linear_periodization':
      rec = evaluateLinearPeriodization(progression, input);
      break;
    case 'cluster_set':
      rec = evaluateClusterSet(progression, input);
      break;
    case 'timed_reps':
      rec = evaluateTimedReps(progression, input);
      break;
    case 'beat_the_books':
      rec = evaluateBeatTheBooks(progression, input);
      break;
    case 'ascending_sets':
      rec = evaluateAscendingSets(progression, input);
      break;
    case 'amrap_sets':
      rec = evaluateAmrapSets(progression, input);
      break;
    case 'amrap_two_thirds':
      rec = evaluateAmrapTwoThirds(progression, input);
      break;
    case 'myorep_match':
      rec = evaluateMyorepMatch(progression, input);
      break;
  }

  return applySessionDeloadModifier(rec, input);
}
