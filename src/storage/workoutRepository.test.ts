import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PROFILE_1_ID, PROFILE_2_ID } from '../data/seedProfiles.ts';
import {
  exportAllBackup,
  exportProfileBackup,
  importBackup,
  serializeBackup,
  validateBackupPayload,
} from './backup.ts';
import { MemoryStorageAdapter } from './memoryAdapter.ts';
import { WorkoutRepository } from './workoutRepository.ts';

async function createSeededRepo(): Promise<WorkoutRepository> {
  const repo = new WorkoutRepository(new MemoryStorageAdapter());
  await repo.initialize('2026-12-14T10:00:00.000Z');
  return repo;
}

describe('WorkoutRepository initialization & Profiles CRUD', () => {
  it('seeds two profiles idempotently (Profile 1 Raider 2025, Profile 2 empty)', async () => {
    const repo = await createSeededRepo();
    // Re-running initialize must NOT duplicate or overwrite user data
    await repo.updateProfile(PROFILE_2_ID, { name: 'Ana (Full Body)' });
    await repo.initialize('2026-12-15T10:00:00.000Z');

    const profiles = await repo.listProfiles();
    assert.equal(profiles.length, 2);
    assert.equal((await repo.getProfile(PROFILE_2_ID))?.name, 'Ana (Full Body)');
    assert.equal(await repo.getActiveProfileId(), PROFILE_1_ID);

    const p1Routines = await repo.listRoutinesByProfile(PROFILE_1_ID);
    const p2Routines = await repo.listRoutinesByProfile(PROFILE_2_ID);
    assert.equal(p1Routines.length, 4);
    assert.equal(p1Routines[0]?.name, 'Beast Slayer');
    assert.equal(p2Routines.length, 3);
    assert.equal(p2Routines[0]?.name, 'BL + U + L');
  });

  it('creates, switches, updates, and cascade-deletes profiles while blocking last-profile deletion', async () => {
    const repo = await createSeededRepo();
    const p3 = await repo.createProfile({
      name: 'Invitado',
      weightUnit: 'kg',
      accentColor: '#f59e0b',
    });
    await repo.createRoutine(p3.id, { name: 'Torso / Pierna' });
    await repo.setActiveProfile(p3.id);
    assert.equal((await repo.getActiveProfile()).id, p3.id);

    await repo.deleteProfile(p3.id);
    assert.equal(await repo.getProfile(p3.id), undefined);
    assert.equal((await repo.listRoutinesByProfile(p3.id)).length, 0);
    assert.notEqual(await repo.getActiveProfileId(), p3.id);

    // Delete Profile 2, leaving only Profile 1
    await repo.deleteProfile(PROFILE_2_ID);
    await assert.rejects(() => repo.deleteProfile(PROFILE_1_ID), /último perfil/i);
  });
});

describe('Shared Exercise Catalog & Per-Profile Routine CRUD', () => {
  it('allows creating/deleting custom exercises while protecting built-in catalog items', async () => {
    const repo = await createSeededRepo();
    const custom = await repo.createCustomExercise({
      name: 'Remo Pendlay',
      muscleGroup: 'back',
      equipment: 'barbell',
      defaultIncrementKg: 2.5,
      defaultIncrementLb: 5,
    });

    const backExercises = await repo.listExercises({ muscleGroup: 'back', search: 'pendlay' });
    assert.equal(backExercises.length, 1);
    assert.equal(backExercises[0]?.id, custom.id);

    await assert.rejects(() => repo.deleteCustomExercise('ex-flat-press'), /catálogo base/i);
    await repo.deleteCustomExercise(custom.id);
    assert.equal(await repo.getExercise(custom.id), undefined);
  });

  it('keeps routines, active flags, days, and exercises strictly isolated per profile', async () => {
    const repo = await createSeededRepo();

    // Create two routines for Profile 2
    const r2a = await repo.createRoutine(PROFILE_2_ID, { name: 'Full Body A', active: true });
    assert.equal(r2a.active, true);

    const r2b = await repo.createRoutine(PROFILE_2_ID, { name: 'Push / Pull / Legs', active: true });
    assert.equal(r2b.active, true);
    assert.equal((await repo.getRoutine(r2a.id))?.active, false);

    // Profile 1's Beast Slayer must remain untouched and active
    const p1Active = await repo.getActiveRoutine(PROFILE_1_ID);
    assert.equal(p1Active?.name, 'Beast Slayer');
    assert.equal(p1Active?.active, true);

    // Add day and exercise to Profile 2's routine
    const withDay = await repo.upsertRoutineDay(r2b.id, { name: 'Push', exercises: [] });
    assert.equal(withDay.days.length, 1);
    const dayId = withDay.days[0]!.id;

    const withEx = await repo.upsertRoutineExercise(r2b.id, dayId, {
      exerciseId: 'ex-flat-press',
      customLabel: 'Press banca mancuernas',
      restSeconds: 120,
      initialWeightKg: 24,
      progression: {
        type: 'triple_progression',
        minSets: 3,
        maxSets: 4,
        minReps: 8,
        maxReps: 12,
        targetRpe: 8.0,
      },
    });
    assert.equal(withEx.days[0]?.exercises.length, 1);

    // Cloning Profile 1's active Beast Slayer to Profile 2 creates independent IDs
    const cloned = await repo.cloneRoutineToProfile(p1Active!.id, PROFILE_2_ID, 'Beast Slayer P2');
    assert.equal(cloned.profileId, PROFILE_2_ID);
    assert.notEqual(cloned.id, p1Active!.id);
    assert.equal(cloned.days.length, 5);
    assert.notEqual(cloned.days[0]?.id, p1Active!.days[0]?.id);
  });
});

