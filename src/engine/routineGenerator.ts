import { BASE_EXERCISE_CATALOG } from '../data/exerciseCatalog.ts';
import type {
  Equipment,
  Exercise,
  MuscleGroup,
  Routine,
  RoutineDay,
  RoutineExercise,
} from '../domain/types.ts';

export type RoutineDurationOption = 'short' | 'medium' | 'long';

export type MuscleFocusOption =
  | 'back'
  | 'chest'
  | 'shoulders'
  | 'arms'
  | 'quads'
  | 'glutes'
  | 'fat_loss';

export interface RoutineGeneratorAnswers {
  /** Días por semana (2 a 6). */
  daysPerWeek: number;
  /** Tiempo disponible por sesión: short (35-45m), medium (50-65m), long (70-90m). */
  duration: RoutineDurationOption;
  /** Lista de equipos disponibles (mínimo bodyweight). */
  availableEquipment: Equipment[];
  /** Uno o varios enfoques musculares / metabólicos elegidos por el usuario. */
  focuses: MuscleFocusOption[];
  /** Opcional: nombre personalizado de la rutina generada. */
  customName?: string;
  /** Semilla numérica para generar distintas variaciones válidas con las mismas respuestas. */
  variationSeed?: number;
  /** Opcional: rutina base actual del perfil para inspirar variantes y mantener afinidad. */
  baseRoutine?: Routine | null;
}

export const FOCUS_LABELS: Record<MuscleFocusOption, string> = {
  back: 'Espalda',
  chest: 'Pecho',
  shoulders: 'Hombros (anterior y posterior)',
  arms: 'Brazos',
  quads: 'Quads',
  glutes: 'Glúteos',
  fat_loss: 'Pérdida de grasa (supersets + FC alta)',
};

export const DURATION_PRESETS: Record<
  RoutineDurationOption,
  { label: string; minMinutes: number; maxMinutes: number; exercisesPerDay: number; defaultSets: number; baseRest: number }
> = {
  short: {
    label: '35–45 min (Express)',
    minMinutes: 35,
    maxMinutes: 45,
    exercisesPerDay: 5,
    defaultSets: 2,
    baseRest: 75,
  },
  medium: {
    label: '50–65 min (Estándar)',
    minMinutes: 50,
    maxMinutes: 65,
    exercisesPerDay: 6,
    defaultSets: 3,
    baseRest: 105,
  },
  long: {
    label: '70–90 min (Completo)',
    minMinutes: 70,
    maxMinutes: 90,
    exercisesPerDay: 8,
    defaultSets: 3,
    baseRest: 135,
  },
};

export const EQUIPMENT_PRESETS: Record<string, { label: string; items: Equipment[] }> = {
  full_gym: {
    label: 'Gimnasio completo',
    items: ['barbell', 'dumbbell', 'cable', 'machine', 'smith', 'ez_bar', 'bodyweight', 'plate', 'rings'],
  },
  dumbbells_cables: {
    label: 'Mancuernas + Poleas/Máquinas',
    items: ['dumbbell', 'cable', 'machine', 'bodyweight', 'plate'],
  },
  home_dumbbells: {
    label: 'Casa (Mancuernas + Peso corporal)',
    items: ['dumbbell', 'bodyweight', 'plate'],
  },
  bodyweight_only: {
    label: 'Solo peso corporal',
    items: ['bodyweight', 'rings'],
  },
};

interface DayBlueprint {
  name: string;
  slots: MuscleGroup[];
  restDaysAfter?: number;
}

function getDurationSpec(duration: RoutineDurationOption) {
  return DURATION_PRESETS[duration] ?? DURATION_PRESETS.medium;
}

