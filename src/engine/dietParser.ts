import type {
  AnthropometrySnapshot,
  DailyHealthEntry,
  DietEquivalents,
  DietGoalType,
  DietMeal,
  DietPlan,
} from '../domain/types.ts';

export interface ParsedDietPlanDraft {
  name: string;
  fileName?: string;
  nutritionist?: string;
  planDate?: string;
  durationWeeks?: number;
  goalType: DietGoalType;
  goalLabel: string;
  targetCalories?: number;
  proteinGrams?: number;
  carbsGrams?: number;
  fatGrams?: number;
  macrosEstimatedFromEquivalents?: boolean;
  waterTargetLiters?: number;
  meals: DietMeal[];
  supplements: string[];
  freeFoods?: string[];
  guidelines?: string[];
  labStudiesNote?: string;
  anthropometry?: AnthropometrySnapshot;
  rawExtractedText?: string;
}

export interface DietAdherenceSummary {
  mealsDone: number;
  mealsTotal: number;
  supplementsDone: number;
  supplementsTotal: number;
  waterLiters: number;
  waterTargetLiters: number;
  isFreeDay: boolean;
  adherencePct: number;
}

export const DIET_GOAL_LABELS: Record<DietGoalType, string> = {
  fat_loss: 'Control de grasa / Déficit',
  recomp: 'Recomposición corporal',
  maintenance: 'Mantenimiento',
  muscle_gain: 'Volumen / Masa muscular',
};

interface TurnoScheduleRow {
  turno: number;
  equivalents: DietEquivalents;
  timeWindow?: string;
}