describe('Live Session Logging, Progression Engine Wiring & PR Scoreboard', () => {
  it('blocks starting a session with another profile routine', async () => {
    const repo = await createSeededRepo();
    const p1Routine = (await repo.getActiveRoutine(PROFILE_1_ID))!;

    await assert.rejects(
      () =>
        repo.startSession({
          profileId: PROFILE_2_ID,
          routineId: p1Routine.id,
          routineDayId: 'day-upper-1',
        }),
      /no pertenece al perfil/i,
    );
  });

  it('tracks live triple progression across sessions and computes per-profile PRs', async () => {
    const repo = await createSeededRepo();
    const p1Routines = await repo.listRoutinesByProfile(PROFILE_1_ID);
    const raider = p1Routines.find((r) => r.name === 'Raider 2025')!;
    // Upper 1 -> Horizontal Row: Triple Progression 2-3 sets, 8-12+, target RPE 8.5, initial 90 lb
    const dayId = 'day-upper-1';
    const rowReId = 're-u1-horizontal-row';
    const benchReId = 're-u1-flat-press';

    // Baseline before any session
    const baseline = await repo.getExerciseRecommendation(PROFILE_1_ID, raider.id, dayId, rowReId);
    assert.equal(baseline.action, 'start_baseline');
    assert.equal(baseline.suggestedWeight, 90);
    assert.equal(baseline.suggestedSets, 2);

    // Session 1: hit 2x12 @ 90 lb within target RPE (8.0, 8.5) + Top Set Bench 70 lb x 12 @ RPE 7
    const s1 = await repo.startSession({
      profileId: PROFILE_1_ID,
      routineId: raider.id,
      routineDayId: dayId,
      startedAt: '2026-12-10T10:00:00.000Z',
    });
    await repo.logSet(s1.id, {
      routineExerciseId: benchReId,
      exerciseId: 'ex-flat-press',
      type: 'top_set',
      weight: 70,
      reps: 12,
      rpe: 7.0,
    });
    await repo.logSet(s1.id, {
      routineExerciseId: rowReId,
      exerciseId: 'ex-horizontal-row',
      type: 'working',
      weight: 90,
      reps: 12,
      rpe: 8.0,
    });
    await repo.logSet(s1.id, {
      routineExerciseId: rowReId,
      exerciseId: 'ex-horizontal-row',
      type: 'working',
      weight: 90,
      reps: 12,
      rpe: 8.5,
    });
    await repo.completeSession(s1.id, {
      completedAt: '2026-12-10T11:00:00.000Z',
      advanceTopSetWeeks: true,
    });

    // After Session 1 -> Horizontal Row should step to 3 sets @ 90 lb
    const afterS1 = await repo.getExerciseRecommendation(PROFILE_1_ID, raider.id, dayId, rowReId);
    assert.equal(afterS1.action, 'increase_sets');
    assert.equal(afterS1.suggestedSets, 3);
    assert.equal(afterS1.suggestedWeight, 90);

    // Bench press wave should have auto-advanced to Week 2
    const updatedRaider = (await repo.getRoutine(raider.id))!;
    const updatedBench = updatedRaider.days[0]!.exercises[0]!;
    assert.equal(
      updatedBench.progression.type === 'top_set_backoff' ? updatedBench.progression.currentWeek : 0,
      2,
    );

    // Session 2: hit 3x12 @ 90 lb at RPE 8.0, 8.5, 8.5 -> should recommend increasing weight to 95 lb & resetting to 2 sets
    const s2 = await repo.startSession({
      profileId: PROFILE_1_ID,
      routineId: raider.id,
      routineDayId: dayId,
      startedAt: '2026-12-14T10:00:00.000Z',
    });
    for (const rpe of [8.0, 8.5, 8.5]) {
      await repo.logSet(s2.id, {
        routineExerciseId: rowReId,
        exerciseId: 'ex-horizontal-row',
        type: 'working',
        weight: 90,
        reps: 12,
        rpe,
      });
    }
    await repo.completeSession(s2.id, { completedAt: '2026-12-14T11:00:00.000Z' });

    const afterS2 = await repo.getExerciseRecommendation(PROFILE_1_ID, raider.id, dayId, rowReId);
    assert.equal(afterS2.action, 'increase_weight');
    assert.equal(afterS2.suggestedWeight, 95);
    assert.equal(afterS2.suggestedSets, 2);

    // Punctual Deload session (Q6) must NOT corrupt normal progression history
    const sDeload = await repo.startSession({
      profileId: PROFILE_1_ID,
      routineId: raider.id,
      routineDayId: dayId,
      isDeload: true,
      startedAt: '2026-12-15T10:00:00.000Z',
    });
    await repo.logSet(sDeload.id, {
      routineExerciseId: rowReId,
      exerciseId: 'ex-horizontal-row',
      type: 'working',
      weight: 80,
      reps: 10,
      rpe: 6.5,
    });
    await repo.completeSession(sDeload.id, { isDeload: true, elapsedSeconds: 3900 });

    const afterDeload = await repo.getExerciseRecommendation(PROFILE_1_ID, raider.id, dayId, rowReId);
    assert.equal(afterDeload.action, 'increase_weight');
    assert.equal(afterDeload.suggestedWeight, 95);

    // PR Scoreboard has Profile 1 PRs and zero for Profile 2
    const p1Prs = await repo.getProfilePrScoreboard(PROFILE_1_ID);
    const p2Prs = await repo.getProfilePrScoreboard(PROFILE_2_ID);
    assert.equal(p1Prs.length, 3); // ex-flat-press 12RM @ 70 + ex-horizontal-row 12RM @ 90 + 10RM @ 80
    assert.equal(p2Prs.length, 0);
  });
});

