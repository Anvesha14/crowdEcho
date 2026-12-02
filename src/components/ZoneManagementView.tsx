import { Grid2x2, Grid3x3, MapPin, Ruler, Trash2 } from 'lucide-react';
import type { AppSettings, Zone } from '../types/crowd';

interface ZoneManagementViewProps {
  isDemoMode: boolean;
  videoFileName: string;
  zones: Zone[];
  onUpdateZone: (id: string, patch: Partial<Pick<Zone, 'name' | 'capacity'>>) => void;
  onDeleteZone: (id: string) => void;
  onApplyQuickGrid: (rows: number, cols: number) => void;
  onClearZones: () => void;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
}

export function ZoneManagementView({
  isDemoMode,
  videoFileName,
  zones,
  onUpdateZone,
  onDeleteZone,
  onApplyQuickGrid,
  onClearZones,
  settings,
  onUpdateSettings,
}: ZoneManagementViewProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-slate-800/80 pb-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-white md:text-2xl">Zone Management</h1>
          <p className="mt-1 text-xs text-slate-400">
            Configure polygon or grid zones and assign each region&apos;s{' '}
            <strong className="text-slate-200">User-defined capacity (assumption)</strong>.
          </p>
        </div>

        {!isDemoMode && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onApplyQuickGrid(2, 2)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap"
            >
              <Grid2x2 className="h-3.5 w-3.5 text-cyan-400" />
              <span>Quick 2×2 Grid</span>
            </button>
            <button
              type="button"
              onClick={() => onApplyQuickGrid(3, 3)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap"
            >
              <Grid3x3 className="h-3.5 w-3.5 text-cyan-400" />
              <span>Quick 3×3 Grid</span>
            </button>
            {zones.length > 0 && (
              <button
                type="button"
                onClick={onClearZones}
                className="inline-flex items-center gap-1.5 rounded-lg border border-orange-500/40 bg-orange-950/30 px-3 py-2 text-xs font-medium text-orange-200 hover:bg-orange-900/40 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear all</span>
              </button>
            )}
          </div>
        )}
      </div>

      {isDemoMode && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/25 px-4 py-3 text-xs text-amber-200">
          DEMO DATA – viewing read-only simulated demo zones. Switch off Demo Mode to edit live
          zones for your uploaded video.
        </div>
      )}

      {!isDemoMode && (
        <div className="rounded-xl border border-slate-800/80 bg-[#0e1526] px-4 py-3 text-xs text-slate-300">
          Persistence key:{' '}
          <span className="font-mono text-cyan-300">
            {videoFileName || 'No video loaded yet (draw zones in Live Analysis or load a video)'}
          </span>
          . Zones are saved locally in your browser&apos;s localStorage per video file name.
        </div>
      )}

      {/* Zones Table / Cards */}
      {zones.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-[#0e1526]/70 p-10 text-center">
          <MapPin className="mx-auto h-8 w-8 text-slate-500" />
          <h2 className="mt-3 text-base font-semibold text-white">No zones defined</h2>
          <p className="mt-1 text-xs text-slate-400">
            Use &ldquo;Quick 2×2 Grid&rdquo; or &ldquo;Quick 3×3 Grid&rdquo; above, or draw custom
            polygons directly on the video canvas in Live Analysis.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-800/80 bg-[#0e1526]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 text-xs text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Zone Name</th>
                <th className="px-4 py-3 font-medium">
                  User-defined capacity (assumption)
                </th>
                <th className="px-4 py-3 font-medium">Geometry</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {zones.map((zone) => (
                <tr key={zone.id} className="hover:bg-slate-800/30">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      {isDemoMode && (
                        <span className="font-mono text-[10px] font-semibold text-amber-400">
                          DEMO
                        </span>
                      )}
                      <input
                        type="text"
                        disabled={isDemoMode}
                        value={zone.name}
                        onChange={(e) => onUpdateZone(zone.id, { name: e.target.value })}
                        className="w-full max-w-xs rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-1.5 text-sm text-white focus:border-cyan-500 focus:outline-none disabled:opacity-60"
                      />
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      disabled={isDemoMode}
                      value={zone.capacity}
                      onChange={(e) =>
                        onUpdateZone(zone.id, { capacity: Number(e.target.value) || 0 })
                      }
                      className="w-28 rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-1.5 font-mono text-sm text-white tabular-nums focus:border-cyan-500 focus:outline-none disabled:opacity-60"
                    />
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-400 tabular-nums">
                    {zone.points.length} vertices
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      disabled={isDemoMode}
                      onClick={() => onDeleteZone(zone.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:border-orange-500/50 hover:text-orange-300 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Optional Reference-Line Calibration */}
      <div className="rounded-xl border border-slate-800/80 bg-[#0e1526] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Ruler className="h-4 w-4 text-cyan-400" />
            <div>
              <h2 className="text-sm font-semibold text-white">
                Optional Reference-Line Calibration
              </h2>
              <p className="text-xs text-slate-400">
                By default speeds are reported in pixels/second — relative units (uncalibrated).
                Enter a known image span to display approximate m/s estimates.
              </p>
            </div>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-200">
            <input
              type="checkbox"
              checked={settings.calibration.enabled}
              onChange={(e) =>
                onUpdateSettings({
                  calibration: { ...settings.calibration, enabled: e.target.checked },
                })
              }
              className="h-4 w-4 rounded border-slate-600 bg-[#080d1a] text-cyan-500"
            />
            <span>Enable approximate m/s readout</span>
          </label>
        </div>

        {settings.calibration.enabled && (
          <div className="mt-4 grid grid-cols-1 gap-4 border-t border-slate-800/80 pt-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs text-slate-400">
                Reference span in video (pixels)
              </label>
              <input
                type="number"
                min={1}
                value={settings.calibration.pixelLength}
                onChange={(e) =>
                  onUpdateSettings({
                    calibration: {
                      ...settings.calibration,
                      pixelLength: Math.max(1, Number(e.target.value) || 1),
                    },
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-1.5 font-mono text-sm text-white tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400">
                Real-world distance (metres, approx.)
              </label>
              <input
                type="number"
                min={0.1}
                step={0.1}
                value={settings.calibration.metersLength}
                onChange={(e) =>
                  onUpdateSettings({
                    calibration: {
                      ...settings.calibration,
                      metersLength: Math.max(0.1, Number(e.target.value) || 0.1),
                    },
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-1.5 font-mono text-sm text-white tabular-nums"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
