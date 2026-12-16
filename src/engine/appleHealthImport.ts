import type {
  AppleWatchWorkout,
  DailyHealthEntry,
  SleepQuality,
  WorkoutSession,
} from '../domain/types.ts';

export interface ParsedWatchWorkoutDraft {
  externalId: string;
  activityType: string;
  startedAt: string;
  endedAt?: string;
  durationSeconds: number;
  activeCalories?: number;
  totalCalories?: number;
  avgHeartRate?: number;
  maxHeartRate?: number;
  minHeartRate?: number;
  distanceKm?: number;
  sourceName?: string;
  notes?: string;
}

export interface ParsedDailyHealthDraft {
  date: string;
  sleepDurationMinutes?: number;
  sleepInBedMinutes?: number;
  sleepDeepMinutes?: number;
  sleepRemMinutes?: number;
  sleepCoreMinutes?: number;
  sleepAwakeMinutes?: number;
  sleepQuality?: SleepQuality;
  restingHeartRate?: number;
  hrvMs?: number;
  steps?: number;
  activeCalories?: number;
  bodyweight?: number;
  sourceName?: string;
  notes?: string;
}

export interface ParsedAppleHealthImport {
  format: 'shortcuts_json' | 'health_auto_export_json' | 'csv' | 'apple_health_xml';
  workouts: ParsedWatchWorkoutDraft[];
  dailyHealth: ParsedDailyHealthDraft[];
  warnings: string[];
}

export interface SessionMatchCandidate {
  sessionId: string;
  confidence: 'exact' | 'same_day';
  diffMinutes: number;
}

export interface HealthHubOverview {
  latestHealth?: DailyHealthEntry;
  avgSleepMinutes7d: number | null;
  avgDeepMinutes7d: number | null;
  avgRemMinutes7d: number | null;
  avgRestingHr7d: number | null;
  avgHrvMs7d: number | null;
  avgSteps7d: number | null;
  totalWatchWorkouts: number;
  linkedWorkoutsCount: number;
  unlinkedWorkoutsCount: number;
  recentActiveCalories7d: number;
  sleepStatus: 'optimal' | 'good' | 'fair' | 'poor' | 'no_data';
  sleepHeadline: string;
}

const ACTIVITY_LABELS_ES: Record<string, string> = {
  traditionalstrengthtraining: 'Entrenamiento de fuerza',
  functionalstrengthtraining: 'Fuerza funcional',
  highintensityintervaltraining: 'HIIT / Intervalos',
  hiit: 'HIIT / Intervalos',
  coretraining: 'Core / Abdomen',
  walking: 'Caminata',
  running: 'Carrera',
  cycling: 'Ciclismo',
  indoorcycling: 'Bici estática',
  elliptical: 'Elíptica',
  stairclimbing: 'Escaladora',
  stairs: 'Escaladora',
  rowing: 'Remo',
  swimming: 'Natación',
  yoga: 'Yoga / Movilidad',
  pilates: 'Pilates',
  mixedcardio: 'Cardio mixto',
  crosstraining: 'Entrenamiento cruzado',
  cooldown: 'Enfriamiento',
  mindandbody: 'Movilidad / Recuperación',
  other: 'Entrenamiento Apple Watch',
};

export function normalizeActivityType(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^HKWorkoutActivityType/i, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'Traditional Strength Training';
}

export function formatWatchActivityLabel(activityType: string): string {
  const normalized = normalizeActivityType(activityType);
  const key = normalized.toLowerCase().replace(/[^a-z0-9]/g, '');
  return ACTIVITY_LABELS_ES[key] ?? normalized;
}

export function classifySleepQuality(sleepMinutes?: number): SleepQuality | undefined {
  if (sleepMinutes === undefined || !Number.isFinite(sleepMinutes) || sleepMinutes <= 0) {
    return undefined;
  }
  if (sleepMinutes >= 450) return 'optimal'; // >= 7.5 h
  if (sleepMinutes >= 405) return 'good'; // 6.75 - 7.5 h
  if (sleepMinutes >= 345) return 'fair'; // 5.75 - 6.75 h
  return 'poor'; // < 5.75 h
}