describe('JSON Backup Export, Validation & Import', () => {
  it('round-trips a full backup (scope: all) cleanly into a fresh repository', async () => {
    const repoA = await createSeededRepo();
    await repoA.updateProfile(PROFILE_2_ID, { name: 'Sofía' });
    await repoA.createRoutine(PROFILE_2_ID, { name: 'Glúteo y Pierna' });

    const payload = await exportAllBackup(repoA, '2026-12-14T20:00:00.000Z');
    const json = serializeBackup(payload);

    const repoB = new WorkoutRepository(new MemoryStorageAdapter());
    const summary = await importBackup(repoB, json);

    assert.equal(summary.scope, 'all');
    assert.equal(summary.mode, 'replace');
    assert.equal(summary.profilesImported, 2);
    assert.equal((await repoB.getProfile(PROFILE_2_ID))?.name, 'Sofía');
    assert.equal((await repoB.listRoutinesByProfile(PROFILE_2_ID)).length, 4);
    assert.equal((await repoB.listRoutinesByProfile(PROFILE_1_ID)).length, 4);
  });

  it('imports a single-profile backup in merge mode without affecting the other profile', async () => {
    const repo = await createSeededRepo();

    // Set up Profile 2 with its own routine & session
    const p2Routine = await repo.createRoutine(PROFILE_2_ID, {
      name: 'Rutina Perfil 2',
      days: [
        {
          id: 'p2-day-1',
          name: 'Día A',
          order: 1,
          exercises: [
            {
              id: 'p2-re-1',
              exerciseId: 'ex-squat',
              order: 1,
              restSeconds: 180,
              progression: {
                type: 'triple_progression',
                minSets: 3,
                maxSets: 5,
                minReps: 6,
                maxReps: 10,
                targetRpe: 8,
              },
            },
          ],
        },
      ],
    });
    const p2Session = await repo.startSession({
      profileId: PROFILE_2_ID,
      routineId: p2Routine.id,
      routineDayId: 'p2-day-1',
    });
    await repo.logSet(p2Session.id, {
      routineExerciseId: 'p2-re-1',
      exerciseId: 'ex-squat',
      type: 'working',
      weight: 80,
      reps: 8,
      rpe: 8,
    });
    await repo.completeSession(p2Session.id);

    // Export ONLY Profile 1 backup, then mutate Profile 1 and restore from Profile 1 backup
    const p1BackupJson = serializeBackup(await exportProfileBackup(repo, PROFILE_1_ID));
    await repo.updateProfile(PROFILE_1_ID, { name: 'Nombre Temporal' });
    await repo.createRoutine(PROFILE_1_ID, { name: 'Rutina Extra Que Debe Desaparecer' });

    const summary = await importBackup(repo, p1BackupJson);
    assert.equal(summary.scope, 'profile');
    assert.equal(summary.mode, 'merge');

    // Profile 1 was restored cleanly
    assert.equal((await repo.getProfile(PROFILE_1_ID))?.name, 'Perfil 1');
    assert.equal((await repo.listRoutinesByProfile(PROFILE_1_ID)).length, 4);

    // Profile 2 remained 100% untouched!
    assert.equal((await repo.listRoutinesByProfile(PROFILE_2_ID)).length, 4);
    assert.equal((await repo.listSessionsByProfile(PROFILE_2_ID)).length, 1);
  });

  it('rejects malformed or inconsistent JSON backups without mutating existing data', async () => {
    const repo = await createSeededRepo();

    const invalidSyntax = validateBackupPayload('{not-json');
    assert.equal(invalidSyntax.ok, false);

    const brokenRef = validateBackupPayload({
      format: 'rpe-progression-backup',
      schemaVersion: 1,
      exportedAt: '2026-12-14T20:00:00.000Z',
      scope: 'all',
      data: {
        profiles: [
          {
            id: 'p1',
            name: 'Uno',
            accentColor: '#000',
            weightUnit: 'kg',
            rpeTolerance: 0.5,
            createdAt: '2026-12-14T00:00:00.000Z',
          },
        ],
        exercises: [],
        routines: [
          {
            id: 'r1',
            profileId: 'p-missing',
            name: 'Orphan Routine',
            active: true,
            days: [],
            createdAt: '2026-12-14T00:00:00.000Z',
            updatedAt: '2026-12-14T00:00:00.000Z',
          },
        ],
        sessions: [],
      },
    });
    assert.equal(brokenRef.ok, false);

    await assert.rejects(() => importBackup(repo, '{"bad": true}'), /Respaldo inválido/i);
    // Original data intact
    assert.equal((await repo.listProfiles()).length, 2);
  });
});

