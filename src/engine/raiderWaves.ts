import type { RaiderWaveType } from '../domain/types.ts';

export interface RaiderWeekPrescription {
  week: number;
  topSetReps: number;
  targetRpe: number;
  backoffReps: number;
  note?: string;
}

const PRESS_WAVE: readonly RaiderWeekPrescription[] = [
  { week: 1, topSetReps: 12, targetRpe: 7, backoffReps: 12 },
  { week: 2, topSetReps: 12, targetRpe: 8, backoffReps: 12 },
  { week: 3, topSetReps: 12, targetRpe: 9, backoffReps: 12 },
  { week: 4, topSetReps: 10, targetRpe: 7, backoffReps: 10 },
  { week: 5, topSetReps: 10, targetRpe: 8, backoffReps: 10 },
  { week: 6, topSetReps: 10, targetRpe: 9, backoffReps: 10 },
  { week: 7, topSetReps: 8, targetRpe: 7, backoffReps: 10 },
  { week: 8, topSetReps: 8, targetRpe: 8, backoffReps: 10 },
  { week: 9, topSetReps: 8, targetRpe: 9, backoffReps: 10 },
  { week: 10, topSetReps: 5, targetRpe: 7, backoffReps: 7 },
  { week: 11, topSetReps: 5, targetRpe: 8, backoffReps: 5 },
  { week: 12, topSetReps: 5, targetRpe: 10, backoffReps: 5, note: 'Prueba de 5 RM' },
];

const DEADLIFT_WAVE: readonly RaiderWeekPrescription[] = [
  { week: 1, topSetReps: 9, targetRpe: 7, backoffReps: 9 },
  { week: 2, topSetReps: 9, targetRpe: 8, backoffReps: 9 },
  { week: 3, topSetReps: 9, targetRpe: 9, backoffReps: 9 },
  { week: 4, topSetReps: 7, targetRpe: 6, backoffReps: 7, note: 'Semana de descarga relativa tras RPE 9' },
  { week: 5, topSetReps: 7, targetRpe: 7, backoffReps: 7 },
  { week: 6, topSetReps: 7, targetRpe: 8, backoffReps: 7 },
  { week: 7, topSetReps: 7, targetRpe: 9, backoffReps: 7 },
  { week: 8, topSetReps: 5, targetRpe: 6, backoffReps: 5, note: 'Semana de descarga relativa tras RPE 9' },
  { week: 9, topSetReps: 5, targetRpe: 7, backoffReps: 5 },
  { week: 10, topSetReps: 5, targetRpe: 8, backoffReps: 5 },
  { week: 11, topSetReps: 5, targetRpe: 7, backoffReps: 5, note: 'Semana ligera antes del 5 RM' },
  { week: 12, topSetReps: 5, targetRpe: 10, backoffReps: 5, note: 'Prueba de 5 RM' },
];

const SQUAT_WAVE: readonly RaiderWeekPrescription[] = [
  { week: 1, topSetReps: 9, targetRpe: 7, backoffReps: 9 },
  { week: 2, topSetReps: 9, targetRpe: 8, backoffReps: 9 },
  { week: 3, topSetReps: 9, targetRpe: 7, backoffReps: 9, note: 'Escalonada con peso muerto' },
  { week: 4, topSetReps: 7, targetRpe: 9, backoffReps: 7 },
  { week: 5, topSetReps: 7, targetRpe: 7, backoffReps: 7 },
  { week: 6, topSetReps: 7, targetRpe: 8, backoffReps: 7 },
  { week: 7, topSetReps: 7, targetRpe: 7, backoffReps: 7, note: 'Escalonada con peso muerto' },
  { week: 8, topSetReps: 5, targetRpe: 9, backoffReps: 5 },
  { week: 9, topSetReps: 5, targetRpe: 7, backoffReps: 5 },
  { week: 10, topSetReps: 5, targetRpe: 8, backoffReps: 5 },
  { week: 11, topSetReps: 5, targetRpe: 7, backoffReps: 5, note: 'Semana ligera antes del 5 RM' },
  { week: 12, topSetReps: 5, targetRpe: 10, backoffReps: 5, note: 'Prueba de 5 RM' },
];

export function getRaiderWavePrescription(
  waveType: Exclude<RaiderWaveType, 'custom'>,
  week: number,
): RaiderWeekPrescription {
  const normalizedWeek = ((Math.max(1, Math.floor(week)) - 1) % 12) + 1;
  const table =
    waveType === 'press'
      ? PRESS_WAVE
      : waveType === 'deadlift'
        ? DEADLIFT_WAVE
        : SQUAT_WAVE;

  return table[normalizedWeek - 1]!;
}

export function getNextRaiderWeek(currentWeek: number): number {
  return currentWeek >= 12 ? 1 : Math.max(1, Math.floor(currentWeek)) + 1;
}