function buildSplitBlueprints(
  daysPerWeek: number,
  focuses: MuscleFocusOption[],
): { splitLabel: string; scheduleNote: string; days: DayBlueprint[] } {
  const clampedDays = Math.max(2, Math.min(6, Math.round(daysPerWeek)));
  const hasFatLoss = focuses.includes('fat_loss');
  const hasGlutes = focuses.includes('glutes');
  const hasQuads = focuses.includes('quads');
  const hasArms = focuses.includes('arms');
  const hasShoulders = focuses.includes('shoulders');
  const hasBack = focuses.includes('back');
  const hasChest = focuses.includes('chest');

  // Helper to inject focus muscles at the front or as priority extra slots
  const focusExtraMuscles: MuscleGroup[] = [];
  if (hasBack) focusExtraMuscles.push('back');
  if (hasChest) focusExtraMuscles.push('chest');
  if (hasShoulders) focusExtraMuscles.push('shoulders', 'rear_delts');
  if (hasArms) focusExtraMuscles.push('triceps', 'biceps');
  if (hasQuads) focusExtraMuscles.push('quads');
  if (hasGlutes) focusExtraMuscles.push('glutes', 'abductors');

  if (clampedDays === 2) {
    return {
      splitLabel: hasFatLoss ? 'Full Body Metabólico 2D' : 'Full Body 2 Días',
      scheduleNote: 'Día 1 · 2 días descanso · Día 2 · Descanso',
      days: [
        {
          name: hasQuads ? 'Full Body A (Quads & Empuje)' : 'Full Body A',
          slots: ['quads', 'chest', 'back', 'shoulders', 'rear_delts', 'triceps', 'biceps', 'abs'],
          restDaysAfter: 2,
        },
        {
          name: hasGlutes ? 'Full Body B (Glúteos & Tirón)' : 'Full Body B',
          slots: ['glutes', 'hamstrings', 'back', 'chest', 'shoulders', 'biceps', 'triceps', 'calves'],
          restDaysAfter: 2,
        },
      ],
    };
  }

  if (clampedDays === 3) {
    return {
      splitLabel: hasFatLoss ? 'Full Body Metabólico 3D' : 'Full Body 3 Días',
      scheduleNote: 'Día 1 · Descanso · Día 2 · Descanso · Día 3 · Descanso ×2',
      days: [
        {
          name: hasQuads ? 'Día 1 - Cadena Anterior & Empuje' : 'Día 1 - Full Body A',
          slots: ['quads', 'chest', 'back', 'shoulders', 'triceps', 'biceps', 'abs', 'calves'],
          restDaysAfter: 1,
        },
        {
          name: hasGlutes ? 'Día 2 - Glúteos, Posterior & Espalda' : 'Día 2 - Full Body B',
          slots: ['glutes', 'hamstrings', 'back', 'rear_delts', 'chest', 'biceps', 'triceps', 'abductors'],
          restDaysAfter: 1,
        },
        {
          name: hasShoulders || hasArms ? 'Día 3 - Hombros, Brazos & Pierna' : 'Día 3 - Full Body C',
          slots: ['shoulders', 'rear_delts', 'quads', 'back', 'triceps', 'biceps', 'glutes', 'abs'],
          restDaysAfter: 2,
        },
      ],
    };
  }

  if (clampedDays === 4) {
    if (hasArms || hasShoulders) {
      return {
        splitLabel: 'Híbrido 4 Días (Upper / Lower / Full / Sharms)',
        scheduleNote: 'Lower · Upper · Descanso · Full Body · Descanso · Sharms/Brazos · Descanso',
        days: [
          {
            name: 'Día 1 - Lower',
            slots: hasGlutes
              ? ['glutes', 'hamstrings', 'quads', 'abductors', 'adductors', 'calves', 'abs', 'quads']
              : ['quads', 'hamstrings', 'glutes', 'calves', 'adductors', 'abs', 'quads', 'hamstrings'],
          },
          {
            name: 'Día 2 - Upper',
            slots: ['chest', 'back', 'shoulders', 'rear_delts', 'triceps', 'biceps', 'chest', 'back'],
            restDaysAfter: 1,
          },
          {
            name: 'Día 3 - Full Body',
            slots: ['quads', 'glutes', 'back', 'chest', 'shoulders', 'rear_delts', 'abs', 'calves'],
            restDaysAfter: 1,
          },
          {
            name: 'Día 4 - Hombros & Brazos',
            slots: ['shoulders', 'rear_delts', 'triceps', 'biceps', 'triceps', 'biceps', 'forearms', 'abs'],
            restDaysAfter: 1,
          },
        ],
      };
    }

    if (hasGlutes && !hasChest) {
      return {
        splitLabel: 'Back+Legs / Upper / Legs / Posterior 4D',
        scheduleNote: 'Back+Glúteos · Upper · Descanso · Quads+Glúteos · Upper/Focus · Descanso',
        days: [
          {
            name: 'Día 1 - Glúteos & Espalda',
            slots: ['glutes', 'back', 'hamstrings', 'back', 'abductors', 'rear_delts', 'abs', 'calves'],
          },
          {
            name: 'Día 2 - Upper Body A',
            slots: ['shoulders', 'chest', 'rear_delts', 'triceps', 'biceps', 'back', 'abs', 'shoulders'],
            restDaysAfter: 1,
          },
          {
            name: 'Día 3 - Quads & Glúteos',
            slots: ['quads', 'glutes', 'quads', 'adductors', 'abductors', 'calves', 'abs', 'hamstrings'],
          },
          {
            name: 'Día 4 - Upper & Posterior',
            slots: ['back', 'shoulders', 'glutes', 'rear_delts', 'triceps', 'biceps', 'chest', 'abs'],
            restDaysAfter: 2,
          },
        ],
      };
    }

    return {
      splitLabel: 'Upper / Lower 4 Días',
      scheduleNote: 'Upper A · Lower A · Descanso · Upper B · Lower B · Descanso ×2',
      days: [
        {
          name: 'Día 1 - Upper A',
          slots: ['chest', 'back', 'shoulders', 'rear_delts', 'triceps', 'biceps', 'back', 'abs'],
        },
        {
          name: 'Día 2 - Lower A',
          slots: ['quads', 'hamstrings', 'glutes', 'adductors', 'calves', 'abs', 'quads', 'hamstrings'],
          restDaysAfter: 1,
        },
        {
          name: 'Día 3 - Upper B',
          slots: ['back', 'chest', 'shoulders', 'rear_delts', 'biceps', 'triceps', 'chest', 'abs'],
        },
        {
          name: 'Día 4 - Lower B',
          slots: ['glutes', 'quads', 'hamstrings', 'abductors', 'calves', 'abs', 'glutes', 'lower_back'],
          restDaysAfter: 2,
        },
      ],
    };
  }

  if (clampedDays === 5) {
    const focusDayName = hasGlutes
      ? 'Día 5 - Especialización Glúteos & Core'
      : hasBack
        ? 'Día 5 - Especialización Espalda & Hombros'
        : hasChest
          ? 'Día 5 - Especialización Pecho & Brazos'
          : hasQuads
            ? 'Día 5 - Especialización Quads & Pierna'
            : hasShoulders || hasArms
              ? 'Día 5 - Hombros & Brazos'
              : 'Día 5 - Full Body & Detalles';

    const candidateDay5Slots: MuscleGroup[] = [
      ...focusExtraMuscles,
      'shoulders',
      'rear_delts',
      'triceps',
      'biceps',
      'abs',
      'calves',
    ];
    const day5Slots: MuscleGroup[] =
      focusExtraMuscles.length >= 2
        ? candidateDay5Slots.slice(0, 8)
        : ['shoulders', 'rear_delts', 'back', 'chest', 'triceps', 'biceps', 'quads', 'abs'];

    return {
      splitLabel: 'Split 5 Días (Upper / Lower / Push / Pull / Focus)',
      scheduleNote: 'Día 1 · Día 2 · Día 3 · Descanso · Día 4 · Día 5 · Descanso',
      days: [
        {
          name: 'Día 1 - Lower (Quads)',
          slots: ['quads', 'hamstrings', 'glutes', 'quads', 'calves', 'adductors', 'abs', 'lower_back'],
        },
        {
          name: 'Día 2 - Upper (Fuerza)',
          slots: ['chest', 'back', 'shoulders', 'rear_delts', 'triceps', 'biceps', 'back', 'abs'],
        },
        {
          name: 'Día 3 - Push & Core',
          slots: ['chest', 'shoulders', 'chest', 'triceps', 'shoulders', 'triceps', 'abs', 'calves'],
          restDaysAfter: 1,
        },
        {
          name: 'Día 4 - Pull & Posterior',
          slots: ['back', 'glutes', 'hamstrings', 'back', 'rear_delts', 'biceps', 'abductors', 'forearms'],
        },
        {
          name: focusDayName,
          slots: day5Slots,
          restDaysAfter: 1,
        },
      ],
    };
  }

  // 6 días: Push / Pull / Legs ×2
  return {
    splitLabel: 'Push / Pull / Legs 6 Días',
    scheduleNote: 'Push A · Pull A · Legs A · Push B · Pull B · Legs B · Descanso',
    days: [
      {
        name: 'Día 1 - Push A',
        slots: ['chest', 'shoulders', 'chest', 'triceps', 'shoulders', 'triceps', 'abs', 'chest'],
      },
      {
        name: 'Día 2 - Pull A',
        slots: ['back', 'back', 'rear_delts', 'biceps', 'back', 'biceps', 'forearms', 'abs'],
      },
      {
        name: 'Día 3 - Legs A (Quads)',
        slots: ['quads', 'hamstrings', 'quads', 'glutes', 'adductors', 'calves', 'abs', 'quads'],
      },
      {
        name: 'Día 4 - Push B',
        slots: ['shoulders', 'chest', 'shoulders', 'triceps', 'chest', 'triceps', 'rear_delts', 'abs'],
      },
      {
        name: 'Día 5 - Pull B',
        slots: ['back', 'rear_delts', 'back', 'biceps', 'lower_back', 'biceps', 'rear_delts', 'abs'],
      },
      {
        name: 'Día 6 - Legs B (Glúteos & Posterior)',
        slots: ['glutes', 'hamstrings', 'quads', 'abductors', 'glutes', 'calves', 'abs', 'hamstrings'],
        restDaysAfter: 1,
      },
    ],
  };
}

