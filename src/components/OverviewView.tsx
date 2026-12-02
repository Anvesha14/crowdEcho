import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Cpu,
  Layers,
  MapPin,
  ShieldAlert,
  Users,
} from 'lucide-react';
import type { AlertItem, ModelInfo, NavTab, Zone, ZoneMetrics } from '../types/crowd';
import { formatVideoTime } from '../core/reports';
import { ModelStatusCard } from './ModelStatusCard';
import { RiskBadge } from './RiskBadge';

interface OverviewViewProps {
  isDemoMode: boolean;
  modelInfo: ModelInfo;
  onSelectModelFile: (file: File) => void;
  avgInferenceMs: number;
  confirmedTracksCount: number;
  zones: Zone[];
  zoneMetrics: ZoneMetrics[];
  alerts: AlertItem[];
  totalDetectedPersons: number;
  onNavigate: (tab: NavTab) => void;
}

export function OverviewView({
  isDemoMode,
  modelInfo,
  onSelectModelFile,
  avgInferenceMs,
  confirmedTracksCount,
  zones,
  zoneMetrics,
  alerts,
  totalDetectedPersons,
  onNavigate,
}: OverviewViewProps) {
  const highestRiskZone = [...zoneMetrics]
    .filter((z) => z.riskScore !== null)
    .sort((a, b) => (b.riskScore ?? 0) - (a.riskScore ?? 0))[0];

  const modelStatusLabel =
    modelInfo.status === 'ready'
      ? `Ready (${modelInfo.provider?.toUpperCase() ?? 'WASM'})`
      : modelInfo.status === 'loading'
        ? 'Loading...'
        : modelInfo.status === 'missing'
          ? 'Model not loaded'
          : 'Error';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-800/80 pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white md:text-3xl">
            CrowdEcho Predictive Crowd Intelligence
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Don&apos;t just count the crowd. Understand where it moves next.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('live')}
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-cyan-500 whitespace-nowrap shrink-0"
          >
            <span>Open Live Analysis</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Status strip */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-800/80 bg-[#0e1526] p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex items-center gap-3">
          <Cpu className="h-4 w-4 text-cyan-400 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs text-slate-400">Model &amp; Provider</p>
            <p className="truncate font-mono text-sm font-medium text-slate-100 tabular-nums">
              {modelStatusLabel}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Activity className="h-4 w-4 text-blue-400 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs text-slate-400">Active Mode</p>
            <p className="truncate text-sm font-medium text-slate-100">
              {isDemoMode ? 'Demo Mode (simulated)' : 'Live Analysis'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Layers className="h-4 w-4 text-slate-400 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs text-slate-400">Avg Inference Latency</p>
            <p className="font-mono text-sm font-medium text-slate-100 tabular-nums">
              {isDemoMode ? 'N/A (DEMO)' : avgInferenceMs > 0 ? `${avgInferenceMs} ms` : '—'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Users className="h-4 w-4 text-cyan-400 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs text-slate-400">Confirmed Tracks</p>
            <p className="font-mono text-sm font-medium text-slate-100 tabular-nums">
              {isDemoMode ? 'Simulated' : confirmedTracksCount}
            </p>
          </div>
        </div>
      </div>

      {/* Show missing model card when not in demo mode and model isn't loaded */}
      {!isDemoMode && modelInfo.status !== 'ready' && (
        <ModelStatusCard modelInfo={modelInfo} onSelectModelFile={onSelectModelFile} />
      )}

      {/* Primary KPI row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800/80 bg-[#0e1526] p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-400">Total Detected Persons</p>
            {isDemoMode && <span className="font-mono text-[11px] font-semibold text-amber-400">DEMO</span>}
          </div>
          <p className="mt-2 font-mono text-3xl font-semibold text-white tabular-nums">
            {totalDetectedPersons}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {isDemoMode ? 'Simulated count across demo zones' : 'Confirmed tracks in active frame'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-[#0e1526] p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-400">Configured Zones</p>
            {isDemoMode && <span className="font-mono text-[11px] font-semibold text-amber-400">DEMO</span>}
          </div>
          <p className="mt-2 font-mono text-3xl font-semibold text-white tabular-nums">
            {zones.length}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {zones.length === 0 ? 'Draw zones on video or use quick grid' : 'Active spatial regions'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-[#0e1526] p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-400">Highest-Risk Zone (Heuristic)</p>
            {isDemoMode && <span className="font-mono text-[11px] font-semibold text-amber-400">DEMO</span>}
          </div>
          {highestRiskZone ? (
            <>
              <p className="mt-2 truncate text-lg font-semibold text-white">
                {highestRiskZone.zoneName}
              </p>
              <div className="mt-1.5">
                <RiskBadge band={highestRiskZone.riskBand} score={highestRiskZone.riskScore} />
              </div>
            </>
          ) : (
            <>
              <p className="mt-2 text-lg font-medium text-slate-400">Insufficient data</p>
              <p className="mt-1 text-xs text-slate-500">Run analysis to compute heuristic score</p>
            </>
          )}
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-[#0e1526] p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-400">Logged Alerts</p>
            {isDemoMode && <span className="font-mono text-[11px] font-semibold text-amber-400">DEMO</span>}
          </div>
          <p className="mt-2 font-mono text-3xl font-semibold text-white tabular-nums">
            {alerts.length}
          </p>
          <p className="mt-1 text-xs text-slate-400">10s per-zone cooldown active</p>
        </div>
      </div>

      {/* Zone occupancy cards + Recent Alerts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">Zone Occupancy Overview</h2>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
            >
              View full analytics
            </button>
          </div>

          {zones.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 bg-[#0e1526]/70 p-8 text-center">
              <MapPin className="mx-auto h-7 w-7 text-slate-500" />
              <p className="mt-2 text-sm font-medium text-slate-200">No zones configured yet</p>
              <p className="mt-1 text-xs text-slate-400">
                Draw rectangle or polygon zones on the video in Live Analysis, or apply a 2×2 / 3×3
                quick grid in Zone Management.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('zones')}
                className="mt-4 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
              >
                Configure Zones
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {zones.map((zone) => {
                const zm = zoneMetrics.find((m) => m.zoneId === zone.id);
                const count = zm?.count ?? 0;
                const occPct = zm ? zm.occupancyPct : zone.capacity > 0 ? (count / zone.capacity) * 100 : 0;
                return (
                  <div
                    key={zone.id}
                    className="rounded-xl border border-slate-800/80 bg-[#0e1526] p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-semibold text-white">{zone.name}</h3>
                          {isDemoMode && (
                            <span className="font-mono text-[10px] font-semibold text-amber-400">
                              DEMO
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-400">
                          User-defined capacity (assumption):{' '}
                          <span className="font-mono text-slate-200 tabular-nums">{zone.capacity}</span>
                        </p>
                      </div>
                      <RiskBadge band={zm?.riskBand ?? 'Insufficient data'} score={zm?.riskScore} />
                    </div>

                    <div className="mt-3 flex items-baseline justify-between">
                      <span className="font-mono text-xl font-semibold text-white tabular-nums">
                        {count}{' '}
                        <span className="text-xs font-normal text-slate-400">detected persons</span>
                      </span>
                      <span className="font-mono text-sm font-medium text-cyan-300 tabular-nums">
                        {occPct.toFixed(0)}%
                      </span>
                    </div>

                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={`h-full transition-all ${
                          zm?.riskBand === 'High'
                            ? 'bg-orange-500'
                            : zm?.riskBand === 'Moderate'
                              ? 'bg-amber-400'
                              : 'bg-sky-400'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, occPct))}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent Alerts */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">Recent Alerts</h2>
            <span className="text-xs text-slate-400">Decision-support only</span>
          </div>

          <div className="rounded-xl border border-slate-800/80 bg-[#0e1526] p-4">
            {alerts.length === 0 ? (
              <div className="py-8 text-center">
                <AlertTriangle className="mx-auto h-6 w-6 text-slate-600" />
                <p className="mt-2 text-xs text-slate-400">
                  No alerts emitted yet. Alerts trigger only from measured occupancy, inflow, or
                  slowdown thresholds.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {[...alerts].reverse().slice(0, 5).map((alert) => (
                  <div
                    key={alert.id}
                    className="border-b border-slate-800/70 pb-3 last:border-b-0 last:pb-0"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-slate-400 tabular-nums">
                        {formatVideoTime(alert.videoTimeSec)}
                      </span>
                      <div className="flex items-center gap-2">
                        {alert.isDemo && (
                          <span className="font-mono text-[10px] font-semibold text-amber-400">
                            DEMO
                          </span>
                        )}
                        <RiskBadge band={alert.band} />
                      </div>
                    </div>
                    <p className="mt-1 text-xs text-slate-200">{alert.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* How to use + Heuristic Disclaimer */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-800/80 bg-[#0e1526] p-5 lg:col-span-2">
          <h2 className="text-sm font-semibold text-white">How to Use CrowdEcho</h2>
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4">
            <div>
              <p className="font-mono text-xs text-cyan-400">01. Load model</p>
              <p className="mt-1 text-xs text-slate-300">
                Place <code className="font-mono text-slate-200">yolov8n.onnx</code> in{' '}
                <code className="font-mono text-slate-200">public/models/</code> or load from disk.
              </p>
            </div>
            <div>
              <p className="font-mono text-xs text-cyan-400">02. Load video</p>
              <p className="mt-1 text-xs text-slate-300">
                Upload an MP4/WebM clip (under 500 MB) in Live Analysis. Nothing leaves your browser.
              </p>
            </div>
            <div>
              <p className="font-mono text-xs text-cyan-400">03. Draw zones</p>
              <p className="mt-1 text-xs text-slate-300">
                Define polygons or rectangles over key areas and set assumed capacities.
              </p>
            </div>
            <div>
              <p className="font-mono text-xs text-cyan-400">04. Start analysis</p>
              <p className="mt-1 text-xs text-slate-300">
                Press Play or Analyse whole clip to inspect tracks, flow vectors, and heuristic risk.
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-[#0e1526] p-5">
          <div className="flex items-center gap-2 text-amber-300">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <h2 className="text-sm font-semibold">Decision-Support Notice</h2>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            Heuristic estimate. Weights and thresholds are initial assumptions and have not been
            scientifically validated. This is not a probability of an accident.
          </p>
        </div>
      </div>
    </div>
  );
}