export function formatMinutesAsHoursMinutes(totalMinutes: number | null | undefined): string {
  if (totalMinutes === null || totalMinutes === undefined || !Number.isFinite(totalMinutes)) {
    return '—';
  }
  const rounded = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${String(m).padStart(2, '0')}m`;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toFiniteNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    // Separa comas de miles ("9,420" o "1,250.5") de comas decimales ("7,5")
    let normalized = trimmed.replace(/\s+/g, '');
    if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(normalized)) {
      normalized = normalized.replace(/,/g, '');
    } else if (/^\d+,\d{1,2}$/.test(normalized)) {
      normalized = normalized.replace(',', '.');
    } else {
      normalized = normalized.replace(/,/g, '');
    }
    const cleaned = normalized.replace(/[^\d.-]/g, '');
    if (!cleaned) return undefined;
    const n = Number(cleaned);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function toIsoDateTime(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;

  // Apple Health XML / Shortcuts formato "YYYY-MM-DD HH:mm:ss -0600"
  const appleMatch = trimmed.match(
    /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\s*([+-]\d{2}):?(\d{2}))?$/,
  );
  if (appleMatch) {
    const [, d, t, tzH, tzM] = appleMatch;
    const isoCandidate = tzH && tzM ? `${d}T${t}${tzH}:${tzM}` : `${d}T${t}`;
    const parsed = new Date(isoCandidate);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString();
  }
  return undefined;
}

export function extractLocalDateKey(isoOrDate: string): string {
  const direct = isoOrDate.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  if (direct) return direct[1]!;
  const parsed = new Date(isoOrDate);
  if (Number.isNaN(parsed.getTime())) return new Date().toISOString().slice(0, 10);
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildWorkoutExternalId(
  activityType: string,
  startedAt: string,
  durationSeconds: number,
): string {
  const actSlug = normalizeActivityType(activityType)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const minuteStamp = startedAt.slice(0, 16);
  const roundedMin = Math.max(1, Math.round(durationSeconds / 60));
  return `aw:${actSlug}:${minuteStamp}:${roundedMin}m`;
}

function parseDurationToSeconds(obj: Record<string, unknown>, startedAt?: string, endedAt?: string): number {
  const sec =
    toFiniteNumber(obj.durationSeconds) ??
    toFiniteNumber(obj.duration_seconds) ??
    toFiniteNumber(obj.durationSec);
  if (sec !== undefined && sec > 0) return Math.round(sec);

  const mins =
    toFiniteNumber(obj.durationMinutes) ??
    toFiniteNumber(obj.duration_minutes) ??
    toFiniteNumber(obj.durationMin) ??
    toFiniteNumber(obj.minutes);
  if (mins !== undefined && mins > 0) return Math.round(mins * 60);

  // Health Auto Export usa `duration` en segundos (si > 180) o minutos si es texto "45 min"
  if (typeof obj.duration === 'string') {
    const hms = obj.duration.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (hms) {
      const a = Number(hms[1]);
      const b = Number(hms[2]);
      const c = hms[3] ? Number(hms[3]) : undefined;
      return c !== undefined ? a * 3600 + b * 60 + c : a * 60 + b;
    }
    const rawNum = toFiniteNumber(obj.duration);
    if (rawNum !== undefined && rawNum > 0) {
      return /min/i.test(obj.duration) ? Math.round(rawNum * 60) : Math.round(rawNum);
    }
  } else {
    const dur = toFiniteNumber(obj.duration);
    if (dur !== undefined && dur > 0) {
      // Si viene con unidad explícita
      const unit = typeof obj.durationUnit === 'string' ? obj.durationUnit.toLowerCase() : '';
      if (unit.includes('min')) return Math.round(dur * 60);
      if (unit.includes('sec') || unit === 's') return Math.round(dur);
      // Heurística segura: > 240 suele venir en segundos (ej. 3600 = 60 min), <= 240 en minutos si no hay unidad
      return dur > 240 ? Math.round(dur) : Math.round(dur * 60);
    }
  }

  if (startedAt && endedAt) {
    const diff = Math.round((new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 1000);
    if (diff > 0) return diff;
  }

  return 0;
}

function readNestedQty(value: unknown): number | undefined {
  if (isObject(value)) {
    return toFiniteNumber(value.qty ?? value.value ?? value.avg ?? value.Avg ?? value.max ?? value.Max);
  }
  return toFiniteNumber(value);
}

function normalizeWorkoutObject(
  raw: Record<string, unknown>,
  defaultSource: string,
): ParsedWatchWorkoutDraft | null {
  const startedAt =
    toIsoDateTime(raw.startedAt ?? raw.start ?? raw.startDate ?? raw.date) ??
    new Date().toISOString();
  const endedAt = toIsoDateTime(raw.endedAt ?? raw.end ?? raw.endDate);
  const durationSeconds = parseDurationToSeconds(raw, startedAt, endedAt);

  const activityRaw =
    (typeof raw.activityType === 'string' && raw.activityType) ||
    (typeof raw.workoutActivityType === 'string' && raw.workoutActivityType) ||
    (typeof raw.name === 'string' && raw.name) ||
    (typeof raw.type === 'string' && raw.type) ||
    'Traditional Strength Training';
  const activityType = normalizeActivityType(activityRaw);

  if (durationSeconds <= 0 && !raw.activeCalories && !raw.activeEnergyBurned && !raw.calories) {
    return null;
  }

  const activeCalories =
    readNestedQty(raw.activeCalories) ??
    readNestedQty(raw.activeEnergyBurned) ??
    readNestedQty(raw.activeEnergy) ??
    readNestedQty(raw.calories);

  const totalCalories =
    readNestedQty(raw.totalCalories) ?? readNestedQty(raw.totalEnergyBurned);

  let avgHeartRate =
    readNestedQty(raw.avgHeartRate) ??
    readNestedQty(raw.avgHr) ??
    readNestedQty(raw.heartRateAvg) ??
    readNestedQty(raw.averageHeartRate);

  let maxHeartRate =
    readNestedQty(raw.maxHeartRate) ??
    readNestedQty(raw.maxHr) ??
    readNestedQty(raw.heartRateMax);

  let minHeartRate =
    readNestedQty(raw.minHeartRate) ??
    readNestedQty(raw.minHr) ??
    readNestedQty(raw.heartRateMin);

  // Health Auto Export a veces entrega heartRateData: [{ Avg, Max, Min, qty }]
  if (Array.isArray(raw.heartRateData) && raw.heartRateData.length > 0) {
    const hrs: number[] = [];
    let maxVal = maxHeartRate ?? 0;
    let minVal = minHeartRate ?? Infinity;
    for (const point of raw.heartRateData) {
      if (!isObject(point)) continue;
      const avgP = toFiniteNumber(point.Avg ?? point.avg ?? point.qty ?? point.value);
      const maxP = toFiniteNumber(point.Max ?? point.max ?? avgP);
      const minP = toFiniteNumber(point.Min ?? point.min ?? avgP);
      if (avgP !== undefined) hrs.push(avgP);
      if (maxP !== undefined && maxP > maxVal) maxVal = maxP;
      if (minP !== undefined && minP < minVal) minVal = minP;
    }
    if (avgHeartRate === undefined && hrs.length > 0) {
      avgHeartRate = Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length);
    }
    if (maxHeartRate === undefined && maxVal > 0) maxHeartRate = Math.round(maxVal);
    if (minHeartRate === undefined && Number.isFinite(minVal)) minHeartRate = Math.round(minVal);
  }

  const distanceKm = readNestedQty(raw.distanceKm ?? raw.distance);
  const safeDuration = durationSeconds > 0 ? durationSeconds : 1800;

  const externalId =
    (typeof raw.externalId === 'string' && raw.externalId.trim()) ||
    (typeof raw.id === 'string' && raw.id.trim()) ||
    buildWorkoutExternalId(activityType, startedAt, safeDuration);

  return {
    externalId,
    activityType,
    startedAt,
    endedAt,
    durationSeconds: safeDuration,
    activeCalories: activeCalories !== undefined ? Math.round(activeCalories) : undefined,
    totalCalories: totalCalories !== undefined ? Math.round(totalCalories) : undefined,
    avgHeartRate: avgHeartRate !== undefined ? Math.round(avgHeartRate) : undefined,
    maxHeartRate: maxHeartRate !== undefined ? Math.round(maxHeartRate) : undefined,
    minHeartRate: minHeartRate !== undefined ? Math.round(minHeartRate) : undefined,
    distanceKm: distanceKm !== undefined ? Number(distanceKm.toFixed(2)) : undefined,
    sourceName:
      (typeof raw.sourceName === 'string' && raw.sourceName.trim()) ||
      (typeof raw.source === 'string' && raw.source.trim()) ||
      defaultSource,
    notes: typeof raw.notes === 'string' ? raw.notes.trim() || undefined : undefined,
  };
}

function mergeDailyHealthDraft(
  map: Map<string, ParsedDailyHealthDraft>,
  incoming: ParsedDailyHealthDraft,
): void {
  const existing = map.get(incoming.date);
  if (!existing) {
    map.set(incoming.date, {
      ...incoming,
      sleepQuality: incoming.sleepQuality ?? classifySleepQuality(incoming.sleepDurationMinutes),
    });
    return;
  }

  const merged: ParsedDailyHealthDraft = {
    date: existing.date,
    sleepDurationMinutes: incoming.sleepDurationMinutes ?? existing.sleepDurationMinutes,
    sleepInBedMinutes: incoming.sleepInBedMinutes ?? existing.sleepInBedMinutes,
    sleepDeepMinutes: incoming.sleepDeepMinutes ?? existing.sleepDeepMinutes,
    sleepRemMinutes: incoming.sleepRemMinutes ?? existing.sleepRemMinutes,
    sleepCoreMinutes: incoming.sleepCoreMinutes ?? existing.sleepCoreMinutes,
    sleepAwakeMinutes: incoming.sleepAwakeMinutes ?? existing.sleepAwakeMinutes,
    restingHeartRate: incoming.restingHeartRate ?? existing.restingHeartRate,
    hrvMs: incoming.hrvMs ?? existing.hrvMs,
    steps: incoming.steps ?? existing.steps,
    activeCalories: incoming.activeCalories ?? existing.activeCalories,
    bodyweight: incoming.bodyweight ?? existing.bodyweight,
    sourceName: incoming.sourceName ?? existing.sourceName,
    notes: incoming.notes ?? existing.notes,
  };
  merged.sleepQuality = incoming.sleepQuality ?? existing.sleepQuality ?? classifySleepQuality(merged.sleepDurationMinutes);
  map.set(incoming.date, merged);
}

function normalizeSleepOrHealthObject(
  raw: Record<string, unknown>,
  defaultSource: string,
): ParsedDailyHealthDraft | null {
  const rawDate = raw.date ?? raw.sleepDate ?? raw.day ?? raw.startedAt ?? raw.startDate;
  const date =
    typeof rawDate === 'string' && rawDate.trim()
      ? extractLocalDateKey(rawDate)
      : extractLocalDateKey(new Date().toISOString());

  let sleepDurationMinutes =
    toFiniteNumber(raw.sleepDurationMinutes) ??
    toFiniteNumber(raw.sleepMinutes) ??
    toFiniteNumber(raw.asleepMinutes);

  if (sleepDurationMinutes === undefined) {
    const hrs =
      toFiniteNumber(raw.sleepHours) ??
      toFiniteNumber(raw.hours) ??
      toFiniteNumber(raw.asleep) ??
      toFiniteNumber(raw.totalSleep);
    if (hrs !== undefined && hrs > 0) {
      // Si el número <= 24 viene en horas; si > 24 viene en minutos
      sleepDurationMinutes = hrs <= 24 ? Math.round(hrs * 60) : Math.round(hrs);
    }
  } else {
    sleepDurationMinutes = Math.round(sleepDurationMinutes);
  }

  const normalizeSubStage = (val: unknown): number | undefined => {
    const n = toFiniteNumber(val);
    if (n === undefined || n < 0) return undefined;
    // Health Auto Export usa horas decimales (ej. 1.25h) cuando son valores pequeños con decimal, o minutos enteros
    return n > 0 && n <= 12 && !Number.isInteger(n) ? Math.round(n * 60) : Math.round(n);
  };

  const sleepDeepMinutes = normalizeSubStage(raw.sleepDeepMinutes ?? raw.deepMinutes ?? raw.deep);
  const sleepRemMinutes = normalizeSubStage(raw.sleepRemMinutes ?? raw.remMinutes ?? raw.rem);
  const sleepCoreMinutes = normalizeSubStage(raw.sleepCoreMinutes ?? raw.coreMinutes ?? raw.core);
  const sleepAwakeMinutes = normalizeSubStage(raw.sleepAwakeMinutes ?? raw.awakeMinutes ?? raw.awake);
  const sleepInBedMinutes = normalizeSubStage(raw.sleepInBedMinutes ?? raw.inBedMinutes ?? raw.inBed);

  // Si llegaron etapas pero no el total, sumarlas
  if (
    sleepDurationMinutes === undefined &&
    (sleepDeepMinutes !== undefined || sleepRemMinutes !== undefined || sleepCoreMinutes !== undefined)
  ) {
    sleepDurationMinutes = (sleepDeepMinutes ?? 0) + (sleepRemMinutes ?? 0) + (sleepCoreMinutes ?? 0);
  }

  const restingHeartRate = toFiniteNumber(
    raw.restingHeartRate ?? raw.restingHr ?? raw.rhr ?? raw.fcReposo,
  );
  const hrvMs = toFiniteNumber(raw.hrvMs ?? raw.hrv ?? raw.heartRateVariability);
  const steps = toFiniteNumber(raw.steps ?? raw.stepCount ?? raw.pasos);
  const activeCalories = toFiniteNumber(raw.activeCalories ?? raw.dailyActiveCalories ?? raw.kcal);
  const bodyweight = toFiniteNumber(raw.bodyweight ?? raw.weight ?? raw.peso);

  const hasAnyMetric =
    sleepDurationMinutes !== undefined ||
    restingHeartRate !== undefined ||
    hrvMs !== undefined ||
    steps !== undefined ||
    activeCalories !== undefined ||
    bodyweight !== undefined;

  if (!hasAnyMetric) return null;

  return {
    date,
    sleepDurationMinutes,
    sleepInBedMinutes,
    sleepDeepMinutes,
    sleepRemMinutes,
    sleepCoreMinutes,
    sleepAwakeMinutes,
    sleepQuality: classifySleepQuality(sleepDurationMinutes),
    restingHeartRate: restingHeartRate !== undefined ? Math.round(restingHeartRate) : undefined,
    hrvMs: hrvMs !== undefined ? Math.round(hrvMs) : undefined,
    steps: steps !== undefined ? Math.round(steps) : undefined,
    activeCalories: activeCalories !== undefined ? Math.round(activeCalories) : undefined,
    bodyweight: bodyweight !== undefined ? Number(bodyweight.toFixed(1)) : undefined,
    sourceName:
      (typeof raw.sourceName === 'string' && raw.sourceName.trim()) ||
      (typeof raw.source === 'string' && raw.source.trim()) ||
      defaultSource,
    notes: typeof raw.notes === 'string' ? raw.notes.trim() || undefined : undefined,
  };
}

function parseHealthAutoExportMetrics(
  metrics: unknown[],
  dailyMap: Map<string, ParsedDailyHealthDraft>,
): void {
  for (const metric of metrics) {
    if (!isObject(metric) || typeof metric.name !== 'string' || !Array.isArray(metric.data)) {
      continue;
    }
    const metricName = metric.name.toLowerCase();
    for (const point of metric.data) {
      if (!isObject(point) || typeof point.date !== 'string') continue;
      const date = extractLocalDateKey(point.date);

      if (metricName.includes('sleep')) {
        const draft = normalizeSleepOrHealthObject(
          {
            date,
            sleepHours: point.asleep ?? point.totalSleep ?? point.qty,
            deep: point.deep,
            rem: point.rem,
            core: point.core,
            awake: point.awake,
            inBed: point.inBed,
          },
          'Health Auto Export',
        );
        if (draft) mergeDailyHealthDraft(dailyMap, draft);
      } else if (metricName.includes('resting_heart_rate') || metricName.includes('resting heart')) {
        const val = toFiniteNumber(point.qty ?? point.Avg ?? point.value);
        if (val !== undefined) {
          mergeDailyHealthDraft(dailyMap, {
            date,
            restingHeartRate: Math.round(val),
            sourceName: 'Health Auto Export',
          });
        }
      } else if (metricName.includes('heart_rate_variability') || metricName.includes('hrv')) {
        const val = toFiniteNumber(point.qty ?? point.Avg ?? point.value);
        if (val !== undefined) {
          mergeDailyHealthDraft(dailyMap, {
            date,
            hrvMs: Math.round(val),
            sourceName: 'Health Auto Export',
          });
        }
      } else if (metricName.includes('step_count') || metricName === 'steps') {
        const val = toFiniteNumber(point.qty ?? point.value);
        if (val !== undefined) {
          mergeDailyHealthDraft(dailyMap, {
            date,
            steps: Math.round(val),
            sourceName: 'Health Auto Export',
          });
        }
      } else if (metricName.includes('active_energy')) {
        const val = toFiniteNumber(point.qty ?? point.value);
        if (val !== undefined) {
          mergeDailyHealthDraft(dailyMap, {
            date,
            activeCalories: Math.round(val),
            sourceName: 'Health Auto Export',
          });
        }
      } else if (metricName.includes('weight_body_mass') || metricName === 'weight') {
        const val = toFiniteNumber(point.qty ?? point.value);
        if (val !== undefined) {
          mergeDailyHealthDraft(dailyMap, {
            date,
            bodyweight: Number(val.toFixed(1)),
            sourceName: 'Health Auto Export',
          });
        }
      }
    }
  }
}

function parseJsonPayload(parsed: unknown): ParsedAppleHealthImport {
  const workouts: ParsedWatchWorkoutDraft[] = [];
  const dailyMap = new Map<string, ParsedDailyHealthDraft>();
  const warnings: string[] = [];

  // Formato Health Auto Export: { data: { workouts?: [...], metrics?: [...] } }
  if (isObject(parsed) && isObject(parsed.data)) {
    const dataObj = parsed.data;
    if (Array.isArray(dataObj.workouts)) {
      for (const item of dataObj.workouts) {
        if (!isObject(item)) continue;
        const w = normalizeWorkoutObject(item, 'Health Auto Export');
        if (w) workouts.push(w);
      }
    }
    if (Array.isArray(dataObj.metrics)) {
      parseHealthAutoExportMetrics(dataObj.metrics, dailyMap);
    }
    return {
      format: 'health_auto_export_json',
      workouts,
      dailyHealth: Array.from(dailyMap.values()).sort((a, b) => b.date.localeCompare(a.date)),
      warnings,
    };
  }

  // Arreglo directo de workouts o entradas diarias
  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      if (!isObject(item)) continue;
      if (item.activityType || item.workoutActivityType || item.durationMinutes || item.durationSeconds) {
        const w = normalizeWorkoutObject(item, 'Apple Shortcuts');
        if (w) workouts.push(w);
      } else {
        const d = normalizeSleepOrHealthObject(item, 'Apple Shortcuts');
        if (d) mergeDailyHealthDraft(dailyMap, d);
      }
    }
    return {
      format: 'shortcuts_json',
      workouts,
      dailyHealth: Array.from(dailyMap.values()).sort((a, b) => b.date.localeCompare(a.date)),
      warnings,
    };
  }

  if (!isObject(parsed)) {
    throw new Error('El JSON de Apple Watch debe ser un objeto o una lista.');
  }

  const defaultSource =
    (typeof parsed.source === 'string' && parsed.source.trim()) ||
    (typeof parsed.sourceName === 'string' && parsed.sourceName.trim()) ||
    'Apple Shortcuts';

  // Workouts array o single workout
  if (Array.isArray(parsed.workouts)) {
    for (const item of parsed.workouts) {
      if (!isObject(item)) continue;
      const w = normalizeWorkoutObject(item, defaultSource);
      if (w) workouts.push(w);
    }
  } else if (isObject(parsed.workout)) {
    const w = normalizeWorkoutObject(parsed.workout, defaultSource);
    if (w) workouts.push(w);
  } else if (
    parsed.activityType ||
    parsed.workoutActivityType ||
    parsed.durationMinutes ||
    parsed.durationSeconds
  ) {
    const w = normalizeWorkoutObject(parsed, defaultSource);
    if (w) workouts.push(w);
  }

  // Sleep / dailyHealth array o single object
  if (Array.isArray(parsed.dailyHealth)) {
    for (const item of parsed.dailyHealth) {
      if (!isObject(item)) continue;
      const d = normalizeSleepOrHealthObject(item, defaultSource);
      if (d) mergeDailyHealthDraft(dailyMap, d);
    }
  }
  if (Array.isArray(parsed.sleep)) {
    for (const item of parsed.sleep) {
      if (!isObject(item)) continue;
      const d = normalizeSleepOrHealthObject(item, defaultSource);
      if (d) mergeDailyHealthDraft(dailyMap, d);
    }
  } else if (isObject(parsed.sleep)) {
    const d = normalizeSleepOrHealthObject(parsed.sleep, defaultSource);
    if (d) mergeDailyHealthDraft(dailyMap, d);
  }

  // Campos de salud en la raíz del JSON compacto del Atajo
  const rootHealth = normalizeSleepOrHealthObject(parsed, defaultSource);
  if (rootHealth) mergeDailyHealthDraft(dailyMap, rootHealth);

  return {
    format: 'shortcuts_json',
    workouts,
    dailyHealth: Array.from(dailyMap.values()).sort((a, b) => b.date.localeCompare(a.date)),
    warnings,
  };
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseCsvPayload(text: string): ParsedAppleHealthImport {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) {
    throw new Error('El archivo CSV debe incluir encabezados y al menos una fila.');
  }

  const headers = splitCsvLine(lines[0]!).map((h) => h.toLowerCase());
  const workouts: ParsedWatchWorkoutDraft[] = [];
  const dailyMap = new Map<string, ParsedDailyHealthDraft>();
  const warnings: string[] = [];

  const isWorkoutCsv = headers.some(
    (h) => h.includes('workout') || h.includes('activity') || h.includes('tipo') || h.includes('duration'),
  );

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]!);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = cols[idx] ?? '';
    });

    const findCol = (...patterns: string[]): string | undefined => {
      for (const pat of patterns) {
        const key = headers.find((h) => h.includes(pat));
        if (key && row[key]) return row[key];
      }
      return undefined;
    };

    if (isWorkoutCsv) {
      const w = normalizeWorkoutObject(
        {
          activityType: findCol('activity', 'workout', 'type', 'tipo', 'name'),
          startedAt: findCol('start', 'fecha', 'date'),
          endedAt: findCol('end'),
          duration: findCol('duration', 'duracion', 'duración', 'minutes', 'minutos'),
          activeCalories: findCol('active energy', 'active calories', 'calories', 'kcal', 'calorias'),
          avgHeartRate: findCol('avg heart', 'average heart', 'avg hr', 'fc prom', 'heart rate avg'),
          maxHeartRate: findCol('max heart', 'max hr', 'fc max', 'heart rate max'),
          distanceKm: findCol('distance', 'distancia'),
        },
        'CSV Apple Watch',
      );
      if (w) workouts.push(w);
    } else {
      const d = normalizeSleepOrHealthObject(
        {
          date: findCol('date', 'fecha', 'day'),
          sleepHours: findCol('sleep', 'asleep', 'sueno', 'sueño'),
          deep: findCol('deep', 'profundo'),
          rem: findCol('rem'),
          core: findCol('core'),
          restingHeartRate: findCol('resting', 'rhr', 'fc reposo'),
          hrvMs: findCol('hrv', 'variability'),
          steps: findCol('step', 'pasos'),
          activeCalories: findCol('active energy', 'kcal', 'calories'),
          bodyweight: findCol('weight', 'peso'),
        },
        'CSV Apple Salud',
      );
      if (d) mergeDailyHealthDraft(dailyMap, d);
    }
  }

  return {
    format: 'csv',
    workouts,
    dailyHealth: Array.from(dailyMap.values()).sort((a, b) => b.date.localeCompare(a.date)),
    warnings,
  };
}

function readXmlAttr(tag: string, attr: string): string | undefined {
  const m = tag.match(new RegExp(`${attr}="([^"]*)"`));
  return m ? m[1] : undefined;
}

