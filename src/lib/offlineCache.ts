import { DEFAULT_PORTAL_CONFIG, mergeOfficialPanchayats } from '../data/defaults';
import type {
  CallingDeskAlertRecord,
  EventResultRecord,
  GuestWelcomeConfig,
  LiveNotice,
  LiveTickerNotice,
  NowPlayingMatchRecord,
  PortalConfig,
  TvStageConfig,
} from '../types/sports';

const STORAGE_KEYS = {
  portalConfig: 'n24p2026_offline_portal_config_v1',
  publishedResults: 'n24p2026_offline_published_results_v1',
  liveNotices: 'n24p2026_offline_live_notices_v1',
  liveTickerNotices: 'n24p2026_offline_live_notices_v2',
  guestWelcome: 'n24p2026_offline_guest_welcome_v1',
  tvStage: 'n24p2026_offline_tv_stage_v1',
  callingDeskAlerts: 'n24p2026_offline_calling_alerts_v1',
  nowPlayingMatches: 'n24p2026_offline_now_playing_v1',
  lastSyncedAt: 'n24p2026_offline_last_synced_v1',
} as const;

interface CachedEnvelope<T> {
  savedAt: string;
  data: T;
}

function serializeTimestampLike(val: unknown): unknown {
  if (!val || typeof val !== 'object') return val;
  if ('toDate' in val && typeof (val as { toDate?: unknown }).toDate === 'function') {
    const date = (val as { toDate: () => Date }).toDate();
    return { seconds: Math.floor(date.getTime() / 1000) };
  }
  if ('seconds' in val && typeof (val as { seconds?: unknown }).seconds === 'number') {
    return { seconds: (val as { seconds: number }).seconds };
  }
  return val;
}

function safeReadEnvelope<T>(key: string): CachedEnvelope<T> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedEnvelope<T>>;
    if (!parsed || typeof parsed.savedAt !== 'string' || parsed.data === undefined) {
      return null;
    }
    return { savedAt: parsed.savedAt, data: parsed.data };
  } catch {
    return null;
  }
}

function safeWriteEnvelope<T>(key: string, data: T): string | null {
  if (typeof window === 'undefined') return null;
  const savedAt = new Date().toISOString();
  try {
    const payload: CachedEnvelope<T> = { savedAt, data };
    window.localStorage.setItem(key, JSON.stringify(payload));
    window.localStorage.setItem(STORAGE_KEYS.lastSyncedAt, savedAt);
    return savedAt;
  } catch {
    return null;
  }
}

export function loadCachedPortalConfig(): PortalConfig {
  const envelope = safeReadEnvelope<Partial<PortalConfig>>(STORAGE_KEYS.portalConfig);
  if (!envelope?.data) return DEFAULT_PORTAL_CONFIG;
  const raw = envelope.data;
  return {
    ...DEFAULT_PORTAL_CONFIG,
    ...raw,
    submissionDeadlineIso:
      typeof raw.submissionDeadlineIso === 'string' && raw.submissionDeadlineIso.trim()
        ? raw.submissionDeadlineIso.trim()
        : DEFAULT_PORTAL_CONFIG.submissionDeadlineIso,
    submissionDeadlineLabel:
      typeof raw.submissionDeadlineLabel === 'string' && raw.submissionDeadlineLabel.trim()
        ? raw.submissionDeadlineLabel.trim()
        : DEFAULT_PORTAL_CONFIG.submissionDeadlineLabel,
    groups: Array.isArray(raw.groups) && raw.groups.length > 0 ? raw.groups : DEFAULT_PORTAL_CONFIG.groups,
    events: Array.isArray(raw.events) && raw.events.length > 0 ? raw.events : DEFAULT_PORTAL_CONFIG.events,
    panchayats: mergeOfficialPanchayats(raw.panchayats),
    committeeMembers: Array.isArray(raw.committeeMembers) ? raw.committeeMembers : [],
    websiteDesigner: typeof raw.websiteDesigner === 'string' ? raw.websiteDesigner : '',
    appDownloadEnabled:
      typeof raw.appDownloadEnabled === 'boolean' ? raw.appDownloadEnabled : DEFAULT_PORTAL_CONFIG.appDownloadEnabled,
    appDownloadUrl:
      typeof raw.appDownloadUrl === 'string' && /^https?:\/\/\S+$/i.test(raw.appDownloadUrl.trim())
        ? raw.appDownloadUrl.trim()
        : DEFAULT_PORTAL_CONFIG.appDownloadUrl,
    appDownloadTitle:
      typeof raw.appDownloadTitle === 'string' && raw.appDownloadTitle.trim()
        ? raw.appDownloadTitle.trim()
        : DEFAULT_PORTAL_CONFIG.appDownloadTitle,
    appDownloadVersion:
      typeof raw.appDownloadVersion === 'string' && raw.appDownloadVersion.trim()
        ? raw.appDownloadVersion.trim()
        : DEFAULT_PORTAL_CONFIG.appDownloadVersion,
    appDownloadNotes:
      typeof raw.appDownloadNotes === 'string' ? raw.appDownloadNotes.trim() : DEFAULT_PORTAL_CONFIG.appDownloadNotes,
    appDownloadUpdatedAt: typeof raw.appDownloadUpdatedAt === 'string' ? raw.appDownloadUpdatedAt.trim() : '',
  };
}

