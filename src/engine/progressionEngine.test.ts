import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BASE_EXERCISE_CATALOG, findExerciseById } from '../data/exerciseCatalog.ts';
import {
  createInitialProfiles,
  createInitialRoutines,
  PROFILE_1_ID,
  PROFILE_2_ID,
} from '../data/seedProfiles.ts';
import { calculateBackoffWeight, estimate1RM, normalizeRpe, rpeToRir } from '../domain/rpe.ts';
import type { RoutineExercise, SetLog, WorkoutSession } from '../domain/types.ts';
import { computePrScoreboard } from './prScoreboard.ts';
import { computeSessionRpeMetrics, evaluateProgression } from './progressionEngine.ts';
import { getRaiderWavePrescription } from './raiderWaves.ts';

function makeSet(
  setIndex: number,
  weight: number,
  reps: number,
  rpe?: number,
  type: SetLog['type'] = 'working',
  exerciseId = 'ex-horizontal-row',
): SetLog {
  return {
    id: `set-${setIndex}-${weight}-${reps}`,
    routineExerciseId: 're-test',
    exerciseId,
    setIndex,
    type,
    weight,
    reps,
    rpe,
    completedAt: '2026-12-14T18:00:00.000Z',
  };
}

const tripleExercise: RoutineExercise = {
  id: 're-test',
  exerciseId: 'ex-horizontal-row',
  order: 1,
  restSeconds: 150,
  initialWeightKg: 60,
  weightIncrement: 2.5,
  progression: {
    type: 'triple_progression',
    minSets: 3,
    maxSets: 5,
    minReps: 8,
    maxReps: 12,
    targetRpe: 8.0,
    plusLastSet: true,
  },
};

describe('RPE & weight math helpers', () => {
  it('normalizes RPE to 0.5 increments between 6 and 10 and computes RIR', () => {
    assert.equal(normalizeRpe(8.3), 8.5);
    assert.equal(normalizeRpe(11), 10);
    assert.equal(normalizeRpe(4), 6);
    assert.equal(rpeToRir(8), 2);
    assert.equal(rpeToRir(9.5), 0.5);
  });

  it('matches exact Raider 2025 MROUND 85% back-off calculations from RAIDER 2026 sheet', () => {
    // Upper 1 Flat Press: 70 lb -> 60 lb | 32 kg -> 27.5 kg
    assert.equal(calculateBackoffWeight(70, 'lb'), 60);
    assert.equal(calculateBackoffWeight(32, 'kg'), 27.5);
    // Lower 1 RDLs: 135 lb -> 115 lb | 60 kg -> 50 kg (60 * 0.85 = 51 -> 50)
    assert.equal(calculateBackoffWeight(135, 'lb'), 115);
    assert.equal(calculateBackoffWeight(60, 'kg'), 50);
    // Upper 2 Press: 90 lb -> 75 lb (90 * 0.85 = 76.5 -> 75)
    assert.equal(calculateBackoffWeight(90, 'lb'), 75);
  });

  it('estimates 1RM using Epley formula', () => {
    assert.equal(estimate1RM(100, 1), 100);
    assert.equal(estimate1RM(100, 10), 133.33);
  });
});

