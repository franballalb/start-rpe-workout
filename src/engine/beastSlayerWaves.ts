import type { LinearPeriodizationTemplate } from '../domain/types.ts';

export interface LinearPeriodizationWeekPrescription {
  week: number;
  percent1RM?: number;
  topSinglePercent1RM?: number;
  sets: number;
  backoffSets?: number;
  backoffDropPercent?: number;
  repRange: { min: number; max: number };
  targetRpe: number;
  hasAmrap?: boolean;
  note: string;
}

/**
 * Q7 Beast Slayer FAQ: Linear Periodization — 10 semanas hacia single pesado (fuerza).
 */
export const LP_STRENGTH_SINGLES_10W: readonly LinearPeriodizationWeekPrescription[] = [
  { week: 1, percent1RM: 0.63, sets: 4, repRange: { min: 6, max: 10 }, targetRpe: 6.0, note: '4 series al 63% 1RM @ RPE 6.' },
  { week: 2, percent1RM: 0.66, sets: 4, repRange: { min: 6, max: 10 }, targetRpe: 6.5, note: '4 series al 66% 1RM @ RPE 6–7.' },
  { week: 3, percent1RM: 0.70, sets: 4, repRange: { min: 5, max: 8 }, targetRpe: 7.0, note: '4 series al 70% 1RM @ RPE 7.' },
  { week: 4, percent1RM: 0.73, sets: 4, repRange: { min: 5, max: 8 }, targetRpe: 7.0, note: '4 series al 73% 1RM @ RPE 7.' },
  { week: 5, percent1RM: 0.76, sets: 4, repRange: { min: 4, max: 6 }, targetRpe: 7.0, note: '4 series al 76% 1RM @ RPE 7.' },
  { week: 6, topSinglePercent1RM: 0.83, percent1RM: 0.80, sets: 4, backoffSets: 3, repRange: { min: 3, max: 5 }, targetRpe: 7.0, note: '1 Top Single al 83% + 3 series al 80% @ RPE 7.' },
  { week: 7, topSinglePercent1RM: 0.85, percent1RM: 0.83, sets: 4, backoffSets: 3, repRange: { min: 3, max: 5 }, targetRpe: 7.5, note: '1 Top Single al 85% + 3 series al 83% @ RPE 7–8.' },
  { week: 8, topSinglePercent1RM: 0.88, percent1RM: 0.85, sets: 4, backoffSets: 3, repRange: { min: 2, max: 4 }, targetRpe: 7.5, note: '1 Top Single al 88% + 3 series al 85% @ RPE 7–8.' },
  { week: 9, topSinglePercent1RM: 0.90, percent1RM: 0.88, sets: 4, backoffSets: 3, repRange: { min: 2, max: 3 }, targetRpe: 7.5, note: '1 Top Single al 90% + 3 series al 88% @ RPE 7–8.' },
  { week: 10, topSinglePercent1RM: 0.93, percent1RM: 0.90, sets: 1, repRange: { min: 1, max: 3 }, targetRpe: 9.0, note: 'Sube hasta 90–93% y según sensaciones busca PR (+5–10 lb) o PR de reps al 100%.' },
];

/**
 * Q7 Beast Slayer FAQ: Linear Periodization — 10 semanas hacia 5+ AMRAP (hipertrofia/bodybuilding).
 */