function parseAppleHealthXml(xmlText: string, maxDaysBack = 90): ParsedAppleHealthImport {
  const workouts: ParsedWatchWorkoutDraft[] = [];
  const dailyMap = new Map<string, ParsedDailyHealthDraft>();
  const warnings: string[] = [];
  const cutoffMs = Date.now() - maxDaysBack * 24 * 60 * 60 * 1000;

  // 1. Parse <Workout ...> ... </Workout> (o self-closing <Workout .../>)
  const workoutRegex = /<Workout\b([^>]*?)(?:\/>|>([\s\S]*?)<\/Workout>)/g;
  let match: RegExpExecArray | null;
  while ((match = workoutRegex.exec(xmlText)) !== null) {
    const attrs = match[1] ?? '';
    const inner = match[2] ?? '';
    const startRaw = readXmlAttr(attrs, 'startDate');
    const startedAt = toIsoDateTime(startRaw);
    if (!startedAt) continue;
    if (new Date(startedAt).getTime() < cutoffMs) continue;

    const endRaw = readXmlAttr(attrs, 'endDate');
    const endedAt = toIsoDateTime(endRaw);
    const activityType = normalizeActivityType(readXmlAttr(attrs, 'workoutActivityType') ?? 'Other');
    const durationVal = toFiniteNumber(readXmlAttr(attrs, 'duration'));
    const durationUnit = (readXmlAttr(attrs, 'durationUnit') ?? 'min').toLowerCase();
    const durationSeconds =
      durationVal !== undefined
        ? durationUnit.startsWith('s')
          ? Math.round(durationVal)
          : Math.round(durationVal * 60)
        : 0;

    let activeCalories = toFiniteNumber(readXmlAttr(attrs, 'totalEnergyBurned'));
    let avgHeartRate: number | undefined;
    let maxHeartRate: number | undefined;
    let minHeartRate: number | undefined;

    if (inner) {
      const statRegex = /<WorkoutStatistics\b([^>]*?)\/>/g;
      let statMatch: RegExpExecArray | null;
      while ((statMatch = statRegex.exec(inner)) !== null) {
        const sAttrs = statMatch[1] ?? '';
        const statType = readXmlAttr(sAttrs, 'type') ?? '';
        if (statType.includes('ActiveEnergyBurned')) {
          activeCalories = toFiniteNumber(readXmlAttr(sAttrs, 'sum')) ?? activeCalories;
        } else if (statType.includes('HeartRate')) {
          avgHeartRate = toFiniteNumber(readXmlAttr(sAttrs, 'average')) ?? avgHeartRate;
          maxHeartRate = toFiniteNumber(readXmlAttr(sAttrs, 'maximum')) ?? maxHeartRate;
          minHeartRate = toFiniteNumber(readXmlAttr(sAttrs, 'minimum')) ?? minHeartRate;
        }
      }
    }

    const draft = normalizeWorkoutObject(
      {
        activityType,
        startedAt,
        endedAt,
        durationSeconds,
        activeCalories,
        avgHeartRate,
        maxHeartRate,
        minHeartRate,
        sourceName: readXmlAttr(attrs, 'sourceName') ?? 'Apple Health XML',
      },
      'Apple Health XML',
    );
    if (draft) workouts.push(draft);
  }

  // 2. Parse <Record ...> para Sueño, FC reposo, HRV y Pasos
  const sleepAccum = new Map<
    string,
    { total: number; deep: number; rem: number; core: number; awake: number }
  >();
  const rhrAccum = new Map<string, number[]>();
  const hrvAccum = new Map<string, number[]>();
  const stepsAccum = new Map<string, number>();

  const recordRegex = /<Record\b([^>]*?)\/?>/g;
  while ((match = recordRegex.exec(xmlText)) !== null) {
    const attrs = match[1] ?? '';
    const type = readXmlAttr(attrs, 'type') ?? '';
    if (
      !type.includes('SleepAnalysis') &&
      !type.includes('RestingHeartRate') &&
      !type.includes('HeartRateVariabilitySDNN') &&
      !type.includes('StepCount')
    ) {
      continue;
    }

    const startRaw = readXmlAttr(attrs, 'startDate');
    const endRaw = readXmlAttr(attrs, 'endDate');
    const startedAt = toIsoDateTime(startRaw);
    if (!startedAt || new Date(startedAt).getTime() < cutoffMs) continue;

    // Para sueño usamos la fecha de despertar (endDate) como fecha del día
    const dateKey = extractLocalDateKey(endRaw ?? startRaw ?? startedAt);

    if (type.includes('SleepAnalysis')) {
      const endedAt = toIsoDateTime(endRaw);
      if (!endedAt) continue;
      const mins = Math.max(
        0,
        Math.round((new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 60000),
      );
      if (mins <= 0) continue;
      const val = readXmlAttr(attrs, 'value') ?? '';
      const entry = sleepAccum.get(dateKey) ?? { total: 0, deep: 0, rem: 0, core: 0, awake: 0 };
      if (val.includes('AsleepDeep')) {
        entry.deep += mins;
        entry.total += mins;
      } else if (val.includes('AsleepREM')) {
        entry.rem += mins;
        entry.total += mins;
      } else if (val.includes('AsleepCore') || val.includes('AsleepUnspecified') || val.endsWith('Asleep')) {
        entry.core += mins;
        entry.total += mins;
      } else if (val.includes('Awake')) {
        entry.awake += mins;
      }
      sleepAccum.set(dateKey, entry);
    } else if (type.includes('RestingHeartRate')) {
      const val = toFiniteNumber(readXmlAttr(attrs, 'value'));
      if (val !== undefined) {
        const list = rhrAccum.get(dateKey) ?? [];
        list.push(val);
        rhrAccum.set(dateKey, list);
      }
    } else if (type.includes('HeartRateVariabilitySDNN')) {
      const val = toFiniteNumber(readXmlAttr(attrs, 'value'));
      if (val !== undefined) {
        const list = hrvAccum.get(dateKey) ?? [];
        list.push(val);
        hrvAccum.set(dateKey, list);
      }
    } else if (type.includes('StepCount')) {
      const val = toFiniteNumber(readXmlAttr(attrs, 'value'));
      if (val !== undefined) {
        stepsAccum.set(dateKey, (stepsAccum.get(dateKey) ?? 0) + val);
      }
    }
  }

  for (const [date, sleep] of sleepAccum.entries()) {
    if (sleep.total > 0) {
      mergeDailyHealthDraft(dailyMap, {
        date,
        sleepDurationMinutes: sleep.total,
        sleepDeepMinutes: sleep.deep > 0 ? sleep.deep : undefined,
        sleepRemMinutes: sleep.rem > 0 ? sleep.rem : undefined,
        sleepCoreMinutes: sleep.core > 0 ? sleep.core : undefined,
        sleepAwakeMinutes: sleep.awake > 0 ? sleep.awake : undefined,
        sourceName: 'Apple Health XML',
      });
    }
  }
  for (const [date, values] of rhrAccum.entries()) {
    const avg = Math.round(values.reduce((a, b) => a + b, 0) / values.length);
    mergeDailyHealthDraft(dailyMap, { date, restingHeartRate: avg, sourceName: 'Apple Health XML' });
  }
  for (const [date, values] of hrvAccum.entries()) {
    const avg = Math.round(values.reduce((a, b) => a + b, 0) / values.length);
    mergeDailyHealthDraft(dailyMap, { date, hrvMs: avg, sourceName: 'Apple Health XML' });
  }
  for (const [date, totalSteps] of stepsAccum.entries()) {
    mergeDailyHealthDraft(dailyMap, {
      date,
      steps: Math.round(totalSteps),
      sourceName: 'Apple Health XML',
    });
  }

  if (workouts.length === 0 && dailyMap.size === 0) {
    warnings.push(
      `No se encontraron entrenamientos ni métricas de sueño/salud en los últimos ${maxDaysBack} días del XML.`,
    );
  }

  return {
    format: 'apple_health_xml',
    workouts,
    dailyHealth: Array.from(dailyMap.values()).sort((a, b) => b.date.localeCompare(a.date)),
    warnings,
  };
}

/**
 * Detecta automáticamente y parsea cualquier exportación de Apple Watch / Apple Salud:
 * - JSON de Apple Shortcuts (compacto o lista)
 * - JSON de Health Auto Export
 * - CSV de entrenamientos o sueño/salud
 * - XML oficial de Apple Health (`export.xml`)
 */
export function parseAppleHealthText(rawText: string): ParsedAppleHealthImport {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('No hay datos para importar. Pega el JSON del Atajo o sube un archivo.');
  }

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error('El texto JSON no es válido. Revisa que no falten llaves o comillas.');
    }
    return parseJsonPayload(parsed);
  }

  if (trimmed.startsWith('<') && (trimmed.includes('<HealthData') || trimmed.includes('<Workout') || trimmed.includes('<Record'))) {
    return parseAppleHealthXml(trimmed);
  }

  return parseCsvPayload(trimmed);
}

