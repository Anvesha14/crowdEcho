import type { Point } from '../types/crowd';

/**
 * Low-resolution float grid heatmap built exclusively from real confirmed foot positions.
 * Accumulates 2D Gaussian kernels with exponential decay and renders via a color-blind-friendly ramp.
 */
export class CrowdHeatmap {
  private gridW: number;
  private gridH: number;
  private grid: Float32Array;
  private offscreenCanvas: HTMLCanvasElement;
  private offscreenCtx: CanvasRenderingContext2D;
  private imageData: ImageData;
  private lastTime: number | null = null;

  constructor(gridW = 160, gridH = 90) {
    this.gridW = gridW;
    this.gridH = gridH;
    this.grid = new Float32Array(gridW * gridH);
    this.offscreenCanvas = document.createElement('canvas');
    this.offscreenCanvas.width = gridW;
    this.offscreenCanvas.height = gridH;
    const ctx = this.offscreenCanvas.getContext('2d');
    if (!ctx) {
      throw new Error('Unable to create offscreen 2D canvas context for heatmap.');
    }
    this.offscreenCtx = ctx;
    this.imageData = ctx.createImageData(gridW, gridH);
  }

  reset(): void {
    this.grid.fill(0);
    this.lastTime = null;
  }

  accumulate(
    footPositionsNormalized: Point[],
    mediaTime: number,
    halfLifeSec = 8.0,
    radiusCells = 6
  ): void {
    // Exponential decay based on video mediaTime
    let decay = 0.94;
    if (this.lastTime !== null) {
      const dt = mediaTime - this.lastTime;
      if (dt > 0 && dt <= 5.0) {
        decay = Math.pow(0.5, dt / halfLifeSec);
      } else if (dt < -0.5) {
        // Video jumped backwards
        this.grid.fill(0);
      }
    }
    this.lastTime = mediaTime;

    for (let i = 0; i < this.grid.length; i++) {
      this.grid[i] *= decay;
    }

    if (footPositionsNormalized.length === 0) return;

    const sigma = radiusCells * 0.42;
    const twoSigmaSq = 2 * sigma * sigma;

    for (const pt of footPositionsNormalized) {
      const cx = pt.x * (this.gridW - 1);
      const cy = pt.y * (this.gridH - 1);
      const minX = Math.max(0, Math.floor(cx - radiusCells));
      const maxX = Math.min(this.gridW - 1, Math.ceil(cx + radiusCells));
      const minY = Math.max(0, Math.floor(cy - radiusCells));
      const maxY = Math.min(this.gridH - 1, Math.ceil(cy + radiusCells));

      for (let gy = minY; gy <= maxY; gy++) {
        const dy = gy - cy;
        for (let gx = minX; gx <= maxX; gx++) {
          const dx = gx - cx;
          const distSq = dx * dx + dy * dy;
          if (distSq <= radiusCells * radiusCells) {
            const weight = Math.exp(-distSq / twoSigmaSq);
            this.grid[gy * this.gridW + gx] += weight * 0.55;
          }
        }
      }
    }
  }

  renderToCanvas(targetCtx: CanvasRenderingContext2D, width: number, height: number): void {
    let maxVal = 0;
    for (let i = 0; i < this.grid.length; i++) {
      if (this.grid[i] > maxVal) maxVal = this.grid[i];
    }
    if (maxVal < 0.05) return;

    // Normalize against a sensible floor so single detections remain subtle and sustained hotspots glow warmly
    const normMax = Math.max(maxVal, 2.2);
    const data = this.imageData.data;

    for (let i = 0; i < this.grid.length; i++) {
      const v = Math.min(1, this.grid[i] / normMax);
      const idx = i * 4;
      if (v < 0.03) {
        data[idx] = 0;
        data[idx + 1] = 0;
        data[idx + 2] = 0;
        data[idx + 3] = 0;
        continue;
      }

      // Color-blind-friendly Viridis/Cividis-inspired cyan -> amber -> vermilion ramp
      let r = 0;
      let g = 0;
      let b = 0;
      if (v < 0.4) {
        const t = v / 0.4;
        r = Math.round(14 * (1 - t) + 6 * t);
        g = Math.round(116 * (1 - t) + 182 * t);
        b = Math.round(144 * (1 - t) + 212 * t);
      } else if (v < 0.72) {
        const t = (v - 0.4) / 0.32;
        r = Math.round(6 * (1 - t) + 245 * t);
        g = Math.round(182 * (1 - t) + 158 * t);
        b = Math.round(212 * (1 - t) + 11 * t);
      } else {
        const t = (v - 0.72) / 0.28;
        r = Math.round(245 * (1 - t) + 249 * t);
        g = Math.round(158 * (1 - t) + 68 * t);
        b = Math.round(11 * (1 - t) + 34 * t);
      }

      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = Math.round(Math.min(205, v * 215));
    }

    this.offscreenCtx.putImageData(this.imageData, 0, 0);
    targetCtx.save();
    targetCtx.imageSmoothingEnabled = true;
    targetCtx.drawImage(this.offscreenCanvas, 0, 0, width, height);
    targetCtx.restore();
  }
}
