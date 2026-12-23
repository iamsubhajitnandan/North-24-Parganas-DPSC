import { useEffect, useRef, useState } from 'react';
import {
  Award,
  Check,
  Copy,
  ExternalLink,
  Globe,
  ImagePlus,
  Loader2,
  MonitorPlay,
  Play,
  Save,
  Square,
  Trash2,
  Trophy,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { useFirebase } from '../context/FirebaseContext';
import { useToast } from '../context/ToastContext';
import { db, handleFirestoreError } from '../lib/firebase';
import { compressImageToTargetKb, compressStageLogo } from '../lib/imageCompression';
import { OperationType, type TvStageConfig, type TvStageDisplayMode } from '../types/sports';

const DEFAULT_WEBSITE_URL = 'https://www.n24pgsdpsc.in';
const DEFAULT_TV_URL = 'https://www.n24pgsdpsc.in/result?tv=true';

const MODE_LABELS: Record<TvStageDisplayMode, string> = {
  banner: 'Pre-Match Standby Banner',
  official_logo_launch: 'Official Logo Launch',
  sports_logo_launch: 'Sports Logo Launch',
  website_launch: 'Website Launch',
  match_live: 'Live Game Scoreboard',
};

export function TvStageControlPanel({ compact = false }: { compact?: boolean }) {
  const { user, tvStage, portalConfig } = useFirebase();
  const { showToast } = useToast();

  const [bannerImageUrl, setBannerImageUrl] = useState('');
  const [bannerTitle, setBannerTitle] = useState('');
  const [bannerSubtitle, setBannerSubtitle] = useState('');

  const [officialLogoUrl, setOfficialLogoUrl] = useState('');
  const [officialLogoTitle, setOfficialLogoTitle] = useState('District Primary School Council');
  const [officialLogoSubtitle, setOfficialLogoSubtitle] = useState('North 24 Parganas · Official Council Emblem');

  const [sportsLogoUrl, setSportsLogoUrl] = useState('');
  const [sportsLogoTitle, setSportsLogoTitle] = useState(
    portalConfig.seasonLabel || '42nd Annual Sports Meet 2026'
  );
  const [sportsLogoSubtitle, setSportsLogoSubtitle] = useState(
    'District Primary School Council · North 24 Parganas'
  );

  const [websiteUrl, setWebsiteUrl] = useState(DEFAULT_WEBSITE_URL);
  const [websiteTitle, setWebsiteTitle] = useState('Official Digital Portal Launched');
  const [websiteSubtitle, setWebsiteSubtitle] = useState(
    'District Primary School Council · North 24 Parganas'
  );

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const hydratedRef = useRef(false);

  // Hydrate editable fields from live Firestore doc once (and sync images if updated remotely)
  useEffect(() => {
    if (!tvStage) return;
    if (!hydratedRef.current) {
      hydratedRef.current = true;
      setBannerImageUrl(tvStage.bannerImageUrl || '');
      setBannerTitle(tvStage.bannerTitle || '');
      setBannerSubtitle(tvStage.bannerSubtitle || '');
      setOfficialLogoUrl(tvStage.officialLogoUrl || '');
      if (tvStage.officialLogoTitle) setOfficialLogoTitle(tvStage.officialLogoTitle);
      if (tvStage.officialLogoSubtitle) setOfficialLogoSubtitle(tvStage.officialLogoSubtitle);
      setSportsLogoUrl(tvStage.sportsLogoUrl || '');
      if (tvStage.sportsLogoTitle) setSportsLogoTitle(tvStage.sportsLogoTitle);
      if (tvStage.sportsLogoSubtitle) setSportsLogoSubtitle(tvStage.sportsLogoSubtitle);
      setWebsiteUrl(tvStage.websiteUrl || DEFAULT_WEBSITE_URL);
      if (tvStage.websiteTitle) setWebsiteTitle(tvStage.websiteTitle);
      if (tvStage.websiteSubtitle) setWebsiteSubtitle(tvStage.websiteSubtitle);
    }
  }, [tvStage]);

  const activeMode: TvStageDisplayMode = tvStage?.activeMode ?? 'banner';
  const gameStarted = Boolean(tvStage?.gameStarted);

  const buildPayload = (overrides?: Partial<TvStageConfig>) => {
    const cleanUrl = (overrides?.websiteUrl ?? websiteUrl).trim() || DEFAULT_WEBSITE_URL;
    if (!/^https?:\/\/\S+$/i.test(cleanUrl)) {
      throw new Error('Website URL must start with https:// or http:// (e.g. https://www.n24pgsdpsc.in).');
    }

    return {
      activeMode: overrides?.activeMode ?? activeMode,
      gameStarted: overrides?.gameStarted ?? gameStarted,
      bannerImageUrl: (overrides?.bannerImageUrl ?? bannerImageUrl).trim(),
      bannerTitle: (overrides?.bannerTitle ?? bannerTitle).trim().slice(0, 160),
      bannerSubtitle: (overrides?.bannerSubtitle ?? bannerSubtitle).trim().slice(0, 240),
      officialLogoUrl: (overrides?.officialLogoUrl ?? officialLogoUrl).trim(),
      officialLogoTitle: (overrides?.officialLogoTitle ?? officialLogoTitle).trim().slice(0, 160),
      officialLogoSubtitle: (overrides?.officialLogoSubtitle ?? officialLogoSubtitle).trim().slice(0, 240),
      sportsLogoUrl: (overrides?.sportsLogoUrl ?? sportsLogoUrl).trim(),
      sportsLogoTitle: (overrides?.sportsLogoTitle ?? sportsLogoTitle).trim().slice(0, 160),
      sportsLogoSubtitle: (overrides?.sportsLogoSubtitle ?? sportsLogoSubtitle).trim().slice(0, 240),
      websiteUrl: cleanUrl.slice(0, 200),
      websiteTitle: (overrides?.websiteTitle ?? websiteTitle).trim().slice(0, 160),
      websiteSubtitle: (overrides?.websiteSubtitle ?? websiteSubtitle).trim().slice(0, 240),
      triggeredAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      updatedBy: user?.uid || 'admin',
    };
  };

  const commitStage = async (
    actionKey: string,
    overrides: Partial<TvStageConfig>,
    successTitle: string,
    successMessage: string
  ) => {
    if (!user) return;
    setBusyAction(actionKey);
    try {
      const payload = buildPayload(overrides);
      await setDoc(doc(db, 'settings', 'tv_stage'), payload);
      showToast({ title: successTitle, message: successMessage });
    } catch (err) {
      if (err instanceof Error && err.message.includes('Website URL must start')) {
        showToast({ title: 'Invalid Website URL', message: err.message, variant: 'warning' });
      } else {
        handleFirestoreError(err, OperationType.WRITE, 'settings/tv_stage');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleUploadBanner = async (file: File | undefined) => {
    if (!file) return;
    setBusyAction('upload_banner');
    try {
      const compressed = await compressImageToTargetKb(file, {
        maxDimension: 1280,
        maxKb: 250,
        initialQuality: 0.85,
      });
      setBannerImageUrl(compressed.dataUrl);
      await commitStage(
        'upload_banner',
        {
          bannerImageUrl: compressed.dataUrl,
          // Keep banner live automatically if game hasn't started or already on banner mode
          activeMode: !gameStarted || activeMode === 'banner' ? 'banner' : activeMode,
        },
        'Banner Uploaded & Synced',
        !gameStarted
          ? `Banner (${compressed.approxKb} KB) is now showing live on the big screen.`
          : `Banner (${compressed.approxKb} KB) saved. Click "Show Banner" to display it on screen.`
      );
    } catch (err) {
      showToast({
        title: 'Banner Upload Failed',
        message: err instanceof Error ? err.message : 'Unable to compress banner image.',
        variant: 'error',
      });
      setBusyAction(null);
    }
  };

  const handleUploadOfficialLogo = async (file: File | undefined) => {
    if (!file) return;
    setBusyAction('upload_official');
    try {
      const compressed = await compressStageLogo(file, { maxDimension: 560, maxKb: 160 });
      setOfficialLogoUrl(compressed.dataUrl);
      await commitStage(
        'upload_official',
        { officialLogoUrl: compressed.dataUrl },
        'DPSC Official Logo Saved',
        `Saved at ${compressed.approxKb} KB. Click "Official Logo Launching" to unveil it on the big screen.`
      );
    } catch (err) {
      showToast({
        title: 'Logo Upload Failed',
        message: err instanceof Error ? err.message : 'Unable to compress logo image.',
        variant: 'error',
      });
      setBusyAction(null);
    }
  };

  const handleUploadSportsLogo = async (file: File | undefined) => {
    if (!file) return;
    setBusyAction('upload_sports');
    try {
      const compressed = await compressStageLogo(file, { maxDimension: 560, maxKb: 160 });
      setSportsLogoUrl(compressed.dataUrl);
      await commitStage(
        'upload_sports',
        { sportsLogoUrl: compressed.dataUrl },
        'Sports Logo Saved',
        `Saved at ${compressed.approxKb} KB. Click "Sports Logo Launching" to unveil it on the big screen.`
      );
    } catch (err) {
      showToast({
        title: 'Logo Upload Failed',
        message: err instanceof Error ? err.message : 'Unable to compress logo image.',
        variant: 'error',
      });
      setBusyAction(null);
    }
  };

  const handleCopyTvUrl = async () => {
    try {
      await navigator.clipboard.writeText(DEFAULT_TV_URL);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      showToast({ title: 'Copy Failed', message: DEFAULT_TV_URL, variant: 'info' });
    }
  };

  return (
    <div className="space-y-5">
      {/* Live Status & Game Start Switch */}
      <div className="rounded-xl bg-[#0F172A] text-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Big Screen Control · Live Sync
            </p>
            <h3 className="font-display text-lg font-bold text-white">
              Currently Showing: {MODE_LABELS[activeMode]}
            </h3>
            <p className="text-xs text-slate-300">
              {gameStarted
                ? 'Game is started — Calling Desk, Now Playing, Results, and Medal Tally menus are visible.'
                : 'Pre-match standby active — Calling Desk, Now Playing, and Results are hidden until you click Start Game.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyTvUrl()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-semibold text-slate-100 cursor-pointer"
            >
              {copiedUrl ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
              {copiedUrl ? 'Copied' : 'Copy TV Link'}
            </button>
            <a
              href="/result?tv=true"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
            >
              <ExternalLink className="size-3.5" />
              Open Big Screen
            </a>
          </div>
        </div>

        {/* Game Start / Stop + Ceremonial One-Click Triggers */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-2 border-t border-slate-700/80">
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() =>
              void commitStage(
                'mode_banner',
                { activeMode: 'banner', gameStarted: false },
                'Pre-Match Banner Active',
                'Calling Desk, Now Playing, and Results are hidden. Showing your uploaded banner on big screen.'
              )
            }
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50 ${
              activeMode === 'banner' && !gameStarted
                ? 'bg-white text-slate-950 border-white'
                : 'bg-slate-800/90 text-slate-100 border-slate-600 hover:border-amber-400'
            }`}
          >
            <MonitorPlay className="size-4 shrink-0" />
            <span>Standby Banner</span>
          </button>

          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() =>
              void commitStage(
                'mode_official_logo',
                { activeMode: 'official_logo_launch' },
                'Official Logo Launching Live',
                'Unveiling the DPSC Official Logo on /result?tv=true.'
              )
            }
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50 ${
              activeMode === 'official_logo_launch'
                ? 'bg-amber-400 text-slate-950 border-amber-300'
                : 'bg-slate-800/90 text-amber-200 border-amber-400/50 hover:bg-amber-500/20'
            }`}
          >
            <Award className="size-4 shrink-0" />
            <span>Official Logo Launch</span>
          </button>

          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() =>
              void commitStage(
                'mode_sports_logo',
                { activeMode: 'sports_logo_launch' },
                'Sports Logo Launching Live',
                'Unveiling the 42nd Annual Sports Logo on /result?tv=true.'
              )
            }
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50 ${
              activeMode === 'sports_logo_launch'
                ? 'bg-saffron text-white border-orange-300'
                : 'bg-slate-800/90 text-orange-200 border-orange-400/50 hover:bg-orange-500/20'
            }`}
          >
            <Trophy className="size-4 shrink-0" />
            <span>Sports Logo Launch</span>
          </button>

          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() =>
              void commitStage(
                'mode_website',
                { activeMode: 'website_launch' },
                'Website Launch Live',
                `Unveiling ${websiteUrl || DEFAULT_WEBSITE_URL} with countdown & fireworks on big screen.`
              )
            }
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50 ${
              activeMode === 'website_launch'
                ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                : 'bg-slate-800/90 text-cyan-200 border-cyan-400/50 hover:bg-cyan-500/20'
            }`}
          >
            <Globe className="size-4 shrink-0" />
            <span>Website Launch</span>
          </button>

          {gameStarted && activeMode === 'match_live' ? (
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() =>
                void commitStage(
                  'stop_game',
                  { gameStarted: false, activeMode: 'banner' },
                  'Returned to Pre-Match Banner',
                  'Calling Desk, Now Playing, and Results are now hidden from the big screen.'
                )
              }
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white border border-rose-400 cursor-pointer disabled:opacity-50"
            >
              <Square className="size-3.5 shrink-0" />
              <span>Stop / Hide Game</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() =>
                void commitStage(
                  'start_game',
                  { gameStarted: true, activeMode: 'match_live' },
                  'Game Started — Scoreboard Live',
                  'Calling Desk, Now Playing, Official Results, and Medal Tally are now live.'
                )
              }
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-400 cursor-pointer disabled:opacity-50"
            >
              <Play className="size-3.5 shrink-0" />
              <span>Start Game</span>
            </button>
          )}
        </div>
      </div>

      {/* Upload & Launch Settings Cards */}
      <div className={`grid grid-cols-1 ${compact ? '' : 'lg:grid-cols-2'} gap-4`}>
        {/* 1. Pre-Match Standby Banner */}
        <div className="bg-white border border-line rounded-xl p-4 sm:p-5 space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h4 className="font-display text-sm font-bold text-ochre-deep">
                1. Pre-Match Standby Banner Image
              </h4>
              <p className="text-xs text-ink-muted">
                Shown full-screen before match start. Uploading auto-syncs live to /result?tv=true.
              </p>
            </div>
            {bannerImageUrl && (
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => {
                  setBannerImageUrl('');
                  void commitStage(
                    'remove_banner',
                    { bannerImageUrl: '' },
                    'Banner Removed',
                    'Showing default DPSC welcome slate while in standby mode.'
                  );
                }}
                className="p-1.5 rounded-lg text-red-700 hover:bg-red-50 cursor-pointer shrink-0"
                title="Remove banner image"
              >
                <Trash2 className="size-4" />
              </button>
            )}
          </div>

          <div className="rounded-xl border border-dashed border-line bg-surface/60 overflow-hidden aspect-video flex items-center justify-center relative">
            {bannerImageUrl ? (
              <img
                src={bannerImageUrl}
                alt="Pre-match banner preview"
                className="w-full h-full object-contain bg-[#060911]"
              />
            ) : (
              <div className="text-center p-4 text-xs text-ink-muted space-y-1">
                <ImagePlus className="size-7 mx-auto text-saffron/70" />
                <p>No banner uploaded yet (16:9 poster recommended)</p>
              </div>
            )}
            {busyAction === 'upload_banner' && (
              <div className="absolute inset-0 bg-white/80 flex items-center justify-center gap-2 text-xs font-bold text-ochre-deep">
                <Loader2 className="size-4 animate-spin" />
                Compressing &amp; syncing…
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              maxLength={160}
              placeholder="Optional caption title"
              value={bannerTitle}
              onChange={(e) => setBannerTitle(e.target.value)}
              className="px-3 py-2 rounded-lg border border-line text-xs"
            />
            <input
              type="text"
              maxLength={240}
              placeholder="Optional subtitle"
              value={bannerSubtitle}
              onChange={(e) => setBannerSubtitle(e.target.value)}
              className="px-3 py-2 rounded-lg border border-line text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-saffron text-white text-xs font-bold hover:bg-saffron-hover cursor-pointer">
              <ImagePlus className="size-3.5" />
              <span>{bannerImageUrl ? 'Change Banner Image' : 'Upload Banner Image'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  void handleUploadBanner(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() =>
                void commitStage(
                  'save_banner_text',
                  { activeMode: 'banner', gameStarted: false },
                  'Standby Banner Updated',
                  'Captions saved and pre-match banner displayed on big screen.'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ochre-deep hover:border-saffron cursor-pointer disabled:opacity-50"
            >
              <Save className="size-3.5" />
              Save &amp; Show Banner
            </button>
          </div>
        </div>

        {/* 2. DPSC Official Logo */}
        <div className="bg-white border border-line rounded-xl p-4 sm:p-5 space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h4 className="font-display text-sm font-bold text-ochre-deep">
                2. DPSC Official Logo Launching
              </h4>
              <p className="text-xs text-ink-muted">
                PNG with transparent background or JPG (auto-compressed &lt; 160 KB).
              </p>
            </div>
            {officialLogoUrl && (
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => {
                  setOfficialLogoUrl('');
                  void commitStage(
                    'remove_official',
                    { officialLogoUrl: '' },
                    'Official Logo Removed',
                    'Upload a new DPSC Official Logo anytime.'
                  );
                }}
                className="p-1.5 rounded-lg text-red-700 hover:bg-red-50 cursor-pointer shrink-0"
                title="Remove official logo"
              >
                <Trash2 className="size-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-4 p-3 rounded-xl border border-line bg-surface/60">
            <div className="size-20 rounded-full bg-white ring-2 ring-amber-400/70 p-2 flex items-center justify-center shrink-0 overflow-hidden">
              {officialLogoUrl ? (
                <img
                  src={officialLogoUrl}
                  alt="DPSC Official Logo preview"
                  className="w-full h-full object-contain"
                />
              ) : (
                <Award className="size-9 text-amber-500/70" />
              )}
            </div>
            <div className="flex-1 min-w-0 space-y-2">
              <input
                type="text"
                maxLength={160}
                placeholder="Logo Launch Title"
                value={officialLogoTitle}
                onChange={(e) => setOfficialLogoTitle(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-line bg-white text-xs font-semibold"
              />
              <input
                type="text"
                maxLength={240}
                placeholder="Subtitle"
                value={officialLogoSubtitle}
                onChange={(e) => setOfficialLogoSubtitle(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-line bg-white text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-line bg-white text-xs font-bold text-ochre-deep hover:border-amber-500 cursor-pointer">
              <ImagePlus className="size-3.5 text-amber-600" />
              <span>
                {busyAction === 'upload_official'
                  ? 'Saving…'
                  : officialLogoUrl
                  ? 'Change Official Logo'
                  : 'Upload Official Logo'}
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  void handleUploadOfficialLogo(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() =>
                void commitStage(
                  'launch_official',
                  { activeMode: 'official_logo_launch' },
                  'Official Logo Launched',
                  'DPSC Official Logo unveiling is now live on /result?tv=true!'
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold hover:bg-amber-400 cursor-pointer disabled:opacity-50"
            >
              <Award className="size-3.5" />
              Launch Official Logo
            </button>
          </div>
        </div>

        {/* 3. Sports Logo Launching */}
        <div className="bg-white border border-line rounded-xl p-4 sm:p-5 space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h4 className="font-display text-sm font-bold text-ochre-deep">
                3. Sports Logo Launching
              </h4>
              <p className="text-xs text-ink-muted">
                42nd Annual Sports Meet emblem (PNG/JPG, auto-compressed &lt; 160 KB).
              </p>
            </div>
            {sportsLogoUrl && (
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => {
                  setSportsLogoUrl('');
                  void commitStage(
                    'remove_sports',
                    { sportsLogoUrl: '' },
                    'Sports Logo Removed',
                    'Upload a new Sports Logo anytime.'
                  );
                }}
                className="p-1.5 rounded-lg text-red-700 hover:bg-red-50 cursor-pointer shrink-0"
                title="Remove sports logo"
              >
                <Trash2 className="size-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-4 p-3 rounded-xl border border-line bg-surface/60">
            <div className="size-20 rounded-full bg-white ring-2 ring-saffron/70 p-2 flex items-center justify-center shrink-0 overflow-hidden">
              {sportsLogoUrl ? (
                <img
                  src={sportsLogoUrl}
                  alt="Sports Logo preview"
                  className="w-full h-full object-contain"
                />
              ) : (
                <Trophy className="size-9 text-saffron/70" />
              )}
            </div>
            <div className="flex-1 min-w-0 space-y-2">
              <input
                type="text"
                maxLength={160}
                placeholder="Sports Launch Title"
                value={sportsLogoTitle}
                onChange={(e) => setSportsLogoTitle(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-line bg-white text-xs font-semibold"
              />
              <input
                type="text"
                maxLength={240}
                placeholder="Subtitle"
                value={sportsLogoSubtitle}
                onChange={(e) => setSportsLogoSubtitle(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-line bg-white text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-line bg-white text-xs font-bold text-ochre-deep hover:border-saffron cursor-pointer">
              <ImagePlus className="size-3.5 text-saffron" />
              <span>
                {busyAction === 'upload_sports'
                  ? 'Saving…'
                  : sportsLogoUrl
                  ? 'Change Sports Logo'
                  : 'Upload Sports Logo'}
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  void handleUploadSportsLogo(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() =>
                void commitStage(
                  'launch_sports',
                  { activeMode: 'sports_logo_launch' },
                  'Sports Logo Launched',
                  '42nd Annual Sports Logo unveiling is now live on /result?tv=true!'
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-saffron text-white text-xs font-bold hover:bg-saffron-hover cursor-pointer disabled:opacity-50"
            >
              <Trophy className="size-3.5" />
              Launch Sports Logo
            </button>
          </div>
        </div>

        {/* 4. Website Launching */}
        <div className="bg-white border border-line rounded-xl p-4 sm:p-5 space-y-3.5">
          <div>
            <h4 className="font-display text-sm font-bold text-ochre-deep">
              4. Website Launching
            </h4>
            <p className="text-xs text-ink-muted">
              Plays a stylish 3-2-1 countdown &amp; fireworks reveal showing your official URL on the big screen.
            </p>
          </div>

          <div className="space-y-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                Official Website URL
              </label>
              <input
                type="url"
                maxLength={200}
                placeholder="https://www.n24pgsdpsc.in"
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line bg-white text-xs sm:text-sm font-mono font-semibold text-ochre-deep"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                maxLength={160}
                placeholder="Headline (e.g. Official Digital Portal Launched)"
                value={websiteTitle}
                onChange={(e) => setWebsiteTitle(e.target.value)}
                className="px-3 py-2 rounded-lg border border-line text-xs"
              />
              <input
                type="text"
                maxLength={240}
                placeholder="Subtitle"
                value={websiteSubtitle}
                onChange={(e) => setWebsiteSubtitle(e.target.value)}
                className="px-3 py-2 rounded-lg border border-line text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() =>
                void commitStage(
                  'save_website',
                  {},
                  'Website Launch Settings Saved',
                  'URL and captions saved cleanly.'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ochre-deep hover:border-cyan-500 cursor-pointer disabled:opacity-50"
            >
              <Save className="size-3.5" />
              Save Text
            </button>
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() =>
                void commitStage(
                  'launch_website',
                  { activeMode: 'website_launch' },
                  'Website Launch Started',
                  `Launching ${websiteUrl || DEFAULT_WEBSITE_URL} with countdown & fireworks on /result?tv=true!`
                )
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F172A] text-cyan-300 border border-cyan-500/60 text-xs font-bold hover:bg-slate-800 cursor-pointer disabled:opacity-50"
            >
              <Globe className="size-3.5" />
              Launch Website on Big Screen
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