/**
 * Decodifica el parámetro `?import=` (JSON URL-encoded o Base64URL) enviado desde Apple Shortcuts.
 */
export function parseHealthUrlPayload(encodedParam: string): ParsedAppleHealthImport {
  const trimmed = encodedParam.trim();
  if (!trimmed) {
    throw new Error('Parámetro de importación vacío.');
  }

  // Intento 1: JSON directo (URLSearchParams ya hace decodeURIComponent)
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return parseAppleHealthText(trimmed);
  }

  // Intento 2: Base64 / Base64URL
  try {
    const normalizedB64 = trimmed.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalizedB64 + '='.repeat((4 - (normalizedB64.length % 4)) % 4);
    const decoded = decodeURIComponent(
      Array.from(globalThis.atob(padded), (c) =>
        '%' + c.charCodeAt(0).toString(16).padStart(2, '0'),
      ).join(''),
    );
    return parseAppleHealthText(decoded);
  } catch {
    throw new Error('No se pudo leer el paquete enviado desde el Atajo de iPhone.');
  }
}

/**
 * Encuentra la mejor sesión de START RPE (del mismo perfil) para relacionar automáticamente
 * un workout importado del Apple Watch según cercanía de fecha/hora.
 */
export function findBestSessionMatch(
  watchWorkout: Pick<AppleWatchWorkout, 'startedAt' | 'endedAt'>,
  sessions: WorkoutSession[],
  alreadyLinkedSessionIds: Set<string>,
): SessionMatchCandidate | null {
  const watchStartMs = new Date(watchWorkout.startedAt).getTime();
  if (Number.isNaN(watchStartMs)) return null;
  const watchDateKey = extractLocalDateKey(watchWorkout.startedAt);

  let best: SessionMatchCandidate | null = null;

  for (const session of sessions) {
    if (alreadyLinkedSessionIds.has(session.id)) continue;

    const sessionStartMs = new Date(session.startedAt).getTime();
    if (Number.isNaN(sessionStartMs)) continue;

    const diffMinutes = Math.round(Math.abs(watchStartMs - sessionStartMs) / 60000);
    const sameDay = extractLocalDateKey(session.startedAt) === watchDateKey;

    if (diffMinutes > 240 && !sameDay) continue;

    const confidence: 'exact' | 'same_day' = diffMinutes <= 45 ? 'exact' : 'same_day';
    if (
      !best ||
      (confidence === 'exact' && best.confidence !== 'exact') ||
      (confidence === best.confidence && diffMinutes < best.diffMinutes)
    ) {
      best = {
        sessionId: session.id,
        confidence,
        diffMinutes,
      };
    }
  }

  return best;
}

