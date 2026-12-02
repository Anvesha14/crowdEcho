import type { BoundingBox, Detection, Track } from '../types/crowd';
import { bottomCenter, boxCenter, computeIoU } from './geometry';

export interface TrackerConfig {
  highConfThreshold: number; // default 0.5
  lowConfThreshold: number; // default 0.1
  stage1IoUThreshold: number; // default 0.25
  stage2IoUThreshold: number; // default 0.15
  minHitsToConfirm: number; // default 3
  maxLostSamples: number; // default 15
  maxHistorySamples: number; // ~30
}

export const DEFAULT_TRACKER_CONFIG: TrackerConfig = {
  highConfThreshold: 0.5,
  lowConfThreshold: 0.1,
  stage1IoUThreshold: 0.25,
  stage2IoUThreshold: 0.15,
  minHitsToConfirm: 3,
  maxLostSamples: 15,
  maxHistorySamples: 30,
};

/**
 * Hungarian (Munkres) optimal assignment on a small cost matrix [rows x cols]
 * minimizing total cost. Used for IoU association (cost = 1 - IoU).
 */
export function hungarianAssignment(costMatrix: number[][]): Array<[number, number]> {
  const nRows = costMatrix.length;
  const nCols = nRows > 0 ? costMatrix[0].length : 0;
  if (nRows === 0 || nCols === 0) return [];

  const dim = Math.max(nRows, nCols);
  const INF_PAD = 1e6;
  const a: number[][] = Array.from({ length: dim + 1 }, () => new Array(dim + 1).fill(0));
  for (let i = 1; i <= dim; i++) {
    for (let j = 1; j <= dim; j++) {
      a[i][j] = i <= nRows && j <= nCols ? costMatrix[i - 1][j - 1] : INF_PAD;
    }
  }

  const u = new Array(dim + 1).fill(0);
  const v = new Array(dim + 1).fill(0);
  const p = new Array(dim + 1).fill(0);
  const way = new Array(dim + 1).fill(0);

  for (let i = 1; i <= dim; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array(dim + 1).fill(Infinity);
    const used = new Array(dim + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= dim; j++) {
        if (!used[j]) {
          const cur = a[i0][j] - u[i0] - v[j];
          if (cur < minv[j]) {
            minv[j] = cur;
            way[j] = j0;
          }
          if (minv[j] < delta) {
            delta = minv[j];
            j1 = j;
          }
        }
      }
      for (let j = 0; j <= dim; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);

    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0 !== 0);
  }

  const pairs: Array<[number, number]> = [];
  for (let j = 1; j <= dim; j++) {
    const r = p[j] - 1;
    const c = j - 1;
    if (r >= 0 && r < nRows && c >= 0 && c < nCols) {
      pairs.push([r, c]);
    }
  }
  return pairs;
}

/**
 * Pure TypeScript association helper: matches tracks to detections using Hungarian IoU assignment.
 */
export function matchTracksToDetections(
  tracks: Track[],
  detections: Detection[],
  iouThreshold: number
): {
  matched: Array<{ trackIdx: number; detIdx: number; iou: number }>;
  unmatchedTrackIndices: number[];
  unmatchedDetIndices: number[];
} {
  if (tracks.length === 0 || detections.length === 0) {
    return {
      matched: [],
      unmatchedTrackIndices: tracks.map((_, i) => i),
      unmatchedDetIndices: detections.map((_, i) => i),
    };
  }

  const costMatrix: number[][] = tracks.map((t) =>
    detections.map((d) => {
      const iou = computeIoU(t.bbox, d.bbox);
      return iou >= iouThreshold ? 1 - iou : 10;
    })
  );

  const assignment = hungarianAssignment(costMatrix);
  const matchedTrackSet = new Set<number>();
  const matchedDetSet = new Set<number>();
  const matched: Array<{ trackIdx: number; detIdx: number; iou: number }> = [];

  for (const [ti, di] of assignment) {
    const iou = computeIoU(tracks[ti].bbox, detections[di].bbox);
    if (iou >= iouThreshold) {
      matched.push({ trackIdx: ti, detIdx: di, iou });
      matchedTrackSet.add(ti);
      matchedDetSet.add(di);
    }
  }

  const unmatchedTrackIndices: number[] = [];
  for (let i = 0; i < tracks.length; i++) {
    if (!matchedTrackSet.has(i)) unmatchedTrackIndices.push(i);
  }

  const unmatchedDetIndices: number[] = [];
  for (let j = 0; j < detections.length; j++) {
    if (!matchedDetSet.has(j)) unmatchedDetIndices.push(j);
  }

  return { matched, unmatchedTrackIndices, unmatchedDetIndices };
}

