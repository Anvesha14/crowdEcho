import type { BoundingBox, Detection, OutputTensorFormat } from '../types/crowd';
import { clamp, computeIoU } from './geometry';

export interface LetterboxParams {
  targetSize: number;
  scale: number;
  padX: number;
  padY: number;
  srcWidth: number;
  srcHeight: number;
}

export interface OutputFormatResult {
  valid: boolean;
  format: OutputTensorFormat;
  numAnchors: number;
  dims: number[];
  error?: string;
}

/**
 * Strictly inspect model output tensor dimensions.
 * Supported:
 *  a) [1, 84, N] -> YOLOv8/YOLO11 standard (4 box cx,cy,w,h + 80 class scores)
 *  b) [1, N, 84] -> already transposed
 *  c) [1, N, 6] (e.g. [1, 300, 6]) -> end-to-end NMS-included [x1,y1,x2,y2,score,class]
 * Never guesses if dims do not match.
 */
export function detectOutputFormat(dims: readonly (number | string)[]): OutputFormatResult {
  const numericDims = dims.map((d) => (typeof d === 'number' ? d : Number(d)));
  if (numericDims.some((d) => !Number.isFinite(d) || d <= 0)) {
    return {
      valid: false,
      format: 'unsupported',
      numAnchors: 0,
      dims: numericDims,
      error: `Model output tensor contains dynamic or invalid dimensions [${dims.join(', ')}]. Expected [1, 84, N], [1, N, 84], or [1, N, 6].`,
    };
  }

  if (numericDims.length === 3 && numericDims[0] === 1) {
    if (numericDims[1] === 84 && numericDims[2] > 0) {
      return {
        valid: true,
        format: 'yolov8_84_N',
        numAnchors: numericDims[2],
        dims: numericDims,
      };
    }
    if (numericDims[2] === 84 && numericDims[1] > 0) {
      return {
        valid: true,
        format: 'yolov8_N_84',
        numAnchors: numericDims[1],
        dims: numericDims,
      };
    }
    if (numericDims[2] === 6 && numericDims[1] > 0) {
      return {
        valid: true,
        format: 'e2e_N_6',
        numAnchors: numericDims[1],
        dims: numericDims,
      };
    }
  }

  return {
    valid: false,
    format: 'unsupported',
    numAnchors: 0,
    dims: numericDims,
    error: `Unsupported model output tensor dimensions [${numericDims.join(', ')}]. Expected [1, 84, N], [1, N, 84], or [1, N, 6]. Analysis disabled.`,
  };
}

export function computeLetterbox(
  srcWidth: number,
  srcHeight: number,
  targetSize = 640
): LetterboxParams {
  const scale = Math.min(targetSize / srcWidth, targetSize / srcHeight);
  const newW = Math.round(srcWidth * scale);
  const newH = Math.round(srcHeight * scale);
  const padX = (targetSize - newW) / 2;
  const padY = (targetSize - newH) / 2;
  return {
    targetSize,
    scale,
    padX,
    padY,
    srcWidth,
    srcHeight,
  };
}

/**
 * Draw video frame onto an offscreen 640x640 canvas with 114/255 grey letterbox padding,
 * and extract NCHW [1, 3, 640, 640] float32 RGB normalized 0..1.
 */
export function preprocessVideoFrame(
  video: HTMLVideoElement,
  offscreenCanvas: HTMLCanvasElement,
  offscreenCtx: CanvasRenderingContext2D,
  tensorBuffer?: Float32Array,
  targetSize = 640
): { tensorData: Float32Array; letterbox: LetterboxParams } {
  const srcWidth = video.videoWidth;
  const srcHeight = video.videoHeight;
  const letterbox = computeLetterbox(srcWidth, srcHeight, targetSize);

  if (offscreenCanvas.width !== targetSize || offscreenCanvas.height !== targetSize) {
    offscreenCanvas.width = targetSize;
    offscreenCanvas.height = targetSize;
  }

  // Pad with 114/255 grey (rgb(114, 114, 114))
  offscreenCtx.fillStyle = 'rgb(114, 114, 114)';
  offscreenCtx.fillRect(0, 0, targetSize, targetSize);

  const drawW = Math.round(srcWidth * letterbox.scale);
  const drawH = Math.round(srcHeight * letterbox.scale);
  offscreenCtx.drawImage(video, letterbox.padX, letterbox.padY, drawW, drawH);

  const imageData = offscreenCtx.getImageData(0, 0, targetSize, targetSize).data;
  const area = targetSize * targetSize;
  const out = tensorBuffer && tensorBuffer.length === 3 * area ? tensorBuffer : new Float32Array(3 * area);

  const inv255 = 1 / 255;
  for (let i = 0; i < area; i++) {
    const rgbaIdx = i * 4;
    out[i] = imageData[rgbaIdx] * inv255; // R
    out[area + i] = imageData[rgbaIdx + 1] * inv255; // G
    out[2 * area + i] = imageData[rgbaIdx + 2] * inv255; // B
  }

  return { tensorData: out, letterbox };
}

/**
 * Class-aware Non-Maximum Suppression (pure, deterministic).
 */
