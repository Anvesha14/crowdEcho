import { RotateCcw } from 'lucide-react';
import type { AppSettings } from '../types/crowd';
import { DEFAULT_SETTINGS, normalizeWeights } from '../core/analytics';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onResetDefaults: () => void;
}

export function SettingsView({
  settings,
  onUpdateSettings,
  onResetDefaults,
}: SettingsViewProps) {
  const normW = normalizeWeights(settings.riskWeights);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-slate-800/80 pb-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-white md:text-2xl">Settings &amp; Parameters</h1>
          <p className="mt-1 text-xs text-slate-400">
            Configure ONNX detection thresholds, ByteTrack-inspired tracker gates, sliding flow
            windows, and heuristic risk weights.
          </p>
        </div>
        <button
          type="button"
          onClick={onResetDefaults}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reset to defaults</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Detection & Processing */}
        <section className="space-y-4 rounded-xl border border-slate-800/80 bg-[#0e1526] p-5">
          <h2 className="text-sm font-semibold text-white">Model Detection &amp; Sampling</h2>

          <div>
            <div className="flex justify-between text-xs">
              <label htmlFor="conf-slider" className="text-slate-300">
                Confidence threshold (person class 0)
              </label>
              <span className="font-mono text-cyan-300 tabular-nums">
                {settings.confidenceThreshold.toFixed(2)}
              </span>
            </div>
            <input
              id="conf-slider"
              type="range"
              min={0.1}
              max={0.9}
              step={0.05}
              value={settings.confidenceThreshold}
              onChange={(e) =>
                onUpdateSettings({ confidenceThreshold: Number(e.target.value) })
              }
              className="mt-2 w-full accent-cyan-500"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs">
              <label htmlFor="nms-slider" className="text-slate-300">
                Class-aware NMS IoU threshold
              </label>
              <span className="font-mono text-cyan-300 tabular-nums">
                {settings.nmsIoUThreshold.toFixed(2)}
              </span>
            </div>
            <input
              id="nms-slider"
              type="range"
              min={0.1}
              max={0.9}
              step={0.05}
              value={settings.nmsIoUThreshold}
              onChange={(e) =>
                onUpdateSettings({ nmsIoUThreshold: Number(e.target.value) })
              }
              className="mt-2 w-full accent-cyan-500"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs">
              <label htmlFor="frame-skip-slider" className="text-slate-300">
                Process every N frames (default {DEFAULT_SETTINGS.processEveryNFrames})
              </label>
              <span className="font-mono text-cyan-300 tabular-nums">
                {settings.processEveryNFrames}
              </span>
            </div>
            <input
              id="frame-skip-slider"
              type="range"
              min={1}
              max={15}
              step={1}
              value={settings.processEveryNFrames}
              onChange={(e) =>
                onUpdateSettings({ processEveryNFrames: Number(e.target.value) })
              }
              className="mt-2 w-full accent-cyan-500"
            />
          </div>
        </section>

        {/* ByteTrack-inspired Two-Stage IoU Tracker */}
        <section className="space-y-4 rounded-xl border border-slate-800/80 bg-[#0e1526] p-5">
          <h2 className="text-sm font-semibold text-white">
            ByteTrack-Inspired Two-Stage IoU Tracker
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs text-slate-400">
                Stage 1 high-conf gate (≥)
              </label>
              <input
                type="number"
                step={0.05}
                min={0.2}
                max={0.95}
                value={settings.trackerHighConf}
                onChange={(e) =>
                  onUpdateSettings({ trackerHighConf: Number(e.target.value) || 0.5 })
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-1.5 font-mono text-xs text-white tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400">
                Stage 2 low-conf gate (≥)
              </label>
              <input
                type="number"
                step={0.05}
                min={0.05}
                max={0.45}
                value={settings.trackerLowConf}
                onChange={(e) =>
                  onUpdateSettings({ trackerLowConf: Number(e.target.value) || 0.1 })
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-1.5 font-mono text-xs text-white tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400">Stage 1 IoU threshold</label>
              <input
                type="number"
                step={0.05}
                min={0.05}
                max={0.8}
                value={settings.trackerStage1IoU}
                onChange={(e) =>
                  onUpdateSettings({ trackerStage1IoU: Number(e.target.value) || 0.25 })
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-1.5 font-mono text-xs text-white tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400">Stage 2 IoU threshold</label>
              <input
                type="number"
                step={0.05}
                min={0.05}
                max={0.8}
                value={settings.trackerStage2IoU}
                onChange={(e) =>
                  onUpdateSettings({ trackerStage2IoU: Number(e.target.value) || 0.15 })
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-1.5 font-mono text-xs text-white tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400">Hits to confirm track</label>
              <input
                type="number"
                min={1}
                max={10}
                value={settings.trackerMinHits}
                onChange={(e) =>
                  onUpdateSettings({
                    trackerMinHits: Math.max(1, Number(e.target.value) || 3),
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-1.5 font-mono text-xs text-white tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400">
                Max lost samples kept
              </label>
              <input
                type="number"
                min={1}
                max={60}
                value={settings.trackerMaxLostSamples}
                onChange={(e) =>
                  onUpdateSettings({
                    trackerMaxLostSamples: Math.max(1, Number(e.target.value) || 15),
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-1.5 font-mono text-xs text-white tabular-nums"
              />
            </div>
          </div>
        </section>

        {/* Flow Window & Prediction Horizon */}
        <section className="space-y-4 rounded-xl border border-slate-800/80 bg-[#0e1526] p-5">
          <h2 className="text-sm font-semibold text-white">Flow &amp; Projection Horizon</h2>

          <div>
            <div className="flex justify-between text-xs">
              <label htmlFor="window-slider" className="text-slate-300">
                Sliding flow window (seconds)
              </label>
              <span className="font-mono text-cyan-300 tabular-nums">
                {settings.flowWindowSec}s
              </span>
            </div>
            <input
              id="window-slider"
              type="range"
              min={2}
              max={30}
              step={1}
              value={settings.flowWindowSec}
              onChange={(e) =>
                onUpdateSettings({ flowWindowSec: Number(e.target.value) })
              }
              className="mt-2 w-full accent-cyan-500"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs">
              <label htmlFor="horizon-slider" className="text-slate-300">
                Projection horizon T (seconds, 30–180s)
              </label>
              <span className="font-mono text-cyan-300 tabular-nums">
                {settings.predictionHorizonSec}s
              </span>
            </div>
            <input
              id="horizon-slider"
              type="range"
              min={30}
              max={180}
              step={10}
              value={settings.predictionHorizonSec}
              onChange={(e) =>
                onUpdateSettings({ predictionHorizonSec: Number(e.target.value) })
              }
              className="mt-2 w-full accent-cyan-500"
            />
          </div>
        </section>

        {/* Heuristic Risk Weights & Demonstration Thresholds */}
        <section className="space-y-4 rounded-xl border border-slate-800/80 bg-[#0e1526] p-5">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Heuristic Risk Weights &amp; Demonstration Thresholds
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Weights are auto-normalized to sum to 1.00. Band thresholds are demonstration
              defaults, not validated safety limits.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400">
                w1 Occupancy ({normW.w1.toFixed(2)})
              </label>
              <input
                type="number"
                step={0.05}
                min={0}
                max={1}
                value={settings.riskWeights.occupancy}
                onChange={(e) =>
                  onUpdateSettings({
                    riskWeights: {
                      ...settings.riskWeights,
                      occupancy: Math.max(0, Number(e.target.value) || 0),
                    },
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-1.5 font-mono text-xs text-white tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400">
                w2 Projected ({normW.w2.toFixed(2)})
              </label>
              <input
                type="number"
                step={0.05}
                min={0}
                max={1}
                value={settings.riskWeights.projected}
                onChange={(e) =>
                  onUpdateSettings({
                    riskWeights: {
                      ...settings.riskWeights,
                      projected: Math.max(0, Number(e.target.value) || 0),
                    },
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-1.5 font-mono text-xs text-white tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400">
                w3 Slowdown ({normW.w3.toFixed(2)})
              </label>
              <input
                type="number"
                step={0.05}
                min={0}
                max={1}
                value={settings.riskWeights.slowdown}
                onChange={(e) =>
                  onUpdateSettings({
                    riskWeights: {
                      ...settings.riskWeights,
                      slowdown: Math.max(0, Number(e.target.value) || 0),
                    },
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-1.5 font-mono text-xs text-white tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400">
                w4 Inflow Pressure ({normW.w4.toFixed(2)})
              </label>
              <input
                type="number"
                step={0.05}
                min={0}
                max={1}
                value={settings.riskWeights.inflowPressure}
                onChange={(e) =>
                  onUpdateSettings({
                    riskWeights: {
                      ...settings.riskWeights,
                      inflowPressure: Math.max(0, Number(e.target.value) || 0),
                    },
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-1.5 font-mono text-xs text-white tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 border-t border-slate-800/80 pt-3">
            <div>
              <label className="block text-xs text-slate-400">Moderate band min (0–100)</label>
              <input
                type="number"
                min={10}
                max={80}
                value={settings.riskThresholds.moderateMin}
                onChange={(e) => {
                  const mod = Math.max(10, Math.min(80, Number(e.target.value) || 31));
                  onUpdateSettings({
                    riskThresholds: {
                      moderateMin: mod,
                      highMin: Math.max(mod + 5, settings.riskThresholds.highMin),
                    },
                  });
                }}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-1.5 font-mono text-xs text-white tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400">High band min (0–100)</label>
              <input
                type="number"
                min={20}
                max={95}
                value={settings.riskThresholds.highMin}
                onChange={(e) => {
                  const high = Math.max(
                    settings.riskThresholds.moderateMin + 5,
                    Math.min(95, Number(e.target.value) || 61)
                  );
                  onUpdateSettings({
                    riskThresholds: {
                      ...settings.riskThresholds,
                      highMin: high,
                    },
                  });
                }}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-1.5 font-mono text-xs text-white tabular-nums"
              />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
