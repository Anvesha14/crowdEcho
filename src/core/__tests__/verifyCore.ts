import assert from 'node:assert/strict';
import { computeIoU, pointInPolygon } from '../geometry';
import { detectOutputFormat, nmsClassAware, postprocessYoloOutput } from '../detector';
import { ByteTrackInspiredTracker } from '../tracker';
import { computeHeuristicRisk, DEFAULT_SETTINGS } from '../analytics';

// 1. Geometry tests
assert.equal(computeIoU([0, 0, 10, 10], [0, 0, 10, 10]), 1);
assert.equal(computeIoU([0, 0, 10, 10], [20, 20, 30, 30]), 0);
assert.ok(Math.abs(computeIoU([0, 0, 10, 10], [5, 0, 15, 10]) - 50 / 150) < 1e-6);

const square = [
  { x: 0.2, y: 0.2 },
  { x: 0.6, y: 0.2 },
  { x: 0.6, y: 0.6 },
  { x: 0.2, y: 0.6 },
];
assert.equal(pointInPolygon({ x: 0.4, y: 0.4 }, square), true);
assert.equal(pointInPolygon({ x: 0.1, y: 0.4 }, square), false);

// 2. Output format detection tests
assert.equal(detectOutputFormat([1, 84, 8400]).format, 'yolov8_84_N');
assert.equal(detectOutputFormat([1, 8400, 84]).format, 'yolov8_N_84');
assert.equal(detectOutputFormat([1, 300, 6]).format, 'e2e_N_6');
assert.equal(detectOutputFormat([1, 25200, 85]).valid, false);

// 3. NMS & Postprocessing tests ([1, 300, 6] & [1, 84, 2])
const kept = nmsClassAware(
  [
    { bbox: [10, 10, 50, 50], confidence: 0.9, classId: 0 },
    { bbox: [12, 12, 52, 52], confidence: 0.7, classId: 0 },
    { bbox: [100, 100, 140, 140], confidence: 0.8, classId: 0 },
  ],
  0.5
);
assert.equal(kept.length, 2);

const e2eData = new Float32Array(2 * 6);
e2eData.set([100, 100, 200, 300, 0.88, 0], 0); // person
e2eData.set([300, 100, 400, 300, 0.95, 2], 6); // car (filtered out)
const e2eRes = postprocessYoloOutput(
  e2eData,
  [1, 2, 6],
  { targetSize: 640, scale: 1, padX: 0, padY: 0, srcWidth: 640, srcHeight: 640 },
  0.35,
  0.5
);
assert.equal(e2eRes.detections.length, 1);
assert.equal(e2eRes.detections[0].classId, 0);

// 4. ByteTrack-inspired tracker two-stage association & 3-hit confirmation
const tracker = new ByteTrackInspiredTracker({ minHitsToConfirm: 3 });
const zoneFn = () => 'z1';
tracker.update([{ bbox: [100, 100, 150, 220], confidence: 0.85, classId: 0 }], 1.0, zoneFn);
assert.equal(tracker.getConfirmedTracks().length, 0); // 1 hit (tentative)
tracker.update([{ bbox: [104, 100, 154, 220], confidence: 0.3, classId: 0 }], 1.1, zoneFn); // low-conf rescue (Stage 2)
assert.equal(tracker.getConfirmedTracks().length, 0); // 2 hits
tracker.update([{ bbox: [108, 100, 158, 220], confidence: 0.8, classId: 0 }], 1.2, zoneFn);
assert.equal(tracker.getConfirmedTracks().length, 1); // 3 hits -> confirmed

// 5. Heuristic Risk calculation
const risk = computeHeuristicRisk({
  count: 20,
  capacity: 25,
  netFlowRatePerSec: 0.2,
  inflow: 5,
  outflow: 1,
  meanSpeedPxPerSec: 15,
  baselineSpeedPxPerSec: 30,
  horizonSec: 60,
  weights: DEFAULT_SETTINGS.riskWeights,
  thresholds: DEFAULT_SETTINGS.riskThresholds,
});
assert.ok(risk.riskScore >= 0 && risk.riskScore <= 100);
assert.ok(risk.breakdown.explanation.includes('O=80%'));

console.log('CrowdEcho core verification passed: geometry, detector formats, NMS, two-stage tracker, and heuristic risk.');
