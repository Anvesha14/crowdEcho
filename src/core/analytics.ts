import type {
  AlertItem,
  AppSettings,
  CompassDirection,
  Point,
  RiskBand,
  RiskBreakdown,
  Track,
  Zone,
  ZoneMetrics,
} from '../types/crowd';
import { clamp, pointInPolygon } from './geometry';

export const DEFAULT_SETTINGS: AppSettings = {
  confidenceThreshold: 0.35,
  nmsIoUThreshold: 0.5,
  processEveryNFrames: 3,
  trackerHighConf: 0.5,
  trackerLowConf: 0.1,
  trackerStage1IoU: 0.25,
  trackerStage2IoU: 0.15,
  trackerMinHits: 3,
  trackerMaxLostSamples: 15,
  flowWindowSec: 5,
  predictionHorizonSec: 60,
  riskWeights: {
    occupancy: 0.35,
    projected: 0.3,
    slowdown: 0.2,
    inflowPressure: 0.15,
  },
  riskThresholds: {
    moderateMin: 31,
    highMin: 61,
  },
  calibration: {
    enabled: false,
    pixelLength: 120,
    metersLength: 5,
  },
};

export interface ZoneTransitionEvent {
  time: number;
  zoneId: string;
  direction: 'in' | 'out';
  trackId: number;
}

export interface ZoneTemporalState {
  emaNetFlowRate: number;
  speedHistory: Array<{ time: number; speed: number }>;
  lastBand: RiskBand;
  lastAlertTimes: Record<string, number>;
}

/**
 * 8 compass points relative to the image coordinate system:
 * +x = East (right), -y = North (up), +y = South (down), -x = West (left).
 */
export function vectorToCompass(vx: number, vy: number): CompassDirection {
  const angleRad = Math.atan2(vy, vx); // 0 = East, +pi/2 = South, -pi/2 = North
  const deg = ((angleRad * 180) / Math.PI + 360) % 360;
  if (deg >= 337.5 || deg < 22.5) return 'E';
  if (deg >= 22.5 && deg < 67.5) return 'SE';
  if (deg >= 67.5 && deg < 112.5) return 'S';
  if (deg >= 112.5 && deg < 157.5) return 'SW';
  if (deg >= 157.5 && deg < 202.5) return 'W';
  if (deg >= 202.5 && deg < 247.5) return 'NW';
  if (deg >= 247.5 && deg < 292.5) return 'N';
  return 'NE';
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) * 0.5;
}

export function normalizeWeights(weights: AppSettings['riskWeights']): {
  w1: number;
  w2: number;
  w3: number;
  w4: number;
} {
  const sum =
    weights.occupancy +
    weights.projected +
    weights.slowdown +
    weights.inflowPressure;
  if (sum <= 0) {
    return { w1: 0.35, w2: 0.3, w3: 0.2, w4: 0.15 };
  }
  return {
    w1: weights.occupancy / sum,
    w2: weights.projected / sum,
    w3: weights.slowdown / sum,
    w4: weights.inflowPressure / sum,
  };
}

export function resolveZoneForNormalizedPoint(
  normalizedFoot: Point,
  zones: Zone[]
): string | null {
  for (const zone of zones) {
    if (zone.points.length >= 3 && pointInPolygon(normalizedFoot, zone.points)) {
      return zone.id;
    }
  }
  return null;
}