describe('Beast Slayer ACSM 2026 Split & Migration', () => {
  it('enforces 72h push/triceps separation, near-failure RPE <= 8.5, and migrates legacy Beast Slayer without losing sessions', async () => {
    const adapter = new MemoryStorageAdapter();
    const repo = new WorkoutRepository(adapter);
    await repo.initialize('2026-12-26T00:00:00.000Z');

    const bs = await repo.getActiveRoutine(PROFILE_1_ID);
    assert.ok(bs);
    assert.equal(bs.name, 'Beast Slayer');
    assert.equal(bs.days.length, 5);
    assert.deepEqual(
      bs.days.map((d) => d.name),
      [
        'Day 1 - Upper 1',
        'Day 2 - Lower 1',
        'Day 3 - Pull & Bíceps',
        'Day 4 - Push & Tríceps',
        'Day 5 - Lower 2 & Detalles',
      ],
    );

    const catalog = await repo.listExercises();
    const byId = new Map(catalog.map((e) => [e.id, e]));

    // Verify all exercises exist, targetRpe <= 8.5 (2-3 RIR), and push/triceps/side-delts never appear on consecutive days
    const pushDayIndexes: number[] = [];
    bs.days.forEach((day, idx) => {
      let hasPushOrTriceps = false;
      for (const re of day.exercises) {
        const ex = byId.get(re.exerciseId);
        assert.ok(ex, `Missing exercise ${re.exerciseId}`);
        if ('targetRpe' in re.progression) {
          assert.ok(
            re.progression.targetRpe <= 8.5,
            `${re.customLabel} targetRpe ${re.progression.targetRpe} exceeds ACSM 2026 near-failure target`,
          );
        }
        if (ex.muscleGroup === 'triceps' || ex.muscleGroup === 'chest' || ex.muscleGroup === 'shoulders') {
          hasPushOrTriceps = true;
        }
      }
      if (hasPushOrTriceps) pushDayIndexes.push(idx);
    });
    assert.deepEqual(pushDayIndexes, [0, 3]); // Only Day 1 (Upper 1) and Day 4 (Push & Tríceps)

    // Verify one-time migration upgrades legacy routines while preserving existing sessions
    const legacySession = await repo.startSession({
      profileId: PROFILE_1_ID,
      routineId: bs.id,
      routineDayId: 'day-bs-1',
    });
    await adapter.put('routines', {
      ...bs,
      days: [{ id: 'day-bs-1', name: 'Day 1 - Bull Stomp', order: 1, exercises: [] }],
    });
    await adapter.setMeta('migratedAllRoutinesAcsm2026', false);

    await repo.initialize('2026-12-26T01:00:00.000Z');
    const migrated = await repo.getActiveRoutine(PROFILE_1_ID);
    assert.equal(migrated?.days.length, 5);
    assert.equal(migrated?.days[0]?.name, 'Day 1 - Upper 1');
    const sessions = await repo.listSessionsByProfile(PROFILE_1_ID);
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0]?.id, legacySession.id);
  });

  it('keeps all 7 built-in routines (Profile 1 & Profile 2 Isa) within ACSM 2026 RPE <= 8.5 and saves sessions atomically via logSets', async () => {
    const repo = new WorkoutRepository(new MemoryStorageAdapter());
    await repo.initialize('2026-12-26T00:00:00.000Z');

    const p1 = await repo.listRoutinesByProfile(PROFILE_1_ID);
    const p2 = await repo.listRoutinesByProfile(PROFILE_2_ID);
    const allRoutines = [...p1, ...p2];
    assert.equal(allRoutines.length, 7);

    for (const routine of allRoutines) {
      for (const day of routine.days) {
        for (const re of day.exercises) {
          if ('targetRpe' in re.progression) {
            assert.ok(
              re.progression.targetRpe <= 8.5,
              `${routine.name} / ${day.name} / ${re.customLabel} exceeds RPE 8.5`,
            );
          }
        }
      }
    }

    // Verify atomic batch logSets saves all sets in one shot for Profile 2 (Isa)
    const isaActive = (await repo.getActiveRoutine(PROFILE_2_ID))!;
    const isaDay = isaActive.days[0]!;
    const s = await repo.startSession({
      profileId: PROFILE_2_ID,
      routineId: isaActive.id,
      routineDayId: isaDay.id,
      unit: 'kg',
    });
    const created = await repo.logSets(s.id, [
      {
        routineExerciseId: isaDay.exercises[0]!.id,
        exerciseId: isaDay.exercises[0]!.exerciseId,
        setIndex: 1,
        type: 'working',
        weight: 62.5,
        reps: 8,
        rpe: 8.5,
        repQuality: 'clean',
      },
      {
        routineExerciseId: isaDay.exercises[0]!.id,
        exerciseId: isaDay.exercises[0]!.exerciseId,
        setIndex: 2,
        type: 'working',
        weight: 62.5,
        reps: 8,
        rpe: 8.5,
        repQuality: 'clean',
      },
    ]);
    assert.equal(created.length, 2);
    const completed = await repo.completeSession(s.id, { elapsedSeconds: 2700 });
    assert.equal(completed.sets.length, 2);
    assert.equal(completed.sets[0]?.weight, 62.5);
    assert.ok(completed.completedAt);
  });
});