export const LP_BODYBUILDING_AMRAP_10W: readonly LinearPeriodizationWeekPrescription[] = [
  { week: 1, percent1RM: 0.60, sets: 4, repRange: { min: 8, max: 15 }, targetRpe: 6.5, hasAmrap: true, note: '3 series al 60% @ RPE 6–7 + 4ª serie AMRAP.' },
  { week: 2, percent1RM: 0.63, sets: 4, repRange: { min: 8, max: 14 }, targetRpe: 7.0, hasAmrap: true, note: '3 series al 63% @ RPE 7 + 4ª serie AMRAP.' },
  { week: 3, percent1RM: 0.66, sets: 4, repRange: { min: 7, max: 12 }, targetRpe: 7.0, hasAmrap: true, note: '3 series al 66% @ RPE 7 + 4ª serie AMRAP.' },
  { week: 4, percent1RM: 0.70, sets: 4, repRange: { min: 6, max: 12 }, targetRpe: 7.0, hasAmrap: true, note: '3 series al 70% @ RPE 7 + 4ª serie AMRAP.' },
  { week: 5, percent1RM: 0.73, sets: 4, repRange: { min: 6, max: 10 }, targetRpe: 7.0, hasAmrap: true, note: '3 series al 73% @ RPE 7 + 4ª serie AMRAP.' },
  { week: 6, percent1RM: 0.76, sets: 4, repRange: { min: 5, max: 10 }, targetRpe: 7.5, hasAmrap: true, note: '3 series al 76% @ RPE 7–8 + 4ª serie AMRAP.' },
  { week: 7, percent1RM: 0.80, sets: 3, backoffSets: 2, backoffDropPercent: 0.15, repRange: { min: 5, max: 10 }, targetRpe: 9.0, hasAmrap: true, note: 'AMRAP al 80% (0–1 RIR) + 2–3 back-offs -15% igualando reps (±2).' },
  { week: 8, percent1RM: 0.83, sets: 3, backoffSets: 2, backoffDropPercent: 0.15, repRange: { min: 5, max: 9 }, targetRpe: 9.0, hasAmrap: true, note: 'AMRAP al 83% (0–1 RIR) + 2–3 back-offs -15% igualando reps (±2).' },
  { week: 9, percent1RM: 0.85, sets: 3, backoffSets: 2, backoffDropPercent: 0.15, repRange: { min: 5, max: 8 }, targetRpe: 9.0, hasAmrap: true, note: 'AMRAP al 85% (0–1 RIR) + 2–3 back-offs -15% igualando reps (±2).' },
  { week: 10, percent1RM: 0.87, sets: 3, backoffSets: 2, backoffDropPercent: 0.15, repRange: { min: 5, max: 8 }, targetRpe: 9.5, hasAmrap: true, note: 'AMRAP al 87% (0–1 RIR) + 2–3 back-offs -15% igualando reps (±2).' },
];

/**
 * Q7 Beast Slayer FAQ: Ciclo corto de 6 semanas (RDL, remos, presses con mancuerna, brazos).
 */
export const LP_SHORT_CYCLE_6W: readonly LinearPeriodizationWeekPrescription[] = [
  { week: 1, sets: 2, repRange: { min: 10, max: 20 }, targetRpe: 9.5, hasAmrap: true, note: '2 series: 1ª a 20+ reps al fallo, 2ª de 10–12 reps.' },
  { week: 2, sets: 3, repRange: { min: 12, max: 15 }, targetRpe: 7.5, hasAmrap: true, note: '3 series: 1ª a 15+ reps al fallo, 2ª y 3ª @ RPE 7.' },
  { week: 3, sets: 3, repRange: { min: 10, max: 12 }, targetRpe: 7.5, hasAmrap: true, note: '3 series: 1ª a 12 reps al fallo, 2ª y 3ª @ RPE 7.' },
  { week: 4, sets: 3, repRange: { min: 8, max: 10 }, targetRpe: 7.5, hasAmrap: true, note: '3 series: 1ª a 10 reps al fallo, 2ª y 3ª @ RPE 7.' },
  { week: 5, sets: 3, repRange: { min: 6, max: 8 }, targetRpe: 7.5, hasAmrap: true, note: '3 series: 1ª a 8 reps al fallo, 2ª y 3ª @ RPE 7 (fin de ciclo para extensiones de tríceps).' },
  { week: 6, sets: 3, backoffSets: 2, backoffDropPercent: 0.15, repRange: { min: 5, max: 8 }, targetRpe: 9.5, hasAmrap: true, note: '3 series: 1ª a 5+ reps al fallo + 2×5+ retirando 15% del peso.' },
];

export function getLinearPeriodizationPrescription(
  template: LinearPeriodizationTemplate,
  week: number,
  stopAtWeek5ForElbows = false,
): LinearPeriodizationWeekPrescription {
  const table =
    template === 'strength_singles_10w'
      ? LP_STRENGTH_SINGLES_10W
      : template === 'bodybuilding_amrap_10w'
        ? LP_BODYBUILDING_AMRAP_10W
        : LP_SHORT_CYCLE_6W;

  const maxWeek = template === 'short_cycle_6w' && stopAtWeek5ForElbows ? 5 : table.length;
  const clamped = Math.max(1, Math.min(maxWeek, Math.round(week)));
  return table[clamped - 1]!;
}

