import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createBeastSlayerRoutine,
  createRaider2025Routine,
  PROFILE_1_ID,
  PROFILE_2_ID,
} from '../data/seedProfiles.ts';
import { evaluateWeeklyMuscleVolume } from '../engine/weeklyVolume.ts';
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
  it('seeds only Isa (profile-2) idempotently with her 3 ACSM 2026 routines', async () => {
    const repo = await createSeededRepo();
    // Re-running initialize must NOT duplicate or overwrite user data
    await repo.updateProfile(PROFILE_2_ID, { name: 'Isa (Editado)' });
    await repo.initialize('2026-12-15T10:00:00.000Z');

    const profiles = await repo.listProfiles();
    assert.equal(profiles.length, 1);
    assert.equal(profiles[0]?.id, PROFILE_2_ID);
    assert.equal((await repo.getProfile(PROFILE_2_ID))?.name, 'Isa (Editado)');
    assert.equal(await repo.getActiveProfileId(), PROFILE_2_ID);

    const isaRoutines = await repo.listRoutinesByProfile(PROFILE_2_ID);
    assert.equal(isaRoutines.length, 3);
    assert.equal(isaRoutines[0]?.name, 'BL + U + L');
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
    assert.equal(await repo.getActiveProfileId(), PROFILE_2_ID);

    // Deleting the last remaining profile (Isa) must be blocked
    await assert.rejects(() => repo.deleteProfile(PROFILE_2_ID), /último perfil/i);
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
    const other = await repo.createProfile({ name: 'Otro', weightUnit: 'lb' });

    const rOtherA = await repo.createRoutine(other.id, { name: 'Full Body A', active: true });
    assert.equal(rOtherA.active, true);

    const rOtherB = await repo.createRoutine(other.id, { name: 'Push / Pull / Legs', active: true });
    assert.equal(rOtherB.active, true);
    assert.equal((await repo.getRoutine(rOtherA.id))?.active, false);

    // Isa's active BL + U + L must remain untouched and active
    const isaActive = await repo.getActiveRoutine(PROFILE_2_ID);
    assert.equal(isaActive?.name, 'BL + U + L');
    assert.equal(isaActive?.active, true);

    // Add day and exercise to other profile's routine
    const withDay = await repo.upsertRoutineDay(rOtherB.id, { name: 'Push', exercises: [] });
    assert.equal(withDay.days.length, 1);
    const dayId = withDay.days[0]!.id;

    const withEx = await repo.upsertRoutineExercise(rOtherB.id, dayId, {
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

    // Cloning Isa's active routine to another profile creates independent IDs
    const cloned = await repo.cloneRoutineToProfile(isaActive!.id, other.id, 'BL + U + L Clon');
    assert.equal(cloned.profileId, other.id);
    assert.notEqual(cloned.id, isaActive!.id);
    assert.equal(cloned.days.length, 4);
    assert.notEqual(cloned.days[0]?.id, isaActive!.days[0]?.id);
  });
});

