/**
 * Cross-browser Fullscreen + Landscape Orientation controller for Android, mobile web, and desktop.
 * Uses native Fullscreen API + Screen Orientation Lock API with graceful fallbacks when hosted inside an iframe.
 */

export interface DisplayState {
  isFullscreen: boolean;
  isPortraitMobile: boolean;
  fullscreenSupported: boolean;
}

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  webkitFullscreenEnabled?: boolean;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

type LockableOrientation = ScreenOrientation & {
  lock?: (orientation: 'landscape' | 'landscape-primary' | 'landscape-secondary' | 'any') => Promise<void>;
  unlock?: () => void;
};

export function isFullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  const el = document.documentElement as FullscreenElement;
  return Boolean(
    (doc.fullscreenEnabled || doc.webkitFullscreenEnabled) &&
      (typeof el.requestFullscreen === 'function' || typeof el.webkitRequestFullscreen === 'function'),
  );
}

export function isDocumentFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

export function isPortraitMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerHeight > window.innerWidth && window.innerWidth < 768;
}

export function getDisplayState(): DisplayState {
  return {
    isFullscreen: isDocumentFullscreen(),
    isPortraitMobile: isPortraitMobileViewport(),
    fullscreenSupported: isFullscreenSupported(),
  };
}

/**
 * Requests browser fullscreen with hidden system navigation chrome and locks orientation to landscape on supporting mobile devices.
 */
export async function requestFullscreenLandscape(): Promise<{
  fullscreen: boolean;
  orientationLocked: boolean;
}> {
  if (typeof document === 'undefined') {
    return { fullscreen: false, orientationLocked: false };
  }

  let fullscreen = isDocumentFullscreen();
  let orientationLocked = false;

  if (!fullscreen) {
    const el = document.documentElement as FullscreenElement;
    try {
      if (typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
        fullscreen = true;
      } else if (typeof el.webkitRequestFullscreen === 'function') {
        await el.webkitRequestFullscreen();
        fullscreen = true;
      }
    } catch {
      fullscreen = isDocumentFullscreen();
    }
  }

  try {
    const orientation = screen.orientation as LockableOrientation | undefined;
    if (orientation && typeof orientation.lock === 'function') {
      await orientation.lock('landscape');
      orientationLocked = true;
    }
  } catch {
    // Desktop browsers or restricted iframes reject orientation.lock; fail silently.
    orientationLocked = false;
  }

  return { fullscreen, orientationLocked };
}

export async function exitFullscreenLandscape(): Promise<void> {
  if (typeof document === 'undefined') return;
  const doc = document as FullscreenDocument;

  try {
    const orientation = screen.orientation as LockableOrientation | undefined;
    if (orientation && typeof orientation.unlock === 'function') {
      orientation.unlock();
    }
  } catch {
    // Ignore orientation unlock restrictions
  }

  try {
    if (doc.fullscreenElement && typeof doc.exitFullscreen === 'function') {
      await doc.exitFullscreen();
    } else if (doc.webkitFullscreenElement && typeof doc.webkitExitFullscreen === 'function') {
      await doc.webkitExitFullscreen();
    }
  } catch {
    // Ignore exit errors
  }
}

export function subscribeDisplayState(onChange: (state: DisplayState) => void): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  const emit = () => onChange(getDisplayState());
  document.addEventListener('fullscreenchange', emit);
  document.addEventListener('webkitfullscreenchange', emit);
  window.addEventListener('resize', emit);
  window.addEventListener('orientationchange', emit);

  return () => {
    document.removeEventListener('fullscreenchange', emit);
    document.removeEventListener('webkitfullscreenchange', emit);
    window.removeEventListener('resize', emit);
    window.removeEventListener('orientationchange', emit);
  };
}