function cleanLine(raw: string): string {
  return raw
    .replace(/\u00a0/g, ' ')
    .replace(/^[\s•·o○▪▸\-–—]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripAccents(str: string): string {
  return str.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function parseGoalFromText(text: string): { goalType: DietGoalType; goalLabel: string } {
  const goalLineMatch = text.match(/objetivo\s*:\s*([^\n|]+)/i);
  const rawGoal = goalLineMatch ? goalLineMatch[1]!.trim() : '';
  const probe = stripAccents((rawGoal || text.slice(0, 600)).toLowerCase());

  if (
    /control de grasa|perdida de grasa|bajar grasa|definicion|deficit|fat loss|cutting|reduccion/.test(
      probe,
    )
  ) {
    const cleaned = rawGoal
      .replace(/\b\d[\d.,]*\s*k?cal\b/gi, '')
      .replace(/\|\s*$/g, '')
      .trim();
    return {
      goalType: 'fat_loss',
      goalLabel: cleaned || DIET_GOAL_LABELS.fat_loss,
    };
  }
  if (/volumen|superavit|masa muscular|hipertrofia|ganar peso|bulking|muscle gain/.test(probe)) {
    const cleaned = rawGoal
      .replace(/\b\d[\d.,]*\s*k?cal\b/gi, '')
      .trim();
    return {
      goalType: 'muscle_gain',
      goalLabel: cleaned || DIET_GOAL_LABELS.muscle_gain,
    };
  }
  if (/recomposicion|recomp/.test(probe)) {
    return {
      goalType: 'recomp',
      goalLabel: rawGoal || DIET_GOAL_LABELS.recomp,
    };
  }
  return {
    goalType: 'maintenance',
    goalLabel: rawGoal || DIET_GOAL_LABELS.maintenance,
  };
}

function parseCalories(text: string): number | undefined {
  const m = text.match(/\b(\d{1,2}[,.]\d{3}|\d{3,4})\s*(?:k?cal|calor[ií]as)\b/i);
  if (!m) return undefined;
  const numeric = Number(m[1]!.replace(/[,.](?=\d{3}\b)/g, ''));
  return Number.isFinite(numeric) && numeric >= 800 && numeric <= 6500 ? Math.round(numeric) : undefined;
}

function parseExplicitMacros(text: string): {
  proteinGrams?: number;
  carbsGrams?: number;
  fatGrams?: number;
} {
  // Evita falsos positivos en líneas de porciones de comida como "OPCIONES de Proteína: 200g en peso crudo"
  const filteredLines = text
    .split('\n')
    .filter((l) => !/opciones\s+de\s+prote|peso\s+crudo|peso\s+cocido|pollo|pescado|at[uú]n/i.test(l))
    .join('\n');

  const pMatch = filteredLines.match(/prote[ií]nas?\s*[:\-]?\s*(\d{2,3})\s*g\b/i);
  const cMatch = filteredLines.match(/carbo(?:hidrato)?s?\s*[:\-]?\s*(\d{2,3})\s*g\b/i);
  const fMatch = filteredLines.match(/(?:grasas?|l[ií]pidos?|fats?)\s*[:\-]?\s*(\d{2,3})\s*g\b/i);
  return {
    proteinGrams: pMatch ? Number(pMatch[1]) : undefined,
    carbsGrams: cMatch ? Number(cMatch[1]) : undefined,
    fatGrams: fMatch ? Number(fMatch[1]) : undefined,
  };
}

function parseTurnoScheduleTable(lines: string[]): TurnoScheduleRow[] {
  const rows: TurnoScheduleRow[] = [];
  const headerIdx = lines.findIndex((l) => /turno/i.test(l) && /\bC\b/.test(l) && /\bP\b/.test(l));
  if (headerIdx === -1) return rows;

  for (let i = headerIdx + 1; i < Math.min(lines.length, headerIdx + 14); i++) {
    const line = lines[i]!.trim();
    if (!line) continue;
    if (/^(desayuno|pre[- ]?entreno|comida|colaci[oó]n)/i.test(line)) break;

    // Formato típico de tabla SMAE: "1 2 1 2 4 2 6:00 – 10:00" o con columnas vacías "4 1 3 1 5:00 – 7:00"
    const turnoMatch = line.match(
      /^(\d)\s+([\d\s]+?)\s+((?:m[aá]x\.?\s*)?\d{1,2}:\d{2}(?:\s*[–\-]\s*\d{1,2}:\d{2})?(?:\s*[ap]m)?)$/i,
    );
    if (!turnoMatch) continue;

    const turno = Number(turnoMatch[1]);
    const nums = turnoMatch[2]!
      .trim()
      .split(/\s+/)
      .map((n) => Number(n))
      .filter((n) => Number.isFinite(n));
    const timeWindow = turnoMatch[3]!.replace(/\s+/g, ' ').trim();

    let equivalents: DietEquivalents = {};
    if (nums.length === 5) {
      equivalents = {
        vegetables: nums[0],
        fruits: nums[1],
        cereals: nums[2],
        protein: nums[3],
        fats: nums[4],
      };
    } else if (nums.length === 4) {
      // Caso común cuando falta Fruta (Comida/Cena) o Verdura/Cereal (Colación)
      if (turno === 2 || turno === 3 || turno === 5) {
        equivalents = {
          vegetables: nums[0],
          cereals: nums[1],
          protein: nums[2],
          fats: nums[3],
        };
      } else {
        equivalents = {
          fruits: nums[0],
          cereals: nums[1],
          protein: nums[2],
          fats: nums[3],
        };
      }
    } else if (nums.length === 3) {
      // Ej. Colación 2: 1F, 3P, 1G
      equivalents = {
        fruits: nums[0],
        protein: nums[1],
        fats: nums[2],
      };
    }

    rows.push({ turno, equivalents, timeWindow });
  }
  return rows;
}

function estimateMacrosFromEquivalents(
  rows: TurnoScheduleRow[],
  hasNightCasein: boolean,
): { proteinGrams: number; carbsGrams: number; fatGrams: number } | null {
  if (rows.length === 0) return null;
  let v = 0;
  let f = 0;
  let c = 0;
  let p = 0;
  let g = 0;
  for (const row of rows) {
    v += row.equivalents.vegetables ?? 0;
    f += row.equivalents.fruits ?? 0;
    c += row.equivalents.cereals ?? 0;
    p += row.equivalents.protein ?? 0;
    g += row.equivalents.fats ?? 0;
  }
  if (v + f + c + p + g === 0) return null;

  // Equivalentes SMAE (México):
  // Verdura: 2P, 4C | Fruta: 15C | Cereal s/g: 2P, 15C | AOA bajo aporte grasa: 7P, 2G | Grasa: 5G
  const caseinProtein = hasNightCasein ? 24 : 0;
  const proteinGrams = Math.round(p * 7 + c * 2 + v * 2 + caseinProtein);
  const carbsGrams = Math.round(c * 15 + f * 15 + v * 4);
  const fatGrams = Math.round(g * 5 + p * 1.5);
  return { proteinGrams, carbsGrams, fatGrams };
}

function parseWaterTarget(text: string): number | undefined {
  const rangeMatch = text.match(/agua\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(?:a|[-–])\s*(\d+(?:\.\d+)?)\s*l/i);
  if (rangeMatch) {
    const low = Number(rangeMatch[1]);
    const high = Number(rangeMatch[2]);
    if (Number.isFinite(low) && Number.isFinite(high)) {
      return Number(((low + high) / 2).toFixed(1));
    }
  }
  const singleMatch = text.match(/agua\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*l(?:itros?)?/i);
  if (singleMatch) {
    const val = Number(singleMatch[1]);
    if (Number.isFinite(val) && val > 0 && val <= 10) return val;
  }
  return undefined;
}

function parseAnthropometry(lines: string[]): AnthropometrySnapshot | undefined {
  const startIdx = lines.findIndex((l) => /antropometr[ií]a/i.test(l));
  if (startIdx === -1) return undefined;

  const skinfoldsMm: Record<string, number> = {};
  const snapshot: AnthropometrySnapshot = {};

  const skinfoldKeys: [RegExp, string][] = [
    [/escapular/i, 'Escapular'],
    [/tricipital/i, 'Tricipital'],
    [/bicipital/i, 'Bicipital'],
    [/cresta\s+il[ií]aca/i, 'Cresta iliaca'],
    [/supraespinal/i, 'Supraespinal'],
    [/abdominal/i, 'Abdominal'],
    [/pantorilla|pantorrilla/i, 'Pantorrilla'],
  ];

  for (let i = startIdx + 1; i < Math.min(lines.length, startIdx + 24); i++) {
    const line = lines[i]!;
    if (/^(indicaciones|suplementos|estudios)/i.test(line)) break;

    const numMatch = line.match(/(\d+(?:[.,]\d+)?)\s*$/);
    if (!numMatch) continue;
    const val = Number(numMatch[1]!.replace(',', '.'));
    if (!Number.isFinite(val)) continue;

    let matchedSkinfold = false;
    for (const [rx, label] of skinfoldKeys) {
      if (rx.test(line)) {
        skinfoldsMm[label] = val;
        matchedSkinfold = true;
        break;
      }
    }
    if (matchedSkinfold) continue;

    if (/cintura/i.test(line)) snapshot.waistCm = val;
    else if (/cuad/i.test(line)) snapshot.quadCm = val;
    else if (/cadera/i.test(line)) snapshot.hipCm = val;
    else if (/brazo/i.test(line)) snapshot.armFlexCm = val;
    else if (/^peso\b/i.test(line)) snapshot.weightKg = val;
  }

  if (Object.keys(skinfoldsMm).length > 0) {
    snapshot.skinfoldsMm = skinfoldsMm;
  }

  const hasData =
    snapshot.waistCm !== undefined ||
    snapshot.quadCm !== undefined ||
    snapshot.hipCm !== undefined ||
    snapshot.weightKg !== undefined ||
    (snapshot.skinfoldsMm && Object.keys(snapshot.skinfoldsMm).length > 0);

  return hasData ? snapshot : undefined;
}

const MEAL_HEADING_REGEX =
  /^(pre[- ]?entreno|desayuno|colaci[oó]n(?:\s*\d+)?|snack(?:\s*\d+)?|almuerzo|comida|merienda|post[- ]?entreno|cena|antes de dormir|breakfast|lunch|dinner)\s*:?\s*(.*)$/i;

const STOP_SECTION_REGEX =
  /^(estudios|suplementos|antropometr[ií]a|indicaciones|snacks libres|libres)\s*:/i;

function normalizeMealTitle(rawTitle: string, colacionCounter: { count: number }): string {
  const norm = stripAccents(rawTitle.trim().toLowerCase());
  if (norm.startsWith('desayuno') || norm === 'breakfast') return 'Desayuno';
  if (norm.startsWith('colacion') || norm.startsWith('snack')) {
    colacionCounter.count += 1;
    return /\d/.test(norm)
      ? rawTitle.trim().replace(/^./, (c) => c.toUpperCase())
      : `Colación ${colacionCounter.count}`;
  }
  if (norm.startsWith('comida') || norm.startsWith('almuerzo') || norm === 'lunch') return 'Comida';
  if (norm.startsWith('cena') || norm === 'dinner') return 'Cena';
  if (norm.startsWith('pre')) return 'Pre-entreno';
  if (norm.startsWith('post')) return 'Post-entreno';
  return rawTitle.trim().replace(/^./, (c) => c.toUpperCase());
}

/**
 * Parsea el texto extraído de un PDF de dieta (formato clínico SMAE mexicano o plan genérico con macros)
 * y devuelve un borrador estructurado y editable.
 */
export function parseDietText(rawText: string, fileName?: string): ParsedDietPlanDraft {
  const normalizedText = rawText.replace(/\r\n?/g, '\n').trim();
  const lines = normalizedText
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  // Encabezado: fecha repetida en pies/cabeceras (ej. "FRAN BALLESTEROS 04 DICIEMBRE 26")
  const headerLine = lines[0] ?? '';
  const dateMatch = normalizedText.match(
    /\b(\d{1,2}\s+(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s+\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4})\b/i,
  );
  const planDate = dateMatch ? dateMatch[1]!.trim() : undefined;

  const nutritionistMatch = normalizedText.match(/\b((?:Ln\.?|Lic\.?|Nut\.?|Dra?\.?)\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+){1,3})/);
  const nutritionist = nutritionistMatch ? nutritionistMatch[1]!.trim() : undefined;

  const durationMatch = normalizedText.match(/duraci[oó]n\s*:\s*(\d+)\s*semanas?/i);
  const durationWeeks = durationMatch ? Number(durationMatch[1]) : undefined;

  const { goalType, goalLabel } = parseGoalFromText(normalizedText);
  const targetCalories = parseCalories(normalizedText);
  const explicitMacros = parseExplicitMacros(normalizedText);
  const turnoRows = parseTurnoScheduleTable(lines);
  const waterTargetLiters = parseWaterTarget(normalizedText) ?? 2.5;

  // Extrae comidas por encabezados
  const meals: DietMeal[] = [];
  const colacionCounter = { count: 0 };
  let currentMeal: DietMeal | null = null;
  let activeSpecialSection: 'none' | 'supplements' | 'indicaciones' = 'none';
  const supplements: string[] = [];
  const freeFoods: string[] = [];
  const guidelines: string[] = [];
  let labStudiesNote: string | undefined;
  let hasNightCasein = false;

  for (const rawLine of lines) {
    // Salta cabeceras repetidas por página (ej. "FRAN BALLESTEROS 04 DICIEMBRE 26")
    if (headerLine.length > 6 && rawLine === headerLine && meals.length > 0) {
      continue;
    }

    if (/^estudios\s*:/i.test(rawLine)) {
      currentMeal = null;
      activeSpecialSection = 'none';
      labStudiesNote = rawLine.replace(/^estudios\s*:\s*/i, '').trim();
      continue;
    }
    if (/^suplementos\s*:/i.test(rawLine)) {
      currentMeal = null;
      activeSpecialSection = 'supplements';
      const inline = rawLine.replace(/^suplementos\s*:\s*/i, '').trim();
      if (inline) supplements.push(inline);
      continue;
    }
    if (/^indicaciones\s*:/i.test(rawLine)) {
      currentMeal = null;
      activeSpecialSection = 'indicaciones';
      continue;
    }
    if (/^antropometr[ií]a/i.test(rawLine)) {
      currentMeal = null;
      activeSpecialSection = 'none';
      continue;
    }
    if (/^(snacks libres|libres)\s*:/i.test(rawLine)) {
      const content = rawLine.replace(/^(snacks libres|libres)\s*:\s*/i, '').trim();
      if (content) {
        freeFoods.push(content);
      }
      continue;
    }

    // Caso especial dentro de Cena: "+ 1 SCOOP DE CASEINA ANTES DE DORMIR"
    if (/case[ií]na\s+antes\s+de\s+dormir/i.test(rawLine)) {
      hasNightCasein = true;
      if (currentMeal) {
        currentMeal.items.push(cleanLine(rawLine));
      }
      continue;
    }

    const mealMatch = rawLine.match(MEAL_HEADING_REGEX);
    if (mealMatch && rawLine.length <= 45) {
      activeSpecialSection = 'none';
      const title = normalizeMealTitle(mealMatch[1]!, colacionCounter);
      const inlineRest = mealMatch[2]?.trim();
      const order = meals.length + 1;
      const turnoRow = turnoRows[order - 1];
      currentMeal = {
        id: `meal-${order}`,
        order,
        name: title,
        timeWindow: turnoRow?.timeWindow,
        equivalents: turnoRow?.equivalents,
        items: inlineRest ? [cleanLine(inlineRest)] : [],
      };
      meals.push(currentMeal);
      continue;
    }

    if (STOP_SECTION_REGEX.test(rawLine)) {
      currentMeal = null;
      continue;
    }

    const cleaned = cleanLine(rawLine);
    if (!cleaned) continue;

    if (activeSpecialSection === 'supplements') {
      if (!/^antropometr/i.test(cleaned)) {
        supplements.push(cleaned);
      }
      continue;
    }
    if (activeSpecialSection === 'indicaciones') {
      if (!/^(brazo|circ\.|cadera|peso)\b/i.test(cleaned) && !/^https?:\/\//i.test(cleaned)) {
        guidelines.push(cleaned);
      }
      continue;
    }

    if (currentMeal) {
      currentMeal.items.push(cleaned);
    }
  }

  // Estima macros si no venían explícitos en gramos pero sí hay tabla SMAE
  const estimated =
    explicitMacros.proteinGrams === undefined
      ? estimateMacrosFromEquivalents(turnoRows, hasNightCasein)
      : null;

  const baseName = fileName
    ? fileName.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim()
    : planDate
      ? `Plan Nutricional (${planDate})`
      : 'Plan de Alimentación';

  const anthropometry = parseAnthropometry(lines);
  if (anthropometry && planDate) {
    anthropometry.date = planDate;
  }

  return {
    name: baseName || 'Plan de Alimentación',
    fileName,
    nutritionist,
    planDate,
    durationWeeks,
    goalType,
    goalLabel,
    targetCalories,
    proteinGrams: explicitMacros.proteinGrams ?? estimated?.proteinGrams,
    carbsGrams: explicitMacros.carbsGrams ?? estimated?.carbsGrams,
    fatGrams: explicitMacros.fatGrams ?? estimated?.fatGrams,
    macrosEstimatedFromEquivalents:
      explicitMacros.proteinGrams === undefined && estimated !== null,
    waterTargetLiters,
    meals,
    supplements,
    freeFoods: freeFoods.length > 0 ? freeFoods : undefined,
    guidelines: guidelines.length > 0 ? guidelines : undefined,
    labStudiesNote,
    anthropometry,
    rawExtractedText: normalizedText.slice(0, 12000),
  };
}

/**
 * Calcula adherencia nutricional del día (comidas + suplementos + hidratación).
 */
export function computeDietAdherence(
  plan: DietPlan | undefined,
  entry: DailyHealthEntry | undefined,
): DietAdherenceSummary {
  const mealsTotal = plan?.meals.length ?? 0;
  const supplementsTotal = plan?.supplements.length ?? 0;
  const waterTargetLiters = plan?.waterTargetLiters ?? 2.5;
  const waterLiters = entry?.waterLiters ?? 0;
  const isFreeDay = Boolean(entry?.isFreeDay);

  if (!plan) {
    return {
      mealsDone: 0,
      mealsTotal: 0,
      supplementsDone: 0,
      supplementsTotal: 0,
      waterLiters,
      waterTargetLiters,
      isFreeDay,
      adherencePct: 0,
    };
  }

  const validMealIds = new Set(plan.meals.map((m) => m.id));
  const mealsDone = (entry?.completedMealIds ?? []).filter((id) => validMealIds.has(id)).length;

  const validSupps = new Set(plan.supplements);
  const supplementsDone = (entry?.completedSupplements ?? []).filter((s) =>
    validSupps.has(s),
  ).length;

  // Ponderación: 65% comidas, 20% suplementos, 15% agua (si algún grupo es 0, renormaliza)
  let earned = 0;
  let weightTotal = 0;
  if (mealsTotal > 0) {
    earned += (mealsDone / mealsTotal) * 65;
    weightTotal += 65;
  }
  if (supplementsTotal > 0) {
    earned += (supplementsDone / supplementsTotal) * 20;
    weightTotal += 20;
  }
  if (waterTargetLiters > 0) {
    earned += Math.min(1, waterLiters / waterTargetLiters) * 15;
    weightTotal += 15;
  }

  const adherencePct = isFreeDay
    ? 100
    : weightTotal > 0
      ? Math.round((earned / weightTotal) * 100)
      : 0;

  return {
    mealsDone,
    mealsTotal,
    supplementsDone,
    supplementsTotal,
    waterLiters,
    waterTargetLiters,
    isFreeDay,
    adherencePct,
  };
}

/**
 * Plan precargado a partir de Dieta_Diciembre.pdf (Ln. Mariel Espinosa Solis, 2,150 kcal).
 */
export function createDietaDiciembrePreset(
  profileId: string,
  nowIso = new Date().toISOString(),
): DietPlan {
  return {
    id: `diet-diciembre-${profileId}`,
    profileId,
    name: 'Dieta Diciembre (Control de Grasa)',
    fileName: 'Dieta_Diciembre.pdf',
    nutritionist: 'Ln. Mariel Espinosa Solis',
    planDate: '04 DICIEMBRE 26',
    durationWeeks: 4,
    goalType: 'fat_loss',
    goalLabel: 'CONTROL DE GRASA',
    targetCalories: 2150,
    proteinGrams: 196,
    carbsGrams: 193,
    fatGrams: 85,
    macrosEstimatedFromEquivalents: true,
    waterTargetLiters: 2.5,
    meals: [
      {
        id: 'meal-1',
        order: 1,
        name: 'Desayuno',
        timeWindow: '6:00 – 10:00',
        equivalents: { vegetables: 2, fruits: 1, cereals: 2, protein: 4, fats: 2 },
        items: [
          'Huevo con vegetales: 1 tz de claras con vegetales (al vapor, ensalada verde, ¼ picados o jugo verde)',
          '4 tostadas horneadas',
          'Fruta: 2 kiwis, 1 manzana verde o ½ pera',
          'Grasas: cocinar con 1 cdita de aceite + 1 lunita de aguacate',
          'Agua natural',
        ],
      },
      {
        id: 'meal-2',
        order: 2,
        name: 'Colación 1',
        timeWindow: '11:00 – 13:00',
        equivalents: { vegetables: 1, cereals: 1, protein: 3, fats: 1 },
        items: [
          '1 scoop de proteína SF + 1 scoop copeteado de creatina (7.5 g) en 400 ml de agua',
          '½ tz de camote cocido o al vapor',
          '10 almendras',
        ],
      },
      {
        id: 'meal-3',
        order: 3,
        name: 'Comida',
        timeWindow: '2:00 – 4:00',
        equivalents: { vegetables: 2, cereals: 3, protein: 5, fats: 4 },
        items: [
          'Proteína (200 g crudo / 180 g cocido): pollo blanco, res baja en grasa (máx. 2×/sem) o pescados',
          'Cereales: ¾ tz arroz/quinoa cocida (60 g crudo) o 210 g (1.5 tz) papa/camote',
          'Vegetales: ensalada verde, verduras al vapor, nopales, calabacitas o sopa/caldo sin grasa',
          'Grasas: 2 cditas de aceite para cocinar + 2 lunitas de aguacate',
          'Agua sin azúcar (natural, limón o jamaica)',
        ],
      },
      {
        id: 'meal-4',
        order: 4,
        name: 'Colación 2',
        timeWindow: '5:00 – 7:00',
        equivalents: { fruits: 1, protein: 3, fats: 1 },
        items: [
          '1 tz de frutos rojos',
          '10 almendras o 7 nueces',
          '1.5 tz de yoghurt natural griego o 1 lata de atún en agua con pepino',
        ],
      },
      {
        id: 'meal-5',
        order: 5,
        name: 'Cena + Caseína',
        timeWindow: 'Máx 10:00pm',
        equivalents: { vegetables: 2, cereals: 3, protein: 5, fats: 3 },
        items: [
          'Proteína: 150 g pollo deshebrado, 1 lata de atún + 1 sobre, o 200 g filete de pescado/pechuga',
          'Cereales: ¾ tz arroz cocido/quinoa o 210 g papa/camote cocido',
          'Vegetales: 2 tz al vapor, 1 bowl ensalada verde o vegetales a la mexicana',
          'Grasas: 3 cditas de aceite o 2 lunitas de aguacate + 1 cdita de aceite',
          '+ 1 scoop de caseína antes de dormir',
        ],
      },
    ],
    supplements: [
      'Creatina 7.5 g',
      'Proteína SF',
      'Vitamina D 5,000 UI',
      'Lysi (Omega-3) 2 cápsulas por la noche',
      'Berberina 2 cápsulas en el desayuno',
    ],
    freeFoods: [
      'Libres para cocinar: limón, mostaza, vinagres, chiles, vegetales, sal y pimienta',
      'Snacks libres: jícama, pepino, gelatina light, 1 bolita de helado Holanda sin azúcar ocasional',
    ],
    guidelines: [
      'Agua: 2 a 3 litros de agua natural al día',
      '1 día libre a la semana, libre de alcohol',
      'Evitar alimentos fritos, empanizados o con salsas cremosas',
    ],
    labStudiesNote: 'ENERO 4: Glucosa, Insulina, 25 Hidroxi Vitamina D',
    anthropometry: {
      date: '04 DICIEMBRE 26',
      waistCm: 96.5,
      quadCm: 80,
      skinfoldsMm: {
        Escapular: 17,
        Tricipital: 8,
        Bicipital: 3,
        'Cresta iliaca': 30,
        Supraespinal: 20,
        Abdominal: 30,
      },
    },
    active: true,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}