/**
 * Ordena candidatos priorizando:
 * 1) Ejercicios compatibles con el equipo disponible.
 * 2) Evitar repetir ejercicios ya usados en el mismo día (y rotar respecto a días previos).
 * 3) Preferencia ligera por ejercicios de la rutina base del perfil + rotación por variationSeed.
 */
function pickExerciseForMuscle(
  muscle: MuscleGroup,
  catalog: readonly Exercise[],
  allowedEquipment: Set<Equipment>,
  usedToday: Set<string>,
  usedInRoutine: Map<string, number>,
  preferredIds: Set<string>,
  seed: number,
  slotIdx: number,
): Exercise | null {
  const compatible = catalog.filter(
    (ex) => ex.muscleGroup === muscle && allowedEquipment.has(ex.equipment),
  );

  // Fallback si no hay ejercicio exacto para ese músculo con el equipo seleccionado:
  // buscar en músculos sinérgicos con el equipo permitido
  const synergists: Partial<Record<MuscleGroup, MuscleGroup[]>> = {
    glutes: ['hamstrings', 'quads'],
    hamstrings: ['glutes', 'lower_back'],
    abductors: ['glutes', 'quads'],
    adductors: ['quads', 'glutes'],
    rear_delts: ['back', 'shoulders'],
    forearms: ['biceps', 'back'],
    lower_back: ['hamstrings', 'back'],
    calves: ['quads', 'abs'],
  };

  let pool = compatible.filter((ex) => !usedToday.has(ex.id));
  if (pool.length === 0 && synergists[muscle]) {
    for (const syn of synergists[muscle]!) {
      const synPool = catalog.filter(
        (ex) => ex.muscleGroup === syn && allowedEquipment.has(ex.equipment) && !usedToday.has(ex.id),
      );
      if (synPool.length > 0) {
        pool = synPool;
        break;
      }
    }
  }
  if (pool.length === 0) {
    // Último recurso: cualquier ejercicio del catálogo compatible con el equipo y no usado hoy
    pool = catalog.filter((ex) => allowedEquipment.has(ex.equipment) && !usedToday.has(ex.id));
  }
  if (pool.length === 0) return null;

  // Ordena por menor frecuencia en la rutina, luego ligera afinidad y rotación determinística por seed
  const ranked = [...pool].sort((a, b) => {
    const freqA = usedInRoutine.get(a.id) ?? 0;
    const freqB = usedInRoutine.get(b.id) ?? 0;
    if (freqA !== freqB) return freqA - freqB;

    const prefA = preferredIds.has(a.id) ? 0 : 1;
    const prefB = preferredIds.has(b.id) ? 0 : 1;
    // En seed 0 favorece ejercicios familiares del perfil; en seed >= 1 rota hacia variantes frescas
    if (seed % 2 === 0 && prefA !== prefB) return prefA - prefB;
    return a.id.localeCompare(b.id);
  });

  // Selecciona dentro de los mejores candidatos menos repetidos usando la semilla
  const minFreq = usedInRoutine.get(ranked[0]!.id) ?? 0;
  const freshBucket = ranked.filter((ex) => (usedInRoutine.get(ex.id) ?? 0) === minFreq);
  const idx = Math.abs(seed * 7 + slotIdx * 3) % freshBucket.length;
  return freshBucket[idx]!;
}