/**
 * ByteTrack-inspired two-stage IoU tracker.
 * - Constant-velocity linear prediction using video mediaTime (dt in seconds).
 * - Stage 1: match active/lost tracks against high-confidence detections (>= highConfThreshold).
 * - Stage 2: match leftover tracks against low-confidence detections [lowConfThreshold, highConfThreshold).
 * - New tracks created ONLY from unmatched high-confidence detections.
 */
export class ByteTrackInspiredTracker {
  private tracks: Track[] = [];
  private nextId = 1;
  private uniqueIdsSeen = 0;
  private lastSampleTime: number | null = null;
  private config: TrackerConfig;

  constructor(config: Partial<TrackerConfig> = {}) {
    this.config = { ...DEFAULT_TRACKER_CONFIG, ...config };
  }

  updateConfig(config: Partial<TrackerConfig>): void {
    this.config = { ...this.config, ...config };
  }

  reset(): void {
    this.tracks = [];
    this.nextId = 1;
    this.uniqueIdsSeen = 0;
    this.lastSampleTime = null;
  }

  getTracks(): Track[] {
    return this.tracks;
  }

  getConfirmedTracks(): Track[] {
    return this.tracks.filter((t) => t.state === 'confirmed');
  }

  getUniqueTrackIdsSeen(): number {
    return this.uniqueIdsSeen;
  }

  private predictTracks(mediaTime: number): void {
    if (this.lastSampleTime === null) {
      this.lastSampleTime = mediaTime;
      return;
    }
    const rawDt = mediaTime - this.lastSampleTime;
    // Clamp dt to handle seeks or playback pauses safely
    const dt = rawDt > 0 && rawDt <= 2.0 ? rawDt : 0;
    this.lastSampleTime = mediaTime;

    if (dt === 0) return;

    for (const track of this.tracks) {
      // Damped linear velocity prediction
      const damp = track.state === 'lost' ? 0.65 : 0.9;
      const dx = track.emaVx * dt * damp;
      const dy = track.emaVy * dt * damp;
      track.bbox = [
        track.bbox[0] + dx,
        track.bbox[1] + dy,
        track.bbox[2] + dx,
        track.bbox[3] + dy,
      ];
    }
  }

  private applyDetectionToTrack(
    track: Track,
    det: Detection,
    mediaTime: number,
    zoneResolver: (pt: { x: number; y: number }) => string | null
  ): void {
    const prevCenter = boxCenter(track.bbox);
    const nextCenter = boxCenter(det.bbox);
    const dt = mediaTime - track.lastTime;

    if (dt > 0.01 && dt <= 2.0) {
      const instVx = (nextCenter.x - prevCenter.x) / dt;
      const instVy = (nextCenter.y - prevCenter.y) / dt;
      const alpha = 0.4;
      track.vx = instVx;
      track.vy = instVy;
      track.emaVx = alpha * instVx + (1 - alpha) * track.emaVx;
      track.emaVy = alpha * instVy + (1 - alpha) * track.emaVy;
    }

    // Smooth bbox update
    track.bbox = [...det.bbox] as BoundingBox;
    track.confidence = det.confidence;
    track.lastTime = mediaTime;
    track.age += 1;
    track.hits += 1;
    track.misses = 0;

    if (track.hits >= this.config.minHitsToConfirm) {
      track.state = 'confirmed';
    } else if (track.state === 'lost') {
      track.state = 'tentative';
    }

    const foot = bottomCenter(det.bbox);
    const rawZoneId = zoneResolver(foot);

    // Zone change persistence (2 consecutive samples)
    if (track.history.length === 0) {
      track.currentConfirmedZoneId = rawZoneId;
      track.pendingZoneId = null;
      track.pendingZoneCount = 0;
    } else if (rawZoneId !== track.currentConfirmedZoneId) {
      if (track.pendingZoneId === rawZoneId) {
        track.pendingZoneCount += 1;
        if (track.pendingZoneCount >= 2) {
          track.currentConfirmedZoneId = rawZoneId;
          track.pendingZoneId = null;
          track.pendingZoneCount = 0;
        }
      } else {
        track.pendingZoneId = rawZoneId;
        track.pendingZoneCount = 1;
      }
    } else {
      track.pendingZoneId = null;
      track.pendingZoneCount = 0;
    }

    track.history.push({
      time: mediaTime,
      cx: nextCenter.x,
      cy: nextCenter.y,
      bottomX: foot.x,
      bottomY: foot.y,
      zoneId: track.currentConfirmedZoneId,
    });

    if (track.history.length > this.config.maxHistorySamples) {
      track.history.shift();
    }
  }

