/**
 * Commercial Android / Google Play Readiness Configuration & Service Contracts.
 *
 * Keeps the codebase cleanly decoupled from development-only features and ready for
 * Capacitor / Trusted Web Activity Android packaging without prematurely introducing
 * ads, IAP paywalls, or third-party tracking SDKs.
 */

export const APP_COMMERCIAL_IDENTITY = {
  appName: 'MICROVERSE: Living Worlds',
  shortName: 'Microverse',
  androidPackageId: 'com.microverse.livingworlds',
  buildChannel: 'operation-genesis',
  versionName: '0.1.0',
  versionCode: 1,
  targetOrientation: 'landscape' as const,
} as const;

export interface PrivacyConsentState {
  analyticsConsented: boolean;
  crashReportingConsented: boolean;
  consentTimestampIso: string | null;
}

export interface CloudSaveProvider {
  readonly providerName: string;
  isAvailable(): boolean;
  uploadSnapshot(serializedJson: string): Promise<{ ok: boolean; error?: string }>;
  downloadLatestSnapshot(): Promise<{ ok: boolean; json?: string; error?: string }>;
}

export interface AnalyticsProvider {
  trackEvent(eventName: string, properties?: Record<string, string | number | boolean>): void;
}

export interface CrashReportingProvider {
  captureException(error: unknown, context?: Record<string, string>): void;
}

export interface BillingProvider {
  isStoreAvailable(): boolean;
}

/**
 * No-op commercial adapters used during Operation Genesis development & offline play.
 */
export const noopCloudSaveProvider: CloudSaveProvider = {
  providerName: 'local-only',
  isAvailable: () => false,
  async uploadSnapshot() {
    return { ok: false, error: 'Cloud save activates in a future release.' };
  },
  async downloadLatestSnapshot() {
    return { ok: false, error: 'Cloud save activates in a future release.' };
  },
};

export const noopAnalyticsProvider: AnalyticsProvider = {
  trackEvent() {
    // Intentionally disabled until user consent & commercial release integration
  },
};

export const noopCrashReportingProvider: CrashReportingProvider = {
  captureException() {
    // Intentionally disabled until Android release packaging
  },
};