/**
 * Reordena los slots de un día para colocar los músculos enfocados por el usuario al inicio
 * y, si hay enfoque de pérdida de grasa, alternar patrones para superseries metabólicas.
 */
function prioritizeSlotsForFocus(
  slots: MuscleGroup[],
  focuses: MuscleFocusOption[],
  targetCount: number,
): MuscleGroup[] {
  const focusMuscles = new Set<MuscleGroup>();
  if (focuses.includes('back')) focusMuscles.add('back');
  if (focuses.includes('chest')) focusMuscles.add('chest');
  if (focuses.includes('shoulders')) {
    focusMuscles.add('shoulders');
    focusMuscles.add('rear_delts');
  }
  if (focuses.includes('arms')) {
    focusMuscles.add('triceps');
    focusMuscles.add('biceps');
  }
  if (focuses.includes('quads')) focusMuscles.add('quads');
  if (focuses.includes('glutes')) {
    focusMuscles.add('glutes');
    focusMuscles.add('abductors');
  }

  let working = [...slots];

  // Si se eligió Hombros (anterior y posterior), garantiza ambos en el día cuando hay trabajo de tren superior
  if (focuses.includes('shoulders') && working.some((m) => m === 'shoulders' || m === 'chest' || m === 'back')) {
    if (!working.includes('shoulders')) working.unshift('shoulders');
    if (!working.includes('rear_delts')) working.splice(1, 0, 'rear_delts');
  }

  // Mueve hasta 2 slots prioritarios al inicio para trabajarlos frescos
  if (focusMuscles.size > 0) {
    const priority = working.filter((m) => focusMuscles.has(m));
    const rest = working.filter((m) => !focusMuscles.has(m));
    working = [...priority.slice(0, 3), ...rest, ...priority.slice(3)];
  }

  return working.slice(0, targetCount);
}