export function saveCachedPortalConfig(config: PortalConfig): string | null {
  return safeWriteEnvelope(STORAGE_KEYS.portalConfig, config);
}

export function loadCachedPublishedResults(): EventResultRecord[] {
  const envelope = safeReadEnvelope<EventResultRecord[]>(STORAGE_KEYS.publishedResults);
  return Array.isArray(envelope?.data) ? envelope.data : [];
}

export function saveCachedPublishedResults(results: EventResultRecord[]): string | null {
  const clean = results.map((r) => ({
    ...r,
    updatedAt: serializeTimestampLike(r.updatedAt),
  }));
  return safeWriteEnvelope(STORAGE_KEYS.publishedResults, clean);
}

export function loadCachedLiveNotices(): LiveNotice[] {
  const envelope = safeReadEnvelope<LiveNotice[]>(STORAGE_KEYS.liveNotices);
  return Array.isArray(envelope?.data) ? envelope.data : [];
}

export function saveCachedLiveNotices(notices: LiveNotice[]): string | null {
  const clean = notices.map((n) => ({
    ...n,
    createdAt: serializeTimestampLike(n.createdAt),
  }));
  return safeWriteEnvelope(STORAGE_KEYS.liveNotices, clean);
}

export function loadCachedCallingDeskAlerts(): CallingDeskAlertRecord[] {
  const envelope = safeReadEnvelope<CallingDeskAlertRecord[]>(STORAGE_KEYS.callingDeskAlerts);
  return Array.isArray(envelope?.data) ? envelope.data : [];
}

export function saveCachedCallingDeskAlerts(alerts: CallingDeskAlertRecord[]): string | null {
  const clean = alerts.map((a) => ({
    ...a,
    createdAt: serializeTimestampLike(a.createdAt),
    updatedAt: serializeTimestampLike(a.updatedAt),
  }));
  return safeWriteEnvelope(STORAGE_KEYS.callingDeskAlerts, clean);
}

export function loadCachedNowPlayingMatches(): NowPlayingMatchRecord[] {
  const envelope = safeReadEnvelope<NowPlayingMatchRecord[]>(STORAGE_KEYS.nowPlayingMatches);
  return Array.isArray(envelope?.data) ? envelope.data : [];
}

export function saveCachedNowPlayingMatches(matches: NowPlayingMatchRecord[]): string | null {
  const clean = matches.map((m) => ({
    ...m,
    startedAt: serializeTimestampLike(m.startedAt),
    updatedAt: serializeTimestampLike(m.updatedAt),
  }));
  return safeWriteEnvelope(STORAGE_KEYS.nowPlayingMatches, clean);
}

export function loadCachedLiveTickerNotices(): LiveTickerNotice[] {
  const envelope = safeReadEnvelope<LiveTickerNotice[]>(STORAGE_KEYS.liveTickerNotices);
  return Array.isArray(envelope?.data) ? envelope.data : [];
}

export function saveCachedLiveTickerNotices(notices: LiveTickerNotice[]): string | null {
  const clean = notices.map((n) => ({
    ...n,
    updatedAt: serializeTimestampLike(n.updatedAt),
  }));
  return safeWriteEnvelope(STORAGE_KEYS.liveTickerNotices, clean);
}

export function loadCachedGuestWelcome(): GuestWelcomeConfig | null {
  const envelope = safeReadEnvelope<GuestWelcomeConfig | null>(STORAGE_KEYS.guestWelcome);
  return envelope?.data && typeof envelope.data === 'object' ? envelope.data : null;
}

export function saveCachedGuestWelcome(welcome: GuestWelcomeConfig | null): string | null {
  if (!welcome) {
    return safeWriteEnvelope(STORAGE_KEYS.guestWelcome, null);
  }
  const clean: GuestWelcomeConfig = {
    ...welcome,
    triggeredAt: serializeTimestampLike(welcome.triggeredAt),
    updatedAt: serializeTimestampLike(welcome.updatedAt),
  };
  return safeWriteEnvelope(STORAGE_KEYS.guestWelcome, clean);
}

export function loadCachedTvStage(): TvStageConfig | null {
  const envelope = safeReadEnvelope<TvStageConfig | null>(STORAGE_KEYS.tvStage);
  return envelope?.data && typeof envelope.data === 'object' ? envelope.data : null;
}

export function saveCachedTvStage(stage: TvStageConfig | null): string | null {
  if (!stage) {
    return safeWriteEnvelope(STORAGE_KEYS.tvStage, null);
  }
  const clean: TvStageConfig = {
    ...stage,
    triggeredAt: serializeTimestampLike(stage.triggeredAt),
    updatedAt: serializeTimestampLike(stage.updatedAt),
  };
  return safeWriteEnvelope(STORAGE_KEYS.tvStage, clean);
}

export function getLastOfflineSyncTime(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(STORAGE_KEYS.lastSyncedAt);
  } catch {
    return null;
  }
}

export function formatSyncTimeLabel(iso: string | null): string {
  if (!iso) return 'Built-in default schedule';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Saved on this device';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}