  update(
    allDetections: Detection[],
    mediaTime: number,
    zoneResolver: (pt: { x: number; y: number }) => string | null
  ): {
    confirmedTracks: Track[];
    allTracks: Track[];
    uniqueTrackIdsSeen: number;
  } {
    // Handle backward seek cleanly by resetting temporal velocities if time jumped backwards
    if (this.lastSampleTime !== null && mediaTime < this.lastSampleTime - 0.5) {
      this.reset();
    }

    this.predictTracks(mediaTime);

    const highDets = allDetections.filter(
      (d) => d.confidence >= this.config.highConfThreshold
    );
    const lowDets = allDetections.filter(
      (d) =>
        d.confidence >= this.config.lowConfThreshold &&
        d.confidence < this.config.highConfThreshold
    );

    // Stage 1: match all existing tracks against high-confidence detections
    const stage1 = matchTracksToDetections(
      this.tracks,
      highDets,
      this.config.stage1IoUThreshold
    );

    const updatedTrackIndices = new Set<number>();
    for (const m of stage1.matched) {
      this.applyDetectionToTrack(
        this.tracks[m.trackIdx],
        highDets[m.detIdx],
        mediaTime,
        zoneResolver
      );
      updatedTrackIndices.add(m.trackIdx);
    }

    // Stage 2: match leftover tracks against low-confidence detections
    const leftoverTracks = stage1.unmatchedTrackIndices.map((idx) => this.tracks[idx]);
    const stage2 = matchTracksToDetections(
      leftoverTracks,
      lowDets,
      this.config.stage2IoUThreshold
    );

    for (const m of stage2.matched) {
      const origTrackIdx = stage1.unmatchedTrackIndices[m.trackIdx];
      this.applyDetectionToTrack(
        this.tracks[origTrackIdx],
        lowDets[m.detIdx],
        mediaTime,
        zoneResolver
      );
      updatedTrackIndices.add(origTrackIdx);
    }

    // Mark unmatched tracks as lost / increment misses
    const survivingTracks: Track[] = [];
    for (let i = 0; i < this.tracks.length; i++) {
      const t = this.tracks[i];
      if (!updatedTrackIndices.has(i)) {
        t.age += 1;
        t.misses += 1;
        if (t.state === 'confirmed' || t.misses > 0) {
          t.state = 'lost';
        }
        // Only keep tentative tracks briefly; confirmed/lost tracks kept up to maxLostSamples
        const limit = t.hits >= this.config.minHitsToConfirm ? this.config.maxLostSamples : 3;
        if (t.misses <= limit) {
          survivingTracks.push(t);
        }
      } else {
        survivingTracks.push(t);
      }
    }

    // Stage 3: create new tracks ONLY from unmatched high-confidence detections
    for (const detIdx of stage1.unmatchedDetIndices) {
      const det = highDets[detIdx];
      const center = boxCenter(det.bbox);
      const foot = bottomCenter(det.bbox);
      const initialZone = zoneResolver(foot);
      const id = this.nextId++;
      this.uniqueIdsSeen += 1;

      const newTrack: Track = {
        id,
        bbox: [...det.bbox] as BoundingBox,
        confidence: det.confidence,
        state: this.config.minHitsToConfirm <= 1 ? 'confirmed' : 'tentative',
        age: 1,
        hits: 1,
        misses: 0,
        lastTime: mediaTime,
        vx: 0,
        vy: 0,
        emaVx: 0,
        emaVy: 0,
        currentConfirmedZoneId: initialZone,
        pendingZoneId: null,
        pendingZoneCount: 0,
        history: [
          {
            time: mediaTime,
            cx: center.x,
            cy: center.y,
            bottomX: foot.x,
            bottomY: foot.y,
            zoneId: initialZone,
          },
        ],
      };
      survivingTracks.push(newTrack);
    }

    this.tracks = survivingTracks;

    return {
      confirmedTracks: this.getConfirmedTracks(),
      allTracks: this.tracks,
      uniqueTrackIdsSeen: this.uniqueIdsSeen,
    };
  }
}