export function computeHeuristicRisk(params: {
  count: number;
  capacity: number;
  netFlowRatePerSec: number;
  inflow: number;
  outflow: number;
  meanSpeedPxPerSec: number | null;
  baselineSpeedPxPerSec: number | null;
  horizonSec: number;
  weights: AppSettings['riskWeights'];
  thresholds: AppSettings['riskThresholds'];
}): {
  riskScore: number;
  riskBand: RiskBand;
  projectedCount: number;
  projectedOccupancyRatio: number;
  breakdown: RiskBreakdown;
} {
  const {
    count,
    capacity,
    netFlowRatePerSec,
    inflow,
    outflow,
    meanSpeedPxPerSec,
    baselineSpeedPxPerSec,
    horizonSec,
    weights,
    thresholds,
  } = params;

  const O = count / capacity;
  const projectedCount = Math.max(0, count + netFlowRatePerSec * horizonSec);
  const O_hat = clamp(projectedCount / capacity, 0, 2);

  const S =
    meanSpeedPxPerSec !== null &&
    baselineSpeedPxPerSec !== null &&
    baselineSpeedPxPerSec > 1e-3
      ? clamp(1 - meanSpeedPxPerSec / baselineSpeedPxPerSec, 0, 1)
      : 0;

  const P = clamp(inflow / Math.max(outflow, 1) - 1, 0, 2) / 2;

  const normW = normalizeWeights(weights);
  const occTerm = normW.w1 * Math.min(O, 1);
  const projTerm = normW.w2 * Math.min(O_hat, 1);
  const slowTerm = normW.w3 * S;
  const pressTerm = normW.w4 * P;

  const riskScore = Math.round(
    100 * clamp(occTerm + projTerm + slowTerm + pressTerm, 0, 1)
  );

  let riskBand: RiskBand = 'Low';
  if (riskScore >= thresholds.highMin) {
    riskBand = 'High';
  } else if (riskScore >= thresholds.moderateMin) {
    riskBand = 'Moderate';
  }

  const occPts = Math.round(occTerm * 100);
  const projPts = Math.round(projTerm * 100);
  const slowPts = Math.round(slowTerm * 100);
  const pressPts = Math.round(pressTerm * 100);

  const explanation = `O=${(O * 100).toFixed(0)}% (+${occPts}), Ô=${(O_hat * 100).toFixed(
    0
  )}% (+${projPts}), S=${S.toFixed(2)} (+${slowPts}), P=${P.toFixed(2)} (+${pressPts})`;

  return {
    riskScore,
    riskBand,
    projectedCount,
    projectedOccupancyRatio: O_hat,
    breakdown: {
      occupancyRatio: O,
      projectedOccupancyRatio: O_hat,
      slowdownRatio: S,
      inflowPressure: P,
      weights: normW,
      contributions: {
        occupancyPctPts: occPts,
        projectedPctPts: projPts,
        slowdownPctPts: slowPts,
        inflowPressurePctPts: pressPts,
      },
      explanation,
    },
  };
}

export function buildSuggestionsForZone(
  band: RiskBand,
  occupancyRatio: number,
  inflow: number,
  outflow: number,
  slowdownRatio: number
): string[] {
  if (band !== 'Moderate' && band !== 'High') return [];
  const out: string[] = [];
  if (occupancyRatio >= 0.7 || band === 'High') {
    out.push('Consider deploying additional crowd-management personnel.');
  }
  if (inflow > outflow && inflow >= 2) {
    out.push('Consider opening an alternative entry route.');
  }
  if (occupancyRatio >= 0.6 || slowdownRatio >= 0.25) {
    out.push('Consider redirecting visitors to a less congested zone.');
  }
  if (out.length === 0) {
    out.push('Consider deploying additional crowd-management personnel.');
  }
  return out;
}

/**
 * Stateful analytics engine tracking zone transitions, 30s rolling baseline speeds,
 * EMA net flow rates, heuristic congestion risk, and 10s-cooldown alerts.
 */
export class CrowdAnalyticsEngine {
  private trackLastConfirmedZone = new Map<number, string | null>();
  private transitions: ZoneTransitionEvent[] = [];
  private zoneStates = new Map<string, ZoneTemporalState>();
  private sessionStartMediaTime: number | null = null;
  private alertSeq = 1;

  reset(): void {
    this.trackLastConfirmedZone.clear();
    this.transitions = [];
    this.zoneStates.clear();
    this.sessionStartMediaTime = null;
    this.alertSeq = 1;
  }

