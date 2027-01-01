import type { Exercise, MuscleGroup, WorkoutSession } from '../domain/types.ts';

export interface MuscleVolumeStat {
  muscleGroup: MuscleGroup;
  workingSets: number;
  minTarget: number;
  maxTarget: number;
  isCoreGroup: boolean;
  status: 'low' | 'optimal' | 'high';
  progressRatio: number;
}

export interface WeeklyVolumeReport {
  totalWorkingSets: number;
  totalWarmupSets: number;
  sessionCount: number;
  muscleStats: MuscleVolumeStat[];
  nextWeekPriorities: MuscleVolumeStat[];
  summaryNote: string;
}

const CORE_TARGETS: ReadonlyArray<readonly [MuscleGroup, number, number]> = [
  ['chest', 10, 18],
  ['back', 10, 18],
  ['quads', 10, 18],
  ['hamstrings', 10, 18],
  ['glutes', 8, 16],
  ['shoulders', 10, 18],
  ['rear_delts', 6, 14],
  ['biceps', 6, 14],
  ['triceps', 6, 14],
  ['calves', 6, 12],
  ['abs', 6, 12],
];

const MUSCLE_ES_LABELS: Record<MuscleGroup, string> = {
  chest: 'Pecho',
  back: 'Espalda',
  shoulders: 'Hombros',
  rear_delts: 'Deltoide post.',
  biceps: 'Bíceps',
  triceps: 'Tríceps',
  forearms: 'Antebrazo',
  quads: 'Cuádriceps',
  hamstrings: 'Femoral',
  glutes: 'Glúteo',
  adductors: 'Aductores',
  abductors: 'Abductores',
  calves: 'Gemelos',
  abs: 'Abdomen',
  lower_back: 'Espalda baja',
  neck: 'Cuello',
};

export function evaluateWeeklyMuscleVolume(
  sessions: readonly WorkoutSession[],
  exercises: readonly Exercise[],
  nowIso = new Date().toISOString(),
): WeeklyVolumeReport {
  const nowMs = new Date(nowIso).getTime();
  const cutoffMs = nowMs - 7 * 24 * 60 * 60 * 1000;
  const recent = sessions.filter((s) => new Date(s.startedAt).getTime() >= cutoffMs);
  const exById = new Map(exercises.map((e) => [e.id, e]));

  const counts = new Map<MuscleGroup, number>();
  let totalWorkingSets = 0;
  let totalWarmupSets = 0;

  for (const session of recent) {
    for (const set of session.sets) {
      if (set.type === 'warmup') {
        totalWarmupSets += 1;
        continue;
      }
      if (set.reps <= 0) continue;
      totalWorkingSets += 1;
      const ex = exById.get(set.exerciseId);
      if (ex) {
        counts.set(ex.muscleGroup, (counts.get(ex.muscleGroup) ?? 0) + 1);
      }
    }
  }

  const coreSet = new Set<MuscleGroup>(CORE_TARGETS.map(([g]) => g));
  const muscleStats: MuscleVolumeStat[] = CORE_TARGETS.map(([muscleGroup, minTarget, maxTarget]) => {
    const workingSets = counts.get(muscleGroup) ?? 0;
    const status = workingSets < minTarget ? 'low' : workingSets > maxTarget ? 'high' : 'optimal';
    const progressRatio = minTarget > 0 ? Math.min(1, workingSets / minTarget) : 0;
    return {
      muscleGroup,
      workingSets,
      minTarget,
      maxTarget,
      isCoreGroup: true,
      status,
      progressRatio,
    };
  });

  for (const [muscleGroup, workingSets] of counts.entries()) {
    if (coreSet.has(muscleGroup) || workingSets <= 0) continue;
    const minTarget = 4;
    const maxTarget = 12;
    const status = workingSets < minTarget ? 'low' : workingSets > maxTarget ? 'high' : 'optimal';
    muscleStats.push({
      muscleGroup,
      workingSets,
      minTarget,
      maxTarget,
      isCoreGroup: false,
      status,
      progressRatio: Math.min(1, workingSets / minTarget),
    });
  }

  muscleStats.sort((a, b) => {
    if (b.workingSets !== a.workingSets) return b.workingSets - a.workingSets;
    return MUSCLE_ES_LABELS[a.muscleGroup].localeCompare(MUSCLE_ES_LABELS[b.muscleGroup]);
  });

  const nextWeekPriorities = muscleStats
    .filter((s) => s.isCoreGroup && s.workingSets < s.minTarget)
    .sort((a, b) => {
      if (a.progressRatio !== b.progressRatio) return a.progressRatio - b.progressRatio;
      return a.workingSets - b.workingSets;
    })
    .slice(0, 3);

  let summaryNote: string;
  if (recent.length === 0) {
    summaryNote =
      'Aún no hay sesiones en los últimos 7 días. Al guardar tus entrenos verás el recuento muscular semanal y tus prioridades.';
  } else if (nextWeekPriorities.length === 0) {
    summaryNote =
      'Balance semanal excelente: todos los grupos principales cumplieron el mínimo óptimo ACSM 2026.';
  } else {
    const names = nextWeekPriorities
      .map((p) => `${MUSCLE_ES_LABELS[p.muscleGroup]} (${p.workingSets}/${p.minTarget})`)
      .join(', ');
    summaryNote = `Prioriza la próxima semana: ${names}. Colócalos al inicio de tus sesiones o suma +2–3 series limpias.`;
  }

  return {
    totalWorkingSets,
    totalWarmupSets,
    sessionCount: recent.length,
    muscleStats,
    nextWeekPriorities,
    summaryNote,
  };
}
