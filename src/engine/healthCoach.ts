import type {
  AppleWatchWorkout,
  DailyHealthEntry,
  DietPlan,
  Profile,
  RoutineDay,
  WorkoutSession,
} from '../domain/types.ts';
import {
  extractLocalDateKey,
  formatMinutesAsHoursMinutes,
  formatWatchActivityLabel,
} from './appleHealthImport.ts';
import { computeDietAdherence } from './dietParser.ts';

export type ReadinessLevel = 'peak' | 'ready' | 'moderate' | 'recover' | 'baseline';

export type CoachRecommendationSeverity = 'action' | 'warning' | 'positive' | 'info';

export type CoachRecommendationCategory =
  | 'training'
  | 'sleep'
  | 'nutrition'
  | 'cardio'
  | 'health';

export type CoachQuickAction =
  | 'activate_deload'
  | 'open_diet'
  | 'open_watch_import'
  | 'open_audit';

export type VitalStatus = 'optimal' | 'normal' | 'elevated' | 'low' | 'no_data';

export interface HealthMonitorItem {
  key: 'hrv' | 'rhr' | 'sleep' | 'nutrition';
  label: string;
  valueLabel: string;
  baselineLabel: string;
  status: VitalStatus;
  statusLabel: string;
}

export interface CoachRecommendation {
  id: string;
  category: CoachRecommendationCategory;
  severity: CoachRecommendationSeverity;
  title: string;
  detail: string;
  quickAction?: CoachQuickAction;
  quickActionLabel?: string;
}

export interface ReadinessPillar {
  key: 'sleep' | 'recovery' | 'trainingLoad' | 'nutrition';
  label: string;
  score: number | null;
  detail: string;
}

export interface TrainingGuidance {
  mode: 'push' | 'normal' | 'cap_rpe' | 'deload';
  rpeAdjustment: number;
  suggestDeloadToggle: boolean;
  headline: string;
  summary: string;
}

export interface BevelMetrics {
  /** Anillo 1 (Bevel Recovery): 0-100% basado en HRV, FC reposo y Sueño. */
  recoveryPct: number | null;
  /** Anillo 2 (Bevel Sleep): 0-100% basado en duración + etapas profundo/REM. */
  sleepPct: number | null;
  /** Anillo 3 (Bevel Strain): 0-100% de esfuerzo acumulado hoy (series RPE + Apple Watch). */
  strainPct: number;
  /** Rango objetivo de Esfuerzo recomendado hoy según tu Recuperación. */
  targetStrainRange: { min: number; max: number };
  /** Batería de energía restante estimada (Bevel Energy Bank: 0-100%). */
  energyBankPct: number | null;
  energyBankTrend: 'charged' | 'steady' | 'draining' | 'depleted';
  /** Health Monitor: signos vitales comparados con tu rango personal de 14 días. */
  healthMonitor: HealthMonitorItem[];
}

export interface HealthCoachReport {
  readinessScore: number | null;
  readinessLevel: ReadinessLevel;
  readinessLabel: string;
  signalsCount: number;
  bevel: BevelMetrics;
  pillars: {
    sleep: ReadinessPillar;
    recovery: ReadinessPillar;
    trainingLoad: ReadinessPillar;
    nutrition: ReadinessPillar;
  };
  trainingGuidance: TrainingGuidance;
  recommendations: CoachRecommendation[];
}

