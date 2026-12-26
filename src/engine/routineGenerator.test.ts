import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BASE_EXERCISE_CATALOG, findExerciseById } from '../data/exerciseCatalog.ts';
import { PROFILE_1_ID, PROFILE_2_ID } from '../data/seedProfiles.ts';
import { MemoryStorageAdapter } from '../storage/memoryAdapter.ts';
import { WorkoutRepository } from '../storage/workoutRepository.ts';
import {
  EQUIPMENT_PRESETS,
  generateRoutineVariation,
} from './routineGenerator.ts';

describe('Interactive Routine Variation Generator ("Generar Nueva Rutina")', () => {
  it('respects daysPerWeek (2..6) and duration presets (35-45m, 50-65m, 70-90m) with zero duplicate exercises per day', () => {
    for (const days of [2, 3, 4, 5, 6]) {
      const routine = generateRoutineVariation(PROFILE_1_ID, {
        daysPerWeek: days,
        duration: days === 2 ? 'long' : days === 6 ? 'short' : 'medium',
        availableEquipment: EQUIPMENT_PRESETS.full_gym!.items,
        focuses: ['back'],
      });

      assert.equal(routine.days.length, days);
      for (const d of routine.days) {
        const seenIds = new Set<string>();
        for (const ex of d.exercises) {
          assert.equal(seenIds.has(ex.exerciseId), false, `Duplicate ${ex.exerciseId} in ${d.name}`);
          seenIds.add(ex.exerciseId);
          assert.ok(findExerciseById(ex.exerciseId), `Valid catalog ID ${ex.exerciseId}`);
        }
      }
    }

    const express = generateRoutineVariation(PROFILE_2_ID, {
      daysPerWeek: 3,
      duration: 'short',
      availableEquipment: EQUIPMENT_PRESETS.full_gym!.items,
      focuses: ['quads'],
    });
    assert.deepEqual(express.days[0]?.targetDurationMinutes, { min: 35, max: 45 });
    assert.equal(express.days[0]?.exercises.length, 5);
  });

  it('strictly filters exercises to the user available equipment (home dumbbells and bodyweight only)', () => {
    const homeEq = new Set(EQUIPMENT_PRESETS.home_dumbbells!.items);
    const homeRoutine = generateRoutineVariation(PROFILE_1_ID, {
      daysPerWeek: 4,
      duration: 'medium',
      availableEquipment: EQUIPMENT_PRESETS.home_dumbbells!.items,
      focuses: ['chest', 'arms'],
    });

    for (const d of homeRoutine.days) {
      for (const re of d.exercises) {
        const meta = findExerciseById(re.exerciseId)!;
        assert.equal(
          homeEq.has(meta.equipment),
          true,
          `Exercise "${meta.name}" (${meta.equipment}) violated home_dumbbells filter`,
        );
      }
    }

    const bwEq = new Set(EQUIPMENT_PRESETS.bodyweight_only!.items);
    const bwRoutine = generateRoutineVariation(PROFILE_2_ID, {
      daysPerWeek: 3,
      duration: 'short',
      availableEquipment: EQUIPMENT_PRESETS.bodyweight_only!.items,
      focuses: ['glutes'],
    });
    for (const d of bwRoutine.days) {
      for (const re of d.exercises) {
        const meta = findExerciseById(re.exerciseId)!;
        assert.equal(bwEq.has(meta.equipment), true);
      }
    }
  });

  it('applies Pérdida de grasa mode: supersets, metabolic circuit with time tracking, short rests (<=60s), and Zona 2 cardio', () => {
    const fatLossRoutine = generateRoutineVariation(PROFILE_2_ID, {
      daysPerWeek: 4,
      duration: 'medium',
      availableEquipment: EQUIPMENT_PRESETS.dumbbells_cables!.items,
      focuses: ['fat_loss', 'glutes'],
    });

    for (const d of fatLossRoutine.days) {
      assert.ok(d.cardioNote?.includes('Zona 2'));
      assert.equal(d.exercises.some((e) => e.isCircuit && e.trackCircuitTime), true);
      for (const ex of d.exercises) {
        assert.ok(ex.supersetGroup, `Expected superset/circuit group on ${ex.customLabel}`);
        assert.ok(ex.restSeconds <= 60, `Expected short rest <=60s on ${ex.customLabel}, got ${ex.restSeconds}`);
      }
    }
  });

  it('includes both anterior/medial shoulders AND rear_delts when Hombros focus is selected and rotates exercises across variation seeds', () => {
    const var1 = generateRoutineVariation(
      PROFILE_1_ID,
      {
        daysPerWeek: 4,
        duration: 'medium',
        availableEquipment: EQUIPMENT_PRESETS.full_gym!.items,
        focuses: ['shoulders'],
        variationSeed: 0,
      },
      BASE_EXERCISE_CATALOG,
    );
    const var2 = generateRoutineVariation(
      PROFILE_1_ID,
      {
        daysPerWeek: 4,
        duration: 'medium',
        availableEquipment: EQUIPMENT_PRESETS.full_gym!.items,
        focuses: ['shoulders'],
        variationSeed: 1,
      },
      BASE_EXERCISE_CATALOG,
    );

    const allMuscles = new Set(
      var1.days.flatMap((d) =>
        d.exercises.map((re) => findExerciseById(re.exerciseId)?.muscleGroup),
      ),
    );
    assert.equal(allMuscles.has('shoulders'), true);
    assert.equal(allMuscles.has('rear_delts'), true);

    const ids1 = var1.days.flatMap((d) => d.exercises.map((e) => e.exerciseId)).join(',');
    const ids2 = var2.days.flatMap((d) => d.exercises.map((e) => e.exerciseId)).join(',');
    assert.notEqual(ids1, ids2);
  });

  it('persists generated routine exclusively inside the target profile without affecting the other profile', async () => {
    const repo = new WorkoutRepository(new MemoryStorageAdapter());
    await repo.initialize('2026-12-15T00:00:00.000Z');
    const other = await repo.createProfile({ name: 'Invitado', weightUnit: 'lb' });
    await repo.createRoutine(other.id, { name: 'Base Invitado', active: true });

    const generated = generateRoutineVariation(PROFILE_2_ID, {
      daysPerWeek: 3,
      duration: 'medium',
      availableEquipment: EQUIPMENT_PRESETS.full_gym!.items,
      focuses: ['glutes', 'fat_loss'],
      customName: 'Isa Glúteo Metabólico',
    });

    const saved = await repo.createRoutine(PROFILE_2_ID, {
      name: generated.name,
      description: generated.description,
      scheduleNote: generated.scheduleNote,
      active: true,
      days: generated.days,
    });

    assert.equal(saved.profileId, PROFILE_2_ID);
    assert.equal((await repo.getActiveRoutine(PROFILE_2_ID))?.name, 'Isa Glúteo Metabólico');
    // Other profile remains untouched
    assert.equal((await repo.getActiveRoutine(other.id))?.name, 'Base Invitado');
  });
});
