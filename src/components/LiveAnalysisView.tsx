import { useCallback, useEffect, useState, type DragEvent, type MouseEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  Film,
  Flame,
  Grid2x2,
  Pause,
  Pentagon,
  Play,
  RotateCcw,
  ScanSearch,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  LayerVisibility,
  ModelInfo,
  Point,
  Zone,
  ZoneMetrics,
} from '../types/crowd';
import type { InferenceStats, VideoState, WholeClipProgress } from '../hooks/useCrowdAnalysis';
import { formatVideoTime } from '../core/reports';
import { ModelStatusCard } from './ModelStatusCard';
import { RiskBadge } from './RiskBadge';

interface LiveAnalysisViewProps {
  isDemoMode: boolean;
  onExitDemoMode: () => void;
  modelInfo: ModelInfo;
  onSelectModelFile: (file: File) => void;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  overlayCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  videoState: VideoState;
  onLoadVideoFile: (file: File) => void;
  onLoadSampleVideo: () => void;
  sampleVideoNotice: string | null;
  onPlay: () => void;
  onPause: () => void;
  onRestart: () => void;
  onSetPlaybackRate: (rate: number) => void;
  onAnalyzeWholeClip: () => void;
  onCancelWholeClip: () => void;
  wholeClip: WholeClipProgress;
  onLoadedMetadata: () => void;
  onVideoEnded: () => void;
  onVideoError: () => void;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  layers: LayerVisibility;
  onUpdateLayers: (patch: Partial<LayerVisibility>) => void;
  onResetHeatmap: () => void;
  inferenceStats: InferenceStats;
  zones: Zone[];
  zoneMetrics: ZoneMetrics[];
  onAddZone: (name: string, points: Point[], capacity?: number) => void;
  onApplyQuickGrid: (rows: number, cols: number) => void;
  onSetDrawingPreview: (preview: {
    drawMode: 'none' | 'polygon' | 'rectangle';
    drawingPoints: Point[];
    hoverPoint: Point | null;
    rectStart: Point | null;
  }) => void;
}

