import { BarChart3, ShieldAlert } from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AlertItem, AppSettings, SampleRecord, Zone, ZoneMetrics } from '../types/crowd';
import { formatVideoTime } from '../core/reports';
import { RiskBadge } from './RiskBadge';

interface CrowdAnalyticsViewProps {
  isDemoMode: boolean;
  zones: Zone[];
  zoneMetrics: ZoneMetrics[];
  samples: SampleRecord[];
  alerts: AlertItem[];
  settings: AppSettings;
}

const LINE_COLORS = ['#22d3ee', '#60a5fa', '#f59e0b', '#34d399', '#a78bfa', '#fb923c'];

export function CrowdAnalyticsView({
  isDemoMode,
  zones,
  zoneMetrics,
  samples,
  alerts,
  settings,
}: CrowdAnalyticsViewProps) {
  const pxToMeters =
    settings.calibration.enabled && settings.calibration.pixelLength > 0
      ? settings.calibration.metersLength / settings.calibration.pixelLength
      : null;

  // Flatten samples for Recharts
  const countChartData = samples.map((s) => {
    const row: Record<string, number | string> = {
      timeLabel: formatVideoTime(s.videoTimeSec),
    };
    for (const z of zones) {
      row[z.id] = s.zones[z.id]?.count ?? 0;
    }
    return row;
  });

  const riskChartData = samples.map((s) => {
    const row: Record<string, number | string | null> = {
      timeLabel: formatVideoTime(s.videoTimeSec),
    };
    for (const z of zones) {
      row[z.id] = s.zones[z.id]?.riskScore ?? null;
    }
    return row;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 border-b border-slate-800/80 pb-4 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-semibold text-white md:text-2xl">Crowd Analytics</h1>
            {isDemoMode && (
              <span className="font-mono text-xs font-semibold text-amber-400">DEMO</span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Sliding flow window: <span className="font-mono text-slate-200">{settings.flowWindowSec}s</span> ·
            Projection horizon T: <span className="font-mono text-slate-200">{settings.predictionHorizonSec}s</span> ·
            Speeds in {pxToMeters ? 'approximate calibrated m/s + px/s' : 'pixels/second (relative units, uncalibrated)'}
          </p>
        </div>
      </div>

      {/* Permanent Heuristic Disclaimer */}
      <div className="flex items-start gap-2.5 rounded-xl border border-slate-800 bg-[#0e1526] px-4 py-3 text-xs text-slate-300">
        <ShieldAlert className="mt-0.5 h-4 w-4 text-amber-400 shrink-0" />
        <p>
          Heuristic estimate. Weights and thresholds are initial assumptions and have not been
          scientifically validated. This is not a probability of an accident.
        </p>
      </div>

      {/* Zone Analytics Table */}
      {zones.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-[#0e1526]/70 p-10 text-center">
          <BarChart3 className="mx-auto h-8 w-8 text-slate-500" />
          <p className="mt-2 text-sm font-medium text-slate-200">No zones to analyse</p>
          <p className="mt-1 text-xs text-slate-400">
            Configure zones in Live Analysis or Zone Management to inspect occupancy, flow, and
            heuristic risk scores.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-800/80 bg-[#0e1526]">
          <table className="w-full min-w-[1050px] text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="px-3 py-3 font-medium">Zone</th>
                <th className="px-3 py-3 text-right font-medium">Count</th>
                <th className="px-3 py-3 text-right font-medium">
                  User-defined capacity (assumption)
                </th>
                <th className="px-3 py-3 text-right font-medium">Occupancy</th>
                <th className="px-3 py-3 text-right font-medium">In / Out / Net</th>
                <th className="px-3 py-3 text-right font-medium">Speed &amp; Baseline</th>
                <th className="px-3 py-3 font-medium">Direction</th>
                <th className="px-3 py-3 text-right font-medium">Projected Occ.</th>
                <th className="px-3 py-3 font-medium">Heuristic Risk</th>
                <th className="px-3 py-3 font-medium">Why this score?</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {zones.map((z) => {
                const zm = zoneMetrics.find((m) => m.zoneId === z.id);
                return (
                  <tr key={z.id} className="hover:bg-slate-800/30">
                    <td className="px-3 py-3 font-medium text-white">
                      <div className="flex items-center gap-1.5">
                        {isDemoMode && (
                          <span className="font-mono text-[10px] font-semibold text-amber-400">
                            DEMO
                          </span>
                        )}
                        <span>{z.name}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-slate-100 tabular-nums">
                      {zm?.count ?? 0}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-slate-300 tabular-nums">
                      {z.capacity}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-cyan-300 tabular-nums">
                      {(zm?.occupancyPct ?? 0).toFixed(0)}%
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-slate-200 tabular-nums">
                      {zm ? (
                        <>
                          +{zm.inflow} / -{zm.outflow} /{' '}
                          <span className={zm.netFlow > 0 ? 'text-amber-300' : 'text-sky-300'}>
                            {zm.netFlow >= 0 ? `+${zm.netFlow}` : zm.netFlow}
                          </span>
                          <div className="text-[10px] text-slate-500">
                            {zm.inflowPerMin.toFixed(0)}/m in · {zm.outflowPerMin.toFixed(0)}/m out
                          </div>
                        </>
                      ) : (
                        '0 / 0 / 0'
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-slate-200 tabular-nums">
                      {zm?.meanSpeedPxPerSec !== null && zm?.meanSpeedPxPerSec !== undefined ? (
                        <div>
                          <span>
                            {zm.meanSpeedPxPerSec.toFixed(1)} px/s
                            {pxToMeters
                              ? ` (~${(zm.meanSpeedPxPerSec * pxToMeters).toFixed(2)} m/s approx.)`
                              : ''}
                          </span>
                          <div className="text-[10px] text-slate-400">
                            {zm.speedChangePct !== null
                              ? `${zm.speedChangePct >= 0 ? '+' : ''}${zm.speedChangePct.toFixed(0)}% vs 30s med`
                              : 'Building 30s baseline'}
                          </div>
                        </div>
                      ) : (
                        <span className="font-sans text-slate-500">Insufficient tracking data</span>
                      )}
                    </td>
                    <td className="px-3 py-3 font-mono text-slate-200">
                      {zm?.dominantDirection ?? (
                        <span className="font-sans text-slate-500">Insufficient data</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-slate-200 tabular-nums">
                      {zm?.projectedOccupancyPct !== null && zm?.projectedOccupancyPct !== undefined
                        ? `${zm.projectedOccupancyPct.toFixed(0)}%`
                        : '—'}
                    </td>
                    <td className="px-3 py-3">
                      <RiskBadge
                        band={zm?.riskBand ?? 'Insufficient data'}
                        score={zm?.riskScore}
                      />
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px] text-slate-300">
                      {zm?.riskBreakdown
                        ? zm.riskBreakdown.explanation
                        : zm?.insufficientReason ?? 'Insufficient data'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Time-Series Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800/80 bg-[#0e1526] p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">
              Detected Persons Over Time (by Zone)
            </h2>
            {isDemoMode && (
              <span className="font-mono text-[10px] font-semibold text-amber-400">DEMO</span>
            )}
          </div>
          {samples.length < 2 ? (
            <div className="flex h-64 items-center justify-center text-xs text-slate-500">
              Need at least 2 recorded samples to plot time-series counts.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={countChartData}>
                  <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                  <XAxis dataKey="timeLabel" stroke="#64748b" fontSize={11} />
                  <YAxis stroke="#64748b" fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#080d1a',
                      borderColor: '#1e293b',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  {zones.map((z, idx) => (
                    <Line
                      key={z.id}
                      type="monotone"
                      dataKey={z.id}
                      name={isDemoMode ? `${z.name} (DEMO)` : z.name}
                      stroke={LINE_COLORS[idx % LINE_COLORS.length]}
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-[#0e1526] p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">
              Heuristic Congestion Risk Score Over Time (0–100)
            </h2>
            {isDemoMode && (
              <span className="font-mono text-[10px] font-semibold text-amber-400">DEMO</span>
            )}
          </div>
          {samples.length < 2 ? (
            <div className="flex h-64 items-center justify-center text-xs text-slate-500">
              Need at least 2 recorded samples after the initial window to plot risk scores.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={riskChartData}>
                  <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                  <XAxis dataKey="timeLabel" stroke="#64748b" fontSize={11} />
                  <YAxis stroke="#64748b" fontSize={11} domain={[0, 100]} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#080d1a',
                      borderColor: '#1e293b',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  {zones.map((z, idx) => (
                    <Line
                      key={z.id}
                      type="monotone"
                      dataKey={z.id}
                      name={isDemoMode ? `${z.name} (DEMO)` : z.name}
                      stroke={LINE_COLORS[idx % LINE_COLORS.length]}
                      strokeWidth={2}
                      dot={false}
                      connectNulls
                      isAnimationActive={false}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Alert Log & Decision-Support Suggestions */}
      <div className="rounded-xl border border-slate-800/80 bg-[#0e1526] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <h2 className="text-sm font-semibold text-white">
            Alert Log &amp; Optional Suggestions
          </h2>
          <span className="text-xs text-amber-300">
            Decision-support suggestions only, not emergency instructions.
          </span>
        </div>

        {alerts.length === 0 ? (
          <p className="pt-4 text-xs text-slate-400">
            No alerts recorded yet. Alerts are generated strictly from measured capacity, inflow,
            slowdown, or band-transition thresholds with a 10-second per-zone cooldown.
          </p>
        ) : (
          <div className="mt-3 divide-y divide-slate-800/70">
            {[...alerts].reverse().map((a) => (
              <div key={a.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-xs text-slate-400 tabular-nums">
                      {formatVideoTime(a.videoTimeSec)}
                    </span>
                    {a.isDemo && (
                      <span className="font-mono text-[10px] font-semibold text-amber-400">
                        DEMO
                      </span>
                    )}
                    <span className="text-xs font-medium text-slate-100">{a.message}</span>
                  </div>
                  <RiskBadge band={a.band} />
                </div>
                {a.suggestions.length > 0 && (
                  <ul className="mt-1.5 list-disc pl-5 text-xs text-slate-400">
                    {a.suggestions.map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
