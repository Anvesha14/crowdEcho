import { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  FileText,
  Info,
  LayoutDashboard,
  MapPin,
  Menu,
  Radar,
  Settings as SettingsIcon,
  Sliders,
  X,
} from 'lucide-react';
import type { AppSettings, NavTab } from './types/crowd';
import { DEFAULT_SETTINGS } from './core/analytics';
import { buildDemoDataset } from './demo/demoEngine';
import { useCrowdAnalysis } from './hooks/useCrowdAnalysis';
import { AboutModal } from './components/AboutModal';
import { CrowdAnalyticsView } from './components/CrowdAnalyticsView';
import { LiveAnalysisView } from './components/LiveAnalysisView';
import { OverviewView } from './components/OverviewView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { ZoneManagementView } from './components/ZoneManagementView';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'live', label: 'Live Analysis', icon: Activity },
  { id: 'zones', label: 'Zone Management', icon: MapPin },
  { id: 'analytics', label: 'Crowd Analytics', icon: BarChart3 },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);

  // Strictly isolated Demo Mode toggle (off by default)
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [demoStepCount, setDemoStepCount] = useState(14);

  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  const live = useCrowdAnalysis(settings);

  const handleUpdateSettings = (patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleResetDefaults = () => {
    setSettings(DEFAULT_SETTINGS);
  };

  // Demo dataset lives in a completely isolated module & memoized state
  const demoDataset = useMemo(() => {
    if (!isDemoMode) return null;
    return buildDemoDataset(settings, demoStepCount);
  }, [isDemoMode, settings, demoStepCount]);

  // Switching modes clears the other mode's displayed data
  const toggleDemoMode = (nextDemo: boolean) => {
    if (nextDemo === isDemoMode) return;
    if (nextDemo) {
      live.pauseVideo();
      live.resetLiveSession();
      setIsDemoMode(true);
    } else {
      setIsDemoMode(false);
    }
  };

  // Active dataset for Overview, Crowd Analytics, Zone Management, and Reports
  // (Live Analysis ALWAYS uses `live.*` directly and NEVER touches `demoDataset`)
  const displayedZones = isDemoMode && demoDataset ? demoDataset.zones : live.zones;
  const displayedZoneMetrics =
    isDemoMode && demoDataset ? demoDataset.zoneMetrics : live.zoneMetrics;
  const displayedSamples = isDemoMode && demoDataset ? demoDataset.samples : live.samples;
  const displayedAlerts = isDemoMode && demoDataset ? demoDataset.alerts : live.alerts;
  const displayedTotalPersons =
    isDemoMode && demoDataset
      ? demoDataset.totalDetectedPersons
      : live.inferenceStats.confirmedTracksCount;
  const displayedVideoName =
    isDemoMode && demoDataset ? demoDataset.videoName : live.videoState.fileName;

  const navigateTo = (tab: NavTab) => {
    setActiveTab(tab);
    setMobileNavOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#080d1a] text-slate-100 flex flex-col lg:flex-row">
      {/* Mobile Header */}
      <header className="flex items-center justify-between border-b border-slate-800/80 bg-[#0b1120] px-4 py-3 lg:hidden">
        <div className="flex items-center gap-2.5">
          <Radar className="h-5 w-5 text-cyan-400" />
          <span className="font-display text-base font-bold tracking-tight text-white">
            CrowdEcho
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen((o) => !o)}
          className="rounded-lg border border-slate-800 p-2 text-slate-300 hover:bg-slate-800"
          aria-label="Toggle navigation menu"
        >
          {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </header>

      {/* Sidebar (desktop fixed, mobile drawer) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-800/80 bg-[#0b1120] transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-5">
          <div className="flex items-center gap-2.5">
            <Radar className="h-5 w-5 text-cyan-400 shrink-0" />
            <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
              CrowdEcho
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="rounded p-1 text-slate-400 hover:text-white lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1 p-3" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/30'
                    : 'text-slate-400 border border-transparent hover:bg-slate-800/60 hover:text-slate-100'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${isActive ? 'text-cyan-400' : 'text-slate-500'}`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Demo Mode Toggle Box (strictly isolated) */}
        <div className="border-t border-slate-800/80 p-4 space-y-3">
          <div className="rounded-lg border border-slate-800 bg-[#080d1a] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-200">
                Demo Mode (sample data)
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={isDemoMode}
                onClick={() => toggleDemoMode(!isDemoMode)}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                  isDemoMode ? 'bg-amber-500' : 'bg-slate-700'
                }`}
                aria-label="Toggle Demo Mode (sample data)"
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                    isDemoMode ? 'translate-x-4.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
            <p className="mt-1.5 text-[11px] leading-snug text-slate-400">
              {isDemoMode
                ? 'Showing isolated simulated data. Live Analysis stays real-only.'
                : 'Off: displaying real browser ONNX detections only.'}
            </p>
            {isDemoMode && (
              <div className="mt-2 flex items-center justify-between border-t border-slate-800 pt-2">
                <span className="text-[11px] text-amber-300">Advance sim step</span>
                <button
                  type="button"
                  onClick={() => setDemoStepCount((s) => (s >= 28 ? 10 : s + 3))}
                  className="inline-flex items-center gap-1 rounded border border-amber-500/40 px-2 py-0.5 text-[11px] text-amber-200 hover:bg-amber-500/15"
                >
                  <Sliders className="h-3 w-3" />
                  <span>Step ({demoStepCount})</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setAboutOpen(true)}
            className="flex w-full items-center gap-2 rounded-lg border border-slate-800 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800/70 hover:text-white"
          >
            <Info className="h-4 w-4 text-cyan-400 shrink-0" />
            <span>About &amp; Limitations</span>
          </button>
        </div>
      </aside>

      {/* Mobile backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col bg-gradient-to-b from-[#0a1020] via-[#080d1a] to-[#070b15]">
        {/* Persistent Demo Banner on every page when Demo Mode is active */}
        {isDemoMode && (
          <div className="border-b border-amber-500/40 bg-amber-500/15 px-4 py-2.5 text-center text-xs font-medium text-amber-200">
            DEMO DATA – simulated values, NOT from real detection
          </div>
        )}

        <main className="mx-auto w-full max-w-[1400px] flex-1 p-4 md:p-6 lg:p-8">
          {activeTab === 'overview' && (
            <OverviewView
              isDemoMode={isDemoMode}
              modelInfo={live.modelInfo}
              onSelectModelFile={live.loadModelFromFile}
              avgInferenceMs={live.inferenceStats.avgInferenceMs}
              confirmedTracksCount={live.inferenceStats.confirmedTracksCount}
              zones={displayedZones}
              zoneMetrics={displayedZoneMetrics}
              alerts={displayedAlerts}
              totalDetectedPersons={displayedTotalPersons}
              onNavigate={navigateTo}
            />
          )}

          {activeTab === 'live' && (
            <LiveAnalysisView
              isDemoMode={isDemoMode}
              onExitDemoMode={() => toggleDemoMode(false)}
              modelInfo={live.modelInfo}
              onSelectModelFile={live.loadModelFromFile}
              videoRef={live.videoRef}
              overlayCanvasRef={live.overlayCanvasRef}
              videoState={live.videoState}
              onLoadVideoFile={live.loadVideoFile}
              onLoadSampleVideo={live.loadSampleVideo}
              sampleVideoNotice={live.sampleVideoNotice}
              onPlay={live.playVideo}
              onPause={live.pauseVideo}
              onRestart={live.restartVideo}
              onSetPlaybackRate={live.setPlaybackRate}
              onAnalyzeWholeClip={live.analyzeWholeClip}
              onCancelWholeClip={live.cancelWholeClip}
              wholeClip={live.wholeClip}
              onLoadedMetadata={live.handleLoadedMetadata}
              onVideoEnded={live.handleVideoEnded}
              onVideoError={live.handleVideoError}
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              layers={live.layers}
              onUpdateLayers={(patch) => live.setLayers((prev) => ({ ...prev, ...patch }))}
              onResetHeatmap={live.resetHeatmap}
              inferenceStats={live.inferenceStats}
              zones={live.zones}
              zoneMetrics={live.zoneMetrics}
              onAddZone={live.addZone}
              onApplyQuickGrid={live.applyQuickGrid}
              onSetDrawingPreview={live.setDrawingPreview}
            />
          )}

          {activeTab === 'zones' && (
            <ZoneManagementView
              isDemoMode={isDemoMode}
              videoFileName={displayedVideoName}
              zones={displayedZones}
              onUpdateZone={live.updateZone}
              onDeleteZone={live.deleteZone}
              onApplyQuickGrid={live.applyQuickGrid}
              onClearZones={live.clearZones}
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
            />
          )}

          {activeTab === 'analytics' && (
            <CrowdAnalyticsView
              isDemoMode={isDemoMode}
              zones={displayedZones}
              zoneMetrics={displayedZoneMetrics}
              samples={displayedSamples}
              alerts={displayedAlerts}
              settings={settings}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsView
              isDemoMode={isDemoMode}
              videoName={displayedVideoName}
              settings={settings}
              zones={displayedZones}
              zoneMetrics={displayedZoneMetrics}
              samples={displayedSamples}
              alerts={displayedAlerts}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              onResetDefaults={handleResetDefaults}
            />
          )}
        </main>

        {/* Privacy & Attribution Footer */}
        <footer className="border-t border-slate-800/80 bg-[#080d1a] px-6 py-4 text-xs text-slate-400">
          <div className="mx-auto flex max-w-[1400px] flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p>
              Privacy: No facial recognition, anonymous temporary IDs, local browser processing, no
              video uploaded to any server.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <span>Person detection model: YOLOv8 (Ultralytics, AGPL-3.0) exported to ONNX.</span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setAboutOpen(true)}
                className="text-cyan-400 hover:text-cyan-300 underline-offset-2 hover:underline"
              >
                About &amp; Limitations
              </button>
            </div>
          </div>
        </footer>
      </div>

      <AboutModal open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </div>
  );
}