export function LiveAnalysisView({
  isDemoMode,
  onExitDemoMode,
  modelInfo,
  onSelectModelFile,
  videoRef,
  overlayCanvasRef,
  videoState,
  onLoadVideoFile,
  onLoadSampleVideo,
  sampleVideoNotice,
  onPlay,
  onPause,
  onRestart,
  onSetPlaybackRate,
  onAnalyzeWholeClip,
  onCancelWholeClip,
  wholeClip,
  onLoadedMetadata,
  onVideoEnded,
  onVideoError,
  settings,
  onUpdateSettings,
  layers,
  onUpdateLayers,
  onResetHeatmap,
  inferenceStats,
  zones,
  zoneMetrics,
  onAddZone,
  onApplyQuickGrid,
  onSetDrawingPreview,
}: LiveAnalysisViewProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [drawMode, setDrawMode] = useState<'none' | 'polygon' | 'rectangle'>('none');
  const [drawingPoints, setDrawingPoints] = useState<Point[]>([]);
  const [rectStart, setRectStart] = useState<Point | null>(null);
  const [hoverPoint, setHoverPoint] = useState<Point | null>(null);

  const modelReady = modelInfo.status === 'ready';
  const hasVideo = Boolean(videoState.url);

  useEffect(() => {
    onSetDrawingPreview({
      drawMode,
      drawingPoints,
      hoverPoint,
      rectStart,
    });
  }, [drawMode, drawingPoints, hoverPoint, rectStart, onSetDrawingPreview]);

  const getNormalizedPoint = useCallback((e: MouseEvent<HTMLCanvasElement>): Point | null => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    return { x, y };
  }, [overlayCanvasRef]);

  const cancelDrawing = useCallback(() => {
    setDrawMode('none');
    setDrawingPoints([]);
    setRectStart(null);
    setHoverPoint(null);
  }, []);

  const finishPolygon = useCallback(
    (pts: Point[]) => {
      if (pts.length >= 3) {
        onAddZone(`Zone ${zones.length + 1}`, pts, 20);
      }
      cancelDrawing();
    },
    [cancelDrawing, onAddZone, zones.length]
  );

  const handleCanvasMouseDown = (e: MouseEvent<HTMLCanvasElement>) => {
    if (drawMode === 'none') return;
    const pt = getNormalizedPoint(e);
    if (!pt) return;

    if (drawMode === 'rectangle') {
      if (!rectStart) {
        setRectStart(pt);
      } else {
        const x1 = Math.min(rectStart.x, pt.x);
        const y1 = Math.min(rectStart.y, pt.y);
        const x2 = Math.max(rectStart.x, pt.x);
        const y2 = Math.max(rectStart.y, pt.y);
        if (x2 - x1 > 0.02 && y2 - y1 > 0.02) {
          onAddZone(
            `Zone ${zones.length + 1}`,
            [
              { x: x1, y: y1 },
              { x: x2, y: y1 },
              { x: x2, y: y2 },
              { x: x1, y: y2 },
            ],
            20
          );
        }
        cancelDrawing();
      }
      return;
    }

    if (drawMode === 'polygon') {
      // Ignore duplicate click right next to previous vertex on dblclick
      const last = drawingPoints[drawingPoints.length - 1];
      if (last && Math.hypot(last.x - pt.x, last.y - pt.y) < 0.006) return;
      setDrawingPoints((prev) => [...prev, pt]);
    }
  };

  const handleCanvasDoubleClick = () => {
    if (drawMode === 'polygon' && drawingPoints.length >= 3) {
      finishPolygon(drawingPoints);
    }
  };

  const handleCanvasMouseMove = (e: MouseEvent<HTMLCanvasElement>) => {
    if (drawMode === 'none') return;
    const pt = getNormalizedPoint(e);
    setHoverPoint(pt);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onLoadVideoFile(file);
  };

  return (
    <div className="space-y-5">
      {/* Page Title */}
      <div className="flex flex-col gap-3 border-b border-slate-800/80 pb-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-white md:text-2xl">Live Video Analysis</h1>
          <p className="mt-1 text-xs text-slate-400">
            100% browser-side YOLOv8 ONNX inference and ByteTrack-inspired tracking. No frames leave
            your device.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-400">
            Model:{' '}
            <strong className="font-mono text-slate-200">
              {modelReady ? `${modelInfo.provider?.toUpperCase()} (${modelInfo.outputFormat})` : 'Not loaded'}
            </strong>
          </span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span className="text-slate-400">
            Inference:{' '}
            <strong className="font-mono text-cyan-300 tabular-nums">
              {inferenceStats.avgInferenceMs > 0
                ? `${inferenceStats.avgInferenceMs} ms (${inferenceStats.inferenceFps} FPS)`
                : 'Idle'}
            </strong>
          </span>
        </div>
      </div>

      {/* Isolation notice if Demo Mode is currently switched on */}
      {isDemoMode && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-950/25 px-4 py-3 text-xs text-amber-200">
          <span>
            Demo Mode is active in other views, but <strong>Live Analysis never displays simulated data</strong>.
            All detections, counts, and overlays below come strictly from real ONNX inference.
          </span>
          <button
            type="button"
            onClick={onExitDemoMode}
            className="rounded-lg border border-amber-400/50 bg-amber-500/20 px-3 py-1.5 text-xs font-medium text-amber-100 hover:bg-amber-500/30 whitespace-nowrap shrink-0"
          >
            Switch to Live Mode
          </button>
        </div>
      )}

      {/* Missing / Unsupported Model Banner */}
      {!modelReady && (
        <ModelStatusCard modelInfo={modelInfo} onSelectModelFile={onSelectModelFile} />
      )}

      {/* Slow inference advisory */}
      {inferenceStats.slowHintVisible && (
        <div className="flex items-center gap-2.5 rounded-xl border border-amber-500/30 bg-amber-950/20 px-4 py-2.5 text-xs text-amber-200">
          <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
          <span>
            Inference is averaging {inferenceStats.avgInferenceMs} ms/frame ({inferenceStats.inferenceFps} FPS).
            Consider raising <strong>&ldquo;Process every N frames&rdquo;</strong> (currently {settings.processEveryNFrames}) for smoother playback.
          </span>
        </div>
      )}

      {/* Video & Runtime errors */}
      {(videoState.error || inferenceStats.runtimeError || sampleVideoNotice) && (
        <div className="rounded-xl border border-orange-500/40 bg-orange-950/25 px-4 py-3 text-xs text-orange-200">
          {videoState.error || inferenceStats.runtimeError || sampleVideoNotice}
        </div>
      )}

      {/* Video Stage + Overlay Canvas */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-4">
        <div className="space-y-4 xl:col-span-3">
          {/* Video upload bar / dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`relative overflow-hidden rounded-xl border transition-colors ${
              isDragging
                ? 'border-cyan-400 bg-cyan-950/20'
                : 'border-slate-800/80 bg-[#050811]'
            }`}
          >
            {!hasVideo ? (
              <div className="flex min-h-[380px] flex-col items-center justify-center p-8 text-center">
                <Film className="h-10 w-10 text-slate-500" />
                <h2 className="mt-3 text-base font-semibold text-white">
                  Upload a crowd video to begin
                </h2>
                <p className="mt-1 max-w-md text-xs text-slate-400">
                  Drag and drop an MP4 or WebM video here (max ~500 MB), or choose a file from your
                  computer. Video stays in browser memory and is never uploaded.
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-cyan-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-cyan-500 whitespace-nowrap">
                    <Upload className="h-4 w-4" />
                    <span>Choose video file</span>
                    <input
                      type="file"
                      accept="video/mp4,video/webm,video/*"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) onLoadVideoFile(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={onLoadSampleVideo}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 whitespace-nowrap"
                  >
                    <Film className="h-4 w-4 text-cyan-400" />
                    <span>Load sample video</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="relative flex w-full items-center justify-center bg-black">
                <div className="relative w-full">
                  <video
                    ref={videoRef}
                    src={videoState.url ?? undefined}
                    muted
                    playsInline
                    onLoadedMetadata={onLoadedMetadata}
                    onEnded={onVideoEnded}
                    onError={onVideoError}
                    className="block max-h-[62vh] w-full bg-black object-contain"
                  />
                  <canvas
                    ref={overlayCanvasRef}
                    onMouseDown={handleCanvasMouseDown}
                    onDoubleClick={handleCanvasDoubleClick}
                    onMouseMove={handleCanvasMouseMove}
                    className={`absolute inset-0 h-full w-full ${
                      drawMode !== 'none' ? 'cursor-crosshair' : 'pointer-events-none'
                    }`}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Zone drawing & Playback Controls */}
          <div className="space-y-3 rounded-xl border border-slate-800/80 bg-[#0e1526] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Playback controls */}
              <div className="flex flex-wrap items-center gap-2">
                {!videoState.isPlaying ? (
                  <button
                    type="button"
                    disabled={!hasVideo || !modelReady || wholeClip.active}
                    onClick={onPlay}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>Play</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onPause}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-amber-500 whitespace-nowrap shrink-0"
                  >
                    <Pause className="h-3.5 w-3.5" />
                    <span>Pause</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={!hasVideo || wholeClip.active}
                  onClick={onRestart}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Restart</span>
                </button>

                {!wholeClip.active ? (
                  <button
                    type="button"
                    disabled={!hasVideo || !modelReady}
                    onClick={onAnalyzeWholeClip}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-950/40 px-3 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-900/50 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    <ScanSearch className="h-3.5 w-3.5" />
                    <span>Analyse whole clip</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onCancelWholeClip}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-orange-500/40 bg-orange-950/40 px-3 py-2 text-xs font-medium text-orange-200 hover:bg-orange-900/50 whitespace-nowrap shrink-0"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Stop scan</span>
                  </button>
                )}
              </div>

              {/* Speed + Sampling + Replace Video */}
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-400">Speed</span>
                  <select
                    value={videoState.playbackRate}
                    onChange={(e) => onSetPlaybackRate(Number(e.target.value))}
                    className="rounded-lg border border-slate-700 bg-[#080d1a] px-2 py-1.5 font-mono text-xs text-slate-200"
                    aria-label="Playback speed"
                  >
                    <option value={0.5}>0.5×</option>
                    <option value={1}>1.0×</option>
                    <option value={1.5}>1.5×</option>
                    <option value={2}>2.0×</option>
                  </select>
                </div>

                <div className="flex items-center gap-1.5">
                  <label htmlFor="every-n-frames" className="text-slate-400 whitespace-nowrap">
                    Process every
                  </label>
                  <input
                    id="every-n-frames"
                    type="number"
                    min={1}
                    max={30}
                    value={settings.processEveryNFrames}
                    onChange={(e) =>
                      onUpdateSettings({
                        processEveryNFrames: Math.max(1, Math.min(30, Number(e.target.value) || 1)),
                      })
                    }
                    className="w-14 rounded-lg border border-slate-700 bg-[#080d1a] px-2 py-1.5 font-mono text-xs text-slate-200 tabular-nums"
                  />
                  <span className="text-slate-400">frames</span>
                </div>

                {hasVideo && (
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap">
                    <Upload className="h-3.5 w-3.5" />
                    <span>Replace video</span>
                    <input
                      type="file"
                      accept="video/mp4,video/webm,video/*"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) onLoadVideoFile(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
              </div>
            </div>

            {/* Video mediaTime & Whole-clip progress bar */}
            {hasVideo && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/70 pt-3 text-xs">
                <div className="flex items-center gap-2 font-mono text-slate-300 tabular-nums">
                  <span>{videoState.fileName}</span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span>
                    {formatVideoTime(videoState.currentTime)} / {formatVideoTime(videoState.duration)}
                  </span>
                  {videoState.width > 0 && (
                    <>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span>
                        {videoState.width}×{videoState.height}
                      </span>
                    </>
                  )}
                </div>

                {wholeClip.active && (
                  <div className="flex flex-1 items-center gap-3 min-w-[200px] max-w-sm">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full bg-cyan-400 transition-all"
                        style={{ width: `${wholeClip.progressPct}%` }}
                      />
                    </div>
                    <span className="font-mono text-xs text-cyan-300 tabular-nums">
                      {wholeClip.progressPct}%
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Zone drawing & Overlay layer toggles */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/70 pt-3">
              {/* Drawing Tools */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!hasVideo}
                  onClick={() => {
                    setRectStart(null);
                    setDrawingPoints([]);
                    setDrawMode((m) => (m === 'polygon' ? 'none' : 'polygon'));
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    drawMode === 'polygon'
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                      : 'border-slate-700 bg-slate-800/60 text-slate-300 hover:bg-slate-800 disabled:opacity-40'
                  }`}
                >
                  <Pentagon className="h-3.5 w-3.5" />
                  <span>Draw Polygon</span>
                </button>

                <button
                  type="button"
                  disabled={!hasVideo}
                  onClick={() => {
                    setDrawingPoints([]);
                    setRectStart(null);
                    setDrawMode((m) => (m === 'rectangle' ? 'none' : 'rectangle'));
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    drawMode === 'rectangle'
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                      : 'border-slate-700 bg-slate-800/60 text-slate-300 hover:bg-slate-800 disabled:opacity-40'
                  }`}
                >
                  <Square className="h-3.5 w-3.5" />
                  <span>Draw Rectangle</span>
                </button>

                {drawMode === 'polygon' && drawingPoints.length >= 3 && (
                  <button
                    type="button"
                    onClick={() => finishPolygon(drawingPoints)}
                    className="rounded-lg bg-cyan-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-cyan-500 whitespace-nowrap"
                  >
                    Finish Polygon ({drawingPoints.length} pts)
                  </button>
                )}

                {drawMode !== 'none' && (
                  <button
                    type="button"
                    onClick={cancelDrawing}
                    className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 whitespace-nowrap"
                  >
                    Cancel
                  </button>
                )}

                <button
                  type="button"
                  disabled={!hasVideo}
                  onClick={() => onApplyQuickGrid(2, 2)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/60 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <Grid2x2 className="h-3.5 w-3.5" />
                  <span>2×2 Grid</span>
                </button>
              </div>

              {/* Layer Toggles */}
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['boxesAndIds', 'Boxes + IDs'],
                    ['trails', 'Trails'],
                    ['zones', 'Zones'],
                    ['directionArrows', 'Arrows'],
                    ['heatmap', 'Heatmap'],
                  ] as Array<[keyof LayerVisibility, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onUpdateLayers({ [key]: !layers[key] })}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      layers[key]
                        ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                        : 'border-slate-800 bg-[#080d1a] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}

                <button
                  type="button"
                  onClick={onResetHeatmap}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-[#080d1a] px-2.5 py-1.5 text-xs text-slate-400 hover:text-slate-200 whitespace-nowrap shrink-0"
                  title="Reset accumulated heatmap"
                >
                  <Flame className="h-3.5 w-3.5 text-amber-400" />
                  <span>Reset heatmap</span>
                </button>
              </div>
            </div>

            {drawMode !== 'none' && (
              <p className="text-xs text-cyan-300">
                {drawMode === 'polygon'
                  ? 'Click on the video to place polygon vertices, then double-click (or press Finish Polygon) to close the zone.'
                  : 'Click one corner on the video, then click the opposite corner to create a rectangular zone.'}
              </p>
            )}
          </div>
        </div>

        {/* Right Telemetry & Zone Readout Rail */}
        <div className="space-y-4">
          {/* Separated Detection vs Track Counters */}
          <div className="rounded-xl border border-slate-800/80 bg-[#0e1526] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Detection &amp; Tracking</h2>
              <Activity className="h-4 w-4 text-cyan-400" />
            </div>

            <div className="space-y-2.5 border-t border-slate-800/80 pt-3">
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-slate-400">Detections in this frame</span>
                <span className="font-mono text-lg font-semibold text-slate-100 tabular-nums">
                  {inferenceStats.frameDetectionsCount}
                </span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-slate-400">Confirmed tracks (≥{settings.trackerMinHits} hits)</span>
                <span className="font-mono text-lg font-semibold text-cyan-300 tabular-nums">
                  {inferenceStats.confirmedTracksCount}
                </span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-slate-400">Unique track IDs seen so far</span>
                <span className="font-mono text-lg font-semibold text-slate-200 tabular-nums">
                  {inferenceStats.uniqueTrackIdsSeen}
                </span>
              </div>
              <p className="text-[11px] leading-snug text-slate-500">
                Note: ID switches during occlusion or fast motion can inflate the unique track ID
                count. Only confirmed tracks enter zone statistics.
              </p>
            </div>
          </div>

          {/* Live Zone Status */}
          <div className="rounded-xl border border-slate-800/80 bg-[#0e1526] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Zone Live Readout</h2>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {zones.length} zones
              </span>
            </div>

            {zones.length === 0 ? (
              <p className="border-t border-slate-800/80 pt-3 text-xs text-slate-400">
                Draw a polygon/rectangle on the video or click <strong>2×2 Grid</strong> to measure
                per-zone occupancy and heuristic risk.
              </p>
            ) : (
              <div className="space-y-3 border-t border-slate-800/80 pt-3">
                {zones.map((z) => {
                  const zm = zoneMetrics.find((m) => m.zoneId === z.id);
                  return (
                    <div
                      key={z.id}
                      className="border-b border-slate-800/60 pb-2.5 last:border-b-0 last:pb-0"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-slate-100">
                          {z.name}
                        </span>
                        <RiskBadge band={zm?.riskBand ?? 'Insufficient data'} score={zm?.riskScore} />
                      </div>
                      <div className="mt-1 flex items-center justify-between text-xs text-slate-400">
                        <span className="font-mono tabular-nums">
                          {zm?.count ?? 0} / {z.capacity} cap ({(zm?.occupancyPct ?? 0).toFixed(0)}%)
                        </span>
                        <span className="font-mono tabular-nums">
                          net {zm ? (zm.netFlow >= 0 ? `+${zm.netFlow}` : zm.netFlow) : '0'}
                        </span>
                      </div>
                      {zm?.insufficientReason && (
                        <p className="mt-1 text-[11px] text-slate-500">{zm.insufficientReason}</p>
                      )}
                      {zm?.riskBreakdown && (
                        <p className="mt-1 font-mono text-[11px] text-slate-400">
                          {zm.riskBreakdown.explanation}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
