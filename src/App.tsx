import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createBeastSlayerRoutine,
  createRaider2025Routine,
  createTheHunterRoutine,
  createTheHybridRoutine,
} from './data/seedProfiles.ts';
import { calculateBackoffWeight } from './domain/rpe.ts';
import type {
  AppleWatchWorkout,
  DailyHealthEntry,
  DietGoalType,
  DietPlan,
  Equipment,
  Exercise,
  MuscleGroup,
  PRRecord,
  Profile,
  ProgressionRecommendation,
  RepQuality,
  Routine,
  RoutineDay,
  RoutineExercise,
  SetType,
  WeightUnit,
  WorkoutSession,
} from './domain/types.ts';
import {
  APPLE_SHORTCUT_JSON_TEMPLATE,
  computeHealthOverview,
  createSampleAppleWatchPayload,
  extractLocalDateKey,
  formatMinutesAsHoursMinutes,
  formatWatchActivityLabel,
  parseAppleHealthText,
  parseHealthUrlPayload,
} from './engine/appleHealthImport.ts';
import {
  BEAST_SLAYER_GUIDE_TIPS,
  GYM_BAG_ESSENTIALS,
  VOLUME_SELF_AUDIT_ITEMS,
} from './engine/beastSlayerWaves.ts';
import {
  computeDietAdherence,
  DIET_GOAL_LABELS,
  parseDietText,
  type ParsedDietPlanDraft,
} from './engine/dietParser.ts';
import { evaluateHealthCoach, type CoachQuickAction } from './engine/healthCoach.ts';
import { extractTextFromPdfFile } from './engine/pdfTextExtractor.ts';
import {
  DURATION_PRESETS,
  EQUIPMENT_PRESETS,
  FOCUS_LABELS,
  generateRoutineVariation,
  type MuscleFocusOption,
  type RoutineDurationOption,
} from './engine/routineGenerator.ts';
import { evaluateWeeklyMuscleVolume } from './engine/weeklyVolume.ts';
import {
  isIosSafari,
  isRunningStandalone,
  type BeforeInstallPromptEventLike,
} from './pwa/registerPwa.ts';
import {
  createBrowserWorkoutRepository,
  exportAllBackup,
  exportProfileBackup,
  importBackup,
  serializeBackup,
} from './storage/index.ts';

type TabId = 'entrenar' | 'rutinas' | 'health' | 'prs' | 'historial';

type SuggestionCategory = 'bug' | 'mejora' | 'rutina';

interface AppSuggestion {
  id: string;
  profileId: string;
  text: string;
  category: SuggestionCategory;
  createdAt: string;
  resolved: boolean;
}

type UiThemeMode = 'dark' | 'light';
type UiAccentId = 'green' | 'violet' | 'blue' | 'coral' | 'rose' | 'gold';

interface UiAccentPreset {
  id: UiAccentId;
  name: string;
  hex: string;
  wash: string;
  onAccent: string;
  forestDark: string;
  forestLight: string;
}

interface UiThemeConfig {
  mode: UiThemeMode;
  accentId: UiAccentId;
}

const UI_ACCENT_PRESETS: readonly UiAccentPreset[] = [
  {
    id: 'green',
    name: 'Verde',
    hex: '#28cd4f',
    wash: '#238939',
    onAccent: '#000000',
    forestDark: '#253129',
    forestLight: '#e4f6ea',
  },
  {
    id: 'violet',
    name: 'Violeta',
    hex: '#7c6cf0',
    wash: '#6050d0',
    onAccent: '#ffffff',
    forestDark: '#262338',
    forestLight: '#eeebfe',
  },
  {
    id: 'blue',
    name: 'Azul',
    hex: '#3b82f6',
    wash: '#2563eb',
    onAccent: '#ffffff',
    forestDark: '#1d293b',
    forestLight: '#e6f0fe',
  },
  {
    id: 'coral',
    name: 'Coral',
    hex: '#f97316',
    wash: '#ea580c',
    onAccent: '#ffffff',
    forestDark: '#36241a',
    forestLight: '#fef0e6',
  },
  {
    id: 'rose',
    name: 'Rosa',
    hex: '#ec4899',
    wash: '#db2777',
    onAccent: '#ffffff',
    forestDark: '#351d2b',
    forestLight: '#fde8f3',
  },
  {
    id: 'gold',
    name: 'Dorado',
    hex: '#eab308',
    wash: '#ca8a04',
    onAccent: '#000000',
    forestDark: '#332d18',
    forestLight: '#fef8e1',
  },
];

const SUGGESTIONS_STORAGE_KEY = 'start-rpe-suggestions-v1';
const UI_THEME_STORAGE_KEY = 'start-rpe-ui-theme-v1';

function loadSuggestions(): AppSuggestion[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(SUGGESTIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AppSuggestion[]) : [];
  } catch {
    return [];
  }
}

function saveSuggestions(items: AppSuggestion[]): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SUGGESTIONS_STORAGE_KEY, JSON.stringify(items));
    }
  } catch {
    // Ignore storage errors
  }
}

function loadUiTheme(): UiThemeConfig {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { mode: 'dark', accentId: 'green' };
    }
    const raw = window.localStorage.getItem(UI_THEME_STORAGE_KEY);
    if (!raw) return { mode: 'dark', accentId: 'green' };
    const parsed = JSON.parse(raw) as Partial<UiThemeConfig>;
    const mode: UiThemeMode = parsed.mode === 'light' ? 'light' : 'dark';
    const validAccent = UI_ACCENT_PRESETS.some((p) => p.id === parsed.accentId);
    const accentId: UiAccentId = validAccent ? (parsed.accentId as UiAccentId) : 'green';
    return { mode, accentId };
  } catch {
    return { mode: 'dark', accentId: 'green' };
  }
}

function saveUiTheme(theme: UiThemeConfig): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(UI_THEME_STORAGE_KEY, JSON.stringify(theme));
    }
  } catch {
    // Ignore storage errors
  }
}

function computeWarmupWeight(workingWeight: number, unit: WeightUnit, warmupNumber: number): number {
  if (!Number.isFinite(workingWeight) || workingWeight <= 0) return 0;
  const pct = warmupNumber <= 1 ? 0.5 : warmupNumber === 2 ? 0.75 : 0.85;
  const step = unit === 'lb' ? 5 : 2.5;
  const raw = workingWeight * pct;
  return Math.max(0, Math.round(raw / step) * step);
}

interface DraftSet {
  id: string;
  type: SetType;
  label: string;
  weight: number;
  weightText: string;
  addedWeight?: number;
  reps: number;
  repsText: string;
  rpe: number;
  repQuality: RepQuality;
  durationSeconds?: number;
  durationText?: string;
  done: boolean;
}

function parseDecimalInput(raw: string): number | null {
  const normalized = raw.replace(',', '.').trim();
  if (!normalized || normalized === '.' || normalized === '-') return null;
  const n = Number(normalized);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function parseIntegerInput(raw: string): number | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;
  const n = Number.parseInt(cleaned, 10);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function formatNumInput(n: number): string {
  return Number.isFinite(n) ? String(n) : '0';
}

function loadSavedDraft(key: string): Record<string, DraftSet[]> | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, DraftSet[]>;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function saveDraftToStorage(key: string, value: Record<string, DraftSet[]>): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

function clearDraftFromStorage(key: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore
  }
}

const RPE_OPTIONS = [6.0, 6.5, 7.0, 7.5, 8.0, 8.5, 9.0, 9.5, 10.0];

const MUSCLE_LABELS: Record<MuscleGroup, string> = {
  chest: 'Pecho',
  back: 'Espalda',
  shoulders: 'Hombros',
  rear_delts: 'Deltoide post.',
  biceps: 'Bíceps',
  triceps: 'Tríceps',
  forearms: 'Antebrazo',
  quads: 'Cuádriceps',
  hamstrings: 'Femoral',
  glutes: 'Glúteo',
  adductors: 'Aductores',
  abductors: 'Abductores',
  calves: 'Gemelos',
  abs: 'Abdomen',
  lower_back: 'Espalda baja',
  neck: 'Cuello',
};

