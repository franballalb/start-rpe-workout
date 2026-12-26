import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PROFILE_2_ID } from '../data/seedProfiles.ts';
import {
  computeDietAdherence,
  createDietaDiciembrePreset,
  parseDietText,
} from './dietParser.ts';
import {
  exportAllBackup,
  exportProfileBackup,
  importBackup,
  MemoryStorageAdapter,
  serializeBackup,
  WorkoutRepository,
} from '../storage/index.ts';

const DIETA_DICIEMBRE_EXTRACTED_TEXT = `
FRAN BALLESTEROS 04 DICIEMBRE 26
Plan de Alimentación Personalizado
Ln. Mariel Espinosa Solis CP 12641496
Objetivo: CONTROL DE GRASA 2,150 KCAL | Duración: 4 semanas

Turno v f C P G ENTRE HORAS:
PRE
1 2 1 2 4 2 6:00 – 10:00
2 1 1 3 1 11:00 – 13:00
3 2 3 5 4 2:00 -4:00
4 1 3 1 5:00 – 7:00
5 2 3 5 3 Máx 10:00pm

DESAYUNO:
Opción 1: HUEVO CON VEGETALES
Claras 1 tz con vegetales
4 tostadas horneadas
FRUTA: 2 kiwis o 1 manzana verde o ½ pera
Cocinar con 1 cdita de aceite y acompañar con 1 lunita de aguacate

COLACIÓN:
1 Scoop de proteína SF con 1 scoop copeteado de creatina en 400ml de agua + ½ tz de camote cocido o al vapor + 10 almendras

COMIDA:
• OPCIONES de Vegetales: ENSALADA VERDE / VERDURAS AL VAPOR
• Grasas: 2 cditas de aceite para cocinar + 2 lunitas de aguacate
• OPCIONES de Proteína: 200g en peso crudo o 180g peso cocido
• Cereales: ¾ tz de arroz cocido o quinoa cocida (60g crudo)

COLACION:
1 tz de frutos rojos + 10 almendras o 7 nueces + 1.5 tz de yoghurt natural griego

Cena:
OPCIONES de proteína: 200g de filete de pescado o pechuga de pollo
OPCIONES de cereales: ¾ tz de arroz cocido o quinoa
OPCIONES de vegetales: 2 tz al vapor
OPCIONES de grasas: 3 cditas de aceite
+ 1 SCOOP DE CASEINA ANTES DE DORMIR

Libres: limón, mostaza, vinagres, sal pimienta.
SNACKS LIBRES: jícama, pepino, gelatina light, 1 bolita de helado Holanda sin azúcar ocasional.

ESTUDIOS: ENERO 4: GLUCOSA, INSULINA 25 HIDROXI VITAMINA D

SUPLEMENTOS:
CREATINA 7.5g
PROTEINA SF
VITAMINA 5,000
LYSI 2 CAPSULAS POR LA NOCHE
BERBERINA 2 CAPS EN EL DESAYUNO

ANTROPOMETRIA
ESCAPULAR mm 17
TRICIPITAL mm 8
BICIPITAL mm 3
CRESTA ILIACA mm 30
SUPRAESPINAL mm 20
ABDOMINAL mm 30
CUAD. 80
CINTURA CM 96.5

INDICACIONES:
• Realizar un día libre a la semana, libre de alcohol.
• Evitar alimentos fritos, empanizados o con salsas cremosas
• Agua: 2 a 3 litros de agua natural al día
`;

describe('Phase 6B: Diet PDF Parser', () => {
  it('accurately parses Dieta_Diciembre.pdf text (kcal, SMAE table, 5 meals, supplements, anthropometry)', () => {
    const parsed = parseDietText(DIETA_DICIEMBRE_EXTRACTED_TEXT, 'Dieta_Diciembre.pdf');

    assert.equal(parsed.name, 'Dieta Diciembre');
    assert.equal(parsed.nutritionist, 'Ln. Mariel Espinosa Solis');
    assert.equal(parsed.planDate, '04 DICIEMBRE 26');
    assert.equal(parsed.durationWeeks, 4);
    assert.equal(parsed.goalType, 'fat_loss');
    assert.equal(parsed.targetCalories, 2150);
    assert.equal(parsed.waterTargetLiters, 2.5);

    // Macros estimados de equivalentes SMAE + caseína nocturna
    assert.equal(parsed.macrosEstimatedFromEquivalents, true);
    assert.ok((parsed.proteinGrams ?? 0) >= 180);
    assert.ok((parsed.carbsGrams ?? 0) >= 180);
    assert.ok((parsed.fatGrams ?? 0) >= 75);

    // 5 tiempos de comida con horarios y equivalentes
    assert.equal(parsed.meals.length, 5);
    assert.equal(parsed.meals[0]!.name, 'Desayuno');
    assert.equal(parsed.meals[0]!.timeWindow, '6:00 – 10:00');
    assert.equal(parsed.meals[0]!.equivalents?.protein, 4);
    assert.equal(parsed.meals[1]!.name, 'Colación 1');
    assert.equal(parsed.meals[2]!.name, 'Comida');
    assert.equal(parsed.meals[3]!.name, 'Colación 2');
    assert.equal(parsed.meals[4]!.name, 'Cena');
    assert.equal(parsed.meals[4]!.timeWindow, 'Máx 10:00pm');

    // Suplementos, estudios y antropometría
    assert.equal(parsed.supplements.length, 5);
    assert.match(parsed.labStudiesNote ?? '', /ENERO 4/i);
    assert.equal(parsed.anthropometry?.waistCm, 96.5);
    assert.equal(parsed.anthropometry?.quadCm, 80);
    assert.equal(parsed.anthropometry?.skinfoldsMm?.Abdominal, 30);
    assert.equal(parsed.anthropometry?.skinfoldsMm?.Escapular, 17);
  });

  it('parses generic diet plans with explicit macros in grams', () => {
    const genericText = `
      Plan Hipertrofia 2026
      Objetivo: Volumen limpio 2,850 kcal
      Proteína: 185g · Carbohidratos: 350g · Grasas: 78g
      Agua: 3.5 litros
      Desayuno: Avena 80g + 3 huevos + plátano
      Comida: Pechuga 200g + arroz 250g + aguacate
      Cena: Salmón 180g + papa 220g + brócoli
      Suplementos:
      Creatina 5g
      Magnesio 400mg
    `;

    const parsed = parseDietText(genericText, 'Volumen_Isa.pdf');
    assert.equal(parsed.goalType, 'muscle_gain');
    assert.equal(parsed.targetCalories, 2850);
    assert.equal(parsed.proteinGrams, 185);
    assert.equal(parsed.carbsGrams, 350);
    assert.equal(parsed.fatGrams, 78);
    assert.equal(parsed.macrosEstimatedFromEquivalents, false);
    assert.equal(parsed.waterTargetLiters, 3.5);
    assert.equal(parsed.meals.length, 3);
    assert.equal(parsed.supplements.length, 2);
  });
});

