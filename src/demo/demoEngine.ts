import type {
  AlertItem,
  AppSettings,
  CompassDirection,
  SampleRecord,
  Zone,
  ZoneMetrics,
} from '../types/crowd';
import { buildSuggestionsForZone, computeHeuristicRisk } from '../core/analytics';

export interface DemoDataset {
  videoName: string;
  zones: Zone[];
  zoneMetrics: ZoneMetrics[];
  samples: SampleRecord[];
  alerts: AlertItem[];
  totalDetectedPersons: number;
  currentStepTimeSec: number;
}

export const DEMO_ZONES: Zone[] = [
  {
    id: 'demo-entrance',
    name: 'Entrance Gate A',
    capacity: 25,
    color: '#06b6d4',
    points: [
      { x: 0.04, y: 0.12 },
      { x: 0.34, y: 0.12 },
      { x: 0.34, y: 0.52 },
      { x: 0.04, y: 0.52 },
    ],
  },
  {
    id: 'demo-main-stage',
    name: 'Main Stage Front',
    capacity: 40,
    color: '#3b82f6',
    points: [
      { x: 0.36, y: 0.1 },
      { x: 0.72, y: 0.1 },
      { x: 0.72, y: 0.65 },
      { x: 0.36, y: 0.65 },
    ],
  },
  {
    id: 'demo-food-court',
    name: 'Food Court Corridor',
    capacity: 20,
    color: '#f59e0b',
    points: [
      { x: 0.06, y: 0.56 },
      { x: 0.34, y: 0.56 },
      { x: 0.34, y: 0.92 },
      { x: 0.06, y: 0.92 },
    ],
  },
  {
    id: 'demo-exit',
    name: 'East Exit Passage',
    capacity: 30,
    color: '#10b981',
    points: [
      { x: 0.74, y: 0.2 },
      { x: 0.96, y: 0.2 },
      { x: 0.96, y: 0.85 },
      { x: 0.74, y: 0.85 },
    ],
  },
];

interface DemoWaveProfile {
  zoneId: string;
  baseCount: number;
  ampCount: number;
  phase: number;
  inflowBase: number;
  outflowBase: number;
  baselineSpeed: number;
  dir: CompassDirection;
  vxSign: number;
  vySign: number;
}

const PROFILES: DemoWaveProfile[] = [
  {
    zoneId: 'demo-entrance',
    baseCount: 14,
    ampCount: 6,
    phase: 0.3,
    inflowBase: 5,
    outflowBase: 2,
    baselineSpeed: 42,
    dir: 'E',
    vxSign: 1,
    vySign: 0.15,
  },
  {
    zoneId: 'demo-main-stage',
    baseCount: 28,
    ampCount: 9,
    phase: 1.1,
    inflowBase: 7,
    outflowBase: 3,
    baselineSpeed: 28,
    dir: 'N',
    vxSign: 0.1,
    vySign: -1,
  },
  {
    zoneId: 'demo-food-court',
    baseCount: 15,
    ampCount: 4,
    phase: 2.0,
    inflowBase: 4,
    outflowBase: 3,
    baselineSpeed: 31,
    dir: 'SE',
    vxSign: 0.7,
    vySign: 0.7,
  },
  {
    zoneId: 'demo-exit',
    baseCount: 7,
    ampCount: 3,
    phase: 2.7,
    inflowBase: 2,
    outflowBase: 4,
    baselineSpeed: 54,
    dir: 'E',
    vxSign: 1,
    vySign: 0,
  },
];

/**
 * Isolated Demo Mode generator.
 * Produces deterministic simulated time-series data flagged with isDemo: true.
 * Never touches Live Analysis state.
 */