export function getNextLpWeek(
  template: LinearPeriodizationTemplate,
  currentWeek: number,
  stopAtWeek5ForElbows = false,
): number {
  const maxWeek =
    template === 'short_cycle_6w' ? (stopAtWeek5ForElbows ? 5 : 6) : 10;
  return currentWeek >= maxWeek ? 1 : currentWeek + 1;
}

/**
 * Q3 Beast Slayer Cheat Sheet: Auditoría de 7 puntos antes de añadir volumen (+1 serie).
 */
export interface VolumeAuditItem {
  id: string;
  question: string;
  detail: string;
}

export const VOLUME_SELF_AUDIT_ITEMS: readonly VolumeAuditItem[] = [
  {
    id: 'audit-calories',
    question: '¿Estoy comiendo suficiente?',
    detail: '¿Has subido algo de peso corporal o mantenido energía estable en los últimos meses?',
  },
  {
    id: 'audit-sleep',
    question: '¿Estoy durmiendo lo suficiente?',
    detail: 'Sueño constante de 7–9 h para recuperar el sistema nervioso y el tejido muscular.',
  },
  {
    id: 'audit-hydration',
    question: '¿Estoy bebiendo suficiente agua?',
    detail: 'Hidratación diaria + rehidratación / bebida isotónica durante la sesión.',
  },
  {
    id: 'audit-preworkout',
    question: '¿Comí antes de entrenar?',
    detail: 'Carbohidratos y proteína pre-entreno para rendir en sesiones de 60–90 min.',
  },
  {
    id: 'audit-progression',
    question: '¿Estoy siguiendo la progresión al pie de la letra?',
    detail: 'Respeta Double / Dynamic Double / Triple Progression en lugar de improvisar pesos.',
  },
  {
    id: 'audit-effort',
    question: '¿Mi esfuerzo real en el gimnasio está ahí?',
    detail: 'Las series efectivas deben acercarse realmente al RPE/RIR prescrito (no quedarse corto).',
  },
  {
    id: 'audit-stale',
    question: '¿Esta variante ya se estancó (>6–8 semanas)?',
    detail: 'Q2: Mantén un movimiento 6–8+ semanas; si ya se agotó, cambia a otra variante del mismo músculo.',
  },
];

/**
 * Tip 2 Beast Slayer Cheat Sheet: Esenciales de mochila y guía rápida.
 */
export const GYM_BAG_ESSENTIALS: readonly string[] = [
  'Tiza líquida (Liquid Chalk)',
  'Straps o Versa Gripps',
  'Cinturón de levantamiento',
  'Nutrición intra-entreno',
  'Agua o bebida isotónica',
  'Registro de cargas (esta app)',
];

export const BEAST_SLAYER_GUIDE_TIPS = {
  stopwatch:
    'Inicia el cronómetro justo al terminar tu calentamiento (60–90 min según el día). Controlar el tiempo total reduce distracciones y recorta 30–40 min en el gym.',
  supersetEconomy:
    'Elige variantes prácticas para tu espacio (ej. mancuernas junto a una máquina) y evita acaparar dos máquinas lejos una de otra.',
  movementSwap:
    'Mantén cada ejercicio al menos 6–8 semanas para superar la adaptación neurológica inicial. Al rotar, elige una variante que trabaje el mismo músculo.',
  deloadRule:
    'Descarga solo las sesiones donde te sientas fatigado o con molestias: reduce cargas ~10% y haz menos series. Rara vez necesitas una semana entera.',
  formRule:
    'Usa técnica con sentido común: excéntrica controlada (no excesivamente lenta) y pausa cuando aplique, manteniendo ±10% de calidad de rep.',
  volumeRule:
    'Si las 7 preguntas de la auditoría están al 100% y sigues estancado, añade SOLO +1 serie (nunca +2 ni +4).',
} as const;
