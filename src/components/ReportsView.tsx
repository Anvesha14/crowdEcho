import { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Loader2, Sparkles } from 'lucide-react';
import type { AlertItem, AppSettings, SampleRecord, Zone, ZoneMetrics } from '../types/crowd';
import {
  buildCodeEventSummary,
  buildSessionJsonExport,
  buildTimeSeriesCsvExport,
  triggerTextDownload,
} from '../core/reports';

interface ReportsViewProps {
  isDemoMode: boolean;
  videoName: string;
  settings: AppSettings;
  zones: Zone[];
  zoneMetrics: ZoneMetrics[];
  samples: SampleRecord[];
  alerts: AlertItem[];
}

export function ReportsView({
  isDemoMode,
  videoName,
  settings,
  zones,
  zoneMetrics,
  samples,
  alerts,
}: ReportsViewProps) {
  const [geminiEnabled, setGeminiEnabled] = useState(false);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/capabilities')
      .then((res) => (res.ok ? res.json() : { geminiSummaryEnabled: false }))
      .then((data: { geminiSummaryEnabled?: boolean }) => {
        if (!cancelled) {
          setGeminiEnabled(Boolean(data.geminiSummaryEnabled));
        }
      })
      .catch(() => {
        if (!cancelled) setGeminiEnabled(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Clear stale AI summary when switching modes
  useEffect(() => {
    setAiSummary(null);
    setAiError(null);
  }, [isDemoMode]);

  const codeSummary = buildCodeEventSummary({
    isDemo: isDemoMode,
    videoName,
    zones,
    zoneMetrics,
    samples,
    alerts,
  });

  const hasData = samples.length > 0 || zoneMetrics.length > 0;
  const filenamePrefix = isDemoMode ? 'crowdecho-DEMO-simulated' : 'crowdecho-session';

  const handleDownloadJson = () => {
    const content = buildSessionJsonExport({
      isDemo: isDemoMode,
      videoName,
      settings,
      zones,
      samples,
      alerts,
    });
    triggerTextDownload(`${filenamePrefix}.json`, content, 'application/json');
  };

  const handleDownloadCsv = () => {
    const content = buildTimeSeriesCsvExport({
      isDemo: isDemoMode,
      zones,
      samples,
    });
    triggerTextDownload(`${filenamePrefix}-timeseries.csv`, content, 'text/csv;charset=utf-8');
  };

  const handleGenerateAiSummary = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const durationSeconds =
        samples.length > 1
          ? samples[samples.length - 1].videoTimeSec - samples[0].videoTimeSec
          : 0;

      // Send ONLY aggregate zone statistics and alert log (no images, no per-person trajectories)
      const res = await fetch('/api/summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: isDemoMode ? 'demo' : 'live',
          videoName: videoName || 'Current session',
          durationSeconds,
          zones: zoneMetrics.map((z) => ({
            name: z.zoneName,
            count: z.count,
            capacity: z.capacity,
            occupancyPct: Number(z.occupancyPct.toFixed(1)),
            inflow: z.inflow,
            outflow: z.outflow,
            netFlow: z.netFlow,
            meanSpeedPxPerSec:
              z.meanSpeedPxPerSec !== null ? Number(z.meanSpeedPxPerSec.toFixed(1)) : null,
            dominantDirection: z.dominantDirection,
            projectedOccupancyPct:
              z.projectedOccupancyPct !== null
                ? Number(z.projectedOccupancyPct.toFixed(1))
                : null,
            riskScore: z.riskScore,
            riskBand: z.riskBand,
          })),
          alerts: alerts.map((a) => ({
            videoTimeSec: a.videoTimeSec,
            zoneName: a.zoneName,
            message: a.message,
            band: a.band,
          })),
        }),
      });

      const payload = (await res.json()) as { summary?: string; error?: string };
      if (!res.ok) {
        throw new Error(payload.error || 'Failed to generate AI event summary.');
      }
      setAiSummary(payload.summary ?? '');
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate AI summary.');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-slate-800/80 pb-4 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-semibold text-white md:text-2xl">Reports &amp; Exports</h1>
            {isDemoMode && (
              <span className="font-mono text-xs font-semibold text-amber-400">DEMO</span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Privacy-preserving exports: aggregated zone metrics and settings only. No video frames,
            images, or per-person track records are exported.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!hasData}
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3.5 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 text-cyan-400" />
            <span>Export Session JSON</span>
          </button>

          <button
            type="button"
            disabled={samples.length === 0}
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>Export Time-Series CSV</span>
          </button>
        </div>
      </div>

      {/* Deterministic Code-Generated Event Summary */}
      <div className="rounded-xl border border-slate-800/80 bg-[#0e1526] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-white">
              Event Summary (Deterministic Template)
            </h2>
            {isDemoMode && (
              <span className="font-mono text-[10px] font-semibold text-amber-400">DEMO</span>
            )}
          </div>

          {geminiEnabled && (
            <button
              type="button"
              disabled={!hasData || aiLoading}
              onClick={handleGenerateAiSummary}
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-950/40 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-900/50 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
            >
              {aiLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>Generate AI event summary</span>
            </button>
          )}
        </div>

        <pre className="mt-4 whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-300">
          {codeSummary}
        </pre>
      </div>

      {/* Optional Gemini Aggregate Briefing */}
      {geminiEnabled && (aiSummary || aiError) && (
        <div className="rounded-xl border border-cyan-500/30 bg-[#0e1526] p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-cyan-300">
              AI Event Briefing (Aggregated Stats Only)
            </h2>
            {isDemoMode && (
              <span className="font-mono text-[10px] font-semibold text-amber-400">DEMO</span>
            )}
          </div>
          {aiError ? (
            <p className="mt-2 text-xs text-orange-300">{aiError}</p>
          ) : (
            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
              {aiSummary}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
