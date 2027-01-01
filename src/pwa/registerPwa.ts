export interface BeforeInstallPromptEventLike extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface PwaRegistrationCallbacks {
  onReadyOffline?: () => void;
  onUpdateAvailable?: (applyUpdate: () => void) => void;
}

export interface WebManifestLike {
  name?: unknown;
  short_name?: unknown;
  start_url?: unknown;
  display?: unknown;
  background_color?: unknown;
  theme_color?: unknown;
  icons?: unknown;
}

/**
 * Valida los campos obligatorios de un Web App Manifest instalable.
 */
export function validateWebManifest(manifest: WebManifestLike): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  if (typeof manifest.name !== 'string' || !manifest.name.trim()) {
    errors.push('Falta "name" en el manifest.');
  }
  if (typeof manifest.short_name !== 'string' || !manifest.short_name.trim()) {
    errors.push('Falta "short_name" en el manifest.');
  }
  if (typeof manifest.start_url !== 'string' || !manifest.start_url.trim()) {
    errors.push('Falta "start_url" en el manifest.');
  }
  if (
    manifest.display !== 'standalone' &&
    manifest.display !== 'fullscreen' &&
    manifest.display !== 'minimal-ui'
  ) {
    errors.push('"display" debe ser "standalone", "fullscreen" o "minimal-ui".');
  }
  if (typeof manifest.theme_color !== 'string' || !manifest.theme_color.startsWith('#')) {
    errors.push('"theme_color" debe ser un color hexadecimal válido.');
  }
  if (typeof manifest.background_color !== 'string' || !manifest.background_color.startsWith('#')) {
    errors.push('"background_color" debe ser un color hexadecimal válido.');
  }
  if (!Array.isArray(manifest.icons) || manifest.icons.length === 0) {
    errors.push('"icons" debe contener al menos un ícono.');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Detecta si la app ya se está ejecutando instalada en modo standalone (iOS / Android / Desktop).
 */
export function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const navStandalone = Boolean(
    (window.navigator as Navigator & { standalone?: boolean }).standalone,
  );
  return mediaStandalone || navStandalone;
}

/**
 * Detecta iOS Safari (donde no existe `beforeinstallprompt` y se instala vía Compartir → Añadir a inicio).
 */
export function isIosSafari(userAgent?: string): boolean {
  const ua = userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const isIos = /iPad|iPhone|iPod/i.test(ua);
  const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua);
  return isIos && isSafari;
}

/**
 * Registra `./sw.js` de forma segura en navegadores compatibles y notifica cuando
 * hay caché offline listo o una actualización pendiente.
 */
export async function registerServiceWorker(
  callbacks: PwaRegistrationCallbacks = {},
  swUrl = './sw.js',
): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }

  try {
    const registration = await navigator.serviceWorker.register(swUrl, {
      scope: './',
      updateViaCache: 'none',
    });
    void registration.update().catch(() => undefined);

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          void registration.update().catch(() => undefined);
        }
      });
    }

    const triggerUpdate = (worker: ServiceWorker | null) => {
      if (!worker) return;
      callbacks.onUpdateAvailable?.(() => {
        worker.postMessage({ type: 'SKIP_WAITING' });
      });
    };

    if (registration.waiting) {
      triggerUpdate(registration.waiting);
    }

    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed') {
          if (navigator.serviceWorker.controller) {
            triggerUpdate(registration.waiting ?? installing);
          } else {
            callbacks.onReadyOffline?.();
          }
        }
      });
    });

    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });

    return registration;
  } catch {
    return null;
  }
}