/**
 * Genera una nueva variación de rutina personalizada a partir de las 4 preguntas del usuario
 * y del catálogo compartido sin duplicados.
 */
export function generateRoutineVariation(
  profileId: string,
  answers: RoutineGeneratorAnswers,
  catalog: readonly Exercise[] = BASE_EXERCISE_CATALOG,
  nowIso = new Date().toISOString(),
): Routine {
  const daysPerWeek = Math.max(2, Math.min(6, Math.round(answers.daysPerWeek)));
  const durationSpec = getDurationSpec(answers.duration);
  const focuses = answers.focuses ?? [];
  const isFatLoss = focuses.includes('fat_loss');
  const seed = answers.variationSeed ?? 0;

  // Garantiza al menos peso corporal si la lista viene vacía
  const equipmentList: Equipment[] =
    answers.availableEquipment.length > 0 ? answers.availableEquipment : ['bodyweight'];
  const allowedEquipment = new Set<Equipment>(equipmentList);

  // Recoge ejercicios presentes en la rutina base del perfil para afinidad
  const preferredIds = new Set<string>();
  if (answers.baseRoutine) {
    for (const d of answers.baseRoutine.days) {
      for (const re of d.exercises) {
        preferredIds.add(re.exerciseId);
      }
    }
  }

  const { splitLabel, scheduleNote, days: blueprints } = buildSplitBlueprints(daysPerWeek, focuses);
  const usedInRoutine = new Map<string, number>();

  const generatedDays: RoutineDay[] = blueprints.map((bp, dayIdx) => {
    const usedToday = new Set<string>();
    const chosenSlots = prioritizeSlotsForFocus(bp.slots, focuses, durationSpec.exercisesPerDay);
    const dayExercises: RoutineExercise[] = [];

    chosenSlots.forEach((muscle, slotIdx) => {
      const picked = pickExerciseForMuscle(
        muscle,
        catalog,
        allowedEquipment,
        usedToday,
        usedInRoutine,
        preferredIds,
        seed + dayIdx,
        slotIdx,
      );
      if (!picked) return;

      usedToday.add(picked.id);
      usedInRoutine.set(picked.id, (usedInRoutine.get(picked.id) ?? 0) + 1);

      const isLeadCompound = slotIdx < 2;
      const isLastFinisher = slotIdx === chosenSlots.length - 1;
      const isFocusMuscle =
        (focuses.includes('back') && picked.muscleGroup === 'back') ||
        (focuses.includes('chest') && picked.muscleGroup === 'chest') ||
        (focuses.includes('shoulders') &&
          (picked.muscleGroup === 'shoulders' || picked.muscleGroup === 'rear_delts')) ||
        (focuses.includes('arms') &&
          (picked.muscleGroup === 'biceps' || picked.muscleGroup === 'triceps')) ||
        (focuses.includes('quads') && picked.muscleGroup === 'quads') ||
        (focuses.includes('glutes') &&
          (picked.muscleGroup === 'glutes' || picked.muscleGroup === 'abductors'));

      // Calcular series según duración + enfoque
      const setsCount = Math.min(
        4,
        durationSpec.defaultSets + (isFocusMuscle && isLeadCompound ? 1 : 0),
      );

      // En modo Pérdida de Grasa: emparejar TODO en superseries (1a/1b, 2a/2b...) y descansos cortos
      // En modo Express (short): emparejar accesorios en superseries para ahorrar tiempo
      let supersetGroup: string | undefined;
      let isCircuit = false;
      let trackCircuitTime = false;
      let restSeconds = isFatLoss
        ? 60
        : isLeadCompound
          ? durationSpec.baseRest
          : Math.max(60, durationSpec.baseRest - 30);

      if (isFatLoss) {
        // Últimos 3 ejercicios en circuito metabólico cuando hay >= 6 ejercicios, o superseries en pares
        if (chosenSlots.length >= 6 && slotIdx >= chosenSlots.length - 3) {
          supersetGroup = 'C1';
          isCircuit = true;
          trackCircuitTime = true;
          restSeconds = isLastFinisher ? 60 : 0;
        } else {
          const pairNum = Math.floor(slotIdx / 2) + 1;
          supersetGroup = String(pairNum);
          restSeconds = slotIdx % 2 === 0 ? 0 : 60;
        }
      } else if (answers.duration === 'short' && slotIdx >= 2) {
        const pairNum = Math.floor((slotIdx - 2) / 2) + 1;
        supersetGroup = `S${pairNum}`;
        restSeconds = (slotIdx - 2) % 2 === 0 ? 0 : 75;
      } else if (slotIdx >= 4 && slotIdx + 1 < chosenSlots.length) {
        const pairNum = Math.floor((slotIdx - 4) / 2) + 1;
        supersetGroup = `A${pairNum}`;
        restSeconds = (slotIdx - 4) % 2 === 0 ? 0 : 90;
      }

      // Elegir estrategia de progresión según rol y enfoque
      let progression: RoutineExercise['progression'];
      if (isFatLoss && isLastFinisher && !isCircuit && (picked.muscleGroup === 'quads' || picked.muscleGroup === 'shoulders' || picked.muscleGroup === 'triceps')) {
        progression = {
          type: 'timed_reps',
          minTotalReps: 30,
          maxTotalReps: 40,
          targetRpe: 9.0,
        };
      } else if (picked.muscleGroup === 'abs' && isFatLoss) {
        progression = {
          type: 'amrap_sets',
          sets: setsCount,
          minTargetReps: 12,
          targetRpe: 9.0,
        };
      } else if (isLeadCompound && !isFatLoss) {
        progression = {
          type: 'dynamic_double',
          minSets: setsCount,
          maxSets: Math.min(4, setsCount + 1),
          minReps: 6,
          maxReps: 10,
          targetRpe: 8.5,
          perSetProgression: true,
        };
      } else if (isFocusMuscle && !isFatLoss) {
        progression = {
          type: 'triple_progression',
          minSets: setsCount,
          maxSets: Math.min(4, setsCount + 1),
          minReps: 8,
          maxReps: 12,
          targetRpe: 8.5,
          plusLastSet: true,
          requireCleanReps: true,
        };
      } else {
        progression = {
          type: 'double_progression',
          minSets: setsCount,
          maxSets: setsCount,
          minReps: isFatLoss ? 10 : 8,
          maxReps: isFatLoss ? 15 : 12,
          targetRpe: 8.5,
        };
      }

      const prefix = isCircuit
        ? `${String.fromCharCode(65 + (slotIdx - (chosenSlots.length - 3)))}. `
        : supersetGroup
          ? `${supersetGroup}${restSeconds === 0 ? 'a' : 'b'}. `
          : '';

      dayExercises.push({
        id: `re-gen-d${dayIdx + 1}-${slotIdx + 1}-${seed}`,
        exerciseId: picked.id,
        customLabel: `${prefix}${picked.name}`,
        section: isCircuit
          ? 'Circuito Metabólico (sin descanso · FC alta)'
          : isLeadCompound
            ? 'Bloque Principal'
            : isFocusMuscle
              ? 'Prioridad de Enfoque'
              : 'Accesorios',
        order: slotIdx + 1,
        progression,
        restSeconds,
        supersetGroup,
        isCircuit: isCircuit || undefined,
        trackCircuitTime: trackCircuitTime || undefined,
        rehydrateBefore:
          answers.duration === 'long' && slotIdx === Math.floor(chosenSlots.length / 2)
            ? true
            : undefined,
        notes: isCircuit
          ? 'Pérdida de grasa: encadena el circuito sin descanso para mantener la frecuencia cardiaca alta y anota el tiempo total.'
          : isFocusMuscle
            ? 'Ejercicio priorizado por tu enfoque muscular.'
            : undefined,
      });
    });

    return {
      id: `day-gen-${dayIdx + 1}-${seed}`,
      name: bp.name,
      order: dayIdx + 1,
      targetDurationMinutes: {
        min: durationSpec.minMinutes,
        max: durationSpec.maxMinutes,
      },
      restDaysAfter: bp.restDaysAfter,
      cardioNote: isFatLoss
        ? 'Finisher Pérdida de Grasa: 15–25 min de Cardio Zona 2 o caminata inclinada manteniendo FC elevada.'
        : undefined,
      exercises: dayExercises,
    };
  });

  const focusSummary =
    focuses.length > 0 ? focuses.map((f) => FOCUS_LABELS[f]).join(', ') : 'Balanceado';

  const autoName =
    answers.customName?.trim() ||
    `${splitLabel}${focuses.length > 0 ? ` · ${FOCUS_LABELS[focuses[0]!]!.split(' ')[0]}` : ''}${seed > 0 ? ` (Var. ${seed + 1})` : ''}`;

  return {
    id: `routine-gen-${profileId}-${Date.now()}-${seed}`,
    profileId,
    name: autoName,
    description: `Variación generada: ${daysPerWeek} días/sem · ${durationSpec.label} · Enfoque: ${focusSummary}.`,
    scheduleNote: `${scheduleNote} · Meta ${durationSpec.minMinutes}–${durationSpec.maxMinutes} min`,
    active: true,
    days: generatedDays,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}
