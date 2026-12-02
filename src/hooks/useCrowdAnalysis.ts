import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AlertItem,
  AppSettings,
  Detection,
  LayerVisibility,
  ModelInfo,
  Point,
  SampleRecord,
  Track,
  Zone,
  ZoneMetrics,
} from '../types/crowd';
import { CrowdAnalyticsEngine, resolveZoneForNormalizedPoint } from '../core/analytics';
import { renderVideoOverlay } from '../core/canvasRenderer';
import { postprocessYoloOutput, preprocessVideoFrame } from '../core/detector';
import { CrowdHeatmap } from '../core/heatmap';
import {
  checkBrowserInferenceSupport,
  createValidatedSession,
  runSessionInference,
  type LoadedOrtSession,
} from '../core/ortSession';
import { ByteTrackInspiredTracker } from '../core/tracker';
import { createGridZones, loadZonesForVideo, saveZonesForVideo, ZONE_PALETTE } from '../core/zoneStorage';

const MAX_VIDEO_BYTES = 500 * 1024 * 1024; // ~500 MB

export interface VideoState {
  url: string | null;
  fileName: string;
  width: number;
  height: number;
  duration: number;
  currentTime: number;
  isPlaying: boolean;
  playbackRate: number;
  error: string | null;
}

export interface InferenceStats {
  isProcessing: boolean;
  inferenceFps: number;
  avgInferenceMs: number;
  frameDetectionsCount: number;
  confirmedTracksCount: number;
  uniqueTrackIdsSeen: number;
  slowHintVisible: boolean;
  runtimeError: string | null;
}

export interface WholeClipProgress {
  active: boolean;
  progressPct: number;
  currentSec: number;
  totalSec: number;
}

