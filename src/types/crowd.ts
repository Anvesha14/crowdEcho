export interface Point {
  x: number;
  y: number;
}

export type BoundingBox = [number, number, number, number]; // [x1, y1, x2, y2] in video pixel coords

export interface Detection {
  bbox: BoundingBox;
  confidence: number;
  classId: number;
}

export type TrackState = 'tentative' | 'confirmed' | 'lost';

export interface TrackSample {
  time: number; // video mediaTime in seconds
  cx: number;
  cy: number;
  bottomX: number;
  bottomY: number;
  zoneId: string | null;
}

export interface Track {
  id: number;
  bbox: BoundingBox;
  confidence: number;
  state: TrackState;
  age: number;
  hits: number;
  misses: number;
  lastTime: number;
  vx: number; // px/s
  vy: number; // px/s
  emaVx: number; // smoothed px/s
  emaVy: number; // smoothed px/s
  history: TrackSample[];
  // Persistence buffer for zone transitions (must persist 2 samples)
  currentConfirmedZoneId: string | null;
  pendingZoneId: string | null;
  pendingZoneCount: number;
}

export interface Zone {
  id: string;
  name: string;
  points: Point[]; // normalized [0..1] relative to video width/height for resolution independence
  capacity: number; // User-defined capacity (assumption)
  color: string;
}

export type RiskBand = 'Low' | 'Moderate' | 'High' | 'Insufficient data';

export type CompassDirection = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

export interface RiskBreakdown {
  occupancyRatio: number; // O = N / capacity
  projectedOccupancyRatio: number; // O_hat
  slowdownRatio: number; // S
  inflowPressure: number; // P
  weights: {
    w1: number;
    w2: number;
    w3: number;
    w4: number;
  };
  contributions: {
    occupancyPctPts: number;
    projectedPctPts: number;
    slowdownPctPts: number;
    inflowPressurePctPts: number;
  };
  explanation: string;
}

export interface ZoneMetrics {
  zoneId: string;
  zoneName: string;
  count: number;
  capacity: number; // User-defined capacity (assumption)
  occupancyPct: number;
  inflow: number;
  outflow: number;
  netFlow: number;
  netFlowRatePerSec: number;
  inflowPerMin: number;
  outflowPerMin: number;
  meanVx: number;
  meanVy: number;
  meanSpeedPxPerSec: number | null;
  baselineSpeedPxPerSec: number | null;
  speedChangePct: number | null;
  dominantDirection: CompassDirection | null;
  hasFlowData: boolean;
  projectedCount: number | null;
  projectedOccupancyPct: number | null;
  riskScore: number | null;
  riskBand: RiskBand;
  riskBreakdown: RiskBreakdown | null;
  insufficientReason: string | null;
  suggestions: string[];
  isDemo?: boolean;
}

export interface AlertItem {
  id: string;
  zoneId: string;
  zoneName: string;
  videoTimeSec: number;
  type: 'capacity' | 'inflow' | 'slowdown' | 'band_change';
  band: RiskBand;
  message: string;
  suggestions: string[];
  isDemo?: boolean;
}

export interface SampleRecord {
  videoTimeSec: number;
  totalConfirmed: number;
  zones: Record<
    string,
    {
      count: number;
      occupancyPct: number;
      inflow: number;
      outflow: number;
      netFlow: number;
      meanSpeedPxPerSec: number | null;
      riskScore: number | null;
      riskBand: RiskBand;
    }
  >;
  isDemo?: boolean;
}

export interface ReferenceCalibration {
  enabled: boolean;
  pixelLength: number;
  metersLength: number;
}

export interface AppSettings {
  confidenceThreshold: number;
  nmsIoUThreshold: number;
  processEveryNFrames: number;
  trackerHighConf: number;
  trackerLowConf: number;
  trackerStage1IoU: number;
  trackerStage2IoU: number;
  trackerMinHits: number;
  trackerMaxLostSamples: number;
  flowWindowSec: number;
  predictionHorizonSec: number;
  riskWeights: {
    occupancy: number;
    projected: number;
    slowdown: number;
    inflowPressure: number;
  };
  riskThresholds: {
    moderateMin: number;
    highMin: number;
  };
  calibration: ReferenceCalibration;
}

export type OutputTensorFormat = 'yolov8_84_N' | 'yolov8_N_84' | 'e2e_N_6' | 'unsupported';

export interface ModelInfo {
  status: 'idle' | 'loading' | 'ready' | 'missing' | 'error';
  provider: 'webgpu' | 'wasm' | null;
  sourceLabel: string | null;
  outputDims: number[] | null;
  outputFormat: OutputTensorFormat | null;
  errorMessage: string | null;
}

export interface LayerVisibility {
  boxesAndIds: boolean;
  trails: boolean;
  zones: boolean;
  directionArrows: boolean;
  heatmap: boolean;
}

export type NavTab =
  | 'overview'
  | 'live'
  | 'zones'
  | 'analytics'
  | 'reports'
  | 'settings';