function formatTime(sec: number): string {
  const hrs = Math.floor(sec / 3600);
  const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${m}:${s}` : `${m}:${s}`;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('es-MX', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

function strategyBadge(type: RoutineExercise['progression']['type']): string {
  switch (type) {
    case 'triple_progression':
      return 'Triple Progresión';
    case 'double_progression':
      return 'Double Progression';
    case 'dynamic_double':
      return 'DDP (por serie)';
    case 'top_set_backoff':
      return 'Raider 2025';
    case 'linear_periodization':
      return 'Linear Periodization';
    case 'cluster_set':
      return 'Cluster Set (3–5m)';
    case 'timed_reps':
      return 'Reto Cronometrado';
    case 'beat_the_books':
      return 'Beat the Books';
    case 'ascending_sets':
      return 'Ascendente / Pump';
    case 'amrap_sets':
      return 'AMRAP';
    case 'amrap_two_thirds':
      return 'AMRAP + 2/3';
    case 'myorep_match':
      return 'Myorep Match';
  }
}

function BevelRing({
  pct,
  color,
  label,
  sub,
}: {
  pct: number | null;
  color: string;
  label: string;
  sub: string;
}) {
  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  const clamped = pct === null ? 0 : Math.max(0, Math.min(100, pct));
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="bevel-ring-col">
      <div className="bevel-ring-wrap">
        <svg className="bevel-ring-svg" viewBox="0 0 88 88" aria-hidden="true">
          <circle className="bevel-ring-track" cx="44" cy="44" r={radius} />
          <circle
            className="bevel-ring-arc"
            cx="44"
            cy="44"
            r={radius}
            stroke={color}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
          />
        </svg>
        <div className="bevel-ring-center">
          <span className="bevel-ring-val">{pct === null ? '—' : `${pct}%`}</span>
        </div>
      </div>
      <span className="bevel-ring-lbl">{label}</span>
      <span className="bevel-ring-sub">{sub}</span>
    </div>
  );
}

export function App() {
  const repoRef = useRef<ReturnType<typeof createBrowserWorkoutRepository> | null>(null);
  if (!repoRef.current) {
    repoRef.current = createBrowserWorkoutRepository();
  }
  const repo = repoRef.current;

  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<TabId>('entrenar');
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string>('');
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);
  const [watchWorkouts, setWatchWorkouts] = useState<AppleWatchWorkout[]>([]);
  const [dailyHealth, setDailyHealth] = useState<DailyHealthEntry[]>([]);
  const [dietPlans, setDietPlans] = useState<DietPlan[]>([]);
  const [prs, setPrs] = useState<PRRecord[]>([]);
  const [selectedDayId, setSelectedDayId] = useState<string>('');
  const [recommendations, setRecommendations] = useState<
    Record<string, ProgressionRecommendation>
  >({});
  const [drafts, setDrafts] = useState<Record<string, DraftSet[]>>({});
  const [isSavingSession, setIsSavingSession] = useState(false);
  const [lastSavedInfo, setLastSavedInfo] = useState<{
    dayName: string;
    setCount: number;
  } | null>(null);
  const [toast, setToast] = useState<string>('');

  // Beast Slayer Session Tools: Stopwatch (60-90 min) + Rest Timer + Deload -10%
  const [timerMode, setTimerMode] = useState<'stopwatch' | 'rest'>('stopwatch');
  const [stopwatchSec, setStopwatchSec] = useState(0);
  const [stopwatchRunning, setStopwatchRunning] = useState(false);
  const [timerDefault, setTimerDefault] = useState(90);
  const [timerSec, setTimerSec] = useState(90);
  const [timerRunning, setTimerRunning] = useState(false);
  const [sessionDeload, setSessionDeload] = useState(false);

  // Catalog filter
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogMuscle, setCatalogMuscle] = useState<string>('all');

  // 7-point Volume Self-Audit state
  const [auditChecks, setAuditChecks] = useState<Record<string, boolean>>({});
  const [guideTab, setGuideTab] = useState<'audit' | 'guide'>('audit');

  // Modals
  const [modalMode, setModalMode] = useState<
    | 'none'
    | 'backup'
    | 'settings'
    | 'new-routine'
    | 'audit'
    | 'generate'
    | 'health-import'
    | 'diet-upload'
    | 'suggestions'
    | 'theme'
    | 'swap-exercise'
    | 'add-exercise'
  >('none');

  // UI Personalization (Dark/Light + Accent Color)
  const [uiTheme, setUiTheme] = useState<UiThemeConfig>(() => loadUiTheme());

  // Suggestions Box (bugs / tweaks for weekly renewal)
  const [suggestions, setSuggestions] = useState<AppSuggestion[]>(() => loadSuggestions());
  const [sugText, setSugText] = useState('');
  const [sugCategory, setSugCategory] = useState<SuggestionCategory>('mejora');

  // Swap / Add Exercise picker state
  const [swapTargetRe, setSwapTargetRe] = useState<RoutineExercise | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerMuscle, setPickerMuscle] = useState<string>('all');
  const [customExName, setCustomExName] = useState('');
  const [customExMuscle, setCustomExMuscle] = useState<MuscleGroup>('chest');

  const [backupScope, setBackupScope] = useState<'all' | 'profile'>('all');
  const [backupText, setBackupText] = useState('');
  const [editProfileName, setEditProfileName] = useState('');
  const [editProfileUnit, setEditProfileUnit] = useState<WeightUnit>('lb');
  const [editProfileTol, setEditProfileTol] = useState(0.5);
  const [editProfileBw, setEditProfileBw] = useState<string>('');
  const [newRoutineName, setNewRoutineName] = useState('');
  const [newRoutineDay, setNewRoutineDay] = useState('Día 1');

  // Phase 6A, 6B & 6C: HealthHub (Bevel Coach + Watch & Sleep + Diet PDF) state
  const [healthHubSection, setHealthHubSection] = useState<'coach' | 'watch' | 'diet'>('coach');
  const [healthModalTab, setHealthModalTab] = useState<'shortcut' | 'file' | 'manual'>('shortcut');
  const [healthImportText, setHealthImportText] = useState('');
  const [healthManualKind, setHealthManualKind] = useState<'sleep' | 'workout'>('sleep');
  const [manualDate, setManualDate] = useState(() => extractLocalDateKey(new Date().toISOString()));
  const [manualSleepHours, setManualSleepHours] = useState('7.5');
  const [manualDeepMin, setManualDeepMin] = useState('');
  const [manualRemMin, setManualRemMin] = useState('');
  const [manualRestingHr, setManualRestingHr] = useState('');
  const [manualHrv, setManualHrv] = useState('');
  const [manualSteps, setManualSteps] = useState('');
  const [manualWatchType, setManualWatchType] = useState('Traditional Strength Training');
  const [manualWatchDate, setManualWatchDate] = useState(() =>
    new Date().toISOString().slice(0, 16),
  );
  const [manualWatchMin, setManualWatchMin] = useState('65');
  const [manualWatchKcal, setManualWatchKcal] = useState('');
  const [manualWatchAvgHr, setManualWatchAvgHr] = useState('');
  const [manualWatchMaxHr, setManualWatchMaxHr] = useState('');

  // Phase 6B: Diet PDF upload/edit modal state
  const [dietParsing, setDietParsing] = useState(false);
  const [dietPasteText, setDietPasteText] = useState('');
  const [editingDietId, setEditingDietId] = useState<string | null>(null);
  const [dietDraft, setDietDraft] = useState<ParsedDietPlanDraft | null>(null);
  const [expandedMealId, setExpandedMealId] = useState<string | null>('meal-1');

  // Interactive "Generar Nueva Rutina" wizard state
  const [genDays, setGenDays] = useState<number>(4);
  const [genDuration, setGenDuration] = useState<RoutineDurationOption>('medium');
  const [genEquipment, setGenEquipment] = useState<Equipment[]>([
    ...EQUIPMENT_PRESETS.full_gym!.items,
  ]);
  const [genFocuses, setGenFocuses] = useState<MuscleFocusOption[]>([]);
  const [genSeed, setGenSeed] = useState<number>(0);
  const [genCustomName, setGenCustomName] = useState<string>('');
  const [genPreview, setGenPreview] = useState<Routine | null>(null);

  // Phase 5: PWA offline / install / update state
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEventLike | null>(null);
  const [updateHandler, setUpdateHandler] = useState<(() => void) | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(() => isRunningStandalone());

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 3200);
  }, []);

  const refreshData = useCallback(async () => {
    const [allProfiles, activeId, allExercises] = await Promise.all([
      repo.listProfiles(),
      repo.getActiveProfileId(),
      repo.listExercises(),
    ]);
    const [profRoutines, profSessions, profPrs, profWatch, profHealth, profDiets] =
      await Promise.all([
        repo.listRoutinesByProfile(activeId),
        repo.listSessionsByProfile(activeId),
        repo.getProfilePrScoreboard(activeId),
        repo.listWatchWorkoutsByProfile(activeId),
        repo.listDailyHealthByProfile(activeId),
        repo.listDietPlansByProfile(activeId),
      ]);

    setProfiles(allProfiles);
    setActiveProfileId(activeId);
    setExercises(allExercises);
    setRoutines(profRoutines);
    setSessions(profSessions);
    setPrs(profPrs);
    setWatchWorkouts(profWatch);
    setDailyHealth(profHealth);
    setDietPlans(profDiets);

    const activeRoutine = profRoutines.find((r) => r.active) ?? profRoutines[0];
    if (activeRoutine && activeRoutine.days.length > 0) {
      setSelectedDayId((prev) =>
        activeRoutine.days.some((d) => d.id === prev) ? prev : activeRoutine.days[0]!.id,
      );
    } else {
      setSelectedDayId('');
    }
  }, [repo]);

  useEffect(() => {
    // Soporta accesos directos PWA (?tab=entrenar|rutinas|health|prs|historial) y Atajo iPhone (?import=...)
    let urlImportPayload: string | null = null;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const paramTab = params.get('tab');
      if (
        paramTab === 'entrenar' ||
        paramTab === 'rutinas' ||
        paramTab === 'health' ||
        paramTab === 'prs' ||
        paramTab === 'historial'
      ) {
        setTab(paramTab);
      }
      urlImportPayload = params.get('import');
    }
    void (async () => {
      try {
        await repo.initialize();
        if (urlImportPayload) {
          try {
            const activeId = await repo.getActiveProfileId();
            const parsed = parseHealthUrlPayload(urlImportPayload);
            const summary = await repo.importAppleHealthData(activeId, parsed, { autoMatch: true });
            setTab('health');
            notify(
              `Apple Watch sincronizado: ${summary.workoutsAdded + summary.workoutsUpdated} entreno(s)${summary.workoutsAutoLinked > 0 ? ` (${summary.workoutsAutoLinked} vinculado)` : ''} · ${summary.dailyHealthUpserted} día(s) de salud.`,
            );
            if (typeof window !== 'undefined' && window.history?.replaceState) {
              const cleanUrl = `${window.location.pathname}?tab=health`;
              window.history.replaceState({}, '', cleanUrl);
            }
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Error al importar desde Atajo de iPhone.');
          }
        }
        await refreshData();
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Error al inicializar almacenamiento local.');
      } finally {
        setReady(true);
      }
    })();
  }, [repo, refreshData, notify]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      notify('Conexión restaurada.');
    };
    const onOffline = () => {
      setIsOnline(false);
      notify('Modo sin conexión activo · tus datos se guardan en IndexedDB.');
    };
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEventLike);
    };
    const onAppInstalled = () => {
      setInstallPrompt(null);
      setIsStandalone(true);
      notify('START RPE instalada en tu dispositivo.');
    };
    const onUpdateAvailable = (e: Event) => {
      const detail = (e as CustomEvent<{ applyUpdate?: () => void }>).detail;
      if (detail?.applyUpdate) {
        setUpdateHandler(() => detail.applyUpdate!);
      }
    };
    const onReadyOffline = () => {
      notify('App lista para funcionar 100% offline.');
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    window.addEventListener('pwa-update-available', onUpdateAvailable);
    window.addEventListener('pwa-ready-offline', onReadyOffline);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
      window.removeEventListener('pwa-update-available', onUpdateAvailable);
      window.removeEventListener('pwa-ready-offline', onReadyOffline);
    };
  }, [notify]);

  // Session stopwatch (Tip 1 Beast Slayer: 60-90 min after warmups)
  useEffect(() => {
    if (!stopwatchRunning) return;
    const id = window.setInterval(() => {
      setStopwatchSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [stopwatchRunning]);

  // Rest timer
  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerSec((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          notify('Descanso terminado — ¡listo para la siguiente serie!');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, notify]);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) ?? profiles[0],
    [profiles, activeProfileId],
  );

  const activeRoutine = useMemo(
    () => routines.find((r) => r.active) ?? routines[0] ?? null,
    [routines],
  );

  const activeDay: RoutineDay | null = useMemo(() => {
    if (!activeRoutine) return null;
    return activeRoutine.days.find((d) => d.id === selectedDayId) ?? activeRoutine.days[0] ?? null;
  }, [activeRoutine, selectedDayId]);

  const exerciseById = useMemo(
    () => new Map(exercises.map((e) => [e.id, e])),
    [exercises],
  );

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return exercises.filter((ex) => {
      if (catalogMuscle !== 'all' && ex.muscleGroup !== catalogMuscle) return false;
      if (q && !ex.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [exercises, catalogSearch, catalogMuscle]);

  const draftStorageKey = useMemo(() => {
    if (!activeProfile || !activeRoutine || !activeDay) return '';
    return `start-rpe-draft:${activeProfile.id}:${activeRoutine.id}:${activeDay.id}:${sessionDeload ? 'deload' : 'normal'}`;
  }, [activeProfile?.id, activeRoutine?.id, activeDay?.id, sessionDeload]);

  useEffect(() => {
    saveUiTheme(uiTheme);
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.dataset.theme = uiTheme.mode;
    const preset =
      UI_ACCENT_PRESETS.find((p) => p.id === uiTheme.accentId) ?? UI_ACCENT_PRESETS[0]!;
    root.style.setProperty('--accent-green', preset.hex);
    root.style.setProperty('--accent-green-wash', preset.wash);
    root.style.setProperty('--on-accent', preset.onAccent);
    const forest = uiTheme.mode === 'light' ? preset.forestLight : preset.forestDark;
    root.style.setProperty('--bg-forest', forest);
    root.style.setProperty('--bg-prog', forest);
  }, [uiTheme]);

  const weeklyVolume = useMemo(
    () => evaluateWeeklyMuscleVolume(sessions, exercises),
    [sessions, exercises],
  );

  const profileSuggestions = useMemo(
    () =>
      suggestions
        .filter((s) => !activeProfile || s.profileId === activeProfile.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [suggestions, activeProfile],
  );

  const pendingSuggestionsCount = useMemo(
    () => profileSuggestions.filter((s) => !s.resolved).length,
    [profileSuggestions],
  );

  const pickerFilteredExercises = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return exercises.filter((ex) => {
      if (pickerMuscle !== 'all' && ex.muscleGroup !== pickerMuscle) return false;
      if (q && !ex.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [exercises, pickerSearch, pickerMuscle]);

  const activeDayExerciseSig = useMemo(
    () =>
      activeDay
        ? activeDay.exercises.map((e) => `${e.id}:${e.exerciseId}`).join(',')
        : '',
    [activeDay],
  );

  const updateDrafts = useCallback(
    (updater: (prev: Record<string, DraftSet[]>) => Record<string, DraftSet[]>) => {
      setDrafts((prev) => {
        const next = updater(prev);
        if (draftStorageKey) {
          saveDraftToStorage(draftStorageKey, next);
        }
        return next;
      });
    },
    [draftStorageKey],
  );

  const prevDraftKeyRef = useRef<string>('');

  // Recalcula recomendaciones y borrador inicial preservando 100% el progreso de otros ejercicios al cambiar/reordenar/añadir
  useEffect(() => {
    if (!ready || !activeProfile || !activeRoutine || !activeDay) return;
    let cancelled = false;
    const isSameDayContext = prevDraftKeyRef.current === draftStorageKey;
    prevDraftKeyRef.current = draftStorageKey;

    void (async () => {
      const nextRecs: Record<string, ProgressionRecommendation> = {};
      const defaultDrafts: Record<string, DraftSet[]> = {};

      for (const re of activeDay.exercises) {
        const rec = await repo.getExerciseRecommendation(
          activeProfile.id,
          activeRoutine.id,
          activeDay.id,
          re.id,
          { sessionDeload },
        );
        nextRecs[re.id] = rec;

        const exInfo = exerciseById.get(re.exerciseId);
        const bw = activeProfile.bodyweight ?? 0;
        const baseWeight = rec.suggestedWeight ?? (activeProfile.weightUnit === 'lb' ? 45 : 20);
        const targetRpe = rec.suggestedTargetRpe;

        if (re.progression.type === 'top_set_backoff') {
          const boWeight =
            rec.suggestedBackoffWeight ??
            calculateBackoffWeight(baseWeight, activeProfile.weightUnit, re.progression.backoffPercent);
          const boCount = rec.suggestedBackoffSets ?? re.progression.minBackoffSets;
          const topReps = rec.suggestedRepRange.min;
          const boReps = rec.suggestedBackoffReps ?? rec.suggestedRepRange.min;
          const rows: DraftSet[] = [
            {
              id: `${re.id}-top`,
              type: 'top_set',
              label: 'Top',
              weight: baseWeight,
              weightText: formatNumInput(baseWeight),
              reps: topReps,
              repsText: formatNumInput(topReps),
              rpe: targetRpe,
              repQuality: 'clean',
              done: false,
            },
          ];
          for (let i = 1; i <= boCount; i++) {
            rows.push({
              id: `${re.id}-bo-${i}`,
              type: 'backoff',
              label: `BO ${i}`,
              weight: boWeight,
              weightText: formatNumInput(boWeight),
              reps: boReps,
              repsText: formatNumInput(boReps),
              rpe: Math.min(9.0, targetRpe),
              repQuality: 'clean',
              done: false,
            });
          }
          defaultDrafts[re.id] = rows;
        } else if (re.progression.type === 'timed_reps') {
          const dur = rec.suggestedDurationSeconds ?? re.initialTimeSeconds ?? 90;
          const minReps = rec.suggestedRepRange.min;
          defaultDrafts[re.id] = [
            {
              id: `${re.id}-timed-1`,
              type: 'timed_challenge',
              label: 'Reto',
              weight: baseWeight,
              weightText: formatNumInput(baseWeight),
              reps: minReps,
              repsText: formatNumInput(minReps),
              rpe: targetRpe,
              repQuality: 'clean',
              durationSeconds: dur,
              durationText: formatNumInput(dur),
              done: false,
            },
          ];
        } else if (re.progression.type === 'cluster_set') {
          const dur = re.progression.durationMinutes * 60;
          defaultDrafts[re.id] = [
            {
              id: `${re.id}-cluster-1`,
              type: 'cluster',
              label: 'Cluster',
              weight: baseWeight,
              weightText: formatNumInput(baseWeight),
              reps: 30,
              repsText: '30',
              rpe: targetRpe,
              repQuality: 'clean',
              durationSeconds: dur,
              durationText: formatNumInput(dur),
              done: false,
            },
          ];
        } else {
          const count = rec.suggestedSets;
          const defaultReps = re.initialRepsPreset ?? rec.suggestedRepRange.min;
          defaultDrafts[re.id] = Array.from({ length: count }, (_, i) => {
            const setW = rec.suggestedPerSetWeights?.[i] ?? baseWeight;
            const addedW =
              exInfo?.isWeightedCalisthenics && bw > 0
                ? Math.max(0, Number((setW - bw).toFixed(1)))
                : undefined;
            return {
              id: `${re.id}-s-${i + 1}`,
              type: re.progression.type === 'myorep_match' && i > 0 ? 'myorep_match' : 'working',
              label: `S${i + 1}`,
              weight: setW,
              weightText: formatNumInput(setW),
              addedWeight: addedW,
              reps: defaultReps,
              repsText: formatNumInput(defaultReps),
              rpe: targetRpe,
              repQuality: 'clean',
              done: false,
            };
          });
        }
      }

      const savedDraft = draftStorageKey ? loadSavedDraft(draftStorageKey) : null;
      const normalizeRows = (rows: DraftSet[]): DraftSet[] =>
        rows.map((row, idx) => ({
          ...row,
          weight: Number.isFinite(row.weight) ? row.weight : 0,
          weightText:
            typeof row.weightText === 'string'
              ? row.weightText
              : formatNumInput(Number.isFinite(row.weight) ? row.weight : 0),
          reps: Number.isFinite(row.reps) ? row.reps : 0,
          repsText:
            typeof row.repsText === 'string'
              ? row.repsText
              : formatNumInput(Number.isFinite(row.reps) ? row.reps : 0),
          durationText:
            row.durationSeconds !== undefined
              ? typeof row.durationText === 'string'
                ? row.durationText
                : formatNumInput(row.durationSeconds)
              : row.durationText,
          label: row.label || `S${idx + 1}`,
        }));

      if (!cancelled) {
        setRecommendations(nextRecs);
        setDrafts((prev) => {
          const mergedDrafts: Record<string, DraftSet[]> = {};
          for (const re of activeDay.exercises) {
            const inMemoryRows = isSameDayContext ? prev[re.id] : undefined;
            const savedRows = savedDraft?.[re.id];
            if (Array.isArray(inMemoryRows) && inMemoryRows.length > 0) {
              mergedDrafts[re.id] = normalizeRows(inMemoryRows);
            } else if (Array.isArray(savedRows) && savedRows.length > 0) {
              mergedDrafts[re.id] = normalizeRows(savedRows);
            } else {
              mergedDrafts[re.id] = defaultDrafts[re.id] ?? [];
            }
          }
          if (draftStorageKey) {
            saveDraftToStorage(draftStorageKey, mergedDrafts);
          }
          return mergedDrafts;
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    ready,
    activeProfile?.id,
    activeProfile?.weightUnit,
    activeProfile?.bodyweight,
    activeRoutine?.id,
    activeDay?.id,
    activeDayExerciseSig,
    sessions.length,
    sessionDeload,
    draftStorageKey,
    repo,
  ]);

  const handleMoveExercise = async (routineExerciseId: string, direction: -1 | 1) => {
    if (!activeRoutine || !activeDay) return;
    await repo.moveRoutineExercise(activeRoutine.id, activeDay.id, routineExerciseId, direction);
    await refreshData();
    notify(direction < 0 ? 'Ejercicio movido arriba.' : 'Ejercicio movido abajo.');
  };

  const handleRemoveExerciseFromDay = async (routineExerciseId: string, label: string) => {
    if (!activeRoutine || !activeDay) return;
    if (activeDay.exercises.length <= 1) {
      notify('El día debe conservar al menos 1 ejercicio.');
      return;
    }
    updateDrafts((prev) => {
      const next = { ...prev };
      delete next[routineExerciseId];
      return next;
    });
    await repo.deleteRoutineExercise(activeRoutine.id, activeDay.id, routineExerciseId);
    await refreshData();
    notify(`"${label}" quitado de este día.`);
  };

  const openSwapExerciseModal = (re: RoutineExercise) => {
    setSwapTargetRe(re);
    setPickerSearch('');
    setPickerMuscle('all');
    setCustomExName('');
    const currentEx = exerciseById.get(re.exerciseId);
    setCustomExMuscle(currentEx?.muscleGroup ?? 'chest');
    setModalMode('swap-exercise');
  };

  const openAddExerciseModal = () => {
    setSwapTargetRe(null);
    setPickerSearch('');
    setPickerMuscle('all');
    setCustomExName('');
    setCustomExMuscle('chest');
    setModalMode('add-exercise');
  };

  const handleConfirmSwapExercise = async (newExercise: Exercise) => {
    if (!activeRoutine || !activeDay || !swapTargetRe) return;
    const targetId = swapTargetRe.id;
    // Borra ÚNICAMENTE el borrador del ejercicio sustituido; conserva intactos todos los demás ejercicios
    updateDrafts((prev) => {
      const next = { ...prev };
      delete next[targetId];
      return next;
    });
    await repo.swapRoutineExercise(
      activeRoutine.id,
      activeDay.id,
      targetId,
      newExercise.id,
      newExercise.name,
    );
    setSwapTargetRe(null);
    setModalMode('none');
    await refreshData();
    notify(`Cambiado a "${newExercise.name}" sin borrar tu progreso.`);
  };

  const handleConfirmAddExerciseToDay = async (newExercise: Exercise) => {
    if (!activeRoutine || !activeDay) return;
    await repo.upsertRoutineExercise(activeRoutine.id, activeDay.id, {
      exerciseId: newExercise.id,
      customLabel: newExercise.name,
      progression: {
        type: 'triple_progression',
        minSets: 3,
        maxSets: 4,
        minReps: 8,
        maxReps: 12,
        targetRpe: 8.5,
      },
      restSeconds: 120,
      order: activeDay.exercises.length + 1,
    });
    setModalMode('none');
    await refreshData();
    notify(`"${newExercise.name}" añadido a ${activeDay.name}.`);
  };

  const handleCreateAndPickCustomExercise = async () => {
    const trimmed = customExName.trim();
    if (!trimmed) {
      notify('Escribe el nombre del ejercicio nuevo.');
      return;
    }
    const created = await repo.createCustomExercise({
      name: trimmed,
      muscleGroup: customExMuscle,
      equipment: 'machine',
      defaultIncrementKg: 2.5,
      defaultIncrementLb: 5,
    });
    setCustomExName('');
    if (modalMode === 'swap-exercise') {
      await handleConfirmSwapExercise(created);
    } else {
      await handleConfirmAddExerciseToDay(created);
    }
  };

  const handleAddWarmupSet = (
    re: RoutineExercise,
    rows: DraftSet[],
    rec?: ProgressionRecommendation,
  ) => {
    if (!activeProfile) return;
    const warmups = rows.filter((r) => r.type === 'warmup');
    const firstWorking = rows.find((r) => r.type !== 'warmup');
    const refWeight =
      firstWorking?.weight ??
      rec?.suggestedWeight ??
      (activeProfile.weightUnit === 'lb' ? 45 : 20);
    const warmupNum = warmups.length + 1;
    const wWeight = computeWarmupWeight(refWeight, activeProfile.weightUnit, warmupNum);
    const wReps = warmupNum <= 1 ? 8 : warmupNum === 2 ? 5 : 3;

    const newWarmup: DraftSet = {
      id: `${re.id}-wu-${Date.now()}`,
      type: 'warmup',
      label: `A${warmupNum}`,
      weight: wWeight,
      weightText: formatNumInput(wWeight),
      reps: wReps,
      repsText: formatNumInput(wReps),
      rpe: 6.0,
      repQuality: 'clean',
      done: false,
    };

    updateDrafts((prev) => {
      const current = [...(prev[re.id] ?? [])];
      let insertIdx = 0;
      while (insertIdx < current.length && current[insertIdx]!.type === 'warmup') {
        insertIdx++;
      }
      current.splice(insertIdx, 0, newWarmup);
      return { ...prev, [re.id]: current };
    });
  };

  const handleAddSuggestion = () => {
    const trimmed = sugText.trim();
    if (!trimmed || !activeProfile) return;
    const item: AppSuggestion = {
      id: `sug-${Date.now()}`,
      profileId: activeProfile.id,
      text: trimmed,
      category: sugCategory,
      createdAt: new Date().toISOString(),
      resolved: false,
    };
    const next = [item, ...suggestions];
    setSuggestions(next);
    saveSuggestions(next);
    setSugText('');
    notify('Sugerencia guardada para la renovación.');
  };

  const handleToggleSuggestion = (id: string) => {
    const next = suggestions.map((s) => (s.id === id ? { ...s, resolved: !s.resolved } : s));
    setSuggestions(next);
    saveSuggestions(next);
  };

  const handleDeleteSuggestion = (id: string) => {
    const next = suggestions.filter((s) => s.id !== id);
    setSuggestions(next);
    saveSuggestions(next);
  };

  const handleCopySuggestionsForRenewal = async () => {
    const pending = profileSuggestions.filter((s) => !s.resolved);
    const list = pending.length > 0 ? pending : profileSuggestions;
    if (list.length === 0) {
      notify('No hay sugerencias anotadas todavía.');
      return;
    }
    const header = `Sugerencias START RPE (${activeProfile?.name ?? 'Web'}) — ${new Date().toLocaleDateString('es-MX')}:`;
    const body = list
      .map((s, idx) => `${idx + 1}. [${s.category.toUpperCase()}] ${s.text}${s.resolved ? ' ✓' : ''}`)
      .join('\n');
    const full = `${header}\n${body}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(full);
        notify('Lista copiada al portapapeles para la renovación.');
        return;
      }
    } catch {
      // Fallback below
    }
    window.prompt('Copia tu lista para la renovación:', full);
  };

  const handleQuickProfileSwitch = async () => {
    if (profiles.length < 2) return;
    const idx = profiles.findIndex((p) => p.id === activeProfileId);
    const next = profiles[(idx + 1) % profiles.length]!;
    await repo.setActiveProfile(next.id);
    setSessionDeload(false);
    setLastSavedInfo(null);
    await refreshData();
    notify(`Perfil activo: ${next.name} (${next.weightUnit})`);
  };

  const handleActivateRoutine = async (routineId: string, dayId?: string) => {
    await repo.updateRoutine(routineId, { active: true });
    setLastSavedInfo(null);
    await refreshData();
    if (dayId) setSelectedDayId(dayId);
    setTab('entrenar');
    notify('Rutina activada.');
  };

  const handleSaveSession = async () => {
    if (!activeProfile || !activeRoutine || !activeDay || isSavingSession) return;

    setIsSavingSession(true);
    let createdSessionId: string | null = null;
    try {
      const setInputs: Array<Parameters<typeof repo.logSet>[1]> = [];
      for (const re of activeDay.exercises) {
        const rows = drafts[re.id] ?? [];
        const doneRows = rows.filter((r) => r.done);
        const toLog = doneRows.length > 0 ? doneRows : rows;
        const exInfo = exerciseById.get(re.exerciseId);

        for (let i = 0; i < toLog.length; i++) {
          const r = toLog[i]!;
          const parsedReps = parseIntegerInput(r.repsText) ?? r.reps;
          if (!Number.isFinite(parsedReps) || parsedReps <= 0) continue;

          const parsedWeight = parseDecimalInput(r.weightText) ?? r.weight;
          const safeWeight = Number.isFinite(parsedWeight) && parsedWeight >= 0 ? parsedWeight : 0;
          const parsedDur =
            r.durationText !== undefined
              ? parseIntegerInput(r.durationText) ?? r.durationSeconds
              : r.durationSeconds;

          const bw =
            exInfo?.isWeightedCalisthenics && activeProfile.bodyweight
              ? activeProfile.bodyweight
              : undefined;
          const addedW =
            bw !== undefined
              ? Math.max(0, Number((safeWeight - bw).toFixed(1)))
              : undefined;

          setInputs.push({
            routineExerciseId: re.id,
            exerciseId: re.exerciseId,
            setIndex: i + 1,
            type: r.type,
            weight: safeWeight,
            bodyweight: bw,
            addedWeight: addedW,
            reps: parsedReps,
            rpe: r.type === 'warmup' ? undefined : Number.isFinite(r.rpe) ? r.rpe : 8.5,
            repQuality: r.repQuality,
            durationSeconds: parsedDur,
          });
        }
      }

      if (setInputs.length === 0) {
        notify('Registra al menos una serie con repeticiones > 0 antes de guardar.');
        return;
      }

      const session = await repo.startSession({
        profileId: activeProfile.id,
        routineId: activeRoutine.id,
        routineDayId: activeDay.id,
        unit: activeProfile.weightUnit,
        isDeload: sessionDeload,
      });
      createdSessionId = session.id;

      await repo.logSets(session.id, setInputs);
      await repo.completeSession(session.id, {
        advanceTopSetWeeks: !sessionDeload,
        elapsedSeconds: stopwatchSec > 0 ? stopwatchSec : undefined,
        isDeload: sessionDeload,
      });

      let autoLinked = 0;
      try {
        autoLinked = await repo.autoLinkWatchWorkouts(activeProfile.id);
      } catch {
        // Vincular Apple Watch nunca debe impedir guardar la sesión de fuerza
      }

      if (draftStorageKey) {
        clearDraftFromStorage(draftStorageKey);
      }
      setStopwatchRunning(false);
      setStopwatchSec(0);
      setSessionDeload(false);
      setLastSavedInfo({ dayName: activeDay.name, setCount: setInputs.length });
      await refreshData();
      notify(
        `Sesión "${activeDay.name}" guardada (${setInputs.length} series${sessionDeload ? ' · Descarga' : ''}${autoLinked > 0 ? ' · Apple Watch vinculado' : ''}).`,
      );
    } catch (err) {
      if (createdSessionId) {
        try {
          await repo.deleteSession(createdSessionId);
        } catch {
          // Ignore cleanup error
        }
      }
      notify(
        err instanceof Error
          ? `No se pudo guardar: ${err.message}`
          : 'Error al guardar la sesión. Intenta de nuevo.',
      );
    } finally {
      setIsSavingSession(false);
    }
  };

  const healthOverview = useMemo(
    () => computeHealthOverview(dailyHealth, watchWorkouts),
    [dailyHealth, watchWorkouts],
  );

  const watchBySessionId = useMemo(() => {
    const map = new Map<string, AppleWatchWorkout>();
    for (const w of watchWorkouts) {
      if (w.linkedSessionId) {
        map.set(w.linkedSessionId, w);
      }
    }
    return map;
  }, [watchWorkouts]);

  const sessionDayNameById = useMemo(() => {
    const dayMap = new Map<string, string>();
    for (const r of routines) {
      for (const d of r.days) {
        dayMap.set(d.id, d.name);
      }
    }
    const map = new Map<string, string>();
    for (const s of sessions) {
      map.set(s.id, dayMap.get(s.routineDayId) ?? 'Sesión');
    }
    return map;
  }, [routines, sessions]);

  const openHealthImport = (initialTab: 'shortcut' | 'file' | 'manual' = 'shortcut') => {
    setHealthModalTab(initialTab);
    setModalMode('health-import');
  };

  const handleImportHealthText = async (rawText: string) => {
    if (!activeProfile) return;
    try {
      const parsed = parseAppleHealthText(rawText);
      const summary = await repo.importAppleHealthData(activeProfile.id, parsed, {
        autoMatch: true,
      });
      await refreshData();
      setHealthImportText('');
      setModalMode('none');
      const totalWorkouts = summary.workoutsAdded + summary.workoutsUpdated;
      notify(
        `Importado: ${totalWorkouts} workout(s)${summary.workoutsAutoLinked > 0 ? ` (${summary.workoutsAutoLinked} vinculado)` : ''} · ${summary.dailyHealthUpserted} día(s) de sueño/salud.`,
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'No se pudieron importar los datos.');
    }
  };

  const handleHealthFileUpload = async (file: File) => {
    try {
      const text = await file.text();
      await handleImportHealthText(text);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error al leer el archivo seleccionado.');
    }
  };

  const handleSaveManualHealth = async () => {
    if (!activeProfile) return;
    if (healthManualKind === 'sleep') {
      const sleepHoursNum = Number(manualSleepHours);
      const deepNum = manualDeepMin.trim() ? Number(manualDeepMin) : undefined;
      const remNum = manualRemMin.trim() ? Number(manualRemMin) : undefined;
      const rhrNum = manualRestingHr.trim() ? Number(manualRestingHr) : undefined;
      const hrvNum = manualHrv.trim() ? Number(manualHrv) : undefined;
      const stepsNum = manualSteps.trim() ? Number(manualSteps) : undefined;

      if (
        (!Number.isFinite(sleepHoursNum) || sleepHoursNum <= 0) &&
        rhrNum === undefined &&
        hrvNum === undefined &&
        stepsNum === undefined
      ) {
        notify('Ingresa al menos horas de sueño o una métrica de salud.');
        return;
      }

      await repo.upsertDailyHealth(activeProfile.id, {
        date: manualDate || extractLocalDateKey(new Date().toISOString()),
        sleepDurationMinutes:
          Number.isFinite(sleepHoursNum) && sleepHoursNum > 0
            ? Math.round(sleepHoursNum * 60)
            : undefined,
        sleepDeepMinutes: deepNum !== undefined && Number.isFinite(deepNum) ? deepNum : undefined,
        sleepRemMinutes: remNum !== undefined && Number.isFinite(remNum) ? remNum : undefined,
        restingHeartRate: rhrNum !== undefined && Number.isFinite(rhrNum) ? rhrNum : undefined,
        hrvMs: hrvNum !== undefined && Number.isFinite(hrvNum) ? hrvNum : undefined,
        steps: stepsNum !== undefined && Number.isFinite(stepsNum) ? stepsNum : undefined,
        sourceName: 'Manual',
      });
      await refreshData();
      setModalMode('none');
      notify('Registro de sueño y salud guardado.');
      return;
    }

    const durationMin = Number(manualWatchMin);
    if (!Number.isFinite(durationMin) || durationMin <= 0) {
      notify('Indica la duración en minutos del entrenamiento.');
      return;
    }
    const startedIso = new Date(manualWatchDate).toISOString();
    const kcalNum = manualWatchKcal.trim() ? Number(manualWatchKcal) : undefined;
    const avgHrNum = manualWatchAvgHr.trim() ? Number(manualWatchAvgHr) : undefined;
    const maxHrNum = manualWatchMaxHr.trim() ? Number(manualWatchMaxHr) : undefined;

    const res = await repo.upsertWatchWorkout(
      activeProfile.id,
      {
        externalId: `manual:${manualWatchType}:${startedIso.slice(0, 16)}:${Math.round(durationMin)}m`,
        activityType: manualWatchType,
        startedAt: startedIso,
        durationSeconds: Math.round(durationMin * 60),
        activeCalories: kcalNum !== undefined && Number.isFinite(kcalNum) ? kcalNum : undefined,
        avgHeartRate: avgHrNum !== undefined && Number.isFinite(avgHrNum) ? avgHrNum : undefined,
        maxHeartRate: maxHrNum !== undefined && Number.isFinite(maxHrNum) ? maxHrNum : undefined,
        sourceName: 'Manual / Apple Watch',
      },
      { autoMatch: true },
    );
    await refreshData();
    setModalMode('none');
    notify(
      res.matchedSessionId
        ? 'Workout Apple Watch guardado y vinculado automáticamente.'
        : 'Workout Apple Watch guardado en HealthHub.',
    );
  };

  const handleLinkWatchWorkout = async (watchId: string, sessionId: string | null) => {
    if (!activeProfile) return;
    await repo.linkWatchWorkoutToSession(activeProfile.id, watchId, sessionId);
    await refreshData();
    notify(sessionId ? 'Apple Watch vinculado a la sesión.' : 'Vínculo eliminado.');
  };

  const handleAutoLinkAllWatch = async () => {
    if (!activeProfile) return;
    const linked = await repo.autoLinkWatchWorkouts(activeProfile.id);
    await refreshData();
    notify(
      linked > 0
        ? `Se vincularon ${linked} entrenamiento(s) del Apple Watch.`
        : 'No se encontraron nuevas sesiones coincidentes por fecha/hora.',
    );
  };

  const activeDietPlan = useMemo(
    () => dietPlans.find((p) => p.active) ?? dietPlans[0],
    [dietPlans],
  );

  const todayDateKey = extractLocalDateKey(new Date().toISOString());

  const todayHealthEntry = useMemo(
    () => dailyHealth.find((h) => h.date === todayDateKey),
    [dailyHealth, todayDateKey],
  );

  const dietAdherence = useMemo(
    () => computeDietAdherence(activeDietPlan, todayHealthEntry),
    [activeDietPlan, todayHealthEntry],
  );

  const coachReport = useMemo(() => {
    if (!activeProfile) return null;
    return evaluateHealthCoach({
      profile: activeProfile,
      dailyHealth,
      watchWorkouts,
      sessions,
      activeDiet: activeDietPlan,
      activeDay,
    });
  }, [activeProfile, dailyHealth, watchWorkouts, sessions, activeDietPlan, activeDay]);

  const handleCoachAction = (action: CoachQuickAction) => {
    switch (action) {
      case 'activate_deload':
        setSessionDeload(true);
        setTab('entrenar');
        notify('Modo Deload −10% activado para tu sesión de hoy.');
        break;
      case 'open_diet':
        setTab('health');
        setHealthHubSection('diet');
        break;
      case 'open_watch_import':
        setTab('health');
        openHealthImport('shortcut');
        break;
      case 'open_audit':
        setGuideTab('audit');
        setModalMode('audit');
        break;
    }
  };

  const openNewDietModal = () => {
    setEditingDietId(null);
    setDietDraft(null);
    setDietPasteText('');
    setModalMode('diet-upload');
  };

  const openEditDietModal = (plan: DietPlan) => {
    setEditingDietId(plan.id);
    setDietDraft({
      name: plan.name,
      fileName: plan.fileName,
      nutritionist: plan.nutritionist,
      planDate: plan.planDate,
      durationWeeks: plan.durationWeeks,
      goalType: plan.goalType,
      goalLabel: plan.goalLabel,
      targetCalories: plan.targetCalories,
      proteinGrams: plan.proteinGrams,
      carbsGrams: plan.carbsGrams,
      fatGrams: plan.fatGrams,
      macrosEstimatedFromEquivalents: plan.macrosEstimatedFromEquivalents,
      waterTargetLiters: plan.waterTargetLiters,
      meals: plan.meals,
      supplements: plan.supplements,
      freeFoods: plan.freeFoods,
      guidelines: plan.guidelines,
      labStudiesNote: plan.labStudiesNote,
      anthropometry: plan.anthropometry,
      rawExtractedText: plan.rawExtractedText,
    });
    setModalMode('diet-upload');
  };

  const handleDietPdfFile = async (file: File) => {
    setDietParsing(true);
    try {
      const { text, pageCount } = await extractTextFromPdfFile(file);
      const parsed = parseDietText(text, file.name);
      setDietDraft(parsed);
      setEditingDietId(null);
      if (text.trim().length < 40) {
        notify(
          `PDF cargado (${pageCount} pág.) con poco texto seleccionable. Ajusta tus calorías/macros abajo y guarda.`,
        );
      } else {
        notify(
          `PDF analizado (${pageCount} pág.): ${parsed.meals.length} comidas · ${parsed.targetCalories ?? '—'} kcal.`,
        );
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'No se pudo leer el archivo PDF.');
    } finally {
      setDietParsing(false);
    }
  };

  const handleParseDietPaste = () => {
    if (!dietPasteText.trim()) {
      notify('Pega el texto de tu plan nutricional o sube un PDF.');
      return;
    }
    const parsed = parseDietText(dietPasteText);
    setDietDraft(parsed);
    setEditingDietId(null);
    notify(`Plan analizado: ${parsed.meals.length} comidas · ${parsed.targetCalories ?? '—'} kcal.`);
  };

  const handleSaveDietDraft = async () => {
    if (!activeProfile || !dietDraft) return;
    if (editingDietId) {
      await repo.updateDietPlan(editingDietId, {
        name: dietDraft.name,
        nutritionist: dietDraft.nutritionist,
        planDate: dietDraft.planDate,
        durationWeeks: dietDraft.durationWeeks,
        goalType: dietDraft.goalType,
        goalLabel: dietDraft.goalLabel,
        targetCalories: dietDraft.targetCalories,
        proteinGrams: dietDraft.proteinGrams,
        carbsGrams: dietDraft.carbsGrams,
        fatGrams: dietDraft.fatGrams,
        macrosEstimatedFromEquivalents: false,
        waterTargetLiters: dietDraft.waterTargetLiters,
        meals: dietDraft.meals,
        supplements: dietDraft.supplements,
      });
      notify('Metas del plan nutricional actualizadas.');
    } else {
      await repo.saveDietPlan(activeProfile.id, dietDraft, { setActive: true });
      notify(`Dieta "${dietDraft.name}" guardada en ${activeProfile.name}.`);
    }
    await refreshData();
    setHealthHubSection('diet');
    setModalMode('none');
    setDietDraft(null);
    setEditingDietId(null);
  };

  const handleToggleMeal = async (mealId: string) => {
    if (!activeProfile) return;
    await repo.toggleDailyMeal(activeProfile.id, todayDateKey, mealId);
    await refreshData();
  };

  const handleToggleSupplement = async (supp: string) => {
    if (!activeProfile) return;
    await repo.toggleDailySupplement(activeProfile.id, todayDateKey, supp);
    await refreshData();
  };

  const handleAdjustWater = async (delta: number) => {
    if (!activeProfile) return;
    const next = Math.max(0, (todayHealthEntry?.waterLiters ?? 0) + delta);
    await repo.setDailyWaterLiters(activeProfile.id, todayDateKey, next);
    await refreshData();
  };

  const handleToggleFreeDay = async () => {
    if (!activeProfile) return;
    await repo.toggleDailyFreeDay(activeProfile.id, todayDateKey);
    await refreshData();
  };

  const handleCloneTemplate = async (kind: 'beast' | 'hybrid' | 'hunter' | 'raider') => {
    if (!activeProfile) return;
    const tpl =
      kind === 'beast'
        ? createBeastSlayerRoutine(activeProfile.id)
        : kind === 'hybrid'
          ? createTheHybridRoutine(activeProfile.id)
          : kind === 'hunter'
            ? createTheHunterRoutine(activeProfile.id)
            : createRaider2025Routine(activeProfile.id);

    await repo.createRoutine(activeProfile.id, {
      name: `${tpl.name} (${activeProfile.name})`,
      description: tpl.description,
      scheduleNote: tpl.scheduleNote,
      active: true,
      days: tpl.days,
    });
    await refreshData();
    notify(`Plantilla ${tpl.name} clonada al perfil activo.`);
  };

  const openBackup = async (scope: 'all' | 'profile') => {
    if (!activeProfile) return;
    setBackupScope(scope);
    const payload =
      scope === 'all'
        ? await exportAllBackup(repo)
        : await exportProfileBackup(repo, activeProfile.id);
    setBackupText(serializeBackup(payload));
    setModalMode('backup');
  };

  const handleImportJson = async () => {
    try {
      await importBackup(repo, backupText);
      await refreshData();
      setModalMode('none');
      notify('Respaldo JSON importado correctamente.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error al importar JSON.');
    }
  };

  const openSettings = () => {
    if (!activeProfile) return;
    setEditProfileName(activeProfile.name);
    setEditProfileUnit(activeProfile.weightUnit);
    setEditProfileTol(activeProfile.rpeTolerance);
    setEditProfileBw(activeProfile.bodyweight ? String(activeProfile.bodyweight) : '');
    setModalMode('settings');
  };

  const handleSaveProfileSettings = async () => {
    if (!activeProfile) return;
    const bwParsed = parseFloat(editProfileBw);
    await repo.updateProfile(activeProfile.id, {
      name: editProfileName,
      weightUnit: editProfileUnit,
      rpeTolerance: editProfileTol,
      bodyweight: Number.isFinite(bwParsed) && bwParsed > 0 ? bwParsed : undefined,
    });
    await refreshData();
    setModalMode('none');
    notify('Ajustes de perfil guardados.');
  };

  const handleCreateRoutine = async () => {
    if (!activeProfile || !newRoutineName.trim()) return;
    await repo.createRoutine(activeProfile.id, {
      name: newRoutineName.trim(),
      active: true,
      days: [
        {
          id: `day-${Date.now()}`,
          name: newRoutineDay.trim() || 'Día 1',
          order: 1,
          exercises: [],
        },
      ],
    });
    setNewRoutineName('');
    await refreshData();
    setModalMode('none');
    notify('Rutina creada en el perfil activo.');
  };

  const auditCheckedCount = VOLUME_SELF_AUDIT_ITEMS.filter((i) => auditChecks[i.id]).length;

  if (!ready || !activeProfile) {
    return (
      <div className="app-shell">
        <main className="view-container">
          <p className="day-sub">Cargando perfiles y motor RPE…</p>
        </main>
      </div>
    );
  }

  const targetDur = activeDay?.targetDurationMinutes;
  const targetDurLabel = targetDur
    ? targetDur.min === targetDur.max
      ? `${targetDur.min} min`
      : `${targetDur.min}–${targetDur.max} min`
    : '60–90 min';

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-profile">
          <div className="app-mark" aria-label="START">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ transform: 'rotate(-35deg)' }}
            >
              <line x1="6" y1="12" x2="18" y2="12" />
              <rect x="3" y="8" width="3" height="8" rx="1" />
              <rect x="18" y="8" width="3" height="8" rx="1" />
            </svg>
          </div>
          <button
            className="profile-switch"
            type="button"
            title={profiles.length > 1 ? 'Cambiar perfil' : 'Ajustes del perfil'}
            onClick={() => {
              if (profiles.length > 1) {
                void handleQuickProfileSwitch();
              } else {
                openSettings();
              }
            }}
          >
            <span
              className="profile-dot"
              style={{ background: activeProfile.accentColor }}
            />
            <span className="profile-label">{activeProfile.name}</span>
            <span className="unit-tag">{activeProfile.weightUnit}</span>
          </button>
        </div>

        <div className="header-actions">
          <button
            className="icon-btn"
            type="button"
            aria-label="Caja de sugerencias"
            title="Caja de sugerencias y bugs"
            onClick={() => setModalMode('suggestions')}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 18h6" />
              <path d="M10 22h4" />
              <path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z" />
            </svg>
            {pendingSuggestionsCount > 0 && <span className="icon-btn-dot" />}
          </button>
          <button
            className="icon-btn"
            type="button"
            aria-label="Personalizar interfaz"
            title="Modo oscuro/claro y colores"
            onClick={() => setModalMode('theme')}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
              <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
              <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
              <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
              <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" />
            </svg>
          </button>
          <button
            className="icon-btn"
            type="button"
            aria-label="Auditoría y Guía"
            title="Auditoría 7 pts y Guía Beast Slayer"
            onClick={() => {
              setGuideTab('audit');
              setModalMode('audit');
            }}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 11l3 3L22 4" />
              <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
            </svg>
          </button>
          <button
            className="icon-btn"
            type="button"
            aria-label="Respaldo JSON"
            onClick={() => void openBackup('all')}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
          </button>
          <button
            className="icon-btn"
            type="button"
            aria-label="Ajustes"
            onClick={openSettings}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
        </div>
      </header>

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}

      <main className="view-container">
        {!isOnline && (
          <div className="rehydrate-banner" role="status">
            <span>MODO SIN CONEXIÓN</span>
            <span>Guardado local en IndexedDB</span>
          </div>
        )}
        {updateHandler && (
          <div className="rehydrate-banner" role="status">
            <span>Nueva versión lista</span>
            <button
              type="button"
              className="btn-chip"
              style={{ padding: '4px 10px', fontSize: 11 }}
              onClick={() => updateHandler()}
            >
              Actualizar
            </button>
          </div>
        )}
        {tab === 'entrenar' && (
          <section className="view-panel" aria-label="Entrenar">
            {!activeRoutine || !activeDay ? (
              <div className="empty-state">
                <h1 className="day-title">{activeProfile.name}</h1>
                <p className="ex-meta">
                  Este perfil inicia vacío. Crea tu rutina o clona una plantilla precargada.
                </p>
                <div className="inline-row">
                  <button
                    className="btn-primary-green"
                    type="button"
                    onClick={() => setModalMode('new-routine')}
                  >
                    ＋ Crear rutina
                  </button>
                  <button
                    className="btn-chip"
                    type="button"
                    onClick={() => void handleCloneTemplate('hybrid')}
                  >
                    Clonar The Hybrid
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="day-header">
                  <div>
                    <h1 className="day-title">{activeDay.name}</h1>
                    <p className="day-sub">
                      <span className="status-dot" />
                      {activeRoutine.name} · {activeDay.exercises.length} ejercicios · Meta{' '}
                      {targetDurLabel}
                    </p>
                  </div>
                  <button
                    className="day-link-btn"
                    type="button"
                    onClick={() => setTab('rutinas')}
                  >
                    Cambiar →
                  </button>
                </div>

                {coachReport && (
                  <div className={`train-bevel-strip level-${coachReport.readinessLevel}`}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                      <div className="train-bevel-mini-ring">
                        {(() => {
                          const r = 17;
                          const circ = 2 * Math.PI * r;
                          const rec = coachReport.bevel.recoveryPct ?? 0;
                          const off = circ - (Math.max(0, Math.min(100, rec)) / 100) * circ;
                          const stroke =
                            coachReport.readinessLevel === 'recover'
                              ? '#ef4444'
                              : coachReport.readinessLevel === 'moderate'
                                ? '#7160d1'
                                : '#28cd4f';
                          return (
                            <>
                              <svg viewBox="0 0 42 42" aria-hidden="true">
                                <circle
                                  cx="21"
                                  cy="21"
                                  r={r}
                                  fill="none"
                                  stroke="var(--bg-surface)"
                                  strokeWidth="4"
                                />
                                <circle
                                  cx="21"
                                  cy="21"
                                  r={r}
                                  fill="none"
                                  stroke={stroke}
                                  strokeWidth="4"
                                  strokeLinecap="round"
                                  strokeDasharray={circ}
                                  strokeDashoffset={off}
                                />
                              </svg>
                              <span
                                style={{
                                  position: 'absolute',
                                  fontSize: 10,
                                  fontWeight: 700,
                                  color: 'var(--ink-primary)',
                                }}
                              >
                                {coachReport.bevel.recoveryPct ?? '—'}
                              </span>
                            </>
                          );
                        })()}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div className="pr-name" style={{ fontSize: 12 }}>
                          {coachReport.readinessLabel}
                        </div>
                        <div className="pr-meta" style={{ fontSize: 11 }}>
                          {coachReport.trainingGuidance.headline}
                        </div>
                      </div>
                    </div>
                    {coachReport.trainingGuidance.suggestDeloadToggle && !sessionDeload ? (
                      <button
                        type="button"
                        className="btn-chip"
                        style={{
                          padding: '5px 9px',
                          fontSize: 10,
                          borderColor: 'rgba(239, 68, 68, 0.45)',
                          color: '#f87171',
                          whiteSpace: 'nowrap',
                        }}
                        onClick={() => handleCoachAction('activate_deload')}
                      >
                        Deload −10%
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn-chip"
                        style={{ padding: '5px 9px', fontSize: 10, whiteSpace: 'nowrap' }}
                        onClick={() => {
                          setHealthHubSection('coach');
                          setTab('health');
                        }}
                      >
                        Coach →
                      </button>
                    )}
                  </div>
                )}

                <div className="day-pills">
                  {activeRoutine.days.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      className={`day-pill ${d.id === activeDay.id ? 'active' : ''}`}
                      onClick={() => setSelectedDayId(d.id)}
                    >
                      {d.name}
                    </button>
                  ))}
                </div>

                <div className="session-tools-row">
                  <button
                    type="button"
                    className={`tool-pill ${sessionDeload ? 'active-deload' : ''}`}
                    onClick={() => {
                      setSessionDeload((prev) => !prev);
                      notify(
                        !sessionDeload
                          ? 'Modo Descarga activado (-10% carga y menos series, Q6).'
                          : 'Modo Descarga desactivado.',
                      );
                    }}
                  >
                    <span>{sessionDeload ? '●' : '○'}</span>
                    <span>Descarga -10%</span>
                  </button>
                  <button
                    type="button"
                    className="tool-pill"
                    onClick={() => {
                      setGuideTab('audit');
                      setModalMode('audit');
                    }}
                  >
                    <span>Auditoría 7 pts ({auditCheckedCount}/7)</span>
                  </button>
                  <button
                    type="button"
                    className="tool-pill"
                    onClick={() => {
                      setGuideTab('guide');
                      setModalMode('audit');
                    }}
                  >
                    <span>Guía FAQ</span>
                  </button>
                </div>

                <div className="timer-card">
                  <div className="timer-top">
                    <div className="timer-mode-tabs">
                      <button
                        type="button"
                        className={`timer-mode-btn ${timerMode === 'stopwatch' ? 'active' : ''}`}
                        onClick={() => setTimerMode('stopwatch')}
                      >
                        Sesión ({targetDurLabel})
                      </button>
                      <button
                        type="button"
                        className={`timer-mode-btn ${timerMode === 'rest' ? 'active' : ''}`}
                        onClick={() => setTimerMode('rest')}
                      >
                        Descanso
                      </button>
                    </div>
                    <span className="timer-label">
                      {timerMode === 'stopwatch'
                        ? stopwatchRunning
                          ? 'Cronometrando'
                          : 'Tras calentar'
                        : timerRunning
                          ? 'En curso'
                          : timerSec === 0
                            ? 'Listo'
                            : 'Pausa'}
                    </span>
                  </div>

                  {timerMode === 'stopwatch' ? (
                    <>
                      <div className="timer-display">{formatTime(stopwatchSec)}</div>
                      <div className="timer-controls">
                        <button
                          className="btn-primary-green"
                          type="button"
                          onClick={() => setStopwatchRunning((r) => !r)}
                        >
                          {stopwatchRunning ? 'Pausar' : 'Iniciar sesión'}
                        </button>
                        <button
                          className="btn-chip"
                          type="button"
                          onClick={() => {
                            setStopwatchRunning(false);
                            setStopwatchSec(0);
                          }}
                        >
                          Reiniciar
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="timer-display">{formatTime(timerSec)}</div>
                      <div className="timer-controls">
                        <button
                          className="btn-primary-green"
                          type="button"
                          onClick={() => setTimerRunning((r) => !r)}
                        >
                          {timerRunning ? 'Pausar' : 'Iniciar'}
                        </button>
                        <button
                          className="btn-chip"
                          type="button"
                          onClick={() => setTimerSec((s) => Math.max(0, s - 15))}
                        >
                          -15s
                        </button>
                        <button
                          className="btn-chip"
                          type="button"
                          onClick={() => setTimerSec((s) => s + 30)}
                        >
                          +30s
                        </button>
                        <button
                          className="btn-chip"
                          type="button"
                          onClick={() => {
                            setTimerRunning(false);
                            setTimerSec(timerDefault);
                          }}
                        >
                          {formatTime(timerDefault)}
                        </button>
                      </div>
                    </>
                  )}
                </div>

                {activeDay.exercises.map((re, exIdx) => {
                  const rec = recommendations[re.id];
                  const rows = drafts[re.id] ?? [];
                  const workingRows = rows.filter((r) => r.type !== 'warmup');
                  const lastWorkingRow = workingRows[workingRows.length - 1];
                  const brakeActive =
                    rec !== undefined &&
                    rec.suggestedTargetRpe < 10 &&
                    lastWorkingRow !== undefined &&
                    lastWorkingRow.rpe >= 10;

                  const exInfo = exerciseById.get(re.exerciseId);
                  const exName = re.customLabel ?? exInfo?.name ?? re.exerciseId;
                  const isTimedOrCluster =
                    re.progression.type === 'timed_reps' || re.progression.type === 'cluster_set';
                  const isCalisthenics = Boolean(exInfo?.isWeightedCalisthenics);

                  return (
                    <div key={re.id} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {re.rehydrateBefore && (
                        <div className="rehydrate-banner" role="note">
                          <span>RE-HYDRATE / NUTRICIÓN INTRA-ENTRENO</span>
                          <span>Agua · Electrolitos · Carbs</span>
                        </div>
                      )}

                      <article className="exercise-card">
                        <div className="ex-header">
                          <div>
                            <h2 className="ex-name">{exName}</h2>
                            <p className="ex-meta">
                              {re.section ? `${re.section} · ` : ''}
                              RPE {rec?.suggestedTargetRpe ?? 8}
                              {re.restSeconds > 0 ? ` · Descanso ${formatTime(re.restSeconds)}` : ''}
                            </p>
                            <div className="ex-badges">
                              {re.supersetGroup && !re.isCircuit && (
                                <span className="tag-badge superset">
                                  Superserie {re.supersetGroup}
                                </span>
                              )}
                              {re.isCircuit && (
                                <span className="tag-badge circuit">
                                  {re.trackCircuitTime
                                    ? 'CIRCUITO · Anotar tiempo total'
                                    : 'CIRCUIT · Sin descanso'}
                                </span>
                              )}
                              {re.isFloater && (
                                <span className="tag-badge floater">FLOATER</span>
                              )}
                              {isCalisthenics && (
                                <span className="tag-badge">BW + Lastre (Q4)</span>
                              )}
                              {re.alternativeProgression && (
                                <span className="tag-badge">{re.alternativeProgression}</span>
                              )}
                              {re.videoUrl && (
                                <a
                                  href={re.videoUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="tag-badge superset"
                                  style={{ textDecoration: 'none' }}
                                >
                                  Video técnica ↗
                                </a>
                              )}
                            </div>
                          </div>
                          <span className="method-chip">{strategyBadge(re.progression.type)}</span>
                        </div>

                        <div className="ex-action-bar">
                          <button
                            type="button"
                            className="ex-action-btn"
                            aria-label="Subir orden"
                            title="Subir ejercicio"
                            disabled={exIdx === 0}
                            onClick={() => void handleMoveExercise(re.id, -1)}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="ex-action-btn"
                            aria-label="Bajar orden"
                            title="Bajar ejercicio"
                            disabled={exIdx === activeDay.exercises.length - 1}
                            onClick={() => void handleMoveExercise(re.id, 1)}
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            className="ex-action-btn accent"
                            onClick={() => openSwapExerciseModal(re)}
                          >
                            ⇄ Cambiar
                          </button>
                          <button
                            type="button"
                            className="ex-action-btn danger"
                            disabled={activeDay.exercises.length <= 1}
                            onClick={() => void handleRemoveExerciseFromDay(re.id, exName)}
                          >
                            Quitar
                          </button>
                        </div>

                        {re.notes && <p className="rec-note">{re.notes}</p>}
                        {re.floaterRestriction && (
                          <p className="rec-note">{re.floaterRestriction}</p>
                        )}

                        {rec && (
                          <div className="rec-box">
                            <span className="rec-kicker">Motor de progresión</span>
                            <p className="rec-text">{rec.reason}</p>
                            {rec.coachNote && <p className="rec-note">{rec.coachNote}</p>}
                            {rec.suggestVolumeAudit && (
                              <button
                                type="button"
                                className="text-link"
                                style={{ alignSelf: 'flex-start', marginTop: 4 }}
                                onClick={() => {
                                  setGuideTab('audit');
                                  setModalMode('audit');
                                }}
                              >
                                Abrir auditoría de 7 puntos →
                              </button>
                            )}
                          </div>
                        )}

                        {brakeActive && (
                          <div className="rpe-brake-badge" role="status">
                            <span className="brake-dot" />
                            <span>
                              <strong>Freno de seguridad RPE 10 activo:</strong> se mantendrá la
                              carga hasta completar con reserva.
                            </span>
                          </div>
                        )}

                        <div className="set-head">
                          <span />
                          <span>
                            {isCalisthenics && activeProfile.bodyweight
                              ? `Total (${activeProfile.weightUnit})`
                              : `Peso (${activeProfile.weightUnit})`}
                          </span>
                          <span>{isTimedOrCluster ? 'Reps tot.' : 'Reps'}</span>
                          <span>RPE</span>
                          <span />
                        </div>

                        <div className="set-list">
                          {rows.map((row, idx) => {
                            const isWarmup = row.type === 'warmup';
                            const canDeleteRow = isWarmup || workingRows.length > 1;
                            const warmupIdx = isWarmup
                              ? rows.slice(0, idx + 1).filter((r) => r.type === 'warmup').length
                              : 0;
                            return (
                              <div key={row.id}>
                                <div
                                  className={`set-row ${isWarmup ? 'warmup' : ''} ${
                                    row.done ? 'completed' : ''
                                  } ${
                                    !isWarmup &&
                                    row.rpe >= 10 &&
                                    (rec?.suggestedTargetRpe ?? 8) < 10
                                      ? 'rpe-max'
                                      : ''
                                  }`}
                                >
                                  <button
                                    type="button"
                                    className="check-btn"
                                    aria-label={
                                      isWarmup
                                        ? `Completar aproximación ${warmupIdx}`
                                        : 'Completar serie'
                                    }
                                    onClick={() => {
                                      const nextDone = !row.done;
                                      updateDrafts((prev) => ({
                                        ...prev,
                                        [re.id]: (prev[re.id] ?? []).map((item, i) =>
                                          i === idx ? { ...item, done: nextDone } : item,
                                        ),
                                      }));
                                      if (
                                        nextDone &&
                                        !isWarmup &&
                                        re.restSeconds > 0 &&
                                        timerMode === 'rest'
                                      ) {
                                        setTimerDefault(re.restSeconds);
                                        setTimerSec(re.restSeconds);
                                        setTimerRunning(true);
                                      }
                                    }}
                                  >
                                    ✓
                                  </button>
                                  <input
                                    className="set-input"
                                    type="text"
                                    inputMode="decimal"
                                    autoComplete="off"
                                    aria-label={`Peso serie ${idx + 1}`}
                                    placeholder="0"
                                    value={row.weightText}
                                    onFocus={(e) => e.currentTarget.select()}
                                    onChange={(e) => {
                                      const raw = e.target.value.replace(/[^0-9.,]/g, '');
                                      const parsed = parseDecimalInput(raw);
                                      updateDrafts((prev) => {
                                        const list = [...(prev[re.id] ?? [])];
                                        const current = list[idx]!;
                                        const nextWeight = parsed !== null ? parsed : current.weight;
                                        list[idx] = {
                                          ...current,
                                          weightText: raw,
                                          weight: raw.trim() === '' ? 0 : nextWeight,
                                        };
                                        if (
                                          re.progression.type === 'top_set_backoff' &&
                                          current.type === 'top_set' &&
                                          parsed !== null
                                        ) {
                                          const bo = calculateBackoffWeight(
                                            parsed,
                                            activeProfile.weightUnit,
                                            re.progression.backoffPercent,
                                          );
                                          for (let j = 0; j < list.length; j++) {
                                            if (list[j]!.type === 'backoff') {
                                              list[j] = {
                                                ...list[j]!,
                                                weight: bo,
                                                weightText: formatNumInput(bo),
                                              };
                                            }
                                          }
                                        }
                                        return { ...prev, [re.id]: list };
                                      });
                                    }}
                                    onBlur={() => {
                                      updateDrafts((prev) => {
                                        const list = [...(prev[re.id] ?? [])];
                                        const current = list[idx];
                                        if (!current) return prev;
                                        const parsed = parseDecimalInput(current.weightText);
                                        const normalized = parsed !== null ? parsed : 0;
                                        list[idx] = {
                                          ...current,
                                          weight: normalized,
                                          weightText: formatNumInput(normalized),
                                        };
                                        return { ...prev, [re.id]: list };
                                      });
                                    }}
                                  />
                                  <input
                                    className="set-input"
                                    type="text"
                                    inputMode="numeric"
                                    autoComplete="off"
                                    aria-label={`Reps serie ${idx + 1}`}
                                    placeholder="0"
                                    value={row.repsText}
                                    onFocus={(e) => e.currentTarget.select()}
                                    onChange={(e) => {
                                      const raw = e.target.value.replace(/[^0-9]/g, '');
                                      const parsed = parseIntegerInput(raw);
                                      updateDrafts((prev) => ({
                                        ...prev,
                                        [re.id]: (prev[re.id] ?? []).map((item, i) =>
                                          i === idx
                                            ? {
                                                ...item,
                                                repsText: raw,
                                                reps: parsed !== null ? parsed : 0,
                                              }
                                            : item,
                                        ),
                                      }));
                                    }}
                                    onBlur={() => {
                                      updateDrafts((prev) => ({
                                        ...prev,
                                        [re.id]: (prev[re.id] ?? []).map((item, i) => {
                                          if (i !== idx) return item;
                                          const parsed = parseIntegerInput(item.repsText);
                                          const normalized = parsed !== null ? parsed : 0;
                                          return {
                                            ...item,
                                            reps: normalized,
                                            repsText: formatNumInput(normalized),
                                          };
                                        }),
                                      }));
                                    }}
                                  />
                                  {isWarmup ? (
                                    <span className="warmup-pill" style={{ justifyContent: 'center' }}>
                                      A{warmupIdx}
                                    </span>
                                  ) : (
                                    <select
                                      className="rpe-select"
                                      value={row.rpe.toFixed(1)}
                                      onChange={(e) => {
                                        const val = parseFloat(e.target.value) || 8;
                                        updateDrafts((prev) => ({
                                          ...prev,
                                          [re.id]: (prev[re.id] ?? []).map((item, i) =>
                                            i === idx ? { ...item, rpe: val } : item,
                                          ),
                                        }));
                                      }}
                                    >
                                      {RPE_OPTIONS.map((v) => (
                                        <option key={v} value={v.toFixed(1)}>
                                          {v.toFixed(1)}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                  <button
                                    type="button"
                                    className="del-btn"
                                    aria-label="Eliminar serie"
                                    disabled={!canDeleteRow}
                                    onClick={() => {
                                      if (!canDeleteRow) return;
                                      updateDrafts((prev) => ({
                                        ...prev,
                                        [re.id]: (prev[re.id] ?? []).filter((_, i) => i !== idx),
                                      }));
                                    }}
                                  >
                                    ×
                                  </button>
                                </div>

                                <div className="set-subrow">
                                  {isWarmup ? (
                                    <span className="warmup-pill">
                                      Set de Aproximación · no cuenta en volumen/RPE
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      className={`quality-btn ${row.repQuality}`}
                                      onClick={() => {
                                        updateDrafts((prev) => ({
                                          ...prev,
                                          [re.id]: (prev[re.id] ?? []).map((item, i) =>
                                            i === idx
                                              ? {
                                                  ...item,
                                                  repQuality:
                                                    item.repQuality === 'clean' ? 'sloppy' : 'clean',
                                                }
                                              : item,
                                          ),
                                        }));
                                      }}
                                    >
                                      {row.repQuality === 'clean' ? 'Reps limpias' : 'Técnica sucia'}
                                    </button>
                                  )}

                                  {!isWarmup && isTimedOrCluster && (
                                    <label
                                      style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                                    >
                                      <span>Tiempo (s)</span>
                                      <input
                                        className="inline-sec-input"
                                        type="text"
                                        inputMode="numeric"
                                        value={
                                          row.durationText ??
                                          formatNumInput(row.durationSeconds ?? 90)
                                        }
                                        onFocus={(e) => e.currentTarget.select()}
                                        onChange={(e) => {
                                          const raw = e.target.value.replace(/[^0-9]/g, '');
                                          const sec = parseIntegerInput(raw);
                                          updateDrafts((prev) => ({
                                            ...prev,
                                            [re.id]: (prev[re.id] ?? []).map((item, i) =>
                                              i === idx
                                                ? {
                                                    ...item,
                                                    durationText: raw,
                                                    durationSeconds: sec !== null ? sec : 0,
                                                  }
                                                : item,
                                            ),
                                          }));
                                        }}
                                      />
                                    </label>
                                  )}

                                  {!isWarmup && isCalisthenics && activeProfile.bodyweight && (
                                    <span>
                                      BW {activeProfile.bodyweight} +{' '}
                                      {Math.max(
                                        0,
                                        Number((row.weight - activeProfile.bodyweight).toFixed(1)),
                                      )}{' '}
                                      lastre
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        <div className="set-footer">
                          <div className="chips-row">
                            <span className="info-chip highlight">
                              RPE {rec?.suggestedTargetRpe ?? 8}
                            </span>
                            {rec?.suggestedPerSetWeights && (
                              <span className="info-chip">
                                {rec.suggestedPerSetWeights.join(' / ')} {activeProfile.weightUnit}
                              </span>
                            )}
                          </div>
                          <div className="set-footer-actions">
                            <button
                              type="button"
                              className="add-warmup-btn"
                              onClick={() => handleAddWarmupSet(re, rows, rec)}
                            >
                              ＋ Aprox.
                            </button>
                            <button
                              type="button"
                              className="add-set-btn"
                              onClick={() => {
                                const last = workingRows[workingRows.length - 1] ?? rows[rows.length - 1];
                                const nextW = last?.weight ?? 0;
                                const nextR = last?.reps ?? 10;
                                updateDrafts((prev) => ({
                                  ...prev,
                                  [re.id]: [
                                    ...(prev[re.id] ?? []),
                                    {
                                      id: `${re.id}-extra-${Date.now()}`,
                                      type:
                                        re.progression.type === 'top_set_backoff'
                                          ? 'backoff'
                                          : 'working',
                                      label: `S${workingRows.length + 1}`,
                                      weight: nextW,
                                      weightText: formatNumInput(nextW),
                                      reps: nextR,
                                      repsText: formatNumInput(nextR),
                                      rpe: Math.min(8.5, last?.rpe ?? 8.5),
                                      repQuality: 'clean',
                                      done: false,
                                    },
                                  ],
                                }));
                              }}
                            >
                              ＋ Serie
                            </button>
                          </div>
                        </div>
                      </article>
                    </div>
                  );
                })}

                <button
                  type="button"
                  className="add-ex-day-btn"
                  onClick={openAddExerciseModal}
                >
                  ＋ Añadir ejercicio a este día
                </button>

                {activeDay.cardioNote && (
                  <div className="rehydrate-banner" role="note">
                    <span>CARDIO FINAL · ZONA 2</span>
                    <span style={{ textAlign: 'right' }}>{activeDay.cardioNote}</span>
                  </div>
                )}

                {lastSavedInfo && (
                  <div className="saved-session-banner" role="status">
                    <span>
                      ✓ <strong>{lastSavedInfo.dayName}</strong> guardada ({lastSavedInfo.setCount}{' '}
                      series)
                    </span>
                    <button
                      type="button"
                      className="text-link"
                      onClick={() => setTab('historial')}
                    >
                      Ver historial →
                    </button>
                  </div>
                )}

                <button
                  className="btn-primary-green full"
                  type="button"
                  disabled={isSavingSession}
                  onClick={() => void handleSaveSession()}
                >
                  {isSavingSession ? 'Guardando sesión...' : 'Finalizar y guardar sesión'}
                </button>
              </>
            )}
          </section>
        )}

        {tab === 'rutinas' && (
          <section className="view-panel" aria-label="Rutinas">
            <div className="day-header">
              <div>
                <h1 className="day-title">Rutinas y Catálogo</h1>
                <p className="day-sub">
                  {activeProfile.name} · {routines.length} rutina(s) · {exercises.length} ejercicios
                </p>
              </div>
            </div>
            <div className="inline-row">
              <button
                className="btn-primary-green"
                type="button"
                onClick={() => {
                  setGenPreview(null);
                  setGenSeed(0);
                  setGenCustomName('');
                  setModalMode('generate');
                }}
              >
                ✦ Generar Nueva Rutina
              </button>
              <button
                className="btn-chip"
                type="button"
                onClick={() => setModalMode('new-routine')}
              >
                ＋ Rutina manual
              </button>
              <button
                className="btn-chip"
                type="button"
                onClick={() => void handleCloneTemplate('beast')}
              >
                + Beast Slayer
              </button>
              <button
                className="btn-chip"
                type="button"
                onClick={() => void handleCloneTemplate('hybrid')}
              >
                + Hybrid
              </button>
              <button
                className="btn-chip"
                type="button"
                onClick={() => void handleCloneTemplate('hunter')}
              >
                + Hunter
              </button>
            </div>

            {routines.map((r) => (
              <div key={r.id} className="list-card">
                <div className="card-top-row">
                  <div>
                    <h2 className="card-title-sm">{r.name}</h2>
                    <p className="pr-meta">
                      {r.days.length} días · {r.active ? 'Activa' : 'Disponible'}
                    </p>
                  </div>
                  {!r.active && (
                    <button
                      type="button"
                      className="btn-chip"
                      onClick={() => void handleActivateRoutine(r.id)}
                    >
                      Activar
                    </button>
                  )}
                </div>
                {r.scheduleNote && <p className="pr-meta">{r.scheduleNote}</p>}
                {r.days.map((d) => (
                  <div
                    key={d.id}
                    className={`routine-item ${
                      r.active && d.id === selectedDayId ? 'active-day' : ''
                    }`}
                  >
                    <div>
                      <div className="pr-name">{d.name}</div>
                      <div className="pr-meta">
                        {d.exercises.length} ejercicios
                        {d.targetDurationMinutes
                          ? ` · ${d.targetDurationMinutes.min}${
                              d.targetDurationMinutes.max !== d.targetDurationMinutes.min
                                ? `–${d.targetDurationMinutes.max}`
                                : ''
                            } min`
                          : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="text-link"
                      onClick={() => void handleActivateRoutine(r.id, d.id)}
                    >
                      Abrir
                    </button>
                  </div>
                ))}
              </div>
            ))}

            <div className="list-card">
              <div className="card-top-row">
                <div>
                  <h2 className="card-title-sm">Catálogo compartido ({filteredCatalog.length})</h2>
                  <p className="pr-meta">
                    Sin duplicados · Beast Slayer, Hybrid, Hunter, Raider 2025 e Isa_workout
                  </p>
                </div>
              </div>
              <div className="form-grid">
                <input
                  className="field-input"
                  placeholder="Buscar ejercicio..."
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                />
                <select
                  className="field-select"
                  value={catalogMuscle}
                  onChange={(e) => setCatalogMuscle(e.target.value)}
                >
                  <option value="all">Todos los músculos</option>
                  {Object.entries(MUSCLE_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="catalog-list">
                {filteredCatalog.map((ex) => (
                  <div key={ex.id} className="routine-item">
                    <div>
                      <div className="pr-name">{ex.name}</div>
                      <div className="pr-meta">
                        {MUSCLE_LABELS[ex.muscleGroup]} · +{ex.defaultIncrementLb} lb / +
                        {ex.defaultIncrementKg} kg
                        {ex.isWeightedCalisthenics ? ' · BW + Lastre' : ''}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {tab === 'prs' && (
          <section className="view-panel" aria-label="PRs">
            <div className="day-header">
              <div>
                <h1 className="day-title">Scoreboard de PRs</h1>
                <p className="day-sub">{activeProfile.name} · 1RM estimado y mejores marcas</p>
              </div>
            </div>
            <div className="pr-card">
              <div className="pr-list">
                {prs.length === 0 ? (
                  <p className="pr-meta">
                    Aún no hay PRs registrados en este perfil. Guarda tu primera sesión en Entrenar.
                  </p>
                ) : (
                  prs.map((item) => (
                    <div key={`${item.exerciseId}-${item.reps}`} className="pr-row">
                      <div>
                        <div className="pr-name">
                          {exerciseById.get(item.exerciseId)?.name ?? item.exerciseId}
                        </div>
                        <div className="pr-meta">
                          {item.reps}RM · 1RM est. {item.estimated1RM} {item.unit} ·{' '}
                          {formatDate(item.date)}
                        </div>
                      </div>
                      <div className="pr-val">
                        {item.weight} {item.unit}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>
        )}

        {tab === 'health' && (
          <section className="view-panel" aria-label="HealthHub">
            <div className="day-header">
              <div>
                <h1 className="day-title">HealthHub</h1>
                <p className="day-sub">
                  <span className="status-dot" />
                  Apple Watch · Sueño · Dieta · {activeProfile.name}
                </p>
              </div>
              <button
                type="button"
                className="day-link-btn"
                onClick={() =>
                  healthHubSection === 'diet' ? openNewDietModal() : openHealthImport('shortcut')
                }
              >
                {healthHubSection === 'diet' ? '+ Subir PDF' : '+ Importar Watch'}
              </button>
            </div>

            <div className="health-hub-switch" role="tablist" aria-label="Secciones de HealthHub">
              <button
                type="button"
                role="tab"
                aria-selected={healthHubSection === 'coach'}
                className={`health-hub-switch-btn ${healthHubSection === 'coach' ? 'active' : ''}`}
                onClick={() => setHealthHubSection('coach')}
              >
                Coach
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={healthHubSection === 'watch'}
                className={`health-hub-switch-btn ${healthHubSection === 'watch' ? 'active' : ''}`}
                onClick={() => setHealthHubSection('watch')}
              >
                Watch & Sueño
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={healthHubSection === 'diet'}
                className={`health-hub-switch-btn ${healthHubSection === 'diet' ? 'active' : ''}`}
                onClick={() => setHealthHubSection('diet')}
              >
                Dieta {activeDietPlan ? `· ${dietAdherence.adherencePct}%` : ''}
              </button>
            </div>

            {healthHubSection === 'coach' && coachReport && (
              <>
                <div className="bevel-rings-card">
                  <div className="card-top-row" style={{ padding: '0 4px' }}>
                    <div>
                      <div className="pr-name" style={{ fontSize: 14 }}>
                        {coachReport.readinessLabel}
                      </div>
                      <div className="pr-meta" style={{ fontSize: 11 }}>
                        Readiness {coachReport.readinessScore ?? '—'}/100 · {activeProfile.name}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-chip"
                      style={{ padding: '4px 9px', fontSize: 10 }}
                      onClick={() => openHealthImport('shortcut')}
                    >
                      ↻ Sincronizar
                    </button>
                  </div>

                  <div className="bevel-rings-grid">
                    <BevelRing
                      pct={coachReport.bevel.recoveryPct}
                      color={
                        coachReport.readinessLevel === 'recover'
                          ? '#ef4444'
                          : coachReport.readinessLevel === 'moderate'
                            ? '#7160d1'
                            : '#28cd4f'
                      }
                      label="Recuperación"
                      sub={coachReport.pillars.recovery.detail.split(' · ')[0] ?? 'HRV / FC'}
                    />
                    <BevelRing
                      pct={coachReport.bevel.sleepPct}
                      color="#8272d8"
                      label="Sueño"
                      sub={
                        healthOverview.latestHealth?.sleepDurationMinutes !== undefined
                          ? formatMinutesAsHoursMinutes(
                              healthOverview.latestHealth.sleepDurationMinutes,
                            )
                          : 'Meta 7h 30m'
                      }
                    />
                    <BevelRing
                      pct={coachReport.bevel.strainPct}
                      color={
                        coachReport.bevel.strainPct > coachReport.bevel.targetStrainRange.max + 5
                          ? '#f59e0b'
                          : '#28cd4f'
                      }
                      label="Esfuerzo"
                      sub={`Meta ${coachReport.bevel.targetStrainRange.min}–${coachReport.bevel.targetStrainRange.max}%`}
                    />
                  </div>

                  <div className="guide-block" style={{ marginTop: 2 }}>
                    <h4>Directiva de hoy</h4>
                    <p>{coachReport.trainingGuidance.headline}</p>
                    <p style={{ marginTop: 2 }}>{coachReport.trainingGuidance.summary}</p>
                  </div>
                </div>

                <div className="bevel-energy-card">
                  <div className="card-top-row">
                    <div>
                      <div className="pr-name" style={{ fontSize: 13 }}>
                        Energy Bank
                      </div>
                      <div className="pr-meta">
                        {coachReport.bevel.energyBankPct === null
                          ? 'Registra sueño para estimar tu batería diaria'
                          : coachReport.bevel.energyBankTrend === 'charged'
                            ? 'Batería alta · gran reserva para entrenar fuerte'
                            : coachReport.bevel.energyBankTrend === 'steady'
                              ? 'Reserva estable · hidrátate y cumple tus comidas'
                              : coachReport.bevel.energyBankTrend === 'draining'
                                ? 'Desgaste notable · prioriza recuperación post-sesión'
                                : 'Batería baja · prioriza sueño y comida de recuperación'}
                      </div>
                    </div>
                    <span
                      className="pr-name"
                      style={{
                        fontSize: 18,
                        color:
                          coachReport.bevel.energyBankTrend === 'depleted'
                            ? '#f87171'
                            : 'var(--accent-green)',
                      }}
                    >
                      {coachReport.bevel.energyBankPct === null
                        ? '—'
                        : `${coachReport.bevel.energyBankPct}%`}
                    </span>
                  </div>
                  <div className="bevel-battery-track">
                    <div
                      className={`bevel-battery-fill ${
                        coachReport.bevel.energyBankTrend === 'depleted' ||
                        coachReport.bevel.energyBankTrend === 'draining'
                          ? 'low'
                          : ''
                      }`}
                      style={{ width: `${coachReport.bevel.energyBankPct ?? 0}%` }}
                    />
                  </div>
                </div>

                <div className="list-card">
                  <div className="card-top-row" style={{ marginBottom: 4 }}>
                    <h2 className="card-title-sm">Monitor de Salud (vs. base 14d)</h2>
                    <span className="pr-meta">Signos vitales</span>
                  </div>
                  <div className="bevel-monitor-grid">
                    {coachReport.bevel.healthMonitor.map((item) => (
                      <div key={item.key} className="bevel-vital-tile">
                        <div className="bevel-vital-top">
                          <span className="health-metric-label">{item.label}</span>
                          <span className={`bevel-vital-pill ${item.status}`}>
                            {item.statusLabel}
                          </span>
                        </div>
                        <span className="bevel-vital-val">{item.valueLabel}</span>
                        <span className="health-metric-sub">{item.baselineLabel}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="list-card">
                  <div className="card-top-row" style={{ marginBottom: 4 }}>
                    <h2 className="card-title-sm">
                      Recomendaciones del Coach ({coachReport.recommendations.length})
                    </h2>
                  </div>
                  {coachReport.recommendations.map((rec) => (
                    <div key={rec.id} className={`coach-rec-card sev-${rec.severity}`}>
                      <div className="card-top-row">
                        <span className="pr-name" style={{ fontSize: 13 }}>
                          {rec.title}
                        </span>
                        <span className="coach-rec-badge">
                          {rec.severity === 'action'
                            ? 'Acción'
                            : rec.severity === 'warning'
                              ? 'Atención'
                              : rec.severity === 'positive'
                                ? 'Óptimo'
                                : 'Tip'}
                        </span>
                      </div>
                      <p className="pr-meta" style={{ color: 'var(--ink-row)', lineHeight: 1.45 }}>
                        {rec.detail}
                      </p>
                      {rec.quickAction && rec.quickActionLabel && (
                        <div style={{ marginTop: 4 }}>
                          <button
                            type="button"
                            className="btn-chip"
                            style={{ padding: '5px 10px', fontSize: 11 }}
                            onClick={() => handleCoachAction(rec.quickAction!)}
                          >
                            {rec.quickActionLabel} →
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}

            {healthHubSection === 'watch' && (
              <>
                <div className={`health-status-strip status-${healthOverview.sleepStatus}`}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="health-status-dot" />
                    <div>
                      <div className="pr-name" style={{ fontSize: 13 }}>
                        {healthOverview.sleepHeadline}
                      </div>
                      <div className="pr-meta">
                        Sincronizado con tu panel Coach estilo Bevel
                      </div>
                    </div>
                  </div>
                </div>

            <div className="health-metric-grid">
              <div className="health-metric-card">
                <span className="health-metric-label">Sueño (último / 7d)</span>
                <span className="health-metric-value accent-green">
                  {formatMinutesAsHoursMinutes(
                    healthOverview.latestHealth?.sleepDurationMinutes ??
                      healthOverview.avgSleepMinutes7d,
                  )}
                </span>
                <span className="health-metric-sub">
                  {healthOverview.latestHealth?.sleepDeepMinutes ||
                  healthOverview.latestHealth?.sleepRemMinutes
                    ? `Profundo ${healthOverview.latestHealth?.sleepDeepMinutes ?? 0}m · REM ${healthOverview.latestHealth?.sleepRemMinutes ?? 0}m`
                    : healthOverview.avgSleepMinutes7d !== null
                      ? `Prom. 7d: ${formatMinutesAsHoursMinutes(healthOverview.avgSleepMinutes7d)}`
                      : 'Sin registro de sueño'}
                </span>
              </div>

              <div className="health-metric-card">
                <span className="health-metric-label">FC Reposo / HRV</span>
                <span className="health-metric-value">
                  {healthOverview.latestHealth?.restingHeartRate ??
                    healthOverview.avgRestingHr7d ??
                    '—'}
                  {healthOverview.latestHealth?.restingHeartRate ||
                  healthOverview.avgRestingHr7d
                    ? ' bpm'
                    : ''}
                </span>
                <span className="health-metric-sub">
                  HRV:{' '}
                  {healthOverview.latestHealth?.hrvMs ?? healthOverview.avgHrvMs7d ?? '—'}
                  {healthOverview.latestHealth?.hrvMs || healthOverview.avgHrvMs7d ? ' ms' : ''}
                </span>
              </div>

              <div className="health-metric-card">
                <span className="health-metric-label">Apple Watch</span>
                <span className="health-metric-value">
                  {healthOverview.linkedWorkoutsCount}/{healthOverview.totalWatchWorkouts}
                </span>
                <span className="health-metric-sub">
                  vinculados · {healthOverview.recentActiveCalories7d} kcal (7d)
                </span>
              </div>

              <div className="health-metric-card">
                <span className="health-metric-label">Pasos (último / 7d)</span>
                <span className="health-metric-value">
                  {healthOverview.latestHealth?.steps !== undefined
                    ? healthOverview.latestHealth.steps.toLocaleString('es-MX')
                    : healthOverview.avgSteps7d !== null
                      ? healthOverview.avgSteps7d.toLocaleString('es-MX')
                      : '—'}
                </span>
                <span className="health-metric-sub">
                  {healthOverview.latestHealth?.date
                    ? `Día ${healthOverview.latestHealth.date}`
                    : 'Pendiente de sincronizar'}
                </span>
              </div>
            </div>

            <div className="list-card">
              <div className="card-top-row" style={{ marginBottom: 6 }}>
                <h2 className="card-title-sm">Workouts Apple Watch</h2>
                <div style={{ display: 'flex', gap: 6 }}>
                  {healthOverview.unlinkedWorkoutsCount > 0 && sessions.length > 0 && (
                    <button
                      type="button"
                      className="btn-chip"
                      style={{ padding: '4px 9px', fontSize: 11 }}
                      onClick={() => void handleAutoLinkAllWatch()}
                    >
                      Auto-vincular
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-chip"
                    style={{ padding: '4px 9px', fontSize: 11 }}
                    onClick={() => openHealthImport('shortcut')}
                  >
                    + Sincronizar
                  </button>
                </div>
              </div>

              {watchWorkouts.length === 0 ? (
                <div className="guide-block">
                  <h4>Conecta tu Apple Watch en 1 toque</h4>
                  <p>
                    Usa un Atajo de iPhone, sube un archivo de Health Auto Export (`.json`/`.csv`) o
                    `export.xml` de Apple Salud. Cada entrenamiento se vincula automáticamente con
                    tu sesión de START RPE del mismo día.
                  </p>
                  <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                    <button
                      type="button"
                      className="btn-primary-green"
                      style={{ padding: '8px 12px', fontSize: 12 }}
                      onClick={() => openHealthImport('shortcut')}
                    >
                      Configurar Atajo / Importar
                    </button>
                    <button
                      type="button"
                      className="btn-chip"
                      style={{ padding: '8px 12px', fontSize: 12 }}
                      onClick={() => {
                        setHealthManualKind('workout');
                        openHealthImport('manual');
                      }}
                    >
                      Manual
                    </button>
                  </div>
                </div>
              ) : (
                watchWorkouts.map((w) => {
                  const linkedSession = w.linkedSessionId
                    ? sessions.find((s) => s.id === w.linkedSessionId)
                    : undefined;
                  const durationMin = Math.max(1, Math.round(w.durationSeconds / 60));

                  return (
                    <div key={w.id} className="watch-workout-row">
                      <div className="watch-workout-top">
                        <div>
                          <div className="pr-name">{formatWatchActivityLabel(w.activityType)}</div>
                          <div className="pr-meta">
                            {formatDate(w.startedAt)} ·{' '}
                            {new Date(w.startedAt).toLocaleTimeString('es-MX', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                            {w.sourceName ? ` · ${w.sourceName}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="del-btn"
                          onClick={() =>
                            void (async () => {
                              await repo.deleteWatchWorkout(w.id);
                              await refreshData();
                            })()
                          }
                        >
                          ×
                        </button>
                      </div>

                      <div className="watch-telemetry-chips">
                        <span className="watch-chip">{durationMin} min</span>
                        {w.activeCalories !== undefined && (
                          <span className="watch-chip">{w.activeCalories} kcal</span>
                        )}
                        {(w.avgHeartRate !== undefined || w.maxHeartRate !== undefined) && (
                          <span className="watch-chip hr">
                            ♥ {w.avgHeartRate ?? '—'} avg
                            {w.maxHeartRate !== undefined ? ` · ${w.maxHeartRate} max` : ''} bpm
                          </span>
                        )}
                        {w.distanceKm !== undefined && w.distanceKm > 0 && (
                          <span className="watch-chip">{w.distanceKm} km</span>
                        )}
                      </div>

                      <div className="watch-link-bar">
                        {linkedSession ? (
                          <>
                            <span className="watch-linked-pill">
                              ✓ {sessionDayNameById.get(linkedSession.id) ?? 'Sesión'} ·{' '}
                              {formatDate(linkedSession.startedAt)}
                            </span>
                            <button
                              type="button"
                              className="btn-chip"
                              style={{ padding: '4px 8px', fontSize: 10 }}
                              onClick={() => void handleLinkWatchWorkout(w.id, null)}
                            >
                              Desvincular
                            </button>
                          </>
                        ) : (
                          <select
                            className="watch-link-select"
                            aria-label="Vincular con sesión de entrenamiento"
                            value=""
                            onChange={(e) => {
                              const nextId = e.target.value;
                              if (nextId) {
                                void handleLinkWatchWorkout(w.id, nextId);
                              }
                            }}
                          >
                            <option value="">
                              {sessions.length > 0
                                ? 'Vincular con una sesión de START RPE...'
                                : 'Guarda una sesión para vincular este workout'}
                            </option>
                            {sessions.map((s) => (
                              <option key={s.id} value={s.id}>
                                {sessionDayNameById.get(s.id) ?? 'Sesión'} · {formatDate(s.startedAt)}{' '}
                                ({s.sets.length} series)
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="list-card">
              <div className="card-top-row" style={{ marginBottom: 6 }}>
                <h2 className="card-title-sm">Sueño y biometría diaria</h2>
                <button
                  type="button"
                  className="btn-chip"
                  style={{ padding: '4px 9px', fontSize: 11 }}
                  onClick={() => {
                    setHealthManualKind('sleep');
                    openHealthImport('manual');
                  }}
                >
                  + Registrar hoy
                </button>
              </div>

              {dailyHealth.length === 0 ? (
                <p className="pr-meta">
                  Aún no hay registros de sueño para {activeProfile.name}. Importa desde tu Atajo
                  de iPhone o registra tu descanso manualmente.
                </p>
              ) : (
                dailyHealth.slice(0, 14).map((entry) => (
                  <div key={entry.id} className="routine-item">
                    <div>
                      <div className="pr-name">
                        {entry.date} · Sueño {formatMinutesAsHoursMinutes(entry.sleepDurationMinutes)}
                      </div>
                      <div className="pr-meta">
                        {[
                          entry.sleepDeepMinutes !== undefined
                            ? `Profundo ${entry.sleepDeepMinutes}m`
                            : null,
                          entry.sleepRemMinutes !== undefined
                            ? `REM ${entry.sleepRemMinutes}m`
                            : null,
                          entry.restingHeartRate !== undefined
                            ? `FC rep. ${entry.restingHeartRate} bpm`
                            : null,
                          entry.hrvMs !== undefined ? `HRV ${entry.hrvMs} ms` : null,
                          entry.steps !== undefined
                            ? `${entry.steps.toLocaleString('es-MX')} pasos`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' · ') || entry.sourceName || 'Apple Watch'}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="del-btn"
                      onClick={() =>
                        void (async () => {
                          await repo.deleteDailyHealth(entry.id);
                          await refreshData();
                        })()
                      }
                    >
                      ×
                    </button>
                  </div>
                ))
              )}
            </div>
              </>
            )}

            {healthHubSection === 'diet' && (
              <>
                {!activeDietPlan ? (
                  <div className="list-card">
                    <div className="guide-block">
                      <h4>Sube tu plan nutricional en PDF</h4>
                      <p>
                        Extraemos calorías, macros (o equivalentes SMAE), tiempos de comida,
                        suplementos, hidratación y antropometría directamente en tu celular, 100%
                        privado y offline por perfil.
                      </p>
                      <button
                        type="button"
                        className="btn-primary-green"
                        style={{ marginTop: 8, padding: '9px 14px', fontSize: 12 }}
                        onClick={openNewDietModal}
                      >
                        + Subir dieta en PDF
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="list-card">
                      <div className="card-top-row">
                        <div>
                          <div className="pr-name" style={{ fontSize: 15 }}>
                            {activeDietPlan.name}
                          </div>
                          <div className="pr-meta">
                            {[
                              activeDietPlan.goalLabel,
                              activeDietPlan.durationWeeks
                                ? `${activeDietPlan.durationWeeks} semanas`
                                : null,
                              activeDietPlan.nutritionist,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn-chip"
                          style={{ padding: '4px 9px', fontSize: 11 }}
                          onClick={() => openEditDietModal(activeDietPlan)}
                        >
                          Editar metas
                        </button>
                      </div>

                      <div className="macro-grid-4">
                        <div className="macro-pill">
                          <span className="macro-pill-val green">
                            {activeDietPlan.targetCalories
                              ? activeDietPlan.targetCalories.toLocaleString('es-MX')
                              : '—'}
                          </span>
                          <span className="macro-pill-lbl">kcal</span>
                        </div>
                        <div className="macro-pill">
                          <span className="macro-pill-val">
                            {activeDietPlan.proteinGrams !== undefined
                              ? `${activeDietPlan.proteinGrams}g`
                              : '—'}
                          </span>
                          <span className="macro-pill-lbl">Prot</span>
                        </div>
                        <div className="macro-pill">
                          <span className="macro-pill-val">
                            {activeDietPlan.carbsGrams !== undefined
                              ? `${activeDietPlan.carbsGrams}g`
                              : '—'}
                          </span>
                          <span className="macro-pill-lbl">Carbs</span>
                        </div>
                        <div className="macro-pill">
                          <span className="macro-pill-val">
                            {activeDietPlan.fatGrams !== undefined
                              ? `${activeDietPlan.fatGrams}g`
                              : '—'}
                          </span>
                          <span className="macro-pill-lbl">Grasas</span>
                        </div>
                      </div>

                      {activeDietPlan.macrosEstimatedFromEquivalents && (
                        <div className="pr-meta" style={{ marginTop: 6, fontSize: 10 }}>
                          Macros estimados automáticamente de tu tabla de equivalentes SMAE (puedes
                          ajustarlos en “Editar metas”).
                        </div>
                      )}

                      <div style={{ marginTop: 10 }}>
                        <div className="card-top-row">
                          <span className="pr-meta">
                            Adherencia hoy ({todayDateKey}):{' '}
                            <strong style={{ color: 'var(--ink-primary)' }}>
                              {dietAdherence.mealsDone}/{dietAdherence.mealsTotal} comidas ·{' '}
                              {dietAdherence.supplementsDone}/{dietAdherence.supplementsTotal} supl.
                            </strong>
                          </span>
                          <span
                            className="pr-name"
                            style={{ color: 'var(--accent-green)', fontSize: 13 }}
                          >
                            {dietAdherence.adherencePct}%
                          </span>
                        </div>
                        <div className="diet-progress-track">
                          <div
                            className="diet-progress-fill"
                            style={{ width: `${dietAdherence.adherencePct}%` }}
                          />
                        </div>
                      </div>

                      <div className="water-bar">
                        <div>
                          <div className="pr-name" style={{ fontSize: 12 }}>
                            Agua: {dietAdherence.waterLiters.toFixed(1)} /{' '}
                            {dietAdherence.waterTargetLiters} L
                          </div>
                          <div className="pr-meta">Hidratación diaria</div>
                        </div>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <button
                            type="button"
                            className="btn-chip"
                            style={{ padding: '4px 9px', fontSize: 11 }}
                            onClick={() => void handleAdjustWater(-0.5)}
                          >
                            −0.5L
                          </button>
                          <button
                            type="button"
                            className="btn-chip"
                            style={{ padding: '4px 9px', fontSize: 11 }}
                            onClick={() => void handleAdjustWater(0.5)}
                          >
                            +0.5L
                          </button>
                          <button
                            type="button"
                            className={`wizard-chip ${dietAdherence.isFreeDay ? 'selected-violet' : ''}`}
                            style={{ padding: '4px 9px', fontSize: 10 }}
                            onClick={() => void handleToggleFreeDay()}
                          >
                            {dietAdherence.isFreeDay ? '✓ Día libre' : 'Día libre'}
                          </button>
                        </div>
                      </div>
                    </div>

                    {activeDietPlan.meals.length > 0 && (
                      <div className="list-card">
                        <div className="card-top-row" style={{ marginBottom: 6 }}>
                          <h2 className="card-title-sm">Comidas de hoy</h2>
                          <span className="pr-meta">Toca para marcar completada</span>
                        </div>
                        {activeDietPlan.meals.map((meal) => {
                          const isDone = (todayHealthEntry?.completedMealIds ?? []).includes(
                            meal.id,
                          );
                          const isExpanded = expandedMealId === meal.id;
                          const eq = meal.equivalents;
                          const smaeBadges = eq
                            ? [
                                eq.vegetables ? `${eq.vegetables}V` : null,
                                eq.fruits ? `${eq.fruits}F` : null,
                                eq.cereals ? `${eq.cereals}C` : null,
                                eq.protein ? `${eq.protein}P` : null,
                                eq.fats ? `${eq.fats}G` : null,
                              ].filter((x): x is string => Boolean(x))
                            : [];

                          return (
                            <div key={meal.id} className={`diet-meal-card ${isDone ? 'done' : ''}`}>
                              <div className="diet-meal-header">
                                <button
                                  type="button"
                                  className="diet-meal-check-btn"
                                  onClick={() => void handleToggleMeal(meal.id)}
                                >
                                  <span
                                    className="audit-check"
                                    style={
                                      isDone
                                        ? {
                                            background: 'var(--accent-green)',
                                            borderColor: 'var(--accent-green)',
                                            color: '#000',
                                            fontWeight: 700,
                                          }
                                        : undefined
                                    }
                                  >
                                    {isDone ? '✓' : ''}
                                  </span>
                                  <div>
                                    <div className="pr-name">
                                      {meal.name}
                                      {meal.timeWindow ? ` · ${meal.timeWindow}` : ''}
                                    </div>
                                    {smaeBadges.length > 0 && (
                                      <div className="smae-row">
                                        {smaeBadges.map((b) => (
                                          <span key={b} className="smae-chip">
                                            {b}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  className="btn-chip"
                                  style={{ padding: '3px 8px', fontSize: 10 }}
                                  onClick={() =>
                                    setExpandedMealId((prev) =>
                                      prev === meal.id ? null : meal.id,
                                    )
                                  }
                                >
                                  {isExpanded ? 'Ocultar' : 'Ver menú'}
                                </button>
                              </div>

                              {isExpanded && meal.items.length > 0 && (
                                <ul className="diet-meal-items">
                                  {meal.items.map((item, idx) => (
                                    <li key={idx}>• {item}</li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {activeDietPlan.supplements.length > 0 && (
                      <div className="list-card">
                        <div className="card-top-row" style={{ marginBottom: 6 }}>
                          <h2 className="card-title-sm">Suplementos del día</h2>
                          <span className="pr-meta">
                            {dietAdherence.supplementsDone}/{dietAdherence.supplementsTotal}
                          </span>
                        </div>
                        <div className="wizard-chips">
                          {activeDietPlan.supplements.map((supp) => {
                            const taken = (todayHealthEntry?.completedSupplements ?? []).includes(
                              supp,
                            );
                            return (
                              <button
                                key={supp}
                                type="button"
                                className={`wizard-chip ${taken ? 'selected' : ''}`}
                                onClick={() => void handleToggleSupplement(supp)}
                              >
                                {taken ? '✓ ' : ''}
                                {supp}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {(activeDietPlan.freeFoods?.length ||
                      activeDietPlan.guidelines?.length ||
                      activeDietPlan.labStudiesNote ||
                      activeDietPlan.anthropometry) && (
                      <div className="list-card">
                        <h2 className="card-title-sm" style={{ marginBottom: 4 }}>
                          Detalles del plan y antropometría
                        </h2>
                        {activeDietPlan.labStudiesNote && (
                          <div className="guide-block">
                            <h4>Estudios clínicos</h4>
                            <p>{activeDietPlan.labStudiesNote}</p>
                          </div>
                        )}
                        {activeDietPlan.freeFoods && activeDietPlan.freeFoods.length > 0 && (
                          <div className="guide-block">
                            <h4>Alimentos y snacks libres</h4>
                            {activeDietPlan.freeFoods.map((f, i) => (
                              <p key={i}>• {f}</p>
                            ))}
                          </div>
                        )}
                        {activeDietPlan.guidelines && activeDietPlan.guidelines.length > 0 && (
                          <div className="guide-block">
                            <h4>Indicaciones</h4>
                            {activeDietPlan.guidelines.map((g, i) => (
                              <p key={i}>• {g}</p>
                            ))}
                          </div>
                        )}
                        {activeDietPlan.anthropometry && (
                          <div className="guide-block">
                            <h4>
                              Antropometría
                              {activeDietPlan.anthropometry.date
                                ? ` (${activeDietPlan.anthropometry.date})`
                                : ''}
                            </h4>
                            <div className="anthro-grid">
                              {activeDietPlan.anthropometry.waistCm !== undefined && (
                                <div className="anthro-item">
                                  <span>Cintura</span>
                                  <strong>{activeDietPlan.anthropometry.waistCm} cm</strong>
                                </div>
                              )}
                              {activeDietPlan.anthropometry.quadCm !== undefined && (
                                <div className="anthro-item">
                                  <span>Cuádriceps</span>
                                  <strong>{activeDietPlan.anthropometry.quadCm} cm</strong>
                                </div>
                              )}
                              {activeDietPlan.anthropometry.skinfoldsMm &&
                                Object.entries(activeDietPlan.anthropometry.skinfoldsMm).map(
                                  ([k, v]) => (
                                    <div key={k} className="anthro-item">
                                      <span>{k}</span>
                                      <strong>{v} mm</strong>
                                    </div>
                                  ),
                                )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="list-card">
                      <div className="card-top-row" style={{ marginBottom: 4 }}>
                        <h2 className="card-title-sm">Planes guardados ({dietPlans.length})</h2>
                        <button
                          type="button"
                          className="btn-chip"
                          style={{ padding: '4px 9px', fontSize: 11 }}
                          onClick={openNewDietModal}
                        >
                          + Nuevo PDF
                        </button>
                      </div>
                      {dietPlans.map((plan) => (
                        <div key={plan.id} className="routine-item">
                          <div>
                            <div className="pr-name">
                              {plan.name}
                              {plan.active ? ' · Activa' : ''}
                            </div>
                            <div className="pr-meta">
                              {plan.targetCalories ? `${plan.targetCalories} kcal · ` : ''}
                              {plan.meals.length} comidas
                              {plan.planDate ? ` · ${plan.planDate}` : ''}
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            {!plan.active && (
                              <button
                                type="button"
                                className="btn-chip"
                                style={{ padding: '4px 8px', fontSize: 10 }}
                                onClick={() =>
                                  void (async () => {
                                    await repo.setActiveDietPlan(activeProfile.id, plan.id);
                                    await refreshData();
                                  })()
                                }
                              >
                                Activar
                              </button>
                            )}
                            <button
                              type="button"
                              className="del-btn"
                              onClick={() =>
                                void (async () => {
                                  await repo.deleteDietPlan(plan.id);
                                  await refreshData();
                                })()
                              }
                            >
                              ×
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </>
            )}
          </section>
        )}

        {tab === 'historial' && (
          <section className="view-panel" aria-label="Historial">
            <div className="day-header">
              <div>
                <h1 className="day-title">Historial y progreso</h1>
                <p className="day-sub">
                  {activeProfile.name} · {sessions.length} sesiones guardadas
                </p>
              </div>
              {healthOverview.unlinkedWorkoutsCount > 0 && (
                <button
                  type="button"
                  className="day-link-btn"
                  onClick={() => void handleAutoLinkAllWatch()}
                >
                  ⌚ Auto-vincular ({healthOverview.unlinkedWorkoutsCount})
                </button>
              )}
            </div>

            <div className="volume-card">
              <div className="card-top-row">
                <div>
                  <h2 className="card-title-sm">Balance muscular semanal</h2>
                  <p className="pr-meta">
                    Últimos 7 días · {weeklyVolume.sessionCount} sesión(es) ·{' '}
                    {weeklyVolume.totalWorkingSets} series efectivas
                    {weeklyVolume.totalWarmupSets > 0
                      ? ` · ${weeklyVolume.totalWarmupSets} aprox.`
                      : ''}
                  </p>
                </div>
              </div>

              <div className="vol-prio-box">
                <div className="pr-name" style={{ fontSize: 12 }}>
                  Prioridad próxima semana
                </div>
                <p className="pr-meta" style={{ fontSize: 11, color: 'var(--ink-row)' }}>
                  {weeklyVolume.summaryNote}
                </p>
                {weeklyVolume.nextWeekPriorities.length > 0 && (
                  <div className="vol-prio-chips">
                    {weeklyVolume.nextWeekPriorities.map((p) => (
                      <span key={p.muscleGroup} className="vol-prio-chip">
                        ↑ {MUSCLE_LABELS[p.muscleGroup]} ({p.workingSets}/{p.minTarget})
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {weeklyVolume.muscleStats.map((stat) => {
                  const pct = Math.min(
                    100,
                    Math.round((stat.workingSets / Math.max(1, stat.maxTarget)) * 100),
                  );
                  return (
                    <div key={stat.muscleGroup} className="vol-row">
                      <div className="vol-row-head">
                        <span style={{ fontWeight: 600 }}>{MUSCLE_LABELS[stat.muscleGroup]}</span>
                        <span className="pr-meta">
                          <strong style={{ color: 'var(--ink-primary)' }}>
                            {stat.workingSets}
                          </strong>{' '}
                          / {stat.minTarget}–{stat.maxTarget} sets
                        </span>
                      </div>
                      <div className="vol-bar-track">
                        <div
                          className={`vol-bar-fill ${stat.status}`}
                          style={{ width: `${Math.max(stat.workingSets > 0 ? 6 : 0, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="list-card">
              {sessions.length === 0 ? (
                <p className="pr-meta">Todavía no hay sesiones guardadas para este perfil.</p>
              ) : (
                sessions.map((s) => {
                  const linkedWatch = watchBySessionId.get(s.id);
                  return (
                    <div key={s.id} className="routine-item">
                      <div>
                        <div className="pr-name">
                          {sessionDayNameById.get(s.id) ?? 'Sesión'} · {formatDate(s.startedAt)}
                          {s.isDeload ? ' · Descarga -10%' : ''}
                        </div>
                        <div className="pr-meta">
                          {s.sets.length} series · {s.unit}
                          {s.elapsedSeconds ? ` · Duración ${formatTime(s.elapsedSeconds)}` : ''}
                        </div>
                        {linkedWatch ? (
                          <div className="session-watch-badge">
                            <span>⌚ {formatWatchActivityLabel(linkedWatch.activityType)}</span>
                            <span>{Math.max(1, Math.round(linkedWatch.durationSeconds / 60))}m</span>
                            {linkedWatch.activeCalories !== undefined && (
                              <span>{linkedWatch.activeCalories} kcal</span>
                            )}
                            {linkedWatch.avgHeartRate !== undefined && (
                              <span>
                                ♥ {linkedWatch.avgHeartRate}
                                {linkedWatch.maxHeartRate !== undefined
                                  ? `/${linkedWatch.maxHeartRate}`
                                  : ''}{' '}
                                bpm
                              </span>
                            )}
                          </div>
                        ) : healthOverview.unlinkedWorkoutsCount > 0 ? (
                          <button
                            type="button"
                            className="btn-chip"
                            style={{ marginTop: 6, padding: '3px 8px', fontSize: 10 }}
                            onClick={() => setTab('health')}
                          >
                            ⌚ Vincular Apple Watch
                          </button>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        className="del-btn"
                        onClick={() =>
                          void (async () => {
                            await repo.deleteSession(s.id);
                            await refreshData();
                          })()
                        }
                      >
                        ×
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        )}
      </main>

      <nav className="tab-bar-wrap" aria-label="Navegación principal">
        <div className="tab-bar">
          {(
            [
              ['entrenar', 'Entrenar'],
              ['rutinas', 'Rutinas'],
              ['health', 'Health'],
              ['prs', 'PRs'],
              ['historial', 'Historial'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`tab-btn ${tab === id ? 'active' : ''}`}
              onClick={() => setTab(id)}
            >
              <span>{label}</span>
            </button>
          ))}
        </div>
      </nav>

      {modalMode !== 'none' && (
        <div className="modal-backdrop" onClick={() => setModalMode('none')}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="card-top-row">
              <h3 className="card-title-sm">
                {modalMode === 'backup'
                  ? 'Respaldo JSON'
                  : modalMode === 'settings'
                    ? 'Perfiles y ajustes'
                    : modalMode === 'audit'
                      ? 'Auditoría y Guía Beast Slayer'
                      : modalMode === 'generate'
                        ? 'Generar Nueva Rutina'
                        : modalMode === 'health-import'
                          ? 'Importar Apple Watch y Sueño'
                          : modalMode === 'diet-upload'
                            ? editingDietId
                              ? 'Editar metas de dieta'
                              : 'Subir Dieta en PDF'
                            : modalMode === 'suggestions'
                              ? 'Caja de sugerencias'
                              : modalMode === 'theme'
                                ? 'Personalizar interfaz'
                                : modalMode === 'swap-exercise'
                                  ? 'Cambiar ejercicio'
                                  : modalMode === 'add-exercise'
                                    ? 'Añadir ejercicio al día'
                                    : 'Nueva rutina'}
              </h3>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setModalMode('none')}
              >
                ×
              </button>
            </div>

            {modalMode === 'diet-upload' && (
              <>
                {!dietDraft ? (
                  <>
                    <div className="guide-block">
                      <h4>Lectura 100% privada y local en tu celular</h4>
                      <p>
                        Sube el PDF de tu nutriólogo (ej. <code>Dieta_Diciembre.pdf</code>).
                        Detectamos automáticamente calorías, objetivo, tabla de equivalentes SMAE o
                        macros, comidas, suplementos, agua y antropometría.
                      </p>
                    </div>

                    <div className="field-group" style={{ marginTop: 10 }}>
                      <label className="field-label">
                        {dietParsing ? 'Leyendo PDF...' : 'Seleccionar archivo PDF'}
                      </label>
                      <input
                        type="file"
                        accept=".pdf,application/pdf"
                        className="field-input"
                        disabled={dietParsing}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            void handleDietPdfFile(file);
                          }
                        }}
                      />
                    </div>

                    <div className="field-group" style={{ marginTop: 10 }}>
                      <label className="field-label">
                        O pega el texto de tu dieta (WhatsApp / Notas / PDF)
                      </label>
                      <textarea
                        className="backup-textarea"
                        rows={5}
                        placeholder="Ej. Objetivo: Control de grasa 2,150 kcal · Desayuno: ..."
                        value={dietPasteText}
                        onChange={(e) => setDietPasteText(e.target.value)}
                      />
                    </div>

                    <div className="modal-actions">
                      <button
                        type="button"
                        className="btn-primary-green"
                        disabled={dietParsing}
                        onClick={handleParseDietPaste}
                      >
                        Analizar texto
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="field-group">
                      <label className="field-label">Nombre del plan</label>
                      <input
                        className="field-input"
                        value={dietDraft.name}
                        onChange={(e) =>
                          setDietDraft({ ...dietDraft, name: e.target.value })
                        }
                      />
                    </div>

                    <div className="health-form-grid" style={{ marginTop: 8 }}>
                      <div className="field-group">
                        <label className="field-label">Objetivo</label>
                        <select
                          className="field-input"
                          value={dietDraft.goalType}
                          onChange={(e) => {
                            const nextGoal = e.target.value as DietGoalType;
                            setDietDraft({
                              ...dietDraft,
                              goalType: nextGoal,
                              goalLabel: DIET_GOAL_LABELS[nextGoal],
                            });
                          }}
                        >
                          {(Object.entries(DIET_GOAL_LABELS) as [DietGoalType, string][]).map(
                            ([k, lbl]) => (
                              <option key={k} value={k}>
                                {lbl}
                              </option>
                            ),
                          )}
                        </select>
                      </div>

                      <div className="field-group">
                        <label className="field-label">Calorías (kcal)</label>
                        <input
                          type="number"
                          className="field-input"
                          value={dietDraft.targetCalories ?? ''}
                          onChange={(e) =>
                            setDietDraft({
                              ...dietDraft,
                              targetCalories: e.target.value ? Number(e.target.value) : undefined,
                            })
                          }
                        />
                      </div>

                      <div className="field-group">
                        <label className="field-label">Proteína (g)</label>
                        <input
                          type="number"
                          className="field-input"
                          value={dietDraft.proteinGrams ?? ''}
                          onChange={(e) =>
                            setDietDraft({
                              ...dietDraft,
                              proteinGrams: e.target.value ? Number(e.target.value) : undefined,
                            })
                          }
                        />
                      </div>

                      <div className="field-group">
                        <label className="field-label">Carbohidratos (g)</label>
                        <input
                          type="number"
                          className="field-input"
                          value={dietDraft.carbsGrams ?? ''}
                          onChange={(e) =>
                            setDietDraft({
                              ...dietDraft,
                              carbsGrams: e.target.value ? Number(e.target.value) : undefined,
                            })
                          }
                        />
                      </div>

                      <div className="field-group">
                        <label className="field-label">Grasas (g)</label>
                        <input
                          type="number"
                          className="field-input"
                          value={dietDraft.fatGrams ?? ''}
                          onChange={(e) =>
                            setDietDraft({
                              ...dietDraft,
                              fatGrams: e.target.value ? Number(e.target.value) : undefined,
                            })
                          }
                        />
                      </div>

                      <div className="field-group">
                        <label className="field-label">Agua diaria (L)</label>
                        <input
                          type="number"
                          step="0.5"
                          className="field-input"
                          value={dietDraft.waterTargetLiters ?? 2.5}
                          onChange={(e) =>
                            setDietDraft({
                              ...dietDraft,
                              waterTargetLiters: e.target.value ? Number(e.target.value) : 2.5,
                            })
                          }
                        />
                      </div>
                    </div>

                    <div className="guide-block" style={{ marginTop: 10 }}>
                      <h4>Resumen detectado</h4>
                      <p>
                        {dietDraft.meals.length} tiempos de comida · {dietDraft.supplements.length}{' '}
                        suplementos
                        {dietDraft.anthropometry?.waistCm
                          ? ` · Cintura ${dietDraft.anthropometry.waistCm} cm`
                          : ''}
                      </p>
                    </div>

                    <div className="modal-actions" style={{ display: 'flex', gap: 8 }}>
                      {!editingDietId && (
                        <button
                          type="button"
                          className="btn-chip"
                          onClick={() => setDietDraft(null)}
                        >
                          Cambiar PDF
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-primary-green"
                        style={{ flex: 1 }}
                        onClick={() => void handleSaveDietDraft()}
                      >
                        {editingDietId ? 'Guardar cambios' : 'Guardar y activar dieta'}
                      </button>
                    </div>
                  </>
                )}
              </>
            )}

            {modalMode === 'health-import' && (
              <>
                <div className="health-subtabs">
                  {(
                    [
                      ['shortcut', 'Atajo iPhone'],
                      ['file', 'Archivo'],
                      ['manual', 'Manual'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={`health-subtab-btn ${healthModalTab === id ? 'active' : ''}`}
                      onClick={() => setHealthModalTab(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {healthModalTab === 'shortcut' && (
                  <>
                    <div className="guide-block">
                      <h4>Sincronización en 1 toque con Apple Shortcuts</h4>
                      <p>
                        1. Abre <strong>Atajos (Shortcuts)</strong> en tu iPhone y crea un atajo que
                        lea de <strong>Salud</strong> tu último entrenamiento, sueño, FC en reposo y
                        HRV.
                      </p>
                      <p>
                        2. Arma un texto JSON con esa información, codifícalo con{' '}
                        <strong>Codificar URL</strong> y usa <strong>Abrir URL</strong> hacia:
                      </p>
                      <div className="health-code-box">
                        {`${typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : 'https://franballalb.github.io/start-rpe-workout/'}?tab=health&import=<JSON_URL_ENCODED>`}
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                        <button
                          type="button"
                          className="btn-chip"
                          style={{ padding: '5px 10px', fontSize: 11 }}
                          onClick={() => {
                            const baseUrl = `${window.location.origin}${window.location.pathname}?tab=health&import=`;
                            void navigator.clipboard?.writeText(baseUrl);
                            notify('URL base del Atajo copiada.');
                          }}
                        >
                          Copiar URL base
                        </button>
                        <button
                          type="button"
                          className="btn-chip"
                          style={{ padding: '5px 10px', fontSize: 11 }}
                          onClick={() => {
                            void navigator.clipboard?.writeText(APPLE_SHORTCUT_JSON_TEMPLATE);
                            notify('Plantilla JSON copiada.');
                          }}
                        >
                          Copiar plantilla JSON
                        </button>
                        <button
                          type="button"
                          className="btn-chip"
                          style={{ padding: '5px 10px', fontSize: 11 }}
                          onClick={() => setHealthImportText(createSampleAppleWatchPayload())}
                        >
                          Cargar ejemplo hoy
                        </button>
                      </div>
                    </div>

                    <div className="field-group" style={{ marginTop: 10 }}>
                      <label className="field-label">
                        O pega aquí el JSON / CSV de tu Apple Watch
                      </label>
                      <textarea
                        className="backup-textarea"
                        rows={6}
                        placeholder="Pega JSON del Atajo, Health Auto Export o CSV..."
                        value={healthImportText}
                        onChange={(e) => setHealthImportText(e.target.value)}
                      />
                    </div>

                    <div className="modal-actions">
                      <button
                        type="button"
                        className="btn-primary-green"
                        onClick={() => void handleImportHealthText(healthImportText)}
                      >
                        Importar y vincular
                      </button>
                    </div>
                  </>
                )}

                {healthModalTab === 'file' && (
                  <>
                    <div className="guide-block">
                      <h4>Formatos compatibles</h4>
                      <p>
                        • <strong>JSON</strong> de Apple Shortcuts o <em>Health Auto Export</em>{' '}
                        (workouts + sueño + HRV + FC reposo + pasos).
                      </p>
                      <p>
                        • <strong>CSV</strong> de entrenamientos o métricas diarias de sueño/salud.
                      </p>
                      <p>
                        • <strong>XML</strong> de Apple Salud (<code>export.xml</code>, filtra los
                        últimos 90 días localmente sin subir nada a servidores).
                      </p>
                    </div>
                    <div className="field-group" style={{ marginTop: 12 }}>
                      <label className="field-label">Selecciona tu archivo</label>
                      <input
                        type="file"
                        accept=".json,.csv,.xml,application/json,text/csv,text/xml"
                        className="field-input"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            void handleHealthFileUpload(file);
                          }
                        }}
                      />
                    </div>
                  </>
                )}

                {healthModalTab === 'manual' && (
                  <>
                    <div className="wizard-chips" style={{ marginBottom: 10 }}>
                      <button
                        type="button"
                        className={`wizard-chip ${healthManualKind === 'sleep' ? 'selected' : ''}`}
                        onClick={() => setHealthManualKind('sleep')}
                      >
                        Sueño y Biometría
                      </button>
                      <button
                        type="button"
                        className={`wizard-chip ${healthManualKind === 'workout' ? 'selected' : ''}`}
                        onClick={() => setHealthManualKind('workout')}
                      >
                        Workout Apple Watch
                      </button>
                    </div>

                    {healthManualKind === 'sleep' ? (
                      <>
                        <div className="health-form-grid">
                          <div className="field-group">
                            <label className="field-label">Fecha</label>
                            <input
                              type="date"
                              className="field-input"
                              value={manualDate}
                              onChange={(e) => setManualDate(e.target.value)}
                            />
                          </div>
                          <div className="field-group">
                            <label className="field-label">Horas dormidas</label>
                            <input
                              type="number"
                              step="0.1"
                              className="field-input"
                              placeholder="7.5"
                              value={manualSleepHours}
                              onChange={(e) => setManualSleepHours(e.target.value)}
                            />
                          </div>
                          <div className="field-group">
                            <label className="field-label">Profundo (min)</label>
                            <input
                              type="number"
                              className="field-input"
                              placeholder="Opcional"
                              value={manualDeepMin}
                              onChange={(e) => setManualDeepMin(e.target.value)}
                            />
                          </div>
                          <div className="field-group">
                            <label className="field-label">REM (min)</label>
                            <input
                              type="number"
                              className="field-input"
                              placeholder="Opcional"
                              value={manualRemMin}
                              onChange={(e) => setManualRemMin(e.target.value)}
                            />
                          </div>
                          <div className="field-group">
                            <label className="field-label">FC reposo (bpm)</label>
                            <input
                              type="number"
                              className="field-input"
                              placeholder="54"
                              value={manualRestingHr}
                              onChange={(e) => setManualRestingHr(e.target.value)}
                            />
                          </div>
                          <div className="field-group">
                            <label className="field-label">HRV (ms)</label>
                            <input
                              type="number"
                              className="field-input"
                              placeholder="65"
                              value={manualHrv}
                              onChange={(e) => setManualHrv(e.target.value)}
                            />
                          </div>
                        </div>
                        <div className="field-group" style={{ marginTop: 8 }}>
                          <label className="field-label">Pasos del día</label>
                          <input
                            type="number"
                            className="field-input"
                            placeholder="9000"
                            value={manualSteps}
                            onChange={(e) => setManualSteps(e.target.value)}
                          />
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="field-group">
                          <label className="field-label">Tipo de entrenamiento</label>
                          <select
                            className="field-input"
                            value={manualWatchType}
                            onChange={(e) => setManualWatchType(e.target.value)}
                          >
                            <option value="Traditional Strength Training">
                              Entrenamiento de fuerza
                            </option>
                            <option value="Functional Strength Training">Fuerza funcional</option>
                            <option value="HIIT">HIIT / Intervalos</option>
                            <option value="Walking">Caminata (Zona 2)</option>
                            <option value="Running">Carrera</option>
                            <option value="Indoor Cycling">Bici estática</option>
                            <option value="Stair Climbing">Escaladora</option>
                            <option value="Core Training">Core / Abdomen</option>
                          </select>
                        </div>
                        <div className="health-form-grid" style={{ marginTop: 8 }}>
                          <div className="field-group">
                            <label className="field-label">Fecha y hora</label>
                            <input
                              type="datetime-local"
                              className="field-input"
                              value={manualWatchDate}
                              onChange={(e) => setManualWatchDate(e.target.value)}
                            />
                          </div>
                          <div className="field-group">
                            <label className="field-label">Duración (min)</label>
                            <input
                              type="number"
                              className="field-input"
                              value={manualWatchMin}
                              onChange={(e) => setManualWatchMin(e.target.value)}
                            />
                          </div>
                          <div className="field-group">
                            <label className="field-label">Kcal activas</label>
                            <input
                              type="number"
                              className="field-input"
                              placeholder="420"
                              value={manualWatchKcal}
                              onChange={(e) => setManualWatchKcal(e.target.value)}
                            />
                          </div>
                          <div className="field-group">
                            <label className="field-label">FC prom / máx</label>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <input
                                type="number"
                                className="field-input"
                                placeholder="132"
                                value={manualWatchAvgHr}
                                onChange={(e) => setManualWatchAvgHr(e.target.value)}
                              />
                              <input
                                type="number"
                                className="field-input"
                                placeholder="168"
                                value={manualWatchMaxHr}
                                onChange={(e) => setManualWatchMaxHr(e.target.value)}
                              />
                            </div>
                          </div>
                        </div>
                      </>
                    )}

                    <div className="modal-actions">
                      <button
                        type="button"
                        className="btn-primary-green"
                        onClick={() => void handleSaveManualHealth()}
                      >
                        Guardar registro
                      </button>
                    </div>
                  </>
                )}
              </>
            )}

            {modalMode === 'generate' && (
              <>
                {!genPreview ? (
                  <>
                    <div className="field-group">
                      <label className="field-label">1. ¿Cuántos días por semana?</label>
                      <div className="wizard-chips">
                        {[2, 3, 4, 5, 6].map((d) => (
                          <button
                            key={d}
                            type="button"
                            className={`wizard-chip ${genDays === d ? 'selected' : ''}`}
                            onClick={() => setGenDays(d)}
                          >
                            {d} días
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="field-group">
                      <label className="field-label">2. ¿Tiempo disponible por sesión?</label>
                      <div className="wizard-chips">
                        {(
                          Object.entries(DURATION_PRESETS) as [
                            RoutineDurationOption,
                            (typeof DURATION_PRESETS)[RoutineDurationOption],
                          ][]
                        ).map(([key, spec]) => (
                          <button
                            key={key}
                            type="button"
                            className={`wizard-chip ${genDuration === key ? 'selected' : ''}`}
                            onClick={() => setGenDuration(key)}
                          >
                            {spec.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="field-group">
                      <label className="field-label">3. ¿Qué equipo tienes disponible?</label>
                      <div className="wizard-chips" style={{ marginBottom: 6 }}>
                        {Object.entries(EQUIPMENT_PRESETS).map(([key, preset]) => (
                          <button
                            key={key}
                            type="button"
                            className="btn-chip"
                            style={{ padding: '4px 9px', fontSize: 10 }}
                            onClick={() => setGenEquipment([...preset.items])}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                      <div className="wizard-chips">
                        {(
                          [
                            ['barbell', 'Barra'],
                            ['dumbbell', 'Mancuernas'],
                            ['cable', 'Poleas / Cable'],
                            ['machine', 'Máquinas'],
                            ['smith', 'Smith'],
                            ['ez_bar', 'Barra Z'],
                            ['bodyweight', 'Peso corporal'],
                            ['rings', 'Anillas'],
                            ['plate', 'Discos'],
                          ] as [Equipment, string][]
                        ).map(([eq, lbl]) => {
                          const active = genEquipment.includes(eq);
                          return (
                            <button
                              key={eq}
                              type="button"
                              className={`wizard-chip ${active ? 'selected' : ''}`}
                              onClick={() => {
                                setGenEquipment((prev) => {
                                  if (prev.includes(eq)) {
                                    const next = prev.filter((x) => x !== eq);
                                    return next.length > 0 ? next : ['bodyweight'];
                                  }
                                  return [...prev, eq];
                                });
                              }}
                            >
                              {lbl}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="field-group">
                      <label className="field-label">
                        4. Enfoque muscular (elige uno o varios)
                      </label>
                      <div className="wizard-chips">
                        {(Object.entries(FOCUS_LABELS) as [MuscleFocusOption, string][]).map(
                          ([key, label]) => {
                            const active = genFocuses.includes(key);
                            return (
                              <button
                                key={key}
                                type="button"
                                className={`wizard-chip ${
                                  active
                                    ? key === 'fat_loss'
                                      ? 'selected-violet'
                                      : 'selected'
                                    : ''
                                }`}
                                onClick={() =>
                                  setGenFocuses((prev) =>
                                    prev.includes(key)
                                      ? prev.filter((f) => f !== key)
                                      : [...prev, key],
                                  )
                                }
                              >
                                {label}
                              </button>
                            );
                          },
                        )}
                      </div>
                    </div>

                    <div className="field-group">
                      <label className="field-label">Nombre opcional</label>
                      <input
                        className="field-input"
                        placeholder="Automático según tus respuestas"
                        value={genCustomName}
                        onChange={(e) => setGenCustomName(e.target.value)}
                      />
                    </div>

                    <div className="modal-actions">
                      <button
                        type="button"
                        className="btn-primary-green"
                        onClick={() => {
                          const generated = generateRoutineVariation(
                            activeProfile.id,
                            {
                              daysPerWeek: genDays,
                              duration: genDuration,
                              availableEquipment: genEquipment,
                              focuses: genFocuses,
                              customName: genCustomName || undefined,
                              variationSeed: genSeed,
                              baseRoutine: activeRoutine,
                            },
                            exercises,
                          );
                          setGenPreview(generated);
                        }}
                      >
                        Generar variación →
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="rec-box">
                      <span className="rec-kicker">Vista previa · {activeProfile.name}</span>
                      <p className="rec-text">{genPreview.name}</p>
                      {genPreview.description && (
                        <p className="rec-note">{genPreview.description}</p>
                      )}
                    </div>

                    {genPreview.days.map((d) => (
                      <div key={d.id} className="preview-day-box">
                        <div className="card-top-row">
                          <span className="pr-name" style={{ fontWeight: 700 }}>
                            {d.name}
                          </span>
                          <span className="pr-meta">
                            {d.exercises.length} ej. ·{' '}
                            {d.targetDurationMinutes
                              ? `${d.targetDurationMinutes.min}–${d.targetDurationMinutes.max}m`
                              : ''}
                          </span>
                        </div>
                        {d.exercises.map((ex) => (
                          <div key={ex.id} className="pr-meta">
                            • {ex.customLabel ?? ex.exerciseId}{' '}
                            <span style={{ color: '#28cd4f' }}>
                              ({strategyBadge(ex.progression.type)})
                            </span>
                          </div>
                        ))}
                        {d.cardioNote && (
                          <div className="pr-meta" style={{ color: '#28cd4f' }}>
                            ⚡ {d.cardioNote}
                          </div>
                        )}
                      </div>
                    ))}

                    <div className="modal-actions">
                      <button
                        type="button"
                        className="btn-chip"
                        onClick={() => setGenPreview(null)}
                      >
                        ← Ajustar
                      </button>
                      <button
                        type="button"
                        className="btn-chip"
                        onClick={() => {
                          const nextSeed = genSeed + 1;
                          setGenSeed(nextSeed);
                          setGenPreview(
                            generateRoutineVariation(
                              activeProfile.id,
                              {
                                daysPerWeek: genDays,
                                duration: genDuration,
                                availableEquipment: genEquipment,
                                focuses: genFocuses,
                                customName: genCustomName || undefined,
                                variationSeed: nextSeed,
                                baseRoutine: activeRoutine,
                              },
                              exercises,
                            ),
                          );
                        }}
                      >
                        ↻ Otra variación
                      </button>
                      <button
                        type="button"
                        className="btn-primary-green"
                        onClick={() =>
                          void (async () => {
                            await repo.createRoutine(activeProfile.id, {
                              name: genPreview.name,
                              description: genPreview.description,
                              scheduleNote: genPreview.scheduleNote,
                              active: true,
                              days: genPreview.days,
                            });
                            await refreshData();
                            setModalMode('none');
                            setTab('entrenar');
                            notify(`Rutina "${genPreview.name}" guardada y activada.`);
                          })()
                        }
                      >
                        Guardar y activar
                      </button>
                    </div>
                  </>
                )}
              </>
            )}

            {modalMode === 'audit' && (
              <>
                <div className="inline-row">
                  <button
                    type="button"
                    className={`btn-chip ${guideTab === 'audit' ? 'active-opt' : ''}`}
                    onClick={() => setGuideTab('audit')}
                  >
                    Auditoría 7 pts ({auditCheckedCount}/7)
                  </button>
                  <button
                    type="button"
                    className={`btn-chip ${guideTab === 'guide' ? 'active-opt' : ''}`}
                    onClick={() => setGuideTab('guide')}
                  >
                    Guía FAQ & Mochila
                  </button>
                </div>

                {guideTab === 'audit' ? (
                  <>
                    <p className="pr-meta">
                      Q3: Antes de añadir volumen por estancamiento, audita con honestidad estos 7
                      factores:
                    </p>
                    {VOLUME_SELF_AUDIT_ITEMS.map((item) => {
                      const checked = Boolean(auditChecks[item.id]);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`audit-item ${checked ? 'checked' : ''}`}
                          onClick={() =>
                            setAuditChecks((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                          }
                        >
                          <span className="audit-check">{checked ? '✓' : ''}</span>
                          <div>
                            <div className="pr-name">{item.question}</div>
                            <div className="pr-meta">{item.detail}</div>
                          </div>
                        </button>
                      );
                    })}
                    <div className="rec-box">
                      <span className="rec-kicker">Veredicto de volumen</span>
                      <p className="rec-text">
                        {auditCheckedCount === VOLUME_SELF_AUDIT_ITEMS.length
                          ? 'Auditoría 7/7 superada: añade SOLO +1 serie al ejercicio estancado (nunca +2 ni +4).'
                          : `Faltan ${VOLUME_SELF_AUDIT_ITEMS.length - auditCheckedCount} punto(s) por cubrir antes de subir volumen.`}
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="guide-block">
                      <h4>Cronómetro 60–90 min (Tip 1)</h4>
                      <p>{BEAST_SLAYER_GUIDE_TIPS.stopwatch}</p>
                    </div>
                    <div className="guide-block">
                      <h4>Rotación de ejercicios (Q2)</h4>
                      <p>{BEAST_SLAYER_GUIDE_TIPS.movementSwap}</p>
                    </div>
                    <div className="guide-block">
                      <h4>Descarga puntual -10% (Q6)</h4>
                      <p>{BEAST_SLAYER_GUIDE_TIPS.deloadRule}</p>
                    </div>
                    <div className="guide-block">
                      <h4>Técnica con sentido común (Q5)</h4>
                      <p>{BEAST_SLAYER_GUIDE_TIPS.formRule}</p>
                    </div>
                    <div className="guide-block">
                      <h4>Economía de superseries (Tip 3)</h4>
                      <p>{BEAST_SLAYER_GUIDE_TIPS.supersetEconomy}</p>
                    </div>
                    <div className="guide-block">
                      <h4>Esenciales de mochila (Tip 2)</h4>
                      <p>{GYM_BAG_ESSENTIALS.join(' · ')}</p>
                    </div>
                  </>
                )}
              </>
            )}

            {modalMode === 'backup' && (
              <>
                <div className="inline-row">
                  <button
                    type="button"
                    className={`btn-chip ${backupScope === 'all' ? 'active-opt' : ''}`}
                    onClick={() => void openBackup('all')}
                  >
                    Todos los perfiles
                  </button>
                  <button
                    type="button"
                    className={`btn-chip ${backupScope === 'profile' ? 'active-opt' : ''}`}
                    onClick={() => void openBackup('profile')}
                  >
                    Solo perfil activo
                  </button>
                </div>
                <textarea
                  className="modal-textarea"
                  value={backupText}
                  onChange={(e) => setBackupText(e.target.value)}
                />
                <div className="modal-actions">
                  <button
                    type="button"
                    className="btn-chip"
                    onClick={() => {
                      void navigator.clipboard?.writeText(backupText);
                      notify('Respaldo copiado.');
                    }}
                  >
                    Copiar
                  </button>
                  <button
                    type="button"
                    className="btn-primary-green"
                    onClick={() => void handleImportJson()}
                  >
                    Importar JSON
                  </button>
                </div>
              </>
            )}

            {modalMode === 'settings' && (
              <>
                <div className="field-group">
                  <label className="field-label">Nombre</label>
                  <input
                    className="field-input"
                    value={editProfileName}
                    onChange={(e) => setEditProfileName(e.target.value)}
                  />
                </div>
                <div className="form-grid">
                  <div className="field-group">
                    <label className="field-label">Unidad</label>
                    <select
                      className="field-select"
                      value={editProfileUnit}
                      onChange={(e) => setEditProfileUnit(e.target.value as WeightUnit)}
                    >
                      <option value="lb">Libras (lb)</option>
                      <option value="kg">Kilogramos (kg)</option>
                    </select>
                  </div>
                  <div className="field-group">
                    <label className="field-label">Tolerancia RPE</label>
                    <select
                      className="field-select"
                      value={editProfileTol}
                      onChange={(e) => setEditProfileTol(parseFloat(e.target.value))}
                    >
                      <option value={0}>±0.0</option>
                      <option value={0.5}>±0.5</option>
                      <option value={1}>±1.0</option>
                    </select>
                  </div>
                </div>
                <div className="field-group">
                  <label className="field-label">
                    Peso corporal ({editProfileUnit}) — para calistenia lastrada (Q4)
                  </label>
                  <input
                    className="field-input"
                    type="number"
                    step="0.5"
                    placeholder={editProfileUnit === 'lb' ? 'Ej. 175' : 'Ej. 80'}
                    value={editProfileBw}
                    onChange={(e) => setEditProfileBw(e.target.value)}
                  />
                </div>
                <div className="guide-block">
                  <h4>PWA & Modo Offline</h4>
                  <p>
                    Estado: <strong>{isOnline ? 'En línea' : 'Sin conexión (offline)'}</strong> ·{' '}
                    {isStandalone
                      ? 'Instalada en modo app (standalone)'
                      : 'Almacenamiento local IndexedDB activo'}
                  </p>
                  {installPrompt && !isStandalone && (
                    <button
                      type="button"
                      className="btn-primary-green"
                      style={{ marginTop: 6 }}
                      onClick={() =>
                        void (async () => {
                          await installPrompt.prompt();
                          await installPrompt.userChoice;
                          setInstallPrompt(null);
                        })()
                      }
                    >
                      Instalar app en este dispositivo
                    </button>
                  )}
                  {!installPrompt && !isStandalone && isIosSafari() && (
                    <p>
                      En iPhone/iPad: pulsa <strong>Compartir</strong> en Safari y elige{' '}
                      <strong>Añadir a pantalla de inicio</strong>.
                    </p>
                  )}
                  {updateHandler && (
                    <button
                      type="button"
                      className="btn-chip"
                      style={{ marginTop: 6 }}
                      onClick={() => updateHandler()}
                    >
                      Actualizar a nueva versión
                    </button>
                  )}
                </div>
                <div className="modal-actions">
                  <button
                    type="button"
                    className="btn-primary-green"
                    onClick={() => void handleSaveProfileSettings()}
                  >
                    Guardar cambios
                  </button>
                </div>
              </>
            )}

            {modalMode === 'new-routine' && (
              <>
                <div className="field-group">
                  <label className="field-label">Nombre de la rutina</label>
                  <input
                    className="field-input"
                    value={newRoutineName}
                    onChange={(e) => setNewRoutineName(e.target.value)}
                    placeholder="Ej. Full Body / Torso-Pierna"
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">Primer día</label>
                  <input
                    className="field-input"
                    value={newRoutineDay}
                    onChange={(e) => setNewRoutineDay(e.target.value)}
                  />
                </div>
                <div className="modal-actions">
                  <button
                    type="button"
                    className="btn-primary-green"
                    onClick={() => void handleCreateRoutine()}
                  >
                    Crear rutina
                  </button>
                </div>
              </>
            )}

            {modalMode === 'suggestions' && (
              <>
                <p className="pr-meta">
                  Anota bugs o cambios en el momento durante tu entreno y cópialos juntos el día de
                  renovación.
                </p>
                <div className="sug-cat-row">
                  {(
                    [
                      ['bug', 'Bug'],
                      ['mejora', 'Mejora'],
                      ['rutina', 'Rutina'],
                    ] as const
                  ).map(([cat, lbl]) => (
                    <button
                      key={cat}
                      type="button"
                      className={`sug-cat-pill ${sugCategory === cat ? 'active' : ''}`}
                      onClick={() => setSugCategory(cat)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <div className="field-group">
                  <textarea
                    className="modal-textarea"
                    style={{ height: 76, fontFamily: 'inherit', fontSize: 13 }}
                    placeholder="Ej. El ejercicio de hombro debería permitir 4 series, o noté un error en..."
                    value={sugText}
                    onChange={(e) => setSugText(e.target.value)}
                  />
                </div>
                <div className="modal-actions" style={{ justifyContent: 'space-between' }}>
                  <button
                    type="button"
                    className="btn-chip"
                    onClick={() => void handleCopySuggestionsForRenewal()}
                  >
                    Copiar para renovación
                  </button>
                  <button
                    type="button"
                    className="btn-primary-green"
                    disabled={!sugText.trim()}
                    onClick={handleAddSuggestion}
                  >
                    ＋ Guardar nota
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {profileSuggestions.length === 0 ? (
                    <p className="pr-meta">Aún no hay notas guardadas.</p>
                  ) : (
                    profileSuggestions.map((s) => (
                      <div key={s.id} className={`sug-item ${s.resolved ? 'resolved' : ''}`}>
                        <button
                          type="button"
                          className="check-btn"
                          style={
                            s.resolved
                              ? {
                                  background: 'var(--accent-green)',
                                  borderColor: 'var(--accent-green)',
                                  color: 'var(--on-accent, #000)',
                                  flexShrink: 0,
                                }
                              : { flexShrink: 0 }
                          }
                          aria-label="Marcar revisada"
                          onClick={() => handleToggleSuggestion(s.id)}
                        >
                          ✓
                        </button>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div className="pr-name sug-text" style={{ fontSize: 12 }}>
                            {s.text}
                          </div>
                          <div className="pr-meta" style={{ fontSize: 10 }}>
                            {s.category.toUpperCase()} · {formatDate(s.createdAt)}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="del-btn"
                          aria-label="Eliminar nota"
                          onClick={() => handleDeleteSuggestion(s.id)}
                        >
                          ×
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}

            {modalMode === 'theme' && (
              <>
                <div className="field-group">
                  <label className="field-label">Apariencia</label>
                  <div className="theme-mode-grid">
                    <button
                      type="button"
                      className={`theme-mode-btn ${uiTheme.mode === 'dark' ? 'active' : ''}`}
                      onClick={() => setUiTheme((prev) => ({ ...prev, mode: 'dark' }))}
                    >
                      <span>🌙</span>
                      <span>Modo Oscuro</span>
                    </button>
                    <button
                      type="button"
                      className={`theme-mode-btn ${uiTheme.mode === 'light' ? 'active' : ''}`}
                      onClick={() => setUiTheme((prev) => ({ ...prev, mode: 'light' }))}
                    >
                      <span>☀️</span>
                      <span>Modo Claro</span>
                    </button>
                  </div>
                </div>

                <div className="field-group">
                  <label className="field-label">Color principal</label>
                  <div className="swatch-grid">
                    {UI_ACCENT_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        className={`swatch-card ${uiTheme.accentId === preset.id ? 'active' : ''}`}
                        onClick={() => setUiTheme((prev) => ({ ...prev, accentId: preset.id }))}
                      >
                        <span className="swatch-dot" style={{ background: preset.hex }} />
                        <span>{preset.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="guide-block">
                  <h4>Vista previa</h4>
                  <p>
                    Los colores y el modo se guardan automáticamente en este dispositivo sin tocar
                    tus entrenamientos.
                  </p>
                  <button
                    type="button"
                    className="btn-primary-green full"
                    style={{ marginTop: 8 }}
                    onClick={() => setModalMode('none')}
                  >
                    Listo
                  </button>
                </div>
              </>
            )}

            {(modalMode === 'swap-exercise' || modalMode === 'add-exercise') && (
              <>
                {modalMode === 'swap-exercise' && swapTargetRe && (
                  <p className="pr-meta">
                    Sustituyendo{' '}
                    <strong style={{ color: 'var(--ink-primary)' }}>
                      {swapTargetRe.customLabel ??
                        exerciseById.get(swapTargetRe.exerciseId)?.name ??
                        swapTargetRe.exerciseId}
                    </strong>
                    . Tu progreso en los demás ejercicios se conserva intacto.
                  </p>
                )}

                <div className="form-grid">
                  <input
                    className="field-input"
                    placeholder="Buscar ejercicio..."
                    value={pickerSearch}
                    onChange={(e) => setPickerSearch(e.target.value)}
                  />
                  <select
                    className="field-select"
                    value={pickerMuscle}
                    onChange={(e) => setPickerMuscle(e.target.value)}
                  >
                    <option value="all">Todos los músculos</option>
                    {(Object.keys(MUSCLE_LABELS) as MuscleGroup[]).map((m) => (
                      <option key={m} value={m}>
                        {MUSCLE_LABELS[m]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="catalog-pick-list">
                  {pickerFilteredExercises.slice(0, 60).map((ex) => (
                    <button
                      key={ex.id}
                      type="button"
                      className="catalog-pick-row"
                      onClick={() => {
                        if (modalMode === 'swap-exercise') {
                          void handleConfirmSwapExercise(ex);
                        } else {
                          void handleConfirmAddExerciseToDay(ex);
                        }
                      }}
                    >
                      <div>
                        <div className="pr-name" style={{ fontSize: 13 }}>
                          {ex.name}
                        </div>
                        <div className="pr-meta" style={{ fontSize: 11 }}>
                          {MUSCLE_LABELS[ex.muscleGroup]} · {ex.equipment}
                        </div>
                      </div>
                      <span style={{ color: 'var(--accent-green)', fontWeight: 700, fontSize: 12 }}>
                        {modalMode === 'swap-exercise' ? 'Elegir' : '＋ Añadir'}
                      </span>
                    </button>
                  ))}
                  {pickerFilteredExercises.length === 0 && (
                    <p className="pr-meta">
                      No encontramos ese ejercicio en el catálogo. Créalo abajo en un toque:
                    </p>
                  )}
                </div>

                <div className="guide-block">
                  <h4>¿No está en el catálogo? Créalo aquí</h4>
                  <div className="form-grid" style={{ marginTop: 6 }}>
                    <input
                      className="field-input"
                      placeholder="Nombre del ejercicio"
                      value={customExName}
                      onChange={(e) => setCustomExName(e.target.value)}
                    />
                    <select
                      className="field-select"
                      value={customExMuscle}
                      onChange={(e) => setCustomExMuscle(e.target.value as MuscleGroup)}
                    >
                      {(Object.keys(MUSCLE_LABELS) as MuscleGroup[]).map((m) => (
                        <option key={m} value={m}>
                          {MUSCLE_LABELS[m]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    className="btn-primary-green full"
                    style={{ marginTop: 8 }}
                    onClick={() => void handleCreateAndPickCustomExercise()}
                  >
                    {modalMode === 'swap-exercise'
                      ? 'Crear y cambiar ejercicio'
                      : 'Crear y añadir al día'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