export function useCrowdAnalysis(settings: AppSettings) {
  const [modelInfo, setModelInfo] = useState<ModelInfo>({
    status: 'loading',
    provider: null,
    sourceLabel: null,
    outputDims: null,
    outputFormat: null,
    errorMessage: null,
  });

  const [videoState, setVideoState] = useState<VideoState>({
    url: null,
    fileName: '',
    width: 0,
    height: 0,
    duration: 0,
    currentTime: 0,
    isPlaying: false,
    playbackRate: 1,
    error: null,
  });

  const [zones, setZones] = useState<Zone[]>([]);
  const [zoneMetrics, setZoneMetrics] = useState<ZoneMetrics[]>([]);
  const [samples, setSamples] = useState<SampleRecord[]>([]);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [detections, setDetections] = useState<Detection[]>([]);
  const [tracks, setTracks] = useState<Track[]>([]);

  const [layers, setLayers] = useState<LayerVisibility>({
    boxesAndIds: true,
    trails: true,
    zones: true,
    directionArrows: true,
    heatmap: false,
  });

  const [inferenceStats, setInferenceStats] = useState<InferenceStats>({
    isProcessing: false,
    inferenceFps: 0,
    avgInferenceMs: 0,
    frameDetectionsCount: 0,
    confirmedTracksCount: 0,
    uniqueTrackIdsSeen: 0,
    slowHintVisible: false,
    runtimeError: null,
  });

  const [wholeClip, setWholeClip] = useState<WholeClipProgress>({
    active: false,
    progressPct: 0,
    currentSec: 0,
    totalSec: 0,
  });

  const [sampleVideoNotice, setSampleVideoNotice] = useState<string | null>(null);

  // Refs for real-time loop without stale closures
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const tensorBufferRef = useRef<Float32Array>(new Float32Array(1 * 3 * 640 * 640));

  const ortSessionRef = useRef<LoadedOrtSession | null>(null);
  const trackerRef = useRef<ByteTrackInspiredTracker>(new ByteTrackInspiredTracker());
  const analyticsRef = useRef<CrowdAnalyticsEngine>(new CrowdAnalyticsEngine());
  const heatmapRef = useRef<CrowdHeatmap | null>(null);

  const settingsRef = useRef<AppSettings>(settings);
  settingsRef.current = settings;
  const zonesRef = useRef<Zone[]>(zones);
  zonesRef.current = zones;
  const layersRef = useRef<LayerVisibility>(layers);
  layersRef.current = layers;
  const latestMetricsRef = useRef<ZoneMetrics[]>(zoneMetrics);
  latestMetricsRef.current = zoneMetrics;
  const latestDetectionsRef = useRef<Detection[]>(detections);
  latestDetectionsRef.current = detections;
  const latestTracksRef = useRef<Track[]>(tracks);
  latestTracksRef.current = tracks;

  const isInferringRef = useRef(false);
  const frameCounterRef = useRef(0);
  const lastSampleRecordedTimeRef = useRef<number>(-Infinity);
  const inferenceTimesRef = useRef<number[]>([]);
  const lastInferenceEndTimestampRef = useRef<number | null>(null);
  const wholeClipCancelRef = useRef(false);
  const objectUrlRef = useRef<string | null>(null);

  // Zone drawing preview state (managed by UI, passed into overlay draw)
  const drawingStateRef = useRef<{
    drawMode: 'none' | 'polygon' | 'rectangle';
    drawingPoints: Point[];
    hoverPoint: Point | null;
    rectStart: Point | null;
  }>({
    drawMode: 'none',
    drawingPoints: [],
    hoverPoint: null,
    rectStart: null,
  });

  // Sync tracker config whenever settings change
  useEffect(() => {
    trackerRef.current.updateConfig({
      highConfThreshold: settings.trackerHighConf,
      lowConfThreshold: settings.trackerLowConf,
      stage1IoUThreshold: settings.trackerStage1IoU,
      stage2IoUThreshold: settings.trackerStage2IoU,
      minHitsToConfirm: settings.trackerMinHits,
      maxLostSamples: settings.trackerMaxLostSamples,
    });
  }, [settings]);

  // Initialize offscreen preprocess canvas + heatmap
  useEffect(() => {
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 640;
    offscreenCanvasRef.current = c;
    offscreenCtxRef.current = c.getContext('2d', { willReadFrequently: true });
    try {
      heatmapRef.current = new CrowdHeatmap(160, 90);
    } catch {
      heatmapRef.current = null;
    }

    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      if (ortSessionRef.current) {
        ortSessionRef.current.session.release().catch(() => {});
        ortSessionRef.current = null;
      }
    };
  }, []);

  const drawOverlayNow = useCallback(() => {
    const canvas = overlayCanvasRef.current;
    const video = videoRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const vw = video?.videoWidth || canvas.width;
    const vh = video?.videoHeight || canvas.height;
    renderVideoOverlay({
      ctx,
      width: canvas.width,
      height: canvas.height,
      videoWidth: vw,
      videoHeight: vh,
      layers: layersRef.current,
      zones: zonesRef.current,
      zoneMetrics: latestMetricsRef.current,
      detections: latestDetectionsRef.current,
      tracks: latestTracksRef.current,
      heatmap: heatmapRef.current,
      drawingPoints: drawingStateRef.current.drawingPoints,
      hoverPoint: drawingStateRef.current.hoverPoint,
      drawMode: drawingStateRef.current.drawMode,
      rectStart: drawingStateRef.current.rectStart,
    });
  }, []);

  const setDrawingPreview = useCallback(
    (next: {
      drawMode: 'none' | 'polygon' | 'rectangle';
      drawingPoints: Point[];
      hoverPoint: Point | null;
      rectStart: Point | null;
    }) => {
      drawingStateRef.current = next;
      drawOverlayNow();
    },
    [drawOverlayNow]
  );

  // Load ONNX model from ArrayBuffer
  const loadModelBuffer = useCallback(async (buffer: ArrayBuffer, label: string) => {
    setModelInfo({
      status: 'loading',
      provider: null,
      sourceLabel: label,
      outputDims: null,
      outputFormat: null,
      errorMessage: null,
    });

    if (ortSessionRef.current) {
      await ortSessionRef.current.session.release().catch(() => {});
      ortSessionRef.current = null;
    }

    try {
      const loaded = await createValidatedSession(buffer, label);
      ortSessionRef.current = loaded;
      setModelInfo(loaded.info);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setModelInfo({
        status: 'error',
        provider: null,
        sourceLabel: label,
        outputDims: null,
        outputFormat: null,
        errorMessage: msg,
      });
    }
  }, []);

  // Attempt auto-fetch of /models/yolov8n.onnx on startup
  useEffect(() => {
    let cancelled = false;
    async function fetchDefaultModel() {
      const support = checkBrowserInferenceSupport();
      if (!support.supported) {
        if (!cancelled) {
          setModelInfo({
            status: 'error',
            provider: null,
            sourceLabel: '/models/yolov8n.onnx',
            outputDims: null,
            outputFormat: null,
            errorMessage: support.reason ?? 'Browser does not support WebAssembly.',
          });
        }
        return;
      }

      try {
        const res = await fetch('/models/yolov8n.onnx');
        const ct = res.headers.get('content-type') || '';
        if (!res.ok || ct.includes('text/html')) {
          if (!cancelled) {
            setModelInfo({
              status: 'missing',
              provider: null,
              sourceLabel: '/models/yolov8n.onnx',
              outputDims: null,
              outputFormat: null,
              errorMessage: null,
            });
          }
          return;
        }
        const buf = await res.arrayBuffer();
        // Guard against SPA HTML fallback served with 200 OK
        const firstByte = new Uint8Array(buf.slice(0, 1))[0];
        if (buf.byteLength < 100_000 || firstByte === 0x3c) {
          if (!cancelled) {
            setModelInfo({
              status: 'missing',
              provider: null,
              sourceLabel: '/models/yolov8n.onnx',
              outputDims: null,
              outputFormat: null,
              errorMessage: null,
            });
          }
          return;
        }
        if (!cancelled) {
          await loadModelBuffer(buf, '/models/yolov8n.onnx');
        }
      } catch {
        if (!cancelled) {
          setModelInfo({
            status: 'missing',
            provider: null,
            sourceLabel: '/models/yolov8n.onnx',
            outputDims: null,
            outputFormat: null,
            errorMessage: null,
          });
        }
      }
    }
    fetchDefaultModel();
    return () => {
      cancelled = true;
    };
  }, [loadModelBuffer]);

  const loadModelFromFile = useCallback(
    async (file: File) => {
      if (!file.name.toLowerCase().endsWith('.onnx')) {
        setModelInfo({
          status: 'error',
          provider: null,
          sourceLabel: file.name,
          outputDims: null,
          outputFormat: null,
          errorMessage: 'Please select a valid .onnx model file exported from YOLOv8.',
        });
        return;
      }
      const buf = await file.arrayBuffer();
      await loadModelBuffer(buf, file.name);
    },
    [loadModelBuffer]
  );

  const resetLiveSession = useCallback(() => {
    trackerRef.current.reset();
    analyticsRef.current.reset();
    heatmapRef.current?.reset();
    frameCounterRef.current = 0;
    lastSampleRecordedTimeRef.current = -Infinity;
    inferenceTimesRef.current = [];
    lastInferenceEndTimestampRef.current = null;
    latestDetectionsRef.current = [];
    latestTracksRef.current = [];
    latestMetricsRef.current = [];
    setDetections([]);
    setTracks([]);
    setZoneMetrics([]);
    setSamples([]);
    setAlerts([]);
    setInferenceStats({
      isProcessing: false,
      inferenceFps: 0,
      avgInferenceMs: 0,
      frameDetectionsCount: 0,
      confirmedTracksCount: 0,
      uniqueTrackIdsSeen: 0,
      slowHintVisible: false,
      runtimeError: null,
    });
    drawOverlayNow();
  }, [drawOverlayNow]);

  const resetHeatmap = useCallback(() => {
    heatmapRef.current?.reset();
    drawOverlayNow();
  }, [drawOverlayNow]);

  const loadVideoFile = useCallback(
    (file: File) => {
      setSampleVideoNotice(null);
      if (file.size > MAX_VIDEO_BYTES) {
        setVideoState((prev) => ({
          ...prev,
          error: `File "${file.name}" is ${(file.size / (1024 * 1024)).toFixed(
            0
          )} MB, exceeding the ~500 MB browser memory limit. Please use a smaller clip.`,
        }));
        return;
      }

      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }

      const url = URL.createObjectURL(file);
      objectUrlRef.current = url;
      resetLiveSession();

      const savedZones = loadZonesForVideo(file.name);
      setZones(savedZones);
      zonesRef.current = savedZones;

      setVideoState({
        url,
        fileName: file.name,
        width: 0,
        height: 0,
        duration: 0,
        currentTime: 0,
        isPlaying: false,
        playbackRate: 1,
        error: null,
      });
    },
    [resetLiveSession]
  );

  const loadSampleVideo = useCallback(async () => {
    setSampleVideoNotice(null);
    try {
      const res = await fetch('/demo/sample.mp4', { method: 'GET' });
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || ct.includes('text/html')) {
        setSampleVideoNotice('No sample video bundled. Please upload one.');
        return;
      }
      const blob = await res.blob();
      if (blob.size < 10_000 || !blob.type.startsWith('video/')) {
        setSampleVideoNotice('No sample video bundled. Please upload one.');
        return;
      }
      const file = new File([blob], 'sample.mp4', { type: blob.type || 'video/mp4' });
      loadVideoFile(file);
    } catch {
      setSampleVideoNotice('No sample video bundled. Please upload one.');
    }
  }, [loadVideoFile]);

  // Persist zones whenever they change for the active video file
  useEffect(() => {
    if (videoState.fileName) {
      saveZonesForVideo(videoState.fileName, zones);
    }
    drawOverlayNow();
  }, [zones, videoState.fileName, drawOverlayNow]);

  useEffect(() => {
    drawOverlayNow();
  }, [layers, drawOverlayNow]);

  const processSingleFrame = useCallback(
    async (mediaTime: number) => {
      const loaded = ortSessionRef.current;
      const video = videoRef.current;
      const offCanvas = offscreenCanvasRef.current;
      const offCtx = offscreenCtxRef.current;

      if (!loaded || !video || !offCanvas || !offCtx) return;
      if (video.videoWidth === 0 || video.videoHeight === 0) return;

      isInferringRef.current = true;
      setInferenceStats((prev) => ({ ...prev, isProcessing: true, runtimeError: null }));

      try {
        const s = settingsRef.current;
        const { tensorData, letterbox } = preprocessVideoFrame(
          video,
          offCanvas,
          offCtx,
          tensorBufferRef.current,
          640
        );

        const { data, dims, inferenceMs } = await runSessionInference(loaded, tensorData);

        const minFloor = Math.min(s.confidenceThreshold, s.trackerLowConf);
        const { detections: allCandidates, formatInfo } = postprocessYoloOutput(
          data,
          dims,
          letterbox,
          minFloor,
          s.nmsIoUThreshold
        );

        if (!formatInfo.valid) {
          setModelInfo((prev) => ({
            ...prev,
            status: 'error',
            errorMessage: formatInfo.error ?? 'Unsupported model output dimensions.',
          }));
          setInferenceStats((prev) => ({
            ...prev,
            isProcessing: false,
            runtimeError: formatInfo.error ?? 'Unsupported model output dimensions.',
          }));
          return;
        }

        const visibleDetections = allCandidates.filter(
          (d) => d.confidence >= s.confidenceThreshold
        );

        const vw = video.videoWidth;
        const vh = video.videoHeight;
        const currentZones = zonesRef.current;

        const zoneResolver = (footPx: Point) =>
          resolveZoneForNormalizedPoint(
            { x: footPx.x / vw, y: footPx.y / vh },
            currentZones
          );

        const trackerOut = trackerRef.current.update(allCandidates, mediaTime, zoneResolver);

        // Update heatmap ONLY from real confirmed track bottom-centre foot positions
        const normalizedFeet: Point[] = [];
        for (const t of trackerOut.confirmedTracks) {
          if (t.history.length > 0) {
            const last = t.history[t.history.length - 1];
            normalizedFeet.push({ x: last.bottomX / vw, y: last.bottomY / vh });
          }
        }
        heatmapRef.current?.accumulate(normalizedFeet, mediaTime);

        const analyticsOut = analyticsRef.current.step({
          confirmedTracks: trackerOut.confirmedTracks,
          zones: currentZones,
          mediaTime,
          videoWidth: vw,
          videoHeight: vh,
          settings: s,
        });

        // Update timing stats
        const times = inferenceTimesRef.current;
        times.push(inferenceMs);
        if (times.length > 20) times.shift();
        const avgMs = times.reduce((a, b) => a + b, 0) / times.length;

        const now = performance.now();
        let fps = 0;
        if (lastInferenceEndTimestampRef.current !== null) {
          const wallDtSec = (now - lastInferenceEndTimestampRef.current) / 1000;
          if (wallDtSec > 0.005) {
            fps = 1 / wallDtSec;
          }
        }
        lastInferenceEndTimestampRef.current = now;

        latestDetectionsRef.current = visibleDetections;
        latestTracksRef.current = trackerOut.allTracks;
        latestMetricsRef.current = analyticsOut.zoneMetrics;

        setDetections(visibleDetections);
        setTracks([...trackerOut.allTracks]);
        setZoneMetrics(analyticsOut.zoneMetrics);

        if (analyticsOut.newAlerts.length > 0) {
          setAlerts((prev) => [...prev, ...analyticsOut.newAlerts].slice(-200));
        }

        // Record aggregate time-series sample roughly every 1.0s of video mediaTime
        if (
          mediaTime - lastSampleRecordedTimeRef.current >= 0.9 ||
          mediaTime < lastSampleRecordedTimeRef.current - 0.5
        ) {
          lastSampleRecordedTimeRef.current = mediaTime;
          const zoneSnapshot: SampleRecord['zones'] = {};
          for (const zm of analyticsOut.zoneMetrics) {
            zoneSnapshot[zm.zoneId] = {
              count: zm.count,
              occupancyPct: zm.occupancyPct,
              inflow: zm.inflow,
              outflow: zm.outflow,
              netFlow: zm.netFlow,
              meanSpeedPxPerSec: zm.meanSpeedPxPerSec,
              riskScore: zm.riskScore,
              riskBand: zm.riskBand,
            };
          }
          setSamples((prev) => [
            ...prev.slice(-600),
            {
              videoTimeSec: mediaTime,
              totalConfirmed: trackerOut.confirmedTracks.length,
              zones: zoneSnapshot,
            },
          ]);
        }

        setInferenceStats({
          isProcessing: false,
          inferenceFps: Number(fps.toFixed(1)),
          avgInferenceMs: Math.round(avgMs),
          frameDetectionsCount: visibleDetections.length,
          confirmedTracksCount: trackerOut.confirmedTracks.length,
          uniqueTrackIdsSeen: trackerOut.uniqueTrackIdsSeen,
          slowHintVisible: avgMs > 220 || (fps > 0 && fps < 4),
          runtimeError: null,
        });

        drawOverlayNow();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        setInferenceStats((prev) => ({
          ...prev,
          isProcessing: false,
          runtimeError: `Inference error: ${msg}`,
        }));
      } finally {
        isInferringRef.current = false;
      }
    },
    [drawOverlayNow]
  );

  // Real-time video frame loop (requestVideoFrameCallback with requestAnimationFrame fallback)
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !videoState.url || !videoState.isPlaying || wholeClip.active) {
      return;
    }

    let cancelled = false;
    let rvfcId: number | null = null;
    let rafId: number | null = null;
    let lastRafTime = -1;

    const handleFrame = (mediaTime: number) => {
      if (cancelled) return;
      setVideoState((prev) => ({ ...prev, currentTime: mediaTime }));

      frameCounterRef.current += 1;
      const everyN = Math.max(1, settingsRef.current.processEveryNFrames);
      if (
        modelInfo.status === 'ready' &&
        !isInferringRef.current &&
        frameCounterRef.current % everyN === 0
      ) {
        void processSingleFrame(mediaTime);
      }
    };

    const anyVideo = video as HTMLVideoElement & {
      requestVideoFrameCallback?: (
        cb: (now: number, metadata: { mediaTime: number }) => void
      ) => number;
      cancelVideoFrameCallback?: (handle: number) => void;
    };

    if (typeof anyVideo.requestVideoFrameCallback === 'function') {
      const onRvfc = (_now: number, metadata: { mediaTime: number }) => {
        if (cancelled) return;
        handleFrame(metadata.mediaTime);
        if (!video.paused && !video.ended) {
          rvfcId = anyVideo.requestVideoFrameCallback!(onRvfc);
        }
      };
      rvfcId = anyVideo.requestVideoFrameCallback(onRvfc);
    } else {
      const onRaf = () => {
        if (cancelled) return;
        if (!video.paused && !video.ended) {
          if (Math.abs(video.currentTime - lastRafTime) > 0.005) {
            lastRafTime = video.currentTime;
            handleFrame(video.currentTime);
          }
          rafId = requestAnimationFrame(onRaf);
        }
      };
      rafId = requestAnimationFrame(onRaf);
    }

    return () => {
      cancelled = true;
      if (rvfcId !== null && typeof anyVideo.cancelVideoFrameCallback === 'function') {
        anyVideo.cancelVideoFrameCallback(rvfcId);
      }
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
    };
  }, [
    videoState.url,
    videoState.isPlaying,
    wholeClip.active,
    modelInfo.status,
    processSingleFrame,
  ]);

  // Playback controls
  const playVideo = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !videoState.url) return;
    try {
      await video.play();
      setVideoState((prev) => ({ ...prev, isPlaying: true, error: null }));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to start video playback.';
      setVideoState((prev) => ({ ...prev, error: msg }));
    }
  }, [videoState.url]);

  const pauseVideo = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.pause();
    setVideoState((prev) => ({ ...prev, isPlaying: false }));
  }, []);

  const restartVideo = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.pause();
    video.currentTime = 0;
    resetLiveSession();
    setVideoState((prev) => ({ ...prev, isPlaying: false, currentTime: 0 }));
  }, [resetLiveSession]);

  const setPlaybackRate = useCallback((rate: number) => {
    const video = videoRef.current;
    if (video) {
      video.playbackRate = rate;
    }
    setVideoState((prev) => ({ ...prev, playbackRate: rate }));
  }, []);

  // Analyse whole clip by seeking at the sampling interval
  const analyzeWholeClip = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !videoState.url || modelInfo.status !== 'ready' || video.duration <= 0) {
      return;
    }
    video.pause();
    setVideoState((prev) => ({ ...prev, isPlaying: false }));
    resetLiveSession();

    wholeClipCancelRef.current = false;
    const duration = video.duration;
    const stepSec = Math.max(0.08, settingsRef.current.processEveryNFrames / 30);

    setWholeClip({
      active: true,
      progressPct: 0,
      currentSec: 0,
      totalSec: duration,
    });

    const seekTo = (timeSec: number) =>
      new Promise<void>((resolve) => {
        const onSeeked = () => {
          video.removeEventListener('seeked', onSeeked);
          resolve();
        };
        video.addEventListener('seeked', onSeeked);
        video.currentTime = Math.min(duration, timeSec);
      });

    for (let t = 0; t <= duration + 0.001; t += stepSec) {
      if (wholeClipCancelRef.current) break;
      const clampedT = Math.min(t, duration);
      await seekTo(clampedT);
      if (wholeClipCancelRef.current) break;
      setVideoState((prev) => ({ ...prev, currentTime: clampedT }));
      await processSingleFrame(clampedT);
      setWholeClip({
        active: true,
        progressPct: Math.min(100, Math.round((clampedT / duration) * 100)),
        currentSec: clampedT,
        totalSec: duration,
      });
      // Yield to browser UI thread
      await new Promise((r) => setTimeout(r, 0));
    }

    setWholeClip({
      active: false,
      progressPct: wholeClipCancelRef.current ? 0 : 100,
      currentSec: duration,
      totalSec: duration,
    });
  }, [modelInfo.status, processSingleFrame, resetLiveSession, videoState.url]);

  const cancelWholeClip = useCallback(() => {
    wholeClipCancelRef.current = true;
    setWholeClip((prev) => ({ ...prev, active: false }));
  }, []);

  // Zone CRUD helpers
  const addZone = useCallback((name: string, points: Point[], capacity = 20) => {
    setZones((prev) => [
      ...prev,
      {
        id: `zone-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: name.trim() || `Zone ${prev.length + 1}`,
        points,
        capacity: Math.max(1, Math.round(capacity)),
        color: ZONE_PALETTE[prev.length % ZONE_PALETTE.length],
      },
    ]);
  }, []);

  const updateZone = useCallback((id: string, patch: Partial<Pick<Zone, 'name' | 'capacity'>>) => {
    setZones((prev) =>
      prev.map((z) =>
        z.id === id
          ? {
              ...z,
              name: patch.name !== undefined ? patch.name : z.name,
              capacity:
                patch.capacity !== undefined
                  ? Math.max(0, Math.round(patch.capacity))
                  : z.capacity,
            }
          : z
      )
    );
  }, []);

  const deleteZone = useCallback((id: string) => {
    setZones((prev) => prev.filter((z) => z.id !== id));
  }, []);

  const applyQuickGrid = useCallback((rows: number, cols: number) => {
    const grid = createGridZones(rows, cols, 20);
    setZones(grid);
  }, []);

  const clearZones = useCallback(() => {
    setZones([]);
  }, []);

  // Video element event handlers
  const handleLoadedMetadata = useCallback(() => {
    const video = videoRef.current;
    const canvas = overlayCanvasRef.current;
    if (!video) return;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (canvas && vw > 0 && vh > 0) {
      canvas.width = vw;
      canvas.height = vh;
    }
    setVideoState((prev) => ({
      ...prev,
      width: vw,
      height: vh,
      duration: Number.isFinite(video.duration) ? video.duration : 0,
      error: null,
    }));
    drawOverlayNow();
  }, [drawOverlayNow]);

  const handleVideoEnded = useCallback(() => {
    setVideoState((prev) => ({ ...prev, isPlaying: false }));
  }, []);

  const handleVideoError = useCallback(() => {
    setVideoState((prev) => ({
      ...prev,
      isPlaying: false,
      error:
        'Unable to decode this video in the browser. The codec may be unsupported (try H.264 MP4 or VP8/VP9 WebM).',
    }));
  }, []);

  return {
    modelInfo,
    loadModelFromFile,
    videoRef,
    overlayCanvasRef,
    videoState,
    loadVideoFile,
    loadSampleVideo,
    sampleVideoNotice,
    playVideo,
    pauseVideo,
    restartVideo,
    setPlaybackRate,
    analyzeWholeClip,
    cancelWholeClip,
    wholeClip,
    handleLoadedMetadata,
    handleVideoEnded,
    handleVideoError,
    zones,
    addZone,
    updateZone,
    deleteZone,
    applyQuickGrid,
    clearZones,
    zoneMetrics,
    samples,
    alerts,
    detections,
    tracks,
    layers,
    setLayers,
    inferenceStats,
    resetLiveSession,
    resetHeatmap,
    setDrawingPreview,
    drawOverlayNow,
  };
}