describe('Triple Progression + RPE Engine', () => {
  it('returns baseline recommendation when there is no history', () => {
    const rec = evaluateProgression({
      routineExercise: tripleExercise,
      unit: 'kg',
      recentSessions: [],
    });

    assert.equal(rec.action, 'start_baseline');
    assert.equal(rec.suggestedWeight, 60);
    assert.equal(rec.suggestedSets, 3);
    assert.deepEqual(rec.suggestedRepRange, { min: 8, max: 12 });
  });

  it('ignores warmup sets when computing RPE metrics and progression', () => {
    const session: SetLog[] = [
      makeSet(1, 30, 12, 6, 'warmup'),
      makeSet(2, 45, 6, 6, 'warmup'),
      makeSet(3, 60, 10, 7.5, 'working'),
      makeSet(4, 60, 10, 8.0, 'working'),
      makeSet(5, 60, 9, 8.5, 'working'),
    ];

    const metrics = computeSessionRpeMetrics(session, 8.0);
    assert.equal(metrics.workingSetsCount, 3);
    assert.equal(metrics.avgRpe, 8.0);
    assert.equal(metrics.lastSetRpe, 8.5);

    const rec = evaluateProgression({
      routineExercise: tripleExercise,
      unit: 'kg',
      recentSessions: [session],
    });
    assert.equal(rec.action, 'increase_reps');
    assert.equal(rec.suggestedWeight, 60);
    assert.equal(rec.suggestedSets, 3);
  });

  it('Step 2: increases sets when all working sets hit maxReps within target RPE', () => {
    const session: SetLog[] = [
      makeSet(1, 60, 12, 7.5),
      makeSet(2, 60, 12, 8.0),
      makeSet(3, 60, 13, 8.5),
    ];

    const rec = evaluateProgression({
      routineExercise: tripleExercise,
      unit: 'kg',
      recentSessions: [session],
    });

    assert.equal(rec.action, 'increase_sets');
    assert.equal(rec.suggestedWeight, 60);
    assert.equal(rec.suggestedSets, 4);
    assert.deepEqual(rec.suggestedRepRange, { min: 8, max: 12 });
  });

  it('Step 3: increases weight and resets to minSets when maxSets x maxReps is achieved', () => {
    const session: SetLog[] = [
      makeSet(1, 60, 12, 7.5),
      makeSet(2, 60, 12, 8.0),
      makeSet(3, 60, 12, 8.0),
      makeSet(4, 60, 12, 8.5),
      makeSet(5, 60, 12, 8.5),
    ];

    const rec = evaluateProgression({
      routineExercise: tripleExercise,
      unit: 'kg',
      recentSessions: [session],
    });

    assert.equal(rec.action, 'increase_weight');
    assert.equal(rec.suggestedWeight, 62.5);
    assert.equal(rec.suggestedSets, 3);
    assert.deepEqual(rec.suggestedRepRange, { min: 8, max: 12 });
  });

  it('triggers RPE 10 safety brake on last working set even if average RPE is within tolerance', () => {
    const session: SetLog[] = [
      makeSet(1, 60, 12, 7.5),
      makeSet(2, 60, 12, 8.0),
      makeSet(3, 60, 12, 10.0), // avg = 8.5 (within 8.0 + 0.5), but last set hit RPE 10!
    ];

    const rec = evaluateProgression({
      routineExercise: tripleExercise,
      unit: 'kg',
      recentSessions: [session],
    });

    assert.equal(rec.metrics.avgRpe, 8.5);
    assert.equal(rec.metrics.rpe10BrakeTriggered, true);
    assert.equal(rec.action, 'hold');
    assert.equal(rec.suggestedWeight, 60);
    assert.equal(rec.suggestedSets, 3);
  });

  it('fast-tracks weight when average RPE is at least 1.5 below target and reps met minimum', () => {
    const session: SetLog[] = [
      makeSet(1, 60, 10, 6.0),
      makeSet(2, 60, 10, 6.5),
      makeSet(3, 60, 10, 6.5),
    ];

    const rec = evaluateProgression({
      routineExercise: tripleExercise,
      unit: 'kg',
      recentSessions: [session],
    });

    assert.equal(rec.action, 'fast_track_weight');
    assert.equal(rec.suggestedWeight, 62.5);
    assert.equal(rec.suggestedSets, 3);
  });

  it('holds load when average RPE exceeds target + tolerance or reps fall below minReps', () => {
    const highRpeSession: SetLog[] = [
      makeSet(1, 60, 10, 9.0),
      makeSet(2, 60, 10, 9.0),
      makeSet(3, 60, 9, 9.5),
    ];
    const recHighRpe = evaluateProgression({
      routineExercise: tripleExercise,
      unit: 'kg',
      recentSessions: [highRpeSession],
    });
    assert.equal(recHighRpe.action, 'hold');

    const lowRepsSession: SetLog[] = [
      makeSet(1, 60, 8, 8.0),
      makeSet(2, 60, 7, 8.0),
      makeSet(3, 60, 7, 8.5),
    ];
    const recLowReps = evaluateProgression({
      routineExercise: tripleExercise,
      unit: 'kg',
      recentSessions: [lowRepsSession],
    });
    assert.equal(recLowReps.action, 'hold');
  });

  it('recommends a deload after two consecutive overshoot sessions', () => {
    const latest: SetLog[] = [
      makeSet(1, 60, 9, 9.0),
      makeSet(2, 60, 9, 9.0),
      makeSet(3, 60, 8, 9.5),
    ];
    const previous: SetLog[] = [
      makeSet(1, 60, 10, 9.0),
      makeSet(2, 60, 9, 9.5),
      makeSet(3, 60, 8, 9.5),
    ];

    const rec = evaluateProgression({
      routineExercise: tripleExercise,
      unit: 'kg',
      recentSessions: [latest, previous],
    });

    assert.equal(rec.action, 'deload');
    assert.ok(rec.suggestedWeight !== null && rec.suggestedWeight < 60);
    assert.equal(rec.suggestedSets, 3);
  });
});