describe('Phase 6B: Diet Plans Persistence, Daily Adherence & Backup v3', () => {
  it('starts Isa without Profile 1 diet, isolates multiple profiles, and preserves adherence on Apple Watch sync', async () => {
    const repo = new WorkoutRepository(new MemoryStorageAdapter());
    await repo.initialize('2026-12-15T08:00:00.000Z');

    assert.equal(await repo.getActiveDietPlan(PROFILE_2_ID), undefined);

    const other = await repo.createProfile({ name: 'Otro', weightUnit: 'lb' });
    const otherDiet = await repo.saveDietPlan(
      other.id,
      createDietaDiciembrePreset(other.id, '2026-12-15T08:00:00.000Z'),
    );
    assert.equal(otherDiet.targetCalories, 2150);
    assert.equal(otherDiet.meals.length, 5);

    // Isa sube su propia dieta sin afectar al otro perfil
    const isaDraft = parseDietText(
      'Objetivo: Recomposición 1,750 kcal\nProteína: 130g Carbohidratos: 175g Grasas: 58g\nDesayuno: Yogurt griego + berries\nComida: Pollo + quinoa',
      'Dieta_Isa.pdf',
    );
    await repo.saveDietPlan(PROFILE_2_ID, isaDraft);
    const isaAfter = await repo.getActiveDietPlan(PROFILE_2_ID);
    assert.equal(isaAfter?.targetCalories, 1750);
    assert.equal((await repo.getActiveDietPlan(other.id))?.targetCalories, 2150);

    // Adherencia diaria: marcar comidas, suplementos y agua
    const date = '2026-12-15';
    await repo.toggleDailyMeal(other.id, date, 'meal-1');
    await repo.toggleDailyMeal(other.id, date, 'meal-2');
    await repo.toggleDailySupplement(other.id, date, otherDiet.supplements[0]!);
    await repo.setDailyWaterLiters(other.id, date, 2.5);

    // Sincronizar sueño del Apple Watch en el MISMO día NO borra comidas ni agua
    const mergedEntry = await repo.upsertDailyHealth(other.id, {
      date,
      sleepDurationMinutes: 450,
      restingHeartRate: 54,
      hrvMs: 68,
      sourceName: 'Apple Watch',
    });
    assert.equal(mergedEntry.sleepDurationMinutes, 450);
    assert.equal(mergedEntry.completedMealIds?.length, 2);
    assert.equal(mergedEntry.completedSupplements?.length, 1);
    assert.equal(mergedEntry.waterLiters, 2.5);

    const adherence = computeDietAdherence(otherDiet, mergedEntry);
    assert.equal(adherence.mealsDone, 2);
    assert.equal(adherence.mealsTotal, 5);
    assert.equal(adherence.supplementsDone, 1);
    assert.ok(adherence.adherencePct > 40 && adherence.adherencePct < 60);

    // Día libre marca adherencia 100%
    const freeEntry = await repo.toggleDailyFreeDay(other.id, date);
    assert.equal(computeDietAdherence(otherDiet, freeEntry).adherencePct, 100);

    // Respaldo JSON v3 round-trip (all + single profile merge)
    const allBackup = await exportAllBackup(repo);
    const freshRepo = new WorkoutRepository(new MemoryStorageAdapter());
    await freshRepo.initialize();
    const summary = await importBackup(freshRepo, serializeBackup(allBackup));
    assert.equal(summary.dietPlansImported, 2);
    assert.equal((await freshRepo.getActiveDietPlan(PROFILE_2_ID))?.targetCalories, 1750);

    const otherOnly = await exportProfileBackup(repo, other.id);
    await importBackup(freshRepo, otherOnly, { mode: 'merge' });
    assert.equal((await freshRepo.getActiveDietPlan(PROFILE_2_ID))?.targetCalories, 1750);
  });
});
