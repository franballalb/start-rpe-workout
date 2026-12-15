import type { WeightUnit } from './types.ts';

export interface RpeScaleEntry {
  rpe: number;
  rir: number;
  label: string;
  description: string;
}

export const RPE_SCALE: readonly RpeScaleEntry[] = [
  { rpe: 10.0, rir: 0, label: 'RPE 10', description: 'Fallo concéntrico; 0 reps en recámara' },
  { rpe: 9.5, rir: 0.5, label: 'RPE 9.5', description: 'Sin otra rep, pero cabía ligeramente más peso' },
  { rpe: 9.0, rir: 1, label: 'RPE 9', description: '1 rep en recámara (RIR 1)' },
  { rpe: 8.5, rir: 1.5, label: 'RPE 8.5', description: '1–2 reps en recámara' },
  { rpe: 8.0, rir: 2, label: 'RPE 8', description: '2 reps en recámara (RIR 2)' },
  { rpe: 7.5, rir: 2.5, label: 'RPE 7.5', description: '2–3 reps en recámara' },
  { rpe: 7.0, rir: 3, label: 'RPE 7', description: '3 reps en recámara (RIR 3)' },
  { rpe: 6.5, rir: 3.5, label: 'RPE 6.5', description: '3–4 reps en recámara' },
  { rpe: 6.0, rir: 4, label: 'RPE 6', description: '4 reps en recámara (RIR 4)' },
] as const;

export function normalizeRpe(value: number): number {
  const clamped = Math.min(10, Math.max(6, value));
  return Math.round(clamped * 2) / 2;
}

export function rpeToRir(rpe: number): number {
  return Math.max(0, Number((10 - normalizeRpe(rpe)).toFixed(1)));
}

/**
 * Redondea un peso al múltiplo más cercano (equivalente a MROUND en Raider 2025).
 * Ej.: 2.5 kg para barras/máquinas en kg, o 5 lb en libras.
 */
export function roundToStep(weight: number, step: number): number {
  if (step <= 0) return Number(weight.toFixed(2));
  const rounded = Math.round(weight / step) * step;
  return Number(Math.max(0, rounded).toFixed(2));
}

export function defaultRoundingStep(unit: WeightUnit): number {
  return unit === 'kg' ? 2.5 : 5;
}

/**
 * Calcula el peso de Back-off Sets (85% del Top Set redondeado a 2.5 kg o 5 lb).
 */
export function calculateBackoffWeight(
  topSetWeight: number,
  unit: WeightUnit,
  percent = 0.85,
  customStep?: number,
): number {
  const step = customStep ?? defaultRoundingStep(unit);
  return roundToStep(topSetWeight * percent, step);
}

/**
 * Fórmula de Epley para 1RM estimado (útil para PR Scoreboard y seguimiento de fuerza).
 */
export function estimate1RM(weight: number, reps: number): number {
  if (weight <= 0 || reps <= 0) return 0;
  if (reps === 1) return Number(weight.toFixed(2));
  return Number((weight * (1 + reps / 30)).toFixed(2));
}
