import { estimate1RM } from '../domain/rpe.ts';
import {
  PR_REP_BENCHMARKS,
  type PRRecord,
  type PrRepBenchmark,
  type WorkoutSession,
} from '../domain/types.ts';

const BENCHMARK_SET = new Set<number>(PR_REP_BENCHMARKS);

function isBenchmarkRep(reps: number): reps is PrRepBenchmark {
  return BENCHMARK_SET.has(reps);
}

/**
 * Calcula el PR Scoreboard (1, 2, 3, 4, 5, 8, 10, 12, 15, 20 reps) aislado por perfil.
 * Solo considera series efectivas (excluye warmup) y guarda la mejor carga por ejercicio y rep.
 */
export function computePrScoreboard(
  sessions: WorkoutSession[],
  profileId: string,
): PRRecord[] {
  const bestByKey = new Map<string, PRRecord>();

  for (const session of sessions) {
    if (session.profileId !== profileId) continue;

    for (const set of session.sets) {
      if (set.type === 'warmup') continue;
      if (set.weight <= 0 || !isBenchmarkRep(set.reps)) continue;

      const key = `${set.exerciseId}::${set.reps}::${session.unit}`;
      const existing = bestByKey.get(key);

      if (
        !existing ||
        set.weight > existing.weight ||
        (set.weight === existing.weight && set.completedAt < existing.date)
      ) {
        bestByKey.set(key, {
          profileId,
          exerciseId: set.exerciseId,
          reps: set.reps,
          weight: set.weight,
          unit: session.unit,
          date: set.completedAt,
          sessionId: session.id,
          estimated1RM: estimate1RM(set.weight, set.reps),
        });
      }
    }
  }

  return Array.from(bestByKey.values()).sort((a, b) => {
    if (a.exerciseId !== b.exerciseId) return a.exerciseId.localeCompare(b.exerciseId);
    return a.reps - b.reps;
  });
}