/**
 * Resumen de métricas de salud y sueño para el panel principal de HealthHub.
 */
export function computeHealthOverview(
  dailyHealth: DailyHealthEntry[],
  watchWorkouts: AppleWatchWorkout[],
  nowIso = new Date().toISOString(),
): HealthHubOverview {
  const sortedHealth = [...dailyHealth].sort((a, b) => b.date.localeCompare(a.date));
  const latestHealth = sortedHealth[0];

  const nowMs = new Date(nowIso).getTime();
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

  const last7dHealth = sortedHealth.filter((entry) => {
    const ms = new Date(`${entry.date}T12:00:00`).getTime();
    return Number.isFinite(ms) && nowMs - ms <= sevenDaysMs + 24 * 60 * 60 * 1000;
  });

  const avgOf = (vals: (number | undefined)[]): number | null => {
    const valid = vals.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    if (valid.length === 0) return null;
    return Math.round(valid.reduce((a, b) => a + b, 0) / valid.length);
  };

  const avgSleepMinutes7d = avgOf(last7dHealth.map((h) => h.sleepDurationMinutes));
  const avgDeepMinutes7d = avgOf(last7dHealth.map((h) => h.sleepDeepMinutes));
  const avgRemMinutes7d = avgOf(last7dHealth.map((h) => h.sleepRemMinutes));
  const avgRestingHr7d = avgOf(last7dHealth.map((h) => h.restingHeartRate));
  const avgHrvMs7d = avgOf(last7dHealth.map((h) => h.hrvMs));
  const avgSteps7d = avgOf(last7dHealth.map((h) => h.steps));

  const linkedWorkoutsCount = watchWorkouts.filter((w) => Boolean(w.linkedSessionId)).length;
  const recentActiveCalories7d = watchWorkouts
    .filter((w) => nowMs - new Date(w.startedAt).getTime() <= sevenDaysMs)
    .reduce((sum, w) => sum + (w.activeCalories ?? 0), 0);

  const refSleep = latestHealth?.sleepDurationMinutes ?? avgSleepMinutes7d ?? undefined;
  const sleepStatus = classifySleepQuality(refSleep) ?? 'no_data';

  const sleepHeadline =
    sleepStatus === 'optimal'
      ? 'Descanso óptimo · listo para progresar carga'
      : sleepStatus === 'good'
        ? 'Buen descanso · mantén el RPE objetivo'
        : sleepStatus === 'fair'
          ? 'Sueño moderado · vigila la fatiga y RPE'
          : sleepStatus === 'poor'
            ? 'Sueño corto · considera bajar RPE o Deload -10%'
            : 'Sincroniza tu Apple Watch o registra tu sueño para empezar';

  return {
    latestHealth,
    avgSleepMinutes7d,
    avgDeepMinutes7d,
    avgRemMinutes7d,
    avgRestingHr7d,
    avgHrvMs7d,
    avgSteps7d,
    totalWatchWorkouts: watchWorkouts.length,
    linkedWorkoutsCount,
    unlinkedWorkoutsCount: watchWorkouts.length - linkedWorkoutsCount,
    recentActiveCalories7d,
    sleepStatus,
    sleepHeadline,
  };
}