export interface HealthCoachInput {
  profile: Profile;
  dailyHealth: DailyHealthEntry[];
  watchWorkouts: AppleWatchWorkout[];
  sessions: WorkoutSession[];
  activeDiet?: DietPlan;
  activeDay?: RoutineDay | null;
  nowIso?: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function daysBetween(dateA: string, dateB: string): number {
  const a = new Date(dateA).getTime();
  const b = new Date(dateB).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 999;
  return Math.abs(a - b) / (24 * 60 * 60 * 1000);
}

function getSessionAvgRpe(session: WorkoutSession): number | null {
  const rpes = session.sets
    .filter((s) => s.type !== 'warmup' && typeof s.rpe === 'number')
    .map((s) => s.rpe!);
  return average(rpes);
}

/**
 * Calcula el Esfuerzo (Strain 0–100%) acumulado hoy combinando:
 * - Series efectivas de START RPE ponderadas por intensidad RPE
 * - Entrenamientos de Apple Watch del día (duración, kcal activas y FC promedio)
 * - Pasos / actividad diaria registrada
 */
function computeDailyStrainPct(
  todayKey: string,
  sessions: WorkoutSession[],
  watchWorkouts: AppleWatchWorkout[],
  todayEntry: DailyHealthEntry | undefined,
): number {
  const todaySessions = sessions.filter(
    (s) => Boolean(s.completedAt) && extractLocalDateKey(s.startedAt) === todayKey,
  );
  const todayWatch = watchWorkouts.filter((w) => extractLocalDateKey(w.startedAt) === todayKey);

  let strainPoints = 0;

  // 1. Carga interna START RPE (cada serie efectiva aporta según RPE)
  for (const s of todaySessions) {
    for (const set of s.sets) {
      if (set.type === 'warmup') continue;
      const rpe = set.rpe ?? 8.0;
      const intensityFactor = Math.max(0.6, (rpe - 5) / 3.5);
      strainPoints += 2.2 * intensityFactor;
    }
  }

  // 2. Carga cardiovascular Apple Watch (evita doble conteo total si ya está vinculado a sesión RPE)
  for (const w of todayWatch) {
    const mins = w.durationSeconds / 60;
    const hrBonus = w.avgHeartRate && w.avgHeartRate >= 130 ? 1.25 : 1.0;
    const kcalFactor = w.activeCalories ? w.activeCalories / 14 : mins * 0.45;
    const weight = w.linkedSessionId ? 0.45 : 1.0;
    strainPoints += kcalFactor * hrBonus * weight;
  }

  // 3. Actividad diaria basal (pasos)
  if (todayEntry?.steps && todayEntry.steps > 2000) {
    strainPoints += Math.min(18, (todayEntry.steps - 2000) / 700);
  }

  if (strainPoints <= 0) return 0;
  // Curva logarítmica suave estilo Bevel (es fácil llegar a 50-70%, muy exigente pasar de 85%)
  const normalized = (1 - Math.exp(-strainPoints / 55)) * 100;
  return clamp(normalized, 0, 100);
}

/**
 * Motor integrado de HealthHub estilo Bevel (Fase 6C):
 * - Recuperación % (HRV + FC reposo + Sueño vs. línea base de 14 días)
 * - Sueño % (duración + sueño profundo/REM)
 * - Esfuerzo / Strain % vs. rango objetivo diario calibrado por tu Recuperación
 * - Batería de Energía (Energy Bank %)
 * - Health Monitor (signos vitales vs. rango personal)
 * - Recomendaciones accionables cruzando Apple Watch, Sueño, RPE y Dieta PDF.
 */
export function evaluateHealthCoach(input: HealthCoachInput): HealthCoachReport {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const todayKey = extractLocalDateKey(nowIso);

  const sortedHealth = [...input.dailyHealth].sort((a, b) => b.date.localeCompare(a.date));
  const todayEntry = sortedHealth.find((h) => h.date === todayKey);
  const latestSleepEntry = sortedHealth.find((h) => typeof h.sleepDurationMinutes === 'number');
  const latestRhrEntry = sortedHealth.find((h) => typeof h.restingHeartRate === 'number');
  const latestHrvEntry = sortedHealth.find((h) => typeof h.hrvMs === 'number');

  // Señales frescas de los últimos 3 días para Readiness / Recovery diario
  const freshSleepEntry =
    latestSleepEntry && daysBetween(`${todayKey}T12:00:00`, `${latestSleepEntry.date}T12:00:00`) <= 3
      ? latestSleepEntry
      : undefined;
  const freshRhrEntry =
    latestRhrEntry && daysBetween(`${todayKey}T12:00:00`, `${latestRhrEntry.date}T12:00:00`) <= 3
      ? latestRhrEntry
      : undefined;
  const freshHrvEntry =
    latestHrvEntry && daysBetween(`${todayKey}T12:00:00`, `${latestHrvEntry.date}T12:00:00`) <= 3
      ? latestHrvEntry
      : undefined;

  // Baseline personal de 14 días (excluyendo la lectura más reciente si hay historial previo)
  const baselineEntries = sortedHealth.filter(
    (h) => daysBetween(`${todayKey}T12:00:00`, `${h.date}T12:00:00`) <= 14,
  );
  const rhrHistory = baselineEntries
    .filter((h) => h.id !== freshRhrEntry?.id && typeof h.restingHeartRate === 'number')
    .map((h) => h.restingHeartRate!);
  const hrvHistory = baselineEntries
    .filter((h) => h.id !== freshHrvEntry?.id && typeof h.hrvMs === 'number')
    .map((h) => h.hrvMs!);
  const sleepHistory = baselineEntries
    .filter((h) => h.id !== freshSleepEntry?.id && typeof h.sleepDurationMinutes === 'number')
    .map((h) => h.sleepDurationMinutes!);

  const baselineRhr = average(rhrHistory);
  const baselineHrv = average(hrvHistory);
  const baselineSleep = average(sleepHistory);

  // ==================== PILAR 1: SUEÑO (BEVEL SLEEP RING) ====================
  let sleepScore: number | null = null;
  let sleepDetail = 'Sin registro reciente';
  if (freshSleepEntry?.sleepDurationMinutes !== undefined) {
    const mins = freshSleepEntry.sleepDurationMinutes;
    let base: number;
    if (mins >= 450) {
      base = 92 + Math.min(8, ((mins - 450) / 45) * 8);
    } else if (mins >= 405) {
      base = 76 + ((mins - 405) / 45) * 16;
    } else if (mins >= 345) {
      base = 52 + ((mins - 345) / 60) * 24;
    } else {
      base = Math.max(20, 52 - ((345 - mins) / 60) * 20);
    }

    const restorativeMin =
      (freshSleepEntry.sleepDeepMinutes ?? 0) + (freshSleepEntry.sleepRemMinutes ?? 0);
    if (restorativeMin > 0 && mins > 0) {
      const restorativeRatio = restorativeMin / mins;
      if (restorativeRatio >= 0.38) base += 5;
      else if (restorativeRatio < 0.22) base -= 6;
    }

    sleepScore = clamp(base, 15, 100);
    sleepDetail = `${formatMinutesAsHoursMinutes(mins)} (${freshSleepEntry.date})`;
  }

  // ==================== PILAR 2: BIOMETRÍA (HRV & FC REPOSO) ====================
  let recoveryScore: number | null = null;
  let recoveryDetail = 'Sin datos de FC/HRV';
  const rhrDelta =
    freshRhrEntry?.restingHeartRate !== undefined && baselineRhr !== null
      ? Number((freshRhrEntry.restingHeartRate - baselineRhr).toFixed(1))
      : null;
  const hrvDeltaPct =
    freshHrvEntry?.hrvMs !== undefined && baselineHrv !== null && baselineHrv > 0
      ? Math.round(((freshHrvEntry.hrvMs - baselineHrv) / baselineHrv) * 100)
      : null;

  if (freshRhrEntry?.restingHeartRate !== undefined || freshHrvEntry?.hrvMs !== undefined) {
    let rec = 80;
    const parts: string[] = [];

    if (freshRhrEntry?.restingHeartRate !== undefined) {
      const rhr = freshRhrEntry.restingHeartRate;
      if (rhrDelta !== null) {
        if (rhrDelta >= 6) rec -= 28;
        else if (rhrDelta >= 4) rec -= 16;
        else if (rhrDelta <= -2) rec += 8;
        parts.push(`FC ${rhr} (${rhrDelta >= 0 ? `+${rhrDelta}` : rhrDelta})`);
      } else {
        if (rhr <= 56) rec += 8;
        else if (rhr >= 72) rec -= 12;
        parts.push(`FC ${rhr} bpm`);
      }
    }

    if (freshHrvEntry?.hrvMs !== undefined) {
      const hrv = freshHrvEntry.hrvMs;
      if (hrvDeltaPct !== null) {
        if (hrvDeltaPct <= -20) rec -= 28;
        else if (hrvDeltaPct <= -12) rec -= 15;
        else if (hrvDeltaPct >= 10) rec += 10;
        parts.push(`HRV ${hrv}ms (${hrvDeltaPct >= 0 ? `+${hrvDeltaPct}%` : `${hrvDeltaPct}%`})`);
      } else {
        if (hrv >= 65) rec += 8;
        else if (hrv < 35) rec -= 15;
        parts.push(`HRV ${hrv} ms`);
      }
    }

    recoveryScore = clamp(rec, 20, 100);
    recoveryDetail = parts.join(' · ');
  }

  // ==================== PILAR 3: CARGA DE ENTRENAMIENTO (RPE + APPLE WATCH) ====================
  const recentSessions7d = input.sessions.filter(
    (s) => Boolean(s.completedAt) && daysBetween(nowIso, s.startedAt) <= 7,
  );
  const recentSessions72h = recentSessions7d.filter((s) => daysBetween(nowIso, s.startedAt) <= 3);
  const nonDeloadRecent = recentSessions72h.filter((s) => !s.isDeload);

  const recentRpes = nonDeloadRecent
    .map(getSessionAvgRpe)
    .filter((v): v is number => v !== null);
  const avgRecentRpe = average(recentRpes);

  const recentWatch7d = input.watchWorkouts.filter((w) => daysBetween(nowIso, w.startedAt) <= 7);
  const recentWatch72h = recentWatch7d.filter((w) => daysBetween(nowIso, w.startedAt) <= 3);

  let trainingLoadScore: number | null = null;
  let trainingLoadDetail = 'Sin carga reciente';

  if (recentSessions7d.length > 0 || recentWatch7d.length > 0) {
    let loadScore = 88;
    if (avgRecentRpe !== null) {
      if (avgRecentRpe >= 9.3) loadScore -= 30;
      else if (avgRecentRpe >= 8.8) loadScore -= 16;
      else if (avgRecentRpe <= 8.2) loadScore += 6;
    }
    if (nonDeloadRecent.length >= 3) {
      loadScore -= 14;
    }
    const hasOverlongWatch = recentWatch72h.some((w) => w.durationSeconds > 95 * 60);
    if (hasOverlongWatch) {
      loadScore -= 10;
    }
    trainingLoadScore = clamp(loadScore, 25, 100);

    const detailParts: string[] = [];
    if (avgRecentRpe !== null) detailParts.push(`RPE 72h: ${avgRecentRpe.toFixed(1)}`);
    if (recentSessions7d.length > 0) detailParts.push(`${recentSessions7d.length} ses./7d`);
    if (recentWatch7d.length > 0) {
      const kcal7d = recentWatch7d.reduce((acc, w) => acc + (w.activeCalories ?? 0), 0);
      if (kcal7d > 0) detailParts.push(`${kcal7d} kcal Watch`);
    }
    trainingLoadDetail = detailParts.join(' · ') || 'Carga controlada';
  }

  // ==================== PILAR 4: NUTRICIÓN (DIETA PDF + ADHERENCIA) ====================
  let nutritionScore: number | null = null;
  let nutritionDetail = 'Sin plan de dieta activo';
  const todayAdherence = computeDietAdherence(input.activeDiet, todayEntry);

  if (input.activeDiet) {
    const recentNutritionDays = sortedHealth
      .filter(
        (h) =>
          daysBetween(`${todayKey}T12:00:00`, `${h.date}T12:00:00`) <= 3 &&
          ((h.completedMealIds?.length ?? 0) > 0 ||
            (h.completedSupplements?.length ?? 0) > 0 ||
            (h.waterLiters ?? 0) > 0 ||
            Boolean(h.isFreeDay)),
      )
      .map((h) => computeDietAdherence(input.activeDiet, h).adherencePct);

    const avgAdherence = average(recentNutritionDays);
    const goalBaseline =
      input.activeDiet.goalType === 'fat_loss'
        ? 78
        : input.activeDiet.goalType === 'muscle_gain'
          ? 92
          : 85;

    if (avgAdherence !== null) {
      nutritionScore = clamp(goalBaseline * 0.45 + avgAdherence * 0.55, 30, 100);
      nutritionDetail = `${input.activeDiet.goalLabel} · ${Math.round(avgAdherence)}% adherencia`;
    } else {
      nutritionScore = goalBaseline;
      nutritionDetail = `${input.activeDiet.goalLabel}${input.activeDiet.targetCalories ? ` · ${input.activeDiet.targetCalories} kcal` : ''}`;
    }
  }

  // ==================== READINESS & BEVEL RECOVERY / STRAIN / ENERGY BANK ====================
  const weightedParts: { score: number; weight: number }[] = [];
  if (sleepScore !== null) weightedParts.push({ score: sleepScore, weight: 0.35 });
  if (recoveryScore !== null) weightedParts.push({ score: recoveryScore, weight: 0.25 });
  if (trainingLoadScore !== null) weightedParts.push({ score: trainingLoadScore, weight: 0.25 });
  if (nutritionScore !== null) weightedParts.push({ score: nutritionScore, weight: 0.15 });

  let readinessScore: number | null = null;
  if (weightedParts.length > 0) {
    const totalW = weightedParts.reduce((acc, p) => acc + p.weight, 0);
    const totalScore = weightedParts.reduce((acc, p) => acc + p.score * p.weight, 0);
    readinessScore = clamp(totalScore / totalW, 15, 100);
  }

  // Regla de seguridad fisiológica: sueño crítico (<5.5h) o desviación severa HRV/RHR limita el techo
  if (
    readinessScore !== null &&
    ((freshSleepEntry?.sleepDurationMinutes !== undefined &&
      freshSleepEntry.sleepDurationMinutes < 330) ||
      (rhrDelta !== null && rhrDelta >= 6) ||
      (hrvDeltaPct !== null && hrvDeltaPct <= -20))
  ) {
    readinessScore = Math.min(readinessScore, 54);
  }

  // Anillo Bevel Recovery (prioriza HRV/RHR + Sueño; cae a readinessScore si falta biometría)
  let bevelRecoveryPct: number | null = null;
  if (recoveryScore !== null && sleepScore !== null) {
    bevelRecoveryPct = clamp(recoveryScore * 0.6 + sleepScore * 0.4, 15, 100);
    if (readinessScore !== null && readinessScore <= 54) {
      bevelRecoveryPct = Math.min(bevelRecoveryPct, readinessScore);
    }
  } else {
    bevelRecoveryPct = recoveryScore ?? sleepScore ?? readinessScore;
  }

  // Anillo Bevel Strain hoy + rango objetivo calibrado por Recuperación
  const strainPct = computeDailyStrainPct(
    todayKey,
    input.sessions,
    input.watchWorkouts,
    todayEntry,
  );
  const recRef = bevelRecoveryPct ?? 72;
  const targetStrainRange =
    recRef >= 85
      ? { min: 65, max: 85 }
      : recRef >= 70
        ? { min: 50, max: 72 }
        : recRef >= 52
          ? { min: 35, max: 55 }
          : { min: 15, max: 35 };

  // Bevel Energy Bank: recarga matutina desde Recovery/Sleep menos desgaste de Strain hoy
  let energyBankPct: number | null = null;
  let energyBankTrend: BevelMetrics['energyBankTrend'] = 'steady';
  if (bevelRecoveryPct !== null || sleepScore !== null) {
    const morningCharge = clamp(
      (bevelRecoveryPct ?? sleepScore ?? 75) * 0.65 + (sleepScore ?? bevelRecoveryPct ?? 75) * 0.35,
      25,
      100,
    );
    const deficitPenalty = input.activeDiet?.goalType === 'fat_loss' ? 4 : 0;
    const hydrationBonus =
      todayAdherence.waterLiters >= todayAdherence.waterTargetLiters * 0.7 ? 4 : 0;
    energyBankPct = clamp(
      morningCharge - strainPct * 0.55 - deficitPenalty + hydrationBonus,
      5,
      100,
    );
    energyBankTrend =
      energyBankPct >= 75
        ? 'charged'
        : energyBankPct >= 48
          ? 'steady'
          : energyBankPct >= 25
            ? 'draining'
            : 'depleted';
  }

  // Bevel Health Monitor (signos vitales vs. rango personal)
  const hrvMonitor: HealthMonitorItem = (() => {
    if (freshHrvEntry?.hrvMs === undefined) {
      return {
        key: 'hrv',
        label: 'HRV (SDNN)',
        valueLabel: '—',
        baselineLabel: baselineHrv !== null ? `Media ${Math.round(baselineHrv)} ms` : 'Sin historial',
        status: 'no_data',
        statusLabel: 'Sin datos',
      };
    }
    const v = freshHrvEntry.hrvMs;
    const status: VitalStatus =
      hrvDeltaPct !== null
        ? hrvDeltaPct <= -15
          ? 'low'
          : hrvDeltaPct >= 8
            ? 'optimal'
            : 'normal'
        : v >= 60
          ? 'optimal'
          : v < 35
            ? 'low'
            : 'normal';
    return {
      key: 'hrv',
      label: 'HRV (SDNN)',
      valueLabel: `${v} ms`,
      baselineLabel:
        baselineHrv !== null
          ? `Base ${Math.round(baselineHrv)} ms (${hrvDeltaPct! >= 0 ? `+${hrvDeltaPct}%` : `${hrvDeltaPct}%`})`
          : '1ra medición',
      status,
      statusLabel:
        status === 'optimal' ? 'Óptimo' : status === 'low' ? 'Bajo' : 'En rango',
    };
  })();

  const rhrMonitor: HealthMonitorItem = (() => {
    if (freshRhrEntry?.restingHeartRate === undefined) {
      return {
        key: 'rhr',
        label: 'FC Reposo',
        valueLabel: '—',
        baselineLabel: baselineRhr !== null ? `Media ${Math.round(baselineRhr)} bpm` : 'Sin historial',
        status: 'no_data',
        statusLabel: 'Sin datos',
      };
    }
    const v = freshRhrEntry.restingHeartRate;
    const status: VitalStatus =
      rhrDelta !== null
        ? rhrDelta >= 4
          ? 'elevated'
          : rhrDelta <= -2
            ? 'optimal'
            : 'normal'
        : v <= 58
          ? 'optimal'
          : v >= 72
            ? 'elevated'
            : 'normal';
    return {
      key: 'rhr',
      label: 'FC Reposo',
      valueLabel: `${v} bpm`,
      baselineLabel:
        baselineRhr !== null
          ? `Base ${Math.round(baselineRhr)} bpm (${rhrDelta! >= 0 ? `+${rhrDelta}` : rhrDelta})`
          : '1ra medición',
      status,
      statusLabel:
        status === 'optimal' ? 'Óptimo' : status === 'elevated' ? 'Elevado' : 'En rango',
    };
  })();

  const sleepMonitor: HealthMonitorItem = (() => {
    if (freshSleepEntry?.sleepDurationMinutes === undefined) {
      return {
        key: 'sleep',
        label: 'Sueño',
        valueLabel: '—',
        baselineLabel:
          baselineSleep !== null
            ? `Media ${formatMinutesAsHoursMinutes(baselineSleep)}`
            : 'Meta 7h 30m',
        status: 'no_data',
        statusLabel: 'Sin datos',
      };
    }
    const mins = freshSleepEntry.sleepDurationMinutes;
    const status: VitalStatus =
      mins >= 450 ? 'optimal' : mins >= 405 ? 'normal' : 'low';
    return {
      key: 'sleep',
      label: 'Sueño',
      valueLabel: formatMinutesAsHoursMinutes(mins),
      baselineLabel:
        baselineSleep !== null
          ? `Media 14d ${formatMinutesAsHoursMinutes(baselineSleep)}`
          : 'Meta 7h 30m',
      status,
      statusLabel: status === 'optimal' ? 'Óptimo' : status === 'low' ? 'Corto' : 'En rango',
    };
  })();

  const nutritionMonitor: HealthMonitorItem = (() => {
    if (!input.activeDiet) {
      return {
        key: 'nutrition',
        label: 'Nutrición',
        valueLabel: '—',
        baselineLabel: 'Sube tu dieta PDF',
        status: 'no_data',
        statusLabel: 'Sin plan',
      };
    }
    const pct = todayAdherence.adherencePct;
    const status: VitalStatus = pct >= 80 ? 'optimal' : pct >= 50 ? 'normal' : 'low';
    return {
      key: 'nutrition',
      label: 'Nutrición',
      valueLabel: `${pct}%`,
      baselineLabel: `${todayAdherence.waterLiters.toFixed(1)}/${todayAdherence.waterTargetLiters}L · ${input.activeDiet.targetCalories ?? '—'} kcal`,
      status,
      statusLabel:
        status === 'optimal' ? 'En meta' : status === 'normal' ? 'En curso' : 'Pendiente',
    };
  })();

  let readinessLevel: ReadinessLevel = 'baseline';
  let readinessLabel = 'Sin calibrar';
  if (readinessScore !== null) {
    if (readinessScore >= 85) {
      readinessLevel = 'peak';
      readinessLabel = 'Óptimo · Luz verde';
    } else if (readinessScore >= 70) {
      readinessLevel = 'ready';
      readinessLabel = 'Listo para entrenar';
    } else if (readinessScore >= 52) {
      readinessLevel = 'moderate';
      readinessLabel = 'Moderado · Controla RPE';
    } else {
      readinessLevel = 'recover';
      readinessLabel = 'Fatiga alta · Recuperación';
    }
  }

  // ==================== DIRECTIVA DE ENTRENAMIENTO ====================
  let trainingGuidance: TrainingGuidance;
  if (readinessScore === null) {
    trainingGuidance = {
      mode: 'normal',
      rpeAdjustment: 0,
      suggestDeloadToggle: false,
      headline: 'Conecta tu Apple Watch o registra sueño para activar tu panel Bevel.',
      summary: 'Mientras tanto, sigue tu progresión RPE normal y registra tus series limpias.',
    };
  } else if (readinessLevel === 'recover') {
    trainingGuidance = {
      mode: 'deload',
      rpeAdjustment: -1.0,
      suggestDeloadToggle: true,
      headline: `Meta Esfuerzo ${targetStrainRange.min}–${targetStrainRange.max}% · Activa Deload −10% o RPE 7–7.5.`,
      summary:
        'Tus señales de sueño/biometría o fatiga acumulada indican recuperación incompleta. Una sesión controlada protege tus articulaciones y acelera el rebote.',
    };
  } else if (readinessLevel === 'moderate') {
    trainingGuidance = {
      mode: 'cap_rpe',
      rpeAdjustment: -0.5,
      suggestDeloadToggle: false,
      headline: `Meta Esfuerzo ${targetStrainRange.min}–${targetStrainRange.max}% · Técnica limpia y RPE −0.5.`,
      summary:
        'Consolida las cargas actuales en lugar de forzar saltos agresivos hoy; prioriza descanso entre series.',
    };
  } else if (readinessLevel === 'peak') {
    trainingGuidance = {
      mode: 'push',
      rpeAdjustment: 0,
      suggestDeloadToggle: false,
      headline: `Meta Esfuerzo ${targetStrainRange.min}–${targetStrainRange.max}% · Luz verde para PR o subir carga.`,
      summary:
        'Tu descanso, biometría y carga reciente están alineados. Aprovecha los ejercicios principales para empujar dentro del RPE objetivo.',
    };
  } else {
    trainingGuidance = {
      mode: 'normal',
      rpeAdjustment: 0,
      suggestDeloadToggle: false,
      headline: `Meta Esfuerzo ${targetStrainRange.min}–${targetStrainRange.max}% · Rutina normal a RPE objetivo.`,
      summary: 'Sigue las sugerencias de Triple Progresión / DDP y enfócate en repeticiones limpias.',
    };
  }

  // ==================== RECOMENDACIONES ACCIONABLES CRUZADAS ====================
  const recommendations: CoachRecommendation[] = [];

  if (
    freshSleepEntry?.sleepDurationMinutes !== undefined &&
    freshSleepEntry.sleepDurationMinutes < 360
  ) {
    const isHighRpe = avgRecentRpe !== null && avgRecentRpe >= 8.7;
    recommendations.push({
      id: 'sleep-short',
      category: 'sleep',
      severity: isHighRpe ? 'action' : 'warning',
      title: `Sueño corto (${formatMinutesAsHoursMinutes(freshSleepEntry.sleepDurationMinutes)})`,
      detail: isHighRpe
        ? `Dormiste menos de 6 h y tu RPE reciente promedia ${avgRecentRpe!.toFixed(1)}. Activa Deload −10% hoy o recorta 1 serie en compuestos pesados.`
        : 'Dormiste menos de 6 h. Evita subir peso hoy, prioriza técnica limpia y adelanta 30–45 min tu hora de dormir esta noche.',
      quickAction: isHighRpe ? 'activate_deload' : undefined,
      quickActionLabel: isHighRpe ? 'Activar Deload −10%' : undefined,
    });
  } else if (!freshSleepEntry) {
    recommendations.push({
      id: 'sync-watch',
      category: 'sleep',
      severity: 'info',
      title: 'Sincroniza tu sueño y biometría del Apple Watch',
      detail:
        'Usa tu Atajo de iPhone o registro rápido para llenar tus anillos de Recuperación, Sueño y Monitor de Salud.',
      quickAction: 'open_watch_import',
      quickActionLabel: 'Importar Apple Watch',
    });
  }

  if ((rhrDelta !== null && rhrDelta >= 4) || (hrvDeltaPct !== null && hrvDeltaPct <= -15)) {
    const reasons: string[] = [];
    if (rhrDelta !== null && rhrDelta >= 4) reasons.push(`FC reposo +${rhrDelta} bpm vs. tu media`);
    if (hrvDeltaPct !== null && hrvDeltaPct <= -15) reasons.push(`HRV ${hrvDeltaPct}% bajo tu media`);
    recommendations.push({
      id: 'autonomic-strain',
      category: 'health',
      severity: 'action',
      title: 'Estrés fisiológico elevado detectado',
      detail: `${reasons.join(' y ')}. Mantén tu esfuerzo bajo (${targetStrainRange.min}–${targetStrainRange.max}%), activa Deload −10% y refuerza electrolitos.`,
      quickAction: 'activate_deload',
      quickActionLabel: 'Activar Deload −10%',
    });
  }

  if (strainPct > targetStrainRange.max + 5) {
    recommendations.push({
      id: 'strain-exceeded',
      category: 'training',
      severity: 'warning',
      title: `Esfuerzo alto hoy (${strainPct}% vs. meta ${targetStrainRange.min}–${targetStrainRange.max}%)`,
      detail:
        'Ya superaste tu rango óptimo de esfuerzo del día. Prioriza proteína, hidratación y al menos 7.5–8 h de sueño esta noche para recuperar tu Energy Bank.',
    });
  }

  if (input.activeDiet) {
    if (input.activeDiet.goalType === 'fat_loss') {
      const heavyRpe = avgRecentRpe !== null && avgRecentRpe >= 8.8;
      recommendations.push({
        id: 'diet-deficit-fuel',
        category: 'nutrition',
        severity: heavyRpe ? 'warning' : 'info',
        title: heavyRpe
          ? `Fatiga en déficit (${input.activeDiet.targetCalories ?? '—'} kcal)`
          : `Energía en ${input.activeDiet.goalLabel} (${input.activeDiet.targetCalories ?? '—'} kcal)`,
        detail: heavyRpe
          ? `Tu RPE reciente (${avgRecentRpe!.toFixed(1)}) está alto para estar en déficit. Revisa la Auditoría de Volumen (Q3) y coloca tus carbohidratos (camote/arroz) cerca del entreno.`
          : `Mantén tu meta de proteína${input.activeDiet.proteinGrams ? ` (~${input.activeDiet.proteinGrams} g)` : ''} y prioriza tus carbohidratos pre/post sesión para sostener la fuerza en déficit.`,
        quickAction: heavyRpe ? 'open_audit' : 'open_diet',
        quickActionLabel: heavyRpe ? 'Abrir Auditoría Q3' : 'Ver mi dieta hoy',
      });
    }

    if (todayAdherence.waterLiters < todayAdherence.waterTargetLiters * 0.5) {
      recommendations.push({
        id: 'diet-hydration',
        category: 'nutrition',
        severity: 'warning',
        title: `Hidratación baja hoy (${todayAdherence.waterLiters.toFixed(1)} / ${todayAdherence.waterTargetLiters} L)`,
        detail:
          'Deshidratarte 2% reduce fuerza y eleva el RPE percibido. Suma al menos 500 ml de agua antes de iniciar tu sesión.',
        quickAction: 'open_diet',
        quickActionLabel: 'Registrar agua',
      });
    }

    const creatineSupp = input.activeDiet.supplements.find((s) => /creatina/i.test(s));
    if (creatineSupp && !(todayEntry?.completedSupplements ?? []).includes(creatineSupp)) {
      recommendations.push({
        id: 'diet-creatine',
        category: 'nutrition',
        severity: 'info',
        title: `Pendiente hoy: ${creatineSupp}`,
        detail:
          'La creatina funciona por saturación diaria (incluso en días de descanso). Márcala en tu checklist cuando la tomes.',
        quickAction: 'open_diet',
        quickActionLabel: 'Marcar suplemento',
      });
    }

    if (input.activeDiet.labStudiesNote) {
      recommendations.push({
        id: 'diet-lab-studies',
        category: 'health',
        severity: 'info',
        title: 'Recordatorio de estudios clínicos',
        detail: input.activeDiet.labStudiesNote,
      });
    }
  }

  const latestWatch = [...input.watchWorkouts].sort((a, b) =>
    b.startedAt.localeCompare(a.startedAt),
  )[0];
  if (latestWatch && daysBetween(nowIso, latestWatch.startedAt) <= 7) {
    const mins = Math.round(latestWatch.durationSeconds / 60);
    const actLabel = formatWatchActivityLabel(latestWatch.activityType);
    const isCardio = /walk|run|cycl|stair|ellipt|row|swim|cardio/i.test(latestWatch.activityType);

    if (isCardio && latestWatch.avgHeartRate !== undefined) {
      const hr = latestWatch.avgHeartRate;
      const inZone2 = hr >= 110 && hr <= 142;
      recommendations.push({
        id: 'watch-zone2',
        category: 'cardio',
        severity: inZone2 ? 'positive' : 'info',
        title: inZone2
          ? `Zona 2 excelente en ${actLabel} (${hr} bpm)`
          : `${actLabel} promedió ${hr} bpm (${mins} min)`,
        detail: inZone2
          ? 'Tu frecuencia cardíaca promedio estuvo en Zona 2 aeróbica ideal: maximiza oxidación de grasa sin interferir con tu recuperación de fuerza.'
          : hr > 142
            ? 'La intensidad subió por encima de Zona 2 (~115–140 bpm). Si buscas cardio de recuperación o pérdida de grasa sin fatigar piernas, baja un poco el ritmo.'
            : 'Ritmo muy suave (Zona 1). Si buscas estímulo Zona 2, sube ligeramente la inclinación o cadencia hasta 115–138 bpm.',
      });
    } else if (!isCardio && mins > 95) {
      recommendations.push({
        id: 'watch-duration',
        category: 'training',
        severity: 'warning',
        title: `Sesión larga detectada en Watch (${mins} min)`,
        detail:
          'Superaste el objetivo de 60–90 min (Tip 1 Beast Slayer). Usa superseries o recorta accesorios para mantener alta la intensidad sin fatiga extra.',
      });
    } else if (!isCardio && latestWatch.avgHeartRate !== undefined && latestWatch.activeCalories) {
      recommendations.push({
        id: 'watch-strength-telemetry',
        category: 'training',
        severity: 'positive',
        title: `Último entreno Watch: ${mins} min · ${latestWatch.activeCalories} kcal`,
        detail: `FC promedio ${latestWatch.avgHeartRate} bpm${latestWatch.maxHeartRate ? ` (máx. ${latestWatch.maxHeartRate})` : ''}${latestWatch.linkedSessionId ? ' · vinculado a tu historial START RPE.' : ' · vincúlalo en Watch & Sueño para cruzarlo con tus series.'}`,
      });
    }
  }

  if (readinessLevel === 'peak') {
    recommendations.unshift({
      id: 'peak-greenlight',
      category: 'training',
      severity: 'positive',
      title: `Recuperación ${bevelRecoveryPct ?? readinessScore}% · Día ideal para progresar`,
      detail: input.activeDay
        ? `Tu cuerpo está listo para "${input.activeDay.name}" (meta Esfuerzo ${targetStrainRange.min}–${targetStrainRange.max}%). Busca subir peso o sumar repeticiones limpias.`
        : 'Tu recuperación está en punto óptimo. Aprovecha hoy para empujar progresión limpia dentro de tu RPE objetivo.',
    });
  }

  const severityRank: Record<CoachRecommendationSeverity, number> = {
    action: 0,
    warning: 1,
    positive: 2,
    info: 3,
  };
  recommendations.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);

  return {
    readinessScore,
    readinessLevel,
    readinessLabel,
    signalsCount: weightedParts.length,
    bevel: {
      recoveryPct: bevelRecoveryPct,
      sleepPct: sleepScore,
      strainPct,
      targetStrainRange,
      energyBankPct,
      energyBankTrend,
      healthMonitor: [hrvMonitor, rhrMonitor, sleepMonitor, nutritionMonitor],
    },
    pillars: {
      sleep: { key: 'sleep', label: 'Sueño', score: sleepScore, detail: sleepDetail },
      recovery: {
        key: 'recovery',
        label: 'FC / HRV',
        score: recoveryScore,
        detail: recoveryDetail,
      },
      trainingLoad: {
        key: 'trainingLoad',
        label: 'Carga RPE',
        score: trainingLoadScore,
        detail: trainingLoadDetail,
      },
      nutrition: {
        key: 'nutrition',
        label: 'Nutrición',
        score: nutritionScore,
        detail: nutritionDetail,
      },
    },
    trainingGuidance,
    recommendations,
  };
}