export function buildDemoDataset(
  settings: AppSettings,
  tickStep = 12
): DemoDataset {
  const samples: SampleRecord[] = [];
  const alerts: AlertItem[] = [];
  const totalSteps = Math.max(8, Math.min(30, tickStep));
  const lastBandByZone = new Map<string, string>();
  let alertIdx = 1;
  let latestMetrics: ZoneMetrics[] = [];
  let latestTotal = 0;

  for (let step = 1; step <= totalSteps; step++) {
    const t = step * 3; // every 3 seconds
    const zoneMap: SampleRecord['zones'] = {};
    const stepMetrics: ZoneMetrics[] = [];
    let totalDetected = 0;

    for (let zi = 0; zi < DEMO_ZONES.length; zi++) {
      const zone = DEMO_ZONES[zi];
      const p = PROFILES[zi];
      const wave = Math.sin(step * 0.35 + p.phase);
      const count = Math.max(1, Math.round(p.baseCount + p.ampCount * wave));
      totalDetected += count;

      const inflow = Math.max(0, Math.round(p.inflowBase + 2.5 * Math.sin(step * 0.4 + p.phase)));
      const outflow = Math.max(0, Math.round(p.outflowBase + 1.5 * Math.cos(step * 0.35 + p.phase)));
      const netFlow = inflow - outflow;
      const netRate = netFlow / settings.flowWindowSec;

      const speedFactor = clampDemo(1 - 0.38 * Math.max(0, wave), 0.45, 1.1);
      const meanSpeed = Number((p.baselineSpeed * speedFactor).toFixed(1));
      const speedChangePct = ((meanSpeed - p.baselineSpeed) / p.baselineSpeed) * 100;

      const risk = computeHeuristicRisk({
        count,
        capacity: zone.capacity,
        netFlowRatePerSec: netRate,
        inflow,
        outflow,
        meanSpeedPxPerSec: meanSpeed,
        baselineSpeedPxPerSec: p.baselineSpeed,
        horizonSec: settings.predictionHorizonSec,
        weights: settings.riskWeights,
        thresholds: settings.riskThresholds,
      });

      const occupancyPct = (count / zone.capacity) * 100;
      const suggestions = buildSuggestionsForZone(
        risk.riskBand,
        risk.breakdown.occupancyRatio,
        inflow,
        outflow,
        risk.breakdown.slowdownRatio
      );

      zoneMap[zone.id] = {
        count,
        occupancyPct,
        inflow,
        outflow,
        netFlow,
        meanSpeedPxPerSec: meanSpeed,
        riskScore: risk.riskScore,
        riskBand: risk.riskBand,
      };

      stepMetrics.push({
        zoneId: zone.id,
        zoneName: zone.name,
        count,
        capacity: zone.capacity,
        occupancyPct,
        inflow,
        outflow,
        netFlow,
        netFlowRatePerSec: netRate,
        inflowPerMin: (inflow / settings.flowWindowSec) * 60,
        outflowPerMin: (outflow / settings.flowWindowSec) * 60,
        meanVx: meanSpeed * p.vxSign,
        meanVy: meanSpeed * p.vySign,
        meanSpeedPxPerSec: meanSpeed,
        baselineSpeedPxPerSec: p.baselineSpeed,
        speedChangePct,
        dominantDirection: p.dir,
        hasFlowData: true,
        projectedCount: risk.projectedCount,
        projectedOccupancyPct: risk.projectedOccupancyRatio * 100,
        riskScore: risk.riskScore,
        riskBand: risk.riskBand,
        riskBreakdown: risk.breakdown,
        insufficientReason: null,
        suggestions,
        isDemo: true,
      });

      const prevBand = lastBandByZone.get(zone.id);
      if (
        prevBand &&
        prevBand !== risk.riskBand &&
        (risk.riskBand === 'Moderate' || risk.riskBand === 'High')
      ) {
        alerts.push({
          id: `demo-alert-${alertIdx++}`,
          zoneId: zone.id,
          zoneName: zone.name,
          videoTimeSec: t,
          type: 'band_change',
          band: risk.riskBand,
          message: `${zone.name}: Heuristic risk band shifted from ${prevBand} to ${risk.riskBand} (DEMO simulated).`,
          suggestions,
          isDemo: true,
        });
      } else if (risk.breakdown.occupancyRatio >= 0.8 && step % 4 === 0) {
        alerts.push({
          id: `demo-alert-${alertIdx++}`,
          zoneId: zone.id,
          zoneName: zone.name,
          videoTimeSec: t,
          type: 'capacity',
          band: risk.riskBand,
          message: `${zone.name}: Occupancy is approaching configured capacity (${Math.round(
            occupancyPct
          )}%, DEMO simulated).`,
          suggestions,
          isDemo: true,
        });
      }
      lastBandByZone.set(zone.id, risk.riskBand);
    }

    samples.push({
      videoTimeSec: t,
      totalConfirmed: totalDetected,
      zones: zoneMap,
      isDemo: true,
    });
    latestMetrics = stepMetrics;
    latestTotal = totalDetected;
  }

  return {
    videoName: 'DEMO-simulated-concourse-scenario',
    zones: DEMO_ZONES,
    zoneMetrics: latestMetrics,
    samples,
    alerts,
    totalDetectedPersons: latestTotal,
    currentStepTimeSec: totalSteps * 3,
  };
}

function clampDemo(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}
