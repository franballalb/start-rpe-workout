import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  AppleWatchWorkout,
  DailyHealthEntry,
  Profile,
  WorkoutSession,
} from '../domain/types.ts';
import { createDietaDiciembrePreset } from './dietParser.ts';
import { evaluateHealthCoach } from './healthCoach.ts';

const TEST_PROFILE: Profile = {
  id: 'profile-1',
  name: 'Perfil 1',
  accentColor: '#28cd4f',
  weightUnit: 'lb',
  rpeTolerance: 0.5,
  createdAt: '2026-12-01T00:00:00.000Z',
};

function makeSession(id: string, startedAt: string, rpe: number, setCount = 12): WorkoutSession {
  return {
    id,
    profileId: TEST_PROFILE.id,
    routineId: 'r-1',
    routineDayId: 'd-1',
    startedAt,
    completedAt: startedAt,
    unit: 'lb',
    sets: Array.from({ length: setCount }, (_, i) => ({
      id: `${id}-s-${i}`,
      routineExerciseId: 're-1',
      exerciseId: 'ex-1',
      setIndex: i + 1,
      type: 'working',
      weight: 185,
      reps: 8,
      rpe,
      completedAt: startedAt,
    })),
  };
}

describe('Phase 6C: Bevel-Style HealthHub Coach & Readiness Engine', () => {
  it('computes Peak Recovery, high Target Strain, and charged Energy Bank when vitals and sleep are optimal', () => {
    const nowIso = '2026-12-15T12:00:00.000Z';
    const diet = createDietaDiciembrePreset(TEST_PROFILE.id, nowIso);
    const dailyHealth: DailyHealthEntry[] = [
      {
        id: 'h-15',
        profileId: TEST_PROFILE.id,
        date: '2026-12-15',
        sleepDurationMinutes: 480, // 8h
        sleepDeepMinutes: 100,
        sleepRemMinutes: 110,
        restingHeartRate: 51,
        hrvMs: 76,
        steps: 3200,
        completedMealIds: ['meal-1', 'meal-2', 'meal-3', 'meal-4', 'meal-5'],
        completedSupplements: diet.supplements,
        waterLiters: 2.5,
        updatedAt: nowIso,
      },
      {
        id: 'h-14',
        profileId: TEST_PROFILE.id,
        date: '2026-12-14',
        sleepDurationMinutes: 430,
        restingHeartRate: 54,
        hrvMs: 66,
        updatedAt: '2026-12-14T12:00:00.000Z',
      },
      {
        id: 'h-13',
        profileId: TEST_PROFILE.id,
        date: '2026-12-13',
        sleepDurationMinutes: 425,
        restingHeartRate: 55,
        hrvMs: 64,
        updatedAt: '2026-12-13T12:00:00.000Z',
      },
    ];

    const report = evaluateHealthCoach({
      profile: TEST_PROFILE,
      dailyHealth,
      watchWorkouts: [],
      sessions: [makeSession('s-1', '2026-12-13T18:00:00.000Z', 8.0)],
      activeDiet: diet,
      nowIso,
    });

    assert.equal(report.readinessLevel, 'peak');
    assert.ok((report.readinessScore ?? 0) >= 85);
    assert.ok((report.bevel.recoveryPct ?? 0) >= 85);
    assert.ok((report.bevel.sleepPct ?? 0) >= 92);
    assert.deepEqual(report.bevel.targetStrainRange, { min: 65, max: 85 });
    assert.ok((report.bevel.energyBankPct ?? 0) >= 75);
    assert.equal(report.trainingGuidance.mode, 'push');
    assert.equal(report.trainingGuidance.suggestDeloadToggle, false);

    const hrvTile = report.bevel.healthMonitor.find((m) => m.key === 'hrv');
    const rhrTile = report.bevel.healthMonitor.find((m) => m.key === 'rhr');
    assert.equal(hrvTile?.status, 'optimal');
    assert.equal(rhrTile?.status, 'optimal');
  });

  it('triggers Deload -10% suggestion, low Target Strain, and vital alerts when sleep is short + HRV drops + RHR spikes + RPE is high in deficit', () => {
    const nowIso = '2026-12-15T12:00:00.000Z';
    const diet = createDietaDiciembrePreset(TEST_PROFILE.id, nowIso);
    const dailyHealth: DailyHealthEntry[] = [
      {
        id: 'h-15',
        profileId: TEST_PROFILE.id,
        date: '2026-12-15',
        sleepDurationMinutes: 300, // 5h
        restingHeartRate: 62, // +8 bpm above baseline 54
        hrvMs: 48, // -27% below baseline 66
        waterLiters: 0.5,
        updatedAt: nowIso,
      },
      {
        id: 'h-14',
        profileId: TEST_PROFILE.id,
        date: '2026-12-14',
        sleepDurationMinutes: 440,
        restingHeartRate: 54,
        hrvMs: 66,
        updatedAt: '2026-12-14T12:00:00.000Z',
      },
      {
        id: 'h-13',
        profileId: TEST_PROFILE.id,
        date: '2026-12-13',
        sleepDurationMinutes: 450,
        restingHeartRate: 54,
        hrvMs: 66,
        updatedAt: '2026-12-13T12:00:00.000Z',
      },
    ];

    const report = evaluateHealthCoach({
      profile: TEST_PROFILE,
      dailyHealth,
      watchWorkouts: [],
      sessions: [
        makeSession('s-1', '2026-12-14T18:00:00.000Z', 9.4, 16),
        makeSession('s-2', '2026-12-13T18:00:00.000Z', 9.2, 16),
      ],
      activeDiet: diet,
      nowIso,
    });

    assert.equal(report.readinessLevel, 'recover');
    assert.ok((report.readinessScore ?? 100) < 52);
    assert.equal(report.trainingGuidance.mode, 'deload');
    assert.equal(report.trainingGuidance.suggestDeloadToggle, true);
    assert.deepEqual(report.bevel.targetStrainRange, { min: 15, max: 35 });

    assert.ok(report.recommendations.some((r) => r.quickAction === 'activate_deload'));
    assert.ok(report.recommendations.some((r) => r.id === 'diet-deficit-fuel' && r.quickAction === 'open_audit'));
    assert.ok(report.recommendations.some((r) => r.id === 'diet-hydration'));
    assert.ok(report.recommendations.some((r) => r.id === 'diet-lab-studies'));

    const hrvTile = report.bevel.healthMonitor.find((m) => m.key === 'hrv');
    const rhrTile = report.bevel.healthMonitor.find((m) => m.key === 'rhr');
    assert.equal(hrvTile?.status, 'low');
    assert.equal(rhrTile?.status, 'elevated');
  });

  it('tracks today Strain from RPE + Apple Watch, drains Energy Bank, and validates Zone 2 cardio', () => {
    const nowIso = '2026-12-15T20:00:00.000Z';
    const dailyHealth: DailyHealthEntry[] = [
      {
        id: 'h-15',
        profileId: TEST_PROFILE.id,
        date: '2026-12-15',
        sleepDurationMinutes: 450,
        restingHeartRate: 54,
        hrvMs: 68,
        steps: 10500,
        updatedAt: nowIso,
      },
    ];
    const watchWorkouts: AppleWatchWorkout[] = [
      {
        id: 'w-1',
        profileId: TEST_PROFILE.id,
        activityType: 'Walking',
        startedAt: '2026-12-15T19:00:00.000Z',
        durationSeconds: 40 * 60,
        activeCalories: 240,
        avgHeartRate: 126,
        maxHeartRate: 138,
        importedAt: nowIso,
      },
    ];

    const report = evaluateHealthCoach({
      profile: TEST_PROFILE,
      dailyHealth,
      watchWorkouts,
      sessions: [makeSession('s-today', '2026-12-15T17:30:00.000Z', 8.5, 18)],
      nowIso,
    });

    assert.ok(report.bevel.strainPct >= 50);
    assert.ok((report.bevel.energyBankPct ?? 100) < 70);
    assert.ok(report.recommendations.some((r) => r.id === 'watch-zone2' && r.severity === 'positive'));
  });

  it('handles empty profile gracefully with baseline guidance', () => {
    const report = evaluateHealthCoach({
      profile: TEST_PROFILE,
      dailyHealth: [],
      watchWorkouts: [],
      sessions: [],
      nowIso: '2026-12-15T12:00:00.000Z',
    });

    assert.equal(report.readinessScore, null);
    assert.equal(report.readinessLevel, 'baseline');
    assert.equal(report.bevel.strainPct, 0);
    assert.equal(report.bevel.energyBankPct, null);
    assert.ok(report.recommendations.some((r) => r.quickAction === 'open_watch_import'));
  });
});