describe('Raider 2025 Top Set + Back-off, Dynamic Double, AMRAP 2/3, Myorep Match', () => {
  it('verifies staggered Deadlift vs Squat 12-week Raider waves', () => {
    assert.equal(getRaiderWavePrescription('deadlift', 3).targetRpe, 9);
    assert.equal(getRaiderWavePrescription('squat', 3).targetRpe, 7);
    assert.equal(getRaiderWavePrescription('deadlift', 4).targetRpe, 6);
    assert.equal(getRaiderWavePrescription('squat', 4).targetRpe, 9);

    const pressWk7 = getRaiderWavePrescription('press', 7);
    assert.equal(pressWk7.topSetReps, 8);
    assert.equal(pressWk7.targetRpe, 7);
    assert.equal(pressWk7.backoffReps, 10);
  });

  it('advances Raider Top Set + Back-off week and calculates 85% rounded back-offs', () => {
    const benchExercise: RoutineExercise = {
      id: 're-bench',
      exerciseId: 'ex-flat-press',
      order: 1,
      restSeconds: 180,
      initialWeightLb: 70,
      progression: {
        type: 'top_set_backoff',
        waveType: 'press',
        currentWeek: 1,
        backoffPercent: 0.85,
        minBackoffSets: 2,
        maxBackoffSets: 3,
      },
    };

    const rec = evaluateProgression({
      routineExercise: benchExercise,
      exercise: findExerciseById('ex-flat-press'),
      unit: 'lb',
      recentSessions: [
        [
          makeSet(1, 70, 12, 7.0, 'top_set', 'ex-flat-press'),
          makeSet(2, 60, 12, 7.5, 'backoff', 'ex-flat-press'),
          makeSet(3, 60, 12, 8.0, 'backoff', 'ex-flat-press'),
        ],
      ],
    });

    assert.equal(rec.action, 'advance_week');
    assert.equal(rec.nextWeek, 2);
    assert.equal(rec.suggestedTargetRpe, 8);
    assert.equal(rec.suggestedWeight, 75);
    assert.equal(rec.suggestedBackoffWeight, 65); // 75 * 0.85 = 63.75 -> 65 lb
  });

  it('Dynamic Double Progression jumps directly to weight increase once maxReps is hit', () => {
    const curlEx: RoutineExercise = {
      id: 're-curl',
      exerciseId: 'ex-supinated-bicep',
      order: 1,
      restSeconds: 90,
      weightIncrement: 2,
      progression: {
        type: 'dynamic_double',
        minSets: 3,
        maxSets: 3,
        minReps: 8,
        maxReps: 12,
        targetRpe: 8.5,
      },
    };

    const rec = evaluateProgression({
      routineExercise: curlEx,
      unit: 'kg',
      recentSessions: [[makeSet(1, 12, 12, 8), makeSet(2, 12, 12, 8.5), makeSet(3, 12, 12, 8.5)]],
    });

    assert.equal(rec.action, 'increase_weight');
    assert.equal(rec.suggestedWeight, 14);
    assert.equal(rec.suggestedSets, 3);
  });

  it('AMRAP + 2/3 increases weight once all 3 sets match week-1 baseline AMRAP', () => {
    const tricepEx: RoutineExercise = {
      id: 're-tri',
      exerciseId: 'ex-tricep-ext',
      order: 1,
      restSeconds: 90,
      weightIncrement: 5,
      progression: {
        type: 'amrap_two_thirds',
        sets: 3,
        initialAmrapTargetReps: 12,
        baselineAmrapReps: 12,
        targetRpe: 9.0,
      },
    };

    const recProgress = evaluateProgression({
      routineExercise: tricepEx,
      unit: 'lb',
      recentSessions: [[makeSet(1, 50, 12, 9), makeSet(2, 50, 9, 8.5), makeSet(3, 50, 8, 9)]],
    });
    assert.equal(recProgress.action, 'increase_reps');

    const recDone = evaluateProgression({
      routineExercise: tricepEx,
      unit: 'lb',
      recentSessions: [[makeSet(1, 50, 12, 8.5), makeSet(2, 50, 12, 9), makeSet(3, 50, 12, 9)]],
    });
    assert.equal(recDone.action, 'increase_weight');
    assert.equal(recDone.suggestedWeight, 55);
  });

  it('Myorep Match increases weight when all sets reach maxReps +/- 1', () => {
    const rearDeltEx: RoutineExercise = {
      id: 're-rd',
      exerciseId: 'ex-rear-delt-1',
      order: 1,
      restSeconds: 90,
      weightIncrement: 5,
      progression: {
        type: 'myorep_match',
        topSets: 1,
        matchSets: 2,
        minReps: 10,
        maxReps: 15,
        targetRpe: 9.0,
      },
    };

    const rec = evaluateProgression({
      routineExercise: rearDeltEx,
      unit: 'lb',
      recentSessions: [
        [
          makeSet(1, 85, 15, 9, 'top_set'),
          makeSet(2, 85, 14, 9, 'myorep_match'),
          makeSet(3, 85, 14, 9, 'myorep_match'),
        ],
      ],
    });

    assert.equal(rec.action, 'increase_weight');
    assert.equal(rec.suggestedWeight, 90);
  });
});

