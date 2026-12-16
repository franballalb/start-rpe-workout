import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PROFILE_1_ID, PROFILE_2_ID } from '../data/seedProfiles.ts';
import {
  computeHealthOverview,
  createSampleAppleWatchPayload,
  formatWatchActivityLabel,
  parseAppleHealthText,
  parseHealthUrlPayload,
} from './appleHealthImport.ts';
import {
  exportAllBackup,
  exportProfileBackup,
  importBackup,
  MemoryStorageAdapter,
  serializeBackup,
  validateBackupPayload,
  WorkoutRepository,
} from '../storage/index.ts';

describe('Phase 6A: Apple Watch & HealthHub Import Engine', () => {
  it('parses Apple Shortcuts JSON and URL payloads (plain JSON & base64url)', () => {
    const sampleJson = createSampleAppleWatchPayload('2026-12-15T18:00:00.000Z');
    const parsedDirect = parseAppleHealthText(sampleJson);
    assert.equal(parsedDirect.format, 'shortcuts_json');
    assert.equal(parsedDirect.workouts.length, 1);
    assert.equal(parsedDirect.workouts[0]!.durationSeconds, 66 * 60);
    assert.equal(parsedDirect.workouts[0]!.activeCalories, 438);
    assert.equal(parsedDirect.workouts[0]!.avgHeartRate, 132);
    assert.equal(formatWatchActivityLabel(parsedDirect.workouts[0]!.activityType), 'Entrenamiento de fuerza');

    assert.equal(parsedDirect.dailyHealth.length, 1);
    assert.equal(parsedDirect.dailyHealth[0]!.date, '2026-12-15');
    assert.equal(parsedDirect.dailyHealth[0]!.sleepDurationMinutes, 444);
    assert.equal(parsedDirect.dailyHealth[0]!.sleepDeepMinutes, 88);
    assert.equal(parsedDirect.dailyHealth[0]!.restingHeartRate, 54);
    assert.equal(parsedDirect.dailyHealth[0]!.hrvMs, 66);

    // Base64URL payload from Apple Shortcuts URL action
    const b64url = Buffer.from(sampleJson, 'utf8').toString('base64url');
    const parsedFromUrl = parseHealthUrlPayload(b64url);
    assert.equal(parsedFromUrl.workouts.length, 1);
    assert.equal(parsedFromUrl.dailyHealth.length, 1);

    // Diccionario plano directo de Apple Shortcuts (es-MX con comas de miles y campos vacíos)
    const flatShortcut = JSON.stringify({
      date: '2026-12-15',
      sleepHours: '7,5',
      restingHr: '54',
      hrvMs: '68',
      steps: '9,420',
      activityType: 'Traditional Strength Training',
      startedAt: '2026-12-15T18:00:00-06:00',
      durationMinutes: '65',
      activeCalories: '440',
      avgHeartRate: '',
    });
    const parsedFlat = parseHealthUrlPayload(flatShortcut);
    assert.equal(parsedFlat.dailyHealth[0]!.steps, 9420);
    assert.equal(parsedFlat.dailyHealth[0]!.sleepDurationMinutes, 450);
    assert.equal(parsedFlat.workouts.length, 1);
    assert.equal(parsedFlat.workouts[0]!.activeCalories, 440);
    assert.equal(parsedFlat.workouts[0]!.avgHeartRate, undefined);
  });

  it('parses Health Auto Export JSON format (workouts + metrics)', () => {
    const haeJson = JSON.stringify({
      data: {
        workouts: [
          {
            name: 'Functional Strength Training',
            start: '2026-12-15 17:30:00 -0600',
            end: '2026-12-15 18:35:00 -0600',
            duration: 3900,
            activeEnergyBurned: { qty: 412, units: 'kcal' },
            heartRateData: [
              { Avg: 128, Max: 162, Min: 96 },
              { Avg: 136, Max: 171, Min: 102 },
            ],
          },
        ],
        metrics: [
          {
            name: 'sleep_analysis',
            data: [{ date: '2026-12-15 07:00:00 -0600', asleep: 7.5, deep: 1.5, rem: 1.75 }],
          },
          {
            name: 'resting_heart_rate',
            data: [{ date: '2026-12-15 07:00:00 -0600', qty: 53 }],
          },
          {
            name: 'heart_rate_variability',
            data: [{ date: '2026-12-15 07:00:00 -0600', qty: 72 }],
          },
          {
            name: 'step_count',
            data: [{ date: '2026-12-15 22:00:00 -0600', qty: 10420 }],
          },
        ],
      },
    });

    const parsed = parseAppleHealthText(haeJson);
    assert.equal(parsed.format, 'health_auto_export_json');
    assert.equal(parsed.workouts.length, 1);
    assert.equal(parsed.workouts[0]!.durationSeconds, 3900);
    assert.equal(parsed.workouts[0]!.activeCalories, 412);
    assert.equal(parsed.workouts[0]!.avgHeartRate, 132);
    assert.equal(parsed.workouts[0]!.maxHeartRate, 171);

    assert.equal(parsed.dailyHealth.length, 1);
    assert.equal(parsed.dailyHealth[0]!.sleepDurationMinutes, 450);
    assert.equal(parsed.dailyHealth[0]!.sleepDeepMinutes, 90);
    assert.equal(parsed.dailyHealth[0]!.sleepRemMinutes, 105);
    assert.equal(parsed.dailyHealth[0]!.restingHeartRate, 53);
    assert.equal(parsed.dailyHealth[0]!.hrvMs, 72);
    assert.equal(parsed.dailyHealth[0]!.steps, 10420);
  });

  it('parses Workouts CSV and Sleep/Health CSV', () => {
    const workoutCsv = [
      'Type,Start,Duration,Active Energy,Avg Heart Rate,Max Heart Rate',
      'Traditional Strength Training,2026-12-15T18:00:00Z,62 min,430,130,165',
      'Walking,2026-12-14T08:00:00Z,35 min,185,112,126',
    ].join('\n');

    const parsedW = parseAppleHealthText(workoutCsv);
    assert.equal(parsedW.format, 'csv');
    assert.equal(parsedW.workouts.length, 2);
    assert.equal(parsedW.workouts[0]!.durationSeconds, 62 * 60);
    assert.equal(parsedW.workouts[0]!.activeCalories, 430);

    const sleepCsv = [
      'Date,Sleep,Deep,REM,Resting HR,HRV,Steps',
      '2026-12-15,7.2,82,104,55,64,8900',
    ].join('\n');

    const parsedS = parseAppleHealthText(sleepCsv);
    assert.equal(parsedS.format, 'csv');
    assert.equal(parsedS.dailyHealth.length, 1);
    assert.equal(parsedS.dailyHealth[0]!.sleepDurationMinutes, 432);
    assert.equal(parsedS.dailyHealth[0]!.restingHeartRate, 55);
    assert.equal(parsedS.dailyHealth[0]!.hrvMs, 64);
    assert.equal(parsedS.dailyHealth[0]!.steps, 8900);
  });

  it('parses Apple Health export.xml workouts and sleep/recovery records', () => {
    const today = new Date();
    const y = today.getUTCFullYear();
    const m = String(today.getUTCMonth() + 1).padStart(2, '0');
    const d = String(today.getUTCDate()).padStart(2, '0');
    const dateStr = `${y}-${m}-${d}`;

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<HealthData>
  <Workout workoutActivityType="HKWorkoutActivityTypeTraditionalStrengthTraining" duration="70" durationUnit="min" sourceName="Apple Watch" startDate="${dateStr} 18:00:00 +0000" endDate="${dateStr} 19:10:00 +0000">
    <WorkoutStatistics type="HKQuantityTypeIdentifierActiveEnergyBurned" sum="460" unit="kcal"/>
    <WorkoutStatistics type="HKQuantityTypeIdentifierHeartRate" average="135" minimum="92" maximum="170" unit="count/min"/>
  </Workout>
  <Record type="HKCategoryTypeIdentifierSleepAnalysis" value="HKCategoryValueSleepAnalysisAsleepDeep" startDate="${dateStr} 01:00:00 +0000" endDate="${dateStr} 02:30:00 +0000"/>
  <Record type="HKCategoryTypeIdentifierSleepAnalysis" value="HKCategoryValueSleepAnalysisAsleepREM" startDate="${dateStr} 02:30:00 +0000" endDate="${dateStr} 04:15:00 +0000"/>
  <Record type="HKCategoryTypeIdentifierSleepAnalysis" value="HKCategoryValueSleepAnalysisAsleepCore" startDate="${dateStr} 04:15:00 +0000" endDate="${dateStr} 08:15:00 +0000"/>
  <Record type="HKQuantityTypeIdentifierRestingHeartRate" value="52" startDate="${dateStr} 08:20:00 +0000" endDate="${dateStr} 08:20:00 +0000"/>
  <Record type="HKQuantityTypeIdentifierHeartRateVariabilitySDNN" value="71" startDate="${dateStr} 08:25:00 +0000" endDate="${dateStr} 08:25:00 +0000"/>
  <Record type="HKQuantityTypeIdentifierStepCount" value="4200" startDate="${dateStr} 10:00:00 +0000" endDate="${dateStr} 11:00:00 +0000"/>
  <Record type="HKQuantityTypeIdentifierStepCount" value="5100" startDate="${dateStr} 15:00:00 +0000" endDate="${dateStr} 16:00:00 +0000"/>
</HealthData>`;

    const parsed = parseAppleHealthText(xml);
    assert.equal(parsed.format, 'apple_health_xml');
    assert.equal(parsed.workouts.length, 1);
    assert.equal(parsed.workouts[0]!.durationSeconds, 4200);
    assert.equal(parsed.workouts[0]!.activeCalories, 460);
    assert.equal(parsed.workouts[0]!.avgHeartRate, 135);
    assert.equal(parsed.workouts[0]!.maxHeartRate, 170);

    assert.equal(parsed.dailyHealth.length, 1);
    assert.equal(parsed.dailyHealth[0]!.date, dateStr);
    assert.equal(parsed.dailyHealth[0]!.sleepDeepMinutes, 90);
    assert.equal(parsed.dailyHealth[0]!.sleepRemMinutes, 105);
    assert.equal(parsed.dailyHealth[0]!.sleepCoreMinutes, 240);
    assert.equal(parsed.dailyHealth[0]!.sleepDurationMinutes, 435);
    assert.equal(parsed.dailyHealth[0]!.restingHeartRate, 52);
    assert.equal(parsed.dailyHealth[0]!.hrvMs, 71);
    assert.equal(parsed.dailyHealth[0]!.steps, 9300);
  });
});

describe('Phase 6A: HealthHub Repository Isolation, Linking & Backup v2', () => {
  it('auto-links Apple Watch workouts to closest session, deduplicates re-imports, and enforces profile isolation', async () => {
    const repo = new WorkoutRepository(new MemoryStorageAdapter());
    await repo.initialize('2026-12-15T08:00:00.000Z');

    const p1Routines = await repo.listRoutinesByProfile(PROFILE_1_ID);
    const activeRoutine = p1Routines.find((r) => r.active)!;
    const day1 = activeRoutine.days[0]!;
    const firstEx = day1.exercises[0]!;

    const session = await repo.startSession({
      profileId: PROFILE_1_ID,
      routineId: activeRoutine.id,
      routineDayId: day1.id,
      startedAt: '2026-12-15T18:05:00.000Z',
    });
    await repo.logSet(session.id, {
      routineExerciseId: firstEx.id,
      exerciseId: firstEx.exerciseId,
      type: 'working',
      weight: 135,
      reps: 8,
      rpe: 8,
    });
    await repo.completeSession(session.id, { completedAt: '2026-12-15T19:15:00.000Z' });

    const payload = parseAppleHealthText(createSampleAppleWatchPayload('2026-12-15T18:00:00.000Z'));
    const firstImport = await repo.importAppleHealthData(PROFILE_1_ID, payload, { autoMatch: true });
    assert.equal(firstImport.workoutsAdded, 1);
    assert.equal(firstImport.workoutsAutoLinked, 1);
    assert.equal(firstImport.dailyHealthUpserted, 1);

    // Re-importar el mismo paquete NO crea duplicados
    const secondImport = await repo.importAppleHealthData(PROFILE_1_ID, payload, { autoMatch: true });
    assert.equal(secondImport.workoutsAdded, 0);
    assert.equal(secondImport.workoutsUpdated, 1);

    const p1Watch = await repo.listWatchWorkoutsByProfile(PROFILE_1_ID);
    const p2Watch = await repo.listWatchWorkoutsByProfile(PROFILE_2_ID);
    assert.equal(p1Watch.length, 1);
    assert.equal(p1Watch[0]!.linkedSessionId, session.id);
    assert.equal(p2Watch.length, 0);

    // Bloquea vincular entrenamiento de Perfil 1 con sesión/perfil 2
    await assert.rejects(() =>
      repo.linkWatchWorkoutToSession(PROFILE_2_ID, p1Watch[0]!.id, session.id),
    );

    // Resumen HealthHub
    const p1Health = await repo.listDailyHealthByProfile(PROFILE_1_ID);
    const overview = computeHealthOverview(p1Health, p1Watch, '2026-12-15T20:00:00.000Z');
    assert.equal(overview.linkedWorkoutsCount, 1);
    assert.equal(overview.avgSleepMinutes7d, 444);
    assert.equal(overview.sleepStatus, 'good');

    // Al eliminar la sesión, el workout Apple Watch queda desvinculado automáticamente
    await repo.deleteSession(session.id);
    const afterDelete = await repo.listWatchWorkoutsByProfile(PROFILE_1_ID);
    assert.equal(afterDelete[0]!.linkedSessionId, undefined);
  });

  it('round-trips HealthHub data in v2 backups and remains compatible with v1 backups', async () => {
    const repoA = new WorkoutRepository(new MemoryStorageAdapter());
    await repoA.initialize('2026-12-15T08:00:00.000Z');

    const p1Payload = parseAppleHealthText(createSampleAppleWatchPayload('2026-12-15T18:00:00.000Z'));
    await repoA.importAppleHealthData(PROFILE_1_ID, p1Payload);

    await repoA.upsertDailyHealth(PROFILE_2_ID, {
      date: '2026-12-15',
      sleepDurationMinutes: 480,
      restingHeartRate: 58,
      hrvMs: 74,
      sourceName: 'Apple Watch Isa',
    });

    // Full backup round-trip
    const allBackup = await exportAllBackup(repoA);
    const repoB = new WorkoutRepository(new MemoryStorageAdapter());
    await repoB.initialize();
    const summary = await importBackup(repoB, serializeBackup(allBackup));
    assert.equal(summary.watchWorkoutsImported, 1);
    assert.equal(summary.dailyHealthImported, 2);

    const bP1Watch = await repoB.listWatchWorkoutsByProfile(PROFILE_1_ID);
    const bP2Health = await repoB.listDailyHealthByProfile(PROFILE_2_ID);
    assert.equal(bP1Watch.length, 1);
    assert.equal(bP2Health.length, 1);
    assert.equal(bP2Health[0]!.sleepDurationMinutes, 480);

    // Single-profile backup merge preserves other profile's health data
    const p1OnlyBackup = await exportProfileBackup(repoA, PROFILE_1_ID);
    assert.equal(p1OnlyBackup.data.dailyHealth?.length, 1);
    await importBackup(repoB, p1OnlyBackup, { mode: 'merge' });
    const bP2HealthAfterMerge = await repoB.listDailyHealthByProfile(PROFILE_2_ID);
    assert.equal(bP2HealthAfterMerge.length, 1);

    // Legacy v1 backup without watchWorkouts/dailyHealth still validates cleanly
    const legacyV1 = {
      ...allBackup,
      schemaVersion: 1,
      data: {
        activeProfileId: allBackup.data.activeProfileId,
        profiles: allBackup.data.profiles,
        exercises: allBackup.data.exercises,
        routines: allBackup.data.routines,
        sessions: allBackup.data.sessions,
      },
    };
    const validation = validateBackupPayload(legacyV1);
    assert.equal(validation.ok, true);
  });
});