  private getOrCreateZoneState(zoneId: string): ZoneTemporalState {
    let st = this.zoneStates.get(zoneId);
    if (!st) {
      st = {
        emaNetFlowRate: 0,
        speedHistory: [],
        lastBand: 'Insufficient data',
        lastAlertTimes: {},
      };
      this.zoneStates.set(zoneId, st);
    }
    return st;
  }

  step(params: {
    confirmedTracks: Track[];
    zones: Zone[];
    mediaTime: number;
    videoWidth: number;
    videoHeight: number;
    settings: AppSettings;
  }): {
    zoneMetrics: ZoneMetrics[];
    newAlerts: AlertItem[];
  } {
    const { confirmedTracks, zones, mediaTime, videoWidth, videoHeight, settings } = params;

    if (this.sessionStartMediaTime === null || mediaTime < this.sessionStartMediaTime) {
      if (mediaTime < (this.sessionStartMediaTime ?? 0) - 0.5) {
        this.reset();
      }
      this.sessionStartMediaTime = mediaTime;
    }

    const elapsedSec = Math.max(0, mediaTime - (this.sessionStartMediaTime ?? mediaTime));
    const windowSec = Math.max(1, settings.flowWindowSec);

    // 1. Record persisted zone transitions for confirmed tracks
    const activeIds = new Set<number>();
    for (const track of confirmedTracks) {
      activeIds.add(track.id);
      const currentZoneId = track.currentConfirmedZoneId;
      if (!this.trackLastConfirmedZone.has(track.id)) {
        this.trackLastConfirmedZone.set(track.id, currentZoneId);
        if (currentZoneId) {
          this.transitions.push({
            time: mediaTime,
            zoneId: currentZoneId,
            direction: 'in',
            trackId: track.id,
          });
        }
      } else {
        const prevZoneId = this.trackLastConfirmedZone.get(track.id) ?? null;
        if (prevZoneId !== currentZoneId) {
          if (prevZoneId) {
            this.transitions.push({
              time: mediaTime,
              zoneId: prevZoneId,
              direction: 'out',
              trackId: track.id,
            });
          }
          if (currentZoneId) {
            this.transitions.push({
              time: mediaTime,
              zoneId: currentZoneId,
              direction: 'in',
              trackId: track.id,
            });
          }
          this.trackLastConfirmedZone.set(track.id, currentZoneId);
        }
      }
    }

    // Prune transition events older than max(windowSec, 30s)
    const maxRetain = Math.max(windowSec, 35);
    this.transitions = this.transitions.filter(
      (ev) => ev.time >= mediaTime - maxRetain && ev.time <= mediaTime + 0.1
    );

    const newAlerts: AlertItem[] = [];
    const zoneMetrics: ZoneMetrics[] = [];

    for (const zone of zones) {
      const zState = this.getOrCreateZoneState(zone.id);

      // Tracks currently assigned to this zone (using confirmed zone membership or direct foot point-in-polygon)
      const tracksInZone = confirmedTracks.filter((t) => {
        if (t.currentConfirmedZoneId === zone.id) return true;
        if (t.history.length === 0 || videoWidth <= 0 || videoHeight <= 0) return false;
        const last = t.history[t.history.length - 1];
        return pointInPolygon(
          { x: last.bottomX / videoWidth, y: last.bottomY / videoHeight },
          zone.points
        );
      });

      const count = Math.max(0, tracksInZone.length);
      const capacity = zone.capacity;
      const occupancyPct = capacity > 0 ? Math.max(0, (count / capacity) * 100) : 0;

      // Inflow / Outflow inside sliding window
      const windowStart = mediaTime - windowSec;
      let inflow = 0;
      let outflow = 0;
      for (const ev of this.transitions) {
        if (ev.zoneId === zone.id && ev.time >= windowStart) {
          if (ev.direction === 'in') inflow += 1;
          else outflow += 1;
        }
      }

      const netFlow = inflow - outflow;
      const rawRate = netFlow / windowSec;
      zState.emaNetFlowRate = 0.35 * rawRate + 0.65 * zState.emaNetFlowRate;
      const inflowPerMin = (inflow / windowSec) * 60;
      const outflowPerMin = (outflow / windowSec) * 60;

      // Compute velocity over tracks in zone with >= 3 samples in window
      const trackVelocities: Array<{ vx: number; vy: number; speed: number }> = [];
      for (const t of tracksInZone) {
        const recent = t.history.filter((s) => s.time >= windowStart);
        const samples = recent.length >= 3 ? recent : t.history;
        if (samples.length < 3) continue;
        const first = samples[0];
        const last = samples[samples.length - 1];
        const dt = last.time - first.time;
        if (dt <= 0.05) continue;
        // Blend window vector with track EMA velocity
        const winVx = (last.cx - first.cx) / dt;
        const winVy = (last.cy - first.cy) / dt;
        const vx = 0.5 * winVx + 0.5 * t.emaVx;
        const vy = 0.5 * winVy + 0.5 * t.emaVy;
        trackVelocities.push({ vx, vy, speed: Math.hypot(vx, vy) });
      }

      const hasFlowData = trackVelocities.length >= 1;
      let meanVx = 0;
      let meanVy = 0;
      let meanSpeedPxPerSec: number | null = null;
      let dominantDirection: CompassDirection | null = null;

      if (hasFlowData) {
        for (const v of trackVelocities) {
          meanVx += v.vx;
          meanVy += v.vy;
        }
        meanVx /= trackVelocities.length;
        meanVy /= trackVelocities.length;
        meanSpeedPxPerSec =
          trackVelocities.reduce((acc, v) => acc + v.speed, 0) / trackVelocities.length;

        if (Math.hypot(meanVx, meanVy) > 2.5) {
          dominantDirection = vectorToCompass(meanVx, meanVy);
        }

        zState.speedHistory.push({ time: mediaTime, speed: meanSpeedPxPerSec });
      }

      // Rolling median baseline over last 30s
      zState.speedHistory = zState.speedHistory.filter((s) => s.time >= mediaTime - 30);
      const baselineSpeedPxPerSec =
        zState.speedHistory.length >= 3
          ? median(zState.speedHistory.map((s) => s.speed))
          : null;

      const speedChangePct =
        meanSpeedPxPerSec !== null &&
        baselineSpeedPxPerSec !== null &&
        baselineSpeedPxPerSec > 1e-3
          ? ((meanSpeedPxPerSec - baselineSpeedPxPerSec) / baselineSpeedPxPerSec) * 100
          : null;

      // Determine sufficiency for heuristic risk
      let insufficientReason: string | null = null;
      if (!Number.isFinite(capacity) || capacity <= 0) {
        insufficientReason = 'User-defined capacity (assumption) is unset.';
      } else if (elapsedSec < windowSec) {
        insufficientReason = `Collecting initial ${windowSec}s sliding window (${elapsedSec.toFixed(
          1
        )}s / ${windowSec}s).`;
      }

      if (insufficientReason !== null) {
        zoneMetrics.push({
          zoneId: zone.id,
          zoneName: zone.name,
          count,
          capacity,
          occupancyPct,
          inflow,
          outflow,
          netFlow,
          netFlowRatePerSec: zState.emaNetFlowRate,
          inflowPerMin,
          outflowPerMin,
          meanVx,
          meanVy,
          meanSpeedPxPerSec,
          baselineSpeedPxPerSec,
          speedChangePct,
          dominantDirection,
          hasFlowData,
          projectedCount: null,
          projectedOccupancyPct: null,
          riskScore: null,
          riskBand: 'Insufficient data',
          riskBreakdown: null,
          insufficientReason,
          suggestions: [],
        });
        continue;
      }

      const risk = computeHeuristicRisk({
        count,
        capacity,
        netFlowRatePerSec: zState.emaNetFlowRate,
        inflow,
        outflow,
        meanSpeedPxPerSec,
        baselineSpeedPxPerSec,
        horizonSec: settings.predictionHorizonSec,
        weights: settings.riskWeights,
        thresholds: settings.riskThresholds,
      });

      const suggestions = buildSuggestionsForZone(
        risk.riskBand,
        risk.breakdown.occupancyRatio,
        inflow,
        outflow,
        risk.breakdown.slowdownRatio
      );

      zoneMetrics.push({
        zoneId: zone.id,
        zoneName: zone.name,
        count,
        capacity,
        occupancyPct,
        inflow,
        outflow,
        netFlow,
        netFlowRatePerSec: zState.emaNetFlowRate,
        inflowPerMin,
        outflowPerMin,
        meanVx,
        meanVy,
        meanSpeedPxPerSec,
        baselineSpeedPxPerSec,
        speedChangePct,
        dominantDirection,
        hasFlowData,
        projectedCount: risk.projectedCount,
        projectedOccupancyPct: risk.projectedOccupancyRatio * 100,
        riskScore: risk.riskScore,
        riskBand: risk.riskBand,
        riskBreakdown: risk.breakdown,
        insufficientReason: null,
        suggestions,
      });

      // Alert generation with 10-second per-zone cooldown
      const COOLDOWN_SEC = 10;
      const canEmit = (type: string) => {
        const last = zState.lastAlertTimes[type];
        return last === undefined || mediaTime - last >= COOLDOWN_SEC;
      };
      const markEmitted = (type: string) => {
        zState.lastAlertTimes[type] = mediaTime;
      };

      if (risk.breakdown.occupancyRatio >= 0.8 && canEmit('capacity')) {
        markEmitted('capacity');
        newAlerts.push({
          id: `alert-${this.alertSeq++}`,
          zoneId: zone.id,
          zoneName: zone.name,
          videoTimeSec: mediaTime,
          type: 'capacity',
          band: risk.riskBand,
          message: `${zone.name}: Occupancy is approaching configured capacity (${Math.round(
            occupancyPct
          )}%).`,
          suggestions,
        });
      }

      if (inflow > outflow && inflow >= 2 && netFlow >= 2 && canEmit('inflow')) {
        markEmitted('inflow');
        newAlerts.push({
          id: `alert-${this.alertSeq++}`,
          zoneId: zone.id,
          zoneName: zone.name,
          videoTimeSec: mediaTime,
          type: 'inflow',
          band: risk.riskBand,
          message: `${zone.name}: Incoming flow (${inflow}) is higher than outgoing flow (${outflow}).`,
          suggestions,
        });
      }

      if (risk.breakdown.slowdownRatio >= 0.35 && canEmit('slowdown')) {
        markEmitted('slowdown');
        newAlerts.push({
          id: `alert-${this.alertSeq++}`,
          zoneId: zone.id,
          zoneName: zone.name,
          videoTimeSec: mediaTime,
          type: 'slowdown',
          band: risk.riskBand,
          message: `${zone.name}: Average movement speed has decreased relative to the 30s baseline.`,
          suggestions,
        });
      }

      const prevBand = zState.lastBand;
      if (
        prevBand !== 'Insufficient data' &&
        prevBand !== risk.riskBand &&
        (risk.riskBand === 'Moderate' || risk.riskBand === 'High') &&
        canEmit('band_change')
      ) {
        markEmitted('band_change');
        newAlerts.push({
          id: `alert-${this.alertSeq++}`,
          zoneId: zone.id,
          zoneName: zone.name,
          videoTimeSec: mediaTime,
          type: 'band_change',
          band: risk.riskBand,
          message: `${zone.name}: Heuristic risk band shifted from ${prevBand} to ${risk.riskBand} (score ${risk.riskScore}/100).`,
          suggestions,
        });
      }
      zState.lastBand = risk.riskBand;
    }

    return { zoneMetrics, newAlerts };
  }
}