/**
 * Genera un JSON de ejemplo realista (con fecha de hoy) para probar la importación
 * y la vinculación automática con 1 toque desde la UI.
 */
export function createSampleAppleWatchPayload(nowIso = new Date().toISOString()): string {
  const today = extractLocalDateKey(nowIso);
  const sample = {
    source: 'Apple Shortcuts',
    sleep: {
      date: today,
      sleepHours: 7.4,
      deepMinutes: 88,
      remMinutes: 108,
      restingHr: 54,
      hrvMs: 66,
      steps: 9350,
    },
    workouts: [
      {
        activityType: 'Traditional Strength Training',
        startedAt: nowIso,
        durationMinutes: 66,
        activeCalories: 438,
        totalCalories: 520,
        avgHeartRate: 132,
        maxHeartRate: 166,
      },
    ],
  };
  return JSON.stringify(sample, null, 2);
}

export const APPLE_SHORTCUT_JSON_TEMPLATE = `{
  "source": "Apple Shortcuts",
  "sleep": {
    "date": "2026-12-15",
    "sleepHours": 7.5,
    "deepMinutes": 85,
    "remMinutes": 110,
    "restingHr": 54,
    "hrvMs": 68,
    "steps": 9500
  },
  "workouts": [
    {
      "activityType": "Traditional Strength Training",
      "startedAt": "2026-12-15T18:00:00-06:00",
      "durationMinutes": 68,
      "activeCalories": 445,
      "avgHeartRate": 134,
      "maxHeartRate": 168
    }
  ]
}`;