describe('PR Scoreboard & Seed Profile Isolation', () => {
  it('computes PR Scoreboard strictly isolated per profile and ignores warmups/non-benchmarks', () => {
    const sessions: WorkoutSession[] = [
      {
        id: 's1',
        profileId: PROFILE_1_ID,
        routineId: 'r1',
        routineDayId: 'd1',
        startedAt: '2026-12-10T10:00:00Z',
        unit: 'lb',
        sets: [
          makeSet(1, 95, 5, 6, 'warmup', 'ex-flat-press'),
          makeSet(2, 135, 8, 8, 'working', 'ex-flat-press'),
          makeSet(3, 145, 7, 9, 'working', 'ex-flat-press'), // 7 is not a PR benchmark
        ],
      },
      {
        id: 's2',
        profileId: PROFILE_2_ID,
        routineId: 'r2',
        routineDayId: 'd2',
        startedAt: '2026-12-11T10:00:00Z',
        unit: 'kg',
        sets: [makeSet(1, 100, 8, 8, 'working', 'ex-flat-press')],
      },
    ];

    const p1Prs = computePrScoreboard(sessions, PROFILE_1_ID);
    const p2Prs = computePrScoreboard(sessions, PROFILE_2_ID);

    assert.equal(p1Prs.length, 1);
    assert.equal(p1Prs[0]?.profileId, PROFILE_1_ID);
    assert.equal(p1Prs[0]?.reps, 8);
    assert.equal(p1Prs[0]?.weight, 135);
    assert.equal(p1Prs[0]?.unit, 'lb');

    assert.equal(p2Prs.length, 1);
    assert.equal(p2Prs[0]?.profileId, PROFILE_2_ID);
    assert.equal(p2Prs[0]?.reps, 8);
    assert.equal(p2Prs[0]?.weight, 100);
    assert.equal(p2Prs[0]?.unit, 'kg');
  });

  it('seeds two independent profiles (Profile 1: 4 routines, Profile 2 Isa: 3 routines) with deduplicated valid catalog IDs', () => {
    const profiles = createInitialProfiles('2026-12-15T00:00:00Z');
    const routines = createInitialRoutines('2026-12-15T00:00:00Z');

    assert.equal(profiles.length, 2);
    const p1Routines = routines.filter((r) => r.profileId === PROFILE_1_ID);
    const p2Routines = routines.filter((r) => r.profileId === PROFILE_2_ID);
    assert.equal(p1Routines.length, 4);
    assert.equal(p2Routines.length, 3);

    assert.deepEqual(
      p1Routines.map((r) => r.name),
      ['Beast Slayer', 'The Hybrid', 'The Hunter', 'Raider 2025'],
    );
    assert.equal(p1Routines.find((r) => r.active)?.name, 'Beast Slayer');

    assert.deepEqual(
      p2Routines.map((r) => r.name),
      ['BL + U + L', 'BL + U + LA + SH', 'FullBody (Isa)'],
    );
    assert.equal(p2Routines.find((r) => r.active)?.name, 'BL + U + L');

    // Verify Sharms + Cardio principles (Timed Circuit + ACSM 2026 controlled finisher + Zona 2 cardio)
    const isaSharms = p2Routines[1]!.days[3]!;
    assert.equal(isaSharms.name, 'Sharms + Cardio');
    assert.ok(isaSharms.cardioNote?.includes('Zona 2'));
    assert.equal(isaSharms.exercises.some((e) => e.isCircuit && e.trackCircuitTime), true);
    assert.equal(
      isaSharms.exercises.every(
        (e) => !('targetRpe' in e.progression) || e.progression.targetRpe <= 8.5,
      ),
      true,
    );

    // Verify ACSM 2026 compound-first ordering on BL + U + LA + SH -> Upper Body (DB Press first)
    assert.equal(p2Routines[1]!.days[1]!.exercises[0]!.exerciseId, 'ex-full-rom-db-press');

    const beastSlayer = p1Routines[0]!;
    assert.deepEqual(
      beastSlayer.days.map((d) => d.name),
      [
        'Day 1 - Upper 1',
        'Day 2 - Lower 1',
        'Day 3 - Pull & Bíceps',
        'Day 4 - Push & Tríceps',
        'Day 5 - Lower 2 & Detalles',
      ],
    );
    assert.equal(beastSlayer.days[0]?.exercises[0]?.initialWeightLb, 70);
    assert.equal(beastSlayer.days[1]?.exercises[0]?.initialWeightLb, 430);
    assert.equal(beastSlayer.days[2]?.exercises[0]?.initialWeightLb, 180);
    assert.equal(beastSlayer.days[3]?.exercises[0]?.initialWeightLb, 40);
    assert.equal(beastSlayer.days[4]?.exercises[1]?.initialWeightLb, 330);

    // Strict deduplication check: zero duplicate IDs and zero duplicate normalized names
    const catalogIds = new Set<string>();
    const normalizedNames = new Set<string>();
    for (const ex of BASE_EXERCISE_CATALOG) {
      assert.equal(catalogIds.has(ex.id), false, `Duplicate catalog ID: ${ex.id}`);
      catalogIds.add(ex.id);
      const norm = ex.name.trim().toLowerCase();
      assert.equal(normalizedNames.has(norm), false, `Duplicate catalog name: ${ex.name}`);
      normalizedNames.add(norm);
    }

    // Every single exercise across all 7 routines must resolve in BASE_EXERCISE_CATALOG
    for (const routine of routines) {
      for (const day of routine.days) {
        for (const ex of day.exercises) {
          assert.equal(
            catalogIds.has(ex.exerciseId),
            true,
            `Missing catalog ID "${ex.exerciseId}" in ${routine.name} / ${day.name}`,
          );
        }
      }
    }
  });
});