describe('Live Session Logging, Progression Engine Wiring & PR Scoreboard', () => {
  it('blocks starting a session with another profile routine', async () => {
    const repo = await createSeededRepo();
    const other = await repo.createProfile({ name: 'Otro', weightUnit: 'lb' });
    const isaRoutine = (await repo.getActiveRoutine(PROFILE_2_ID))!;

    await assert.rejects(
      () =>
        repo.startSession({
          profileId: other.id,
          routineId: isaRoutine.id,
          routineDayId: isaRoutine.days[0]!.id,
        }),
      /no pertenece al perfil/i,
    );
  });

  it('tracks live triple progression across sessions and computes per-profile PRs', async () => {
    const repo = await createSeededRepo();
    const pLb = await repo.createProfile({ name: 'Test Lb', weightUnit: 'lb' });
    const raiderTemplate = createRaider2025Routine(pLb.id, '2026-12-10T00:00:00.000Z', true);
    const raider = await repo.createRoutine(pLb.id, {
      name: raiderTemplate.name,
      description: raiderTemplate.description,
      scheduleNote: raiderTemplate.scheduleNote,
      active: true,
      days: raiderTemplate.days,
    });
    // Upper 1 -> Horizontal Row: Triple Progression 2-3 sets, 8-12+, target RPE 8.5, initial 90 lb
    const dayId = raider.days[0]!.id;
    const benchReId = raider.days[0]!.exercises[0]!.id;
    const rowReId = raider.days[0]!.exercises[2]!.id;

    // Baseline before any session
    const baseline = await repo.getExerciseRecommendation(pLb.id, raider.id, dayId, rowReId);
    assert.equal(baseline.action, 'start_baseline');
    assert.equal(baseline.suggestedWeight, 90);
    assert.equal(baseline.suggestedSets, 2);

    // Session 1: hit 2x12 @ 90 lb within target RPE (8.0, 8.5) + Top Set Bench 70 lb x 12 @ RPE 7
    const s1 = await repo.startSession({
      profileId: pLb.id,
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
    const afterS1 = await repo.getExerciseRecommendation(pLb.id, raider.id, dayId, rowReId);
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

    // Session 2: hit 3x12 @ 90 lb at RPE 8.0, 8.5, 8.5 -> increase weight to 95 lb & reset to 2 sets
    const s2 = await repo.startSession({
      profileId: pLb.id,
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

    const afterS2 = await repo.getExerciseRecommendation(pLb.id, raider.id, dayId, rowReId);
    assert.equal(afterS2.action, 'increase_weight');
    assert.equal(afterS2.suggestedWeight, 95);
    assert.equal(afterS2.suggestedSets, 2);

    // Punctual Deload session (Q6) must NOT corrupt normal progression history
    const sDeload = await repo.startSession({
      profileId: pLb.id,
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

    const afterDeload = await repo.getExerciseRecommendation(pLb.id, raider.id, dayId, rowReId);
    assert.equal(afterDeload.action, 'increase_weight');
    assert.equal(afterDeload.suggestedWeight, 95);

    // PR Scoreboard has pLb PRs and zero for Isa
    const pLbPrs = await repo.getProfilePrScoreboard(pLb.id);
    const isaPrs = await repo.getProfilePrScoreboard(PROFILE_2_ID);
    assert.equal(pLbPrs.length, 3);
    assert.equal(isaPrs.length, 0);
  });
});

describe('JSON Backup Export, Validation & Import', () => {
  it('round-trips a full backup (scope: all) cleanly into a fresh repository', async () => {
    const repoA = await createSeededRepo();
    await repoA.updateProfile(PROFILE_2_ID, { name: 'Isa Pro' });
    await repoA.createRoutine(PROFILE_2_ID, { name: 'Glúteo y Pierna' });

    const payload = await exportAllBackup(repoA, '2026-12-14T20:00:00.000Z');
    const json = serializeBackup(payload);

    const repoB = new WorkoutRepository(new MemoryStorageAdapter());
    const summary = await importBackup(repoB, json);

    assert.equal(summary.scope, 'all');
    assert.equal(summary.mode, 'replace');
    assert.equal(summary.profilesImported, 1);
    assert.equal((await repoB.getProfile(PROFILE_2_ID))?.name, 'Isa Pro');
    assert.equal((await repoB.listRoutinesByProfile(PROFILE_2_ID)).length, 4);
  });

  it('imports a single-profile backup in merge mode without affecting the other profile', async () => {
    const repo = await createSeededRepo();
    const other = await repo.createProfile({ name: 'Otro', weightUnit: 'lb' });
    await repo.createRoutine(other.id, { name: 'Base Otro', active: true });

    // Set up Isa with an extra routine & session
    const isaRoutine = await repo.createRoutine(PROFILE_2_ID, {
      name: 'Rutina Extra Isa',
      days: [
        {
          id: 'isa-day-1',
          name: 'Día A',
          order: 1,
          exercises: [
            {
              id: 'isa-re-1',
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
    const isaSession = await repo.startSession({
      profileId: PROFILE_2_ID,
      routineId: isaRoutine.id,
      routineDayId: 'isa-day-1',
    });
    await repo.logSet(isaSession.id, {
      routineExerciseId: 'isa-re-1',
      exerciseId: 'ex-squat',
      type: 'working',
      weight: 80,
      reps: 8,
      rpe: 8,
    });
    await repo.completeSession(isaSession.id);

    // Export ONLY other profile backup, mutate it, and restore via merge
    const otherBackupJson = serializeBackup(await exportProfileBackup(repo, other.id));
    await repo.updateProfile(other.id, { name: 'Nombre Temporal' });
    await repo.createRoutine(other.id, { name: 'Rutina Extra Que Debe Desaparecer' });

    const summary = await importBackup(repo, otherBackupJson);
    assert.equal(summary.scope, 'profile');
    assert.equal(summary.mode, 'merge');

    assert.equal((await repo.getProfile(other.id))?.name, 'Otro');
    assert.equal((await repo.listRoutinesByProfile(other.id)).length, 1);

    // Isa remained 100% untouched!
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
    assert.equal((await repo.listProfiles()).length, 1);
  });
});

describe('ACSM 2026 Split, Single-Profile Isa Migration & Atomic logSets', () => {
  it('enforces 72h push/triceps separation on Beast Slayer template and migrates legacy 2-profile browser DB to Isa-only without losing Isa sessions', async () => {
    const bs = createBeastSlayerRoutine(PROFILE_1_ID, '2026-12-26T00:00:00.000Z', true);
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

    // Simulate legacy 2-profile browser storage (Perfil 1 + Perfil 2 (Isa)) with an existing Isa session
    const adapter = new MemoryStorageAdapter();
    const repo = new WorkoutRepository(adapter);
    await repo.initialize('2026-12-26T00:00:00.000Z');
    await adapter.put('profiles', {
      id: PROFILE_1_ID,
      name: 'Perfil 1',
      accentColor: '#28cd4f',
      weightUnit: 'lb',
      rpeTolerance: 0.5,
      createdAt: '2026-12-14T00:00:00.000Z',
    });
    await adapter.put('profiles', {
      id: PROFILE_2_ID,
      name: 'Perfil 2 (Isa)',
      accentColor: '#7160d1',
      weightUnit: 'kg',
      rpeTolerance: 0.5,
      createdAt: '2026-12-14T00:00:00.000Z',
    });
    await adapter.put('routines', bs);
    await adapter.setMeta('activeProfileId', PROFILE_1_ID);

    const isaActive = (await repo.getActiveRoutine(PROFILE_2_ID))!;
    const isaSession = await repo.startSession({
      profileId: PROFILE_2_ID,
      routineId: isaActive.id,
      routineDayId: isaActive.days[0]!.id,
    });
    await adapter.setMeta('migratedSingleProfileIsa', false);
    await adapter.setMeta('migratedAllRoutinesAcsm2026', false);

    // Re-initialize triggers one-time migration
    await repo.initialize('2026-12-26T01:00:00.000Z');

    const profilesAfter = await repo.listProfiles();
    assert.equal(profilesAfter.length, 1);
    assert.equal(profilesAfter[0]?.id, PROFILE_2_ID);
    assert.equal(profilesAfter[0]?.name, 'Isa');
    assert.equal(await repo.getActiveProfileId(), PROFILE_2_ID);
    assert.equal((await repo.listRoutinesByProfile(PROFILE_1_ID)).length, 0);

    // Isa's sessions and 3 routines are preserved
    const isaSessions = await repo.listSessionsByProfile(PROFILE_2_ID);
    assert.equal(isaSessions.length, 1);
    assert.equal(isaSessions[0]?.id, isaSession.id);
    assert.equal((await repo.listRoutinesByProfile(PROFILE_2_ID)).length, 3);
  });

  it('keeps all Isa Web PWA routines within ACSM 2026 RPE <= 8.5 and saves sessions atomically via logSets', async () => {
    const repo = new WorkoutRepository(new MemoryStorageAdapter());
    await repo.initialize('2026-12-26T00:00:00.000Z');

    const isaRoutines = await repo.listRoutinesByProfile(PROFILE_2_ID);
    assert.equal(isaRoutines.length, 3);

    for (const routine of isaRoutines) {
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

    // Verify atomic batch logSets saves all sets in one shot for Isa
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

  it('reorders and swaps routine exercises cleanly without leaking history across swapped exercises', async () => {
    const repo = await createSeededRepo();
    const routines = await repo.listRoutinesByProfile(PROFILE_2_ID);
    const routine = routines[0]!;
    const day = routine.days[0]!;
    const first = day.exercises[0]!;
    const second = day.exercises[1]!;

    // 1. Log a completed session on the original first exercise
    const s = await repo.startSession({
      profileId: PROFILE_2_ID,
      routineId: routine.id,
      routineDayId: day.id,
      unit: 'kg',
      startedAt: '2027-01-01T10:00:00.000Z',
    });
    await repo.logSets(s.id, [
      {
        routineExerciseId: first.id,
        exerciseId: first.exerciseId,
        setIndex: 1,
        type: 'warmup',
        weight: 40,
        reps: 8,
      },
      {
        routineExerciseId: first.id,
        exerciseId: first.exerciseId,
        setIndex: 2,
        type: 'working',
        weight: 80,
        reps: 10,
        rpe: 8.5,
      },
      {
        routineExerciseId: first.id,
        exerciseId: first.exerciseId,
        setIndex: 3,
        type: 'working',
        weight: 80,
        reps: 10,
        rpe: 8.5,
      },
    ]);
    await repo.completeSession(s.id);

    // 2. Move first exercise down to index 1
    const moved = await repo.moveRoutineExercise(routine.id, day.id, first.id, 1);
    const movedDay = moved.days.find((d) => d.id === day.id)!;
    assert.equal(movedDay.exercises[0]!.id, second.id);
    assert.equal(movedDay.exercises[1]!.id, first.id);

    // 3. Swap that exercise to a completely different exercise (should NOT inherit 80kg history)
    const swapped = await repo.swapRoutineExercise(
      routine.id,
      day.id,
      first.id,
      'ex-flat-press',
      'Press Plano',
    );
    const swappedRe = swapped.days.find((d) => d.id === day.id)!.exercises.find((e) => e.id === first.id)!;
    assert.equal(swappedRe.exerciseId, 'ex-flat-press');
    assert.equal(swappedRe.customLabel, 'Press Plano');

    const rec = await repo.getExerciseRecommendation(PROFILE_2_ID, routine.id, day.id, first.id);
    assert.notEqual(rec.suggestedWeight, 80);

    // 4. Weekly muscle volume counts only working sets (ignores warmup) and surfaces priorities
    const [allSessions, allExercises] = await Promise.all([
      repo.listSessionsByProfile(PROFILE_2_ID),
      repo.listExercises(),
    ]);
    const report = evaluateWeeklyMuscleVolume(
      allSessions,
      allExercises,
      '2027-01-01T12:00:00.000Z',
    );
    assert.equal(report.totalWorkingSets, 2);
    assert.equal(report.totalWarmupSets, 1);
    assert.equal(report.sessionCount, 1);
    assert.ok(report.nextWeekPriorities.length > 0);
  });
});