export function nmsClassAware(detections: Detection[], iouThreshold: number): Detection[] {
  if (detections.length === 0) return [];
  const sorted = [...detections].sort((a, b) => b.confidence - a.confidence);
  const kept: Detection[] = [];
  const suppressed = new Uint8Array(sorted.length);

  for (let i = 0; i < sorted.length; i++) {
    if (suppressed[i]) continue;
    const current = sorted[i];
    kept.push(current);

    for (let j = i + 1; j < sorted.length; j++) {
      if (suppressed[j]) continue;
      if (sorted[j].classId !== current.classId) continue;
      if (computeIoU(current.bbox, sorted[j].bbox) > iouThreshold) {
        suppressed[j] = 1;
      }
    }
  }

  return kept;
}

function unletterboxBox(
  x1Model: number,
  y1Model: number,
  x2Model: number,
  y2Model: number,
  letterbox: LetterboxParams
): BoundingBox {
  const x1 = clamp((x1Model - letterbox.padX) / letterbox.scale, 0, letterbox.srcWidth);
  const y1 = clamp((y1Model - letterbox.padY) / letterbox.scale, 0, letterbox.srcHeight);
  const x2 = clamp((x2Model - letterbox.padX) / letterbox.scale, 0, letterbox.srcWidth);
  const y2 = clamp((y2Model - letterbox.padY) / letterbox.scale, 0, letterbox.srcHeight);
  return [x1, y1, Math.max(x1, x2), Math.max(y1, y2)];
}

/**
 * Postprocess YOLO output tensor into person (class 0) detections in original video coordinates.
 * Runs class-aware NMS for [1,84,N] and [1,N,84], and parses direct boxes for [1,N,6].
 */
export function postprocessYoloOutput(
  data: Float32Array,
  dims: readonly number[],
  letterbox: LetterboxParams,
  minScoreFloor: number,
  nmsIoUThreshold: number
): { detections: Detection[]; formatInfo: OutputFormatResult } {
  const formatInfo = detectOutputFormat(dims);
  if (!formatInfo.valid) {
    return { detections: [], formatInfo };
  }

  const candidates: Detection[] = [];
  const N = formatInfo.numAnchors;

  if (formatInfo.format === 'yolov8_84_N') {
    for (let i = 0; i < N; i++) {
      // Quick reject on class 0 score before scanning all 80 classes
      const personScore = data[4 * N + i];
      if (personScore < minScoreFloor) continue;

      // Verify class 0 is the argmax class (class-aware filtering)
      let isTopClass = true;
      for (let c = 1; c < 80; c++) {
        if (data[(4 + c) * N + i] > personScore) {
          isTopClass = false;
          break;
        }
      }
      if (!isTopClass) continue;

      const cx = data[0 * N + i];
      const cy = data[1 * N + i];
      const w = data[2 * N + i];
      const h = data[3 * N + i];
      const bbox = unletterboxBox(cx - w * 0.5, cy - h * 0.5, cx + w * 0.5, cy + h * 0.5, letterbox);
      if (bbox[2] - bbox[0] < 2 || bbox[3] - bbox[1] < 2) continue;

      candidates.push({
        bbox,
        confidence: personScore,
        classId: 0,
      });
    }
    return {
      detections: nmsClassAware(candidates, nmsIoUThreshold),
      formatInfo,
    };
  }

  if (formatInfo.format === 'yolov8_N_84') {
    for (let i = 0; i < N; i++) {
      const offset = i * 84;
      const personScore = data[offset + 4];
      if (personScore < minScoreFloor) continue;

      let isTopClass = true;
      for (let c = 1; c < 80; c++) {
        if (data[offset + 4 + c] > personScore) {
          isTopClass = false;
          break;
        }
      }
      if (!isTopClass) continue;

      const cx = data[offset];
      const cy = data[offset + 1];
      const w = data[offset + 2];
      const h = data[offset + 3];
      const bbox = unletterboxBox(cx - w * 0.5, cy - h * 0.5, cx + w * 0.5, cy + h * 0.5, letterbox);
      if (bbox[2] - bbox[0] < 2 || bbox[3] - bbox[1] < 2) continue;

      candidates.push({
        bbox,
        confidence: personScore,
        classId: 0,
      });
    }
    return {
      detections: nmsClassAware(candidates, nmsIoUThreshold),
      formatInfo,
    };
  }

  // e2e_N_6: [1, N, 6] => [x1, y1, x2, y2, score, classId]
  for (let i = 0; i < N; i++) {
    const offset = i * 6;
    const score = data[offset + 4];
    const classId = Math.round(data[offset + 5]);
    if (classId !== 0 || score < minScoreFloor) continue;

    const bbox = unletterboxBox(
      data[offset],
      data[offset + 1],
      data[offset + 2],
      data[offset + 3],
      letterbox
    );
    if (bbox[2] - bbox[0] < 2 || bbox[3] - bbox[1] < 2) continue;

    candidates.push({
      bbox,
      confidence: score,
      classId: 0,
    });
  }

  return {
    detections: candidates,
    formatInfo,
  };
}