describe('Beast Slayer FAQ Recommendations Engine', () => {
  it('Q1: Dynamic Double Progression bumps weight independently per set when only Set 1 reaches maxReps', () => {
    const ddpEx: RoutineExercise = {
      id: 're-ddp-test',
      exerciseId: 'ex-atg-leg-press',
      order: 1,
      restSeconds: 150,
      weightIncrement: 10,
      progression: {
        type: 'dynamic_double',
        minSets: 3,
        maxSets: 3,
        minReps: 8,
        maxReps: 12,
        targetRpe: 8.5,
        perSetProgression: true,
      },
    };

    const rec = evaluateProgression({
      routineExercise: ddpEx,
      unit: 'lb',
      recentSessions: [
        [
          makeSet(1, 200, 12, 8.5, 'working', 'ex-atg-leg-press'),
          makeSet(2, 200, 10, 8.5, 'working', 'ex-atg-leg-press'),
          makeSet(3, 200, 9, 8.5, 'working', 'ex-atg-leg-press'),
        ],
      ],
    });

    assert.equal(rec.action, 'increase_weight_per_set');
    assert.deepEqual(rec.suggestedPerSetWeights, [210, 200, 200]);
    assert.equal(rec.suggestedWeight, 210);
  });

  it('Q1: Triple Progression holds load and asks to improve rep quality when maxReps has sloppy reps', () => {
    const session: SetLog[] = [
      { ...makeSet(1, 60, 12, 8.0), repQuality: 'clean' },
      { ...makeSet(2, 60, 12, 8.0), repQuality: 'clean' },
      { ...makeSet(3, 60, 12, 8.5), repQuality: 'sloppy' },
    ];

    const rec = evaluateProgression({
      routineExercise: tripleExercise,
      unit: 'kg',
      recentSessions: [session],
    });

    assert.equal(rec.action, 'improve_rep_quality');
    assert.equal(rec.suggestedWeight, 60);
    assert.equal(rec.metrics.hasSloppyReps, true);
  });

  it('Q4: Weighted Calisthenics sums bodyweight + addedWeight for total effective load', () => {
    const pullUpEx = findExerciseById('ex-neutral-pullup')!;
    assert.equal(pullUpEx.isWeightedCalisthenics, true);

    const re: RoutineExercise = {
      id: 're-pullup',
      exerciseId: 'ex-neutral-pullup',
      order: 1,
      restSeconds: 120,
      progression: {
        type: 'double_progression',
        minSets: 3,
        maxSets: 3,
        minReps: 6,
        maxReps: 10,
        targetRpe: 8.5,
      },
    };

    const rec = evaluateProgression({
      routineExercise: re,
      exercise: pullUpEx,
      unit: 'lb',
      profileBodyweight: 180,
      recentSessions: [
        [
          { ...makeSet(1, 205, 10, 8.5, 'working', 'ex-neutral-pullup'), bodyweight: 180, addedWeight: 25 },
          { ...makeSet(2, 205, 10, 8.5, 'working', 'ex-neutral-pullup'), bodyweight: 180, addedWeight: 25 },
          { ...makeSet(3, 205, 10, 8.5, 'working', 'ex-neutral-pullup'), bodyweight: 180, addedWeight: 25 },
        ],
      ],
    });

    assert.equal(rec.action, 'increase_weight');
    assert.equal(rec.suggestedWeight, 210); // 180 BW + 25 added + 5 lb increment
  });

  it('Q7: Linear Periodization computes 10-week Strength Singles %1RM and respects Week 5 elbow cap on 6w short cycle', () => {
    const lpBench: RoutineExercise = {
      id: 're-lp-bench',
      exerciseId: 'ex-bench-variation',
      order: 1,
      restSeconds: 180,
      progression: {
        type: 'linear_periodization',
        template: 'strength_singles_10w',
        currentWeek: 5,
        estimated1RM: 300,
      },
    };

    // Completing week 5 advances to week 6: 1 Top Single @ 83% (250 lb) + 3 sets @ 80% (240 lb)
    const rec = evaluateProgression({
      routineExercise: lpBench,
      unit: 'lb',
      recentSessions: [[makeSet(1, 230, 5, 7.0, 'working', 'ex-bench-variation')]],
    });

    assert.equal(rec.action, 'advance_week');
    assert.equal(rec.nextWeek, 6);
    assert.equal(rec.suggestedWeight, 250);
    assert.equal(rec.suggestedBackoffWeight, 240);

    const lpTri: RoutineExercise = {
      id: 're-lp-tri',
      exerciseId: 'ex-ez-skullcrusher',
      order: 1,
      restSeconds: 90,
      progression: {
        type: 'linear_periodization',
        template: 'short_cycle_6w',
        currentWeek: 5,
        stopAtWeek5ForElbows: true,
      },
    };
    const recTri = evaluateProgression({
      routineExercise: lpTri,
      unit: 'lb',
      recentSessions: [[makeSet(1, 50, 8, 9.0, 'working', 'ex-ez-skullcrusher')]],
    });
    assert.equal(recTri.nextWeek, 1); // capped at Week 5 for elbows, loops to Week 1
  });

  it('Q10 & Timed Reps: Cluster Set and 30-40 fast reps track total reps and completion seconds', () => {
    const timedEx: RoutineExercise = {
      id: 're-timed',
      exerciseId: 'ex-leg-extension',
      order: 1,
      restSeconds: 90,
      weightIncrement: 5,
      progression: {
        type: 'timed_reps',
        minTotalReps: 30,
        maxTotalReps: 40,
        targetTimeSeconds: 85,
        targetRpe: 9.5,
      },
    };

    const recBeat = evaluateProgression({
      routineExercise: timedEx,
      unit: 'lb',
      recentSessions: [[{ ...makeSet(1, 125, 35, 9.5, 'timed_challenge'), durationSeconds: 85 }]],
    });
    assert.equal(recBeat.action, 'beat_time');
    assert.equal(recBeat.suggestedWeight, 125);

    const recFast = evaluateProgression({
      routineExercise: timedEx,
      unit: 'lb',
      recentSessions: [[{ ...makeSet(1, 125, 40, 9.5, 'timed_challenge'), durationSeconds: 70 }]],
    });
    assert.equal(recFast.action, 'increase_weight');
    assert.equal(recFast.suggestedWeight, 130);

    const clusterEx: RoutineExercise = {
      id: 're-cluster',
      exerciseId: 'ex-assisted-lateral-raise',
      order: 1,
      restSeconds: 90,
      weightIncrement: 5,
      progression: {
        type: 'cluster_set',
        durationMinutes: 4,
        initialRepMaxRange: { min: 10, max: 15 },
        clusterRepsRange: { min: 3, max: 5 },
        intraRestSeconds: { min: 5, max: 10 },
        targetRpe: 9.0,
      },
    };
    const recCluster = evaluateProgression({
      routineExercise: clusterEx,
      unit: 'lb',
      recentSessions: [[{ ...makeSet(1, 70, 48, 9.0, 'cluster'), durationSeconds: 240 }]],
    });
    assert.equal(recCluster.action, 'increase_weight');
    assert.equal(recCluster.suggestedWeight, 75);
  });

  it('Q6 & Q3: Session Deload applies -10% load and fewer sets, while stagnation triggers 7-point Volume Self-Audit', () => {
    const recDeload = evaluateProgression({
      routineExercise: tripleExercise,
      unit: 'kg',
      sessionDeload: true,
      recentSessions: [
        [makeSet(1, 100, 10, 8.0), makeSet(2, 100, 10, 8.0), makeSet(3, 100, 10, 8.0)],
      ],
    });
    assert.equal(recDeload.action, 'deload');
    assert.equal(recDeload.isDeloadApplied, true);
    assert.equal(recDeload.suggestedWeight, 90);
    assert.equal(recDeload.suggestedSets, 2);

    // 2 identical stalled sessions -> suggestVolumeAudit === true
    const stalledSet = [makeSet(1, 60, 9, 8.0), makeSet(2, 60, 9, 8.0), makeSet(3, 60, 9, 8.0)];
    const recStalled = evaluateProgression({
      routineExercise: tripleExercise,
      unit: 'kg',
      recentSessions: [stalledSet, stalledSet],
    });
    assert.equal(recStalled.suggestVolumeAudit, true);
  });

  it('Isa_workout: AMRAP sets track total reps and increase load once all sets hit 20+ clean reps', () => {
    const amrapEx: RoutineExercise = {
      id: 're-amrap-isa',
      exerciseId: 'ex-leg-raises',
      order: 1,
      restSeconds: 90,
      weightIncrement: 2.5,
      progression: {
        type: 'amrap_sets',
        sets: 3,
        minTargetReps: 10,
        targetRpe: 9.5,
      },
    };

    const recBeat = evaluateProgression({
      routineExercise: amrapEx,
      unit: 'kg',
      recentSessions: [
        [makeSet(1, 0, 14, 9.5), makeSet(2, 0, 12, 9.5), makeSet(3, 0, 10, 9.5)],
      ],
    });
    assert.equal(recBeat.action, 'increase_reps');
    assert.equal(recBeat.metrics.totalReps, 36);

    const recLoadUp = evaluateProgression({
      routineExercise: amrapEx,
      unit: 'kg',
      recentSessions: [
        [
          { ...makeSet(1, 5, 22, 9.0), repQuality: 'clean' },
          { ...makeSet(2, 5, 21, 9.5), repQuality: 'clean' },
          { ...makeSet(3, 5, 20, 9.5), repQuality: 'clean' },
        ],
      ],
    });
    assert.equal(recLoadUp.action, 'increase_weight');
    assert.equal(recLoadUp.suggestedWeight, 7.5);
  });
});
