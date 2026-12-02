import type {
  Detection,
  LayerVisibility,
  Point,
  RiskBand,
  Track,
  Zone,
  ZoneMetrics,
} from '../types/crowd';
import { clamp, polygonCentroid } from './geometry';
import type { CrowdHeatmap } from './heatmap';

export function getRiskColors(band: RiskBand): {
  stroke: string;
  fill: string;
  text: string;
} {
  switch (band) {
    case 'High':
      return {
        stroke: '#f97316',
        fill: 'rgba(249, 115, 22, 0.20)',
        text: '#fdba74',
      };
    case 'Moderate':
      return {
        stroke: '#f59e0b',
        fill: 'rgba(245, 158, 11, 0.16)',
        text: '#fcd34d',
      };
    case 'Low':
      return {
        stroke: '#38bdf8',
        fill: 'rgba(56, 189, 248, 0.12)',
        text: '#7dd3fc',
      };
    default:
      return {
        stroke: '#64748b',
        fill: 'rgba(100, 116, 139, 0.10)',
        text: '#cbd5e1',
      };
  }
}

export interface OverlayRenderParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  videoWidth: number;
  videoHeight: number;
  layers: LayerVisibility;
  zones: Zone[];
  zoneMetrics: ZoneMetrics[];
  detections: Detection[];
  tracks: Track[];
  heatmap: CrowdHeatmap | null;
  drawingPoints: Point[];
  hoverPoint: Point | null;
  drawMode: 'none' | 'polygon' | 'rectangle';
  rectStart: Point | null;
}

export function renderVideoOverlay(params: OverlayRenderParams): void {
  const {
    ctx,
    width,
    height,
    videoWidth,
    videoHeight,
    layers,
    zones,
    zoneMetrics,
    detections,
    tracks,
    heatmap,
    drawingPoints,
    hoverPoint,
    drawMode,
    rectStart,
  } = params;

  ctx.clearRect(0, 0, width, height);
  if (width <= 0 || height <= 0) return;

  const scaleX = videoWidth > 0 ? width / videoWidth : 1;
  const scaleY = videoHeight > 0 ? height / videoHeight : 1;

  // 1. Heatmap layer (real foot positions only)
  if (layers.heatmap && heatmap) {
    heatmap.renderToCanvas(ctx, width, height);
  }

  const metricsMap = new Map(zoneMetrics.map((m) => [m.zoneId, m]));

  // 2. Zones layer colored by risk band
  if (layers.zones) {
    for (const zone of zones) {
      if (zone.points.length < 3) continue;
      const zm = metricsMap.get(zone.id);
      const band: RiskBand = zm?.riskBand ?? 'Insufficient data';
      const colors = getRiskColors(band);

      ctx.save();
      ctx.beginPath();
      zone.points.forEach((p, i) => {
        const px = p.x * width;
        const py = p.y * height;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fillStyle = colors.fill;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = colors.stroke;
      ctx.stroke();

      // Label at top-left vertex or centroid
      const centroid = polygonCentroid(zone.points);
      const cx = centroid.x * width;
      const cy = centroid.y * height;
      const countText = zm ? `${zm.count} persons` : '0 persons';
      const bandText = zm?.riskScore !== null && zm?.riskScore !== undefined ? `${band} (${zm.riskScore})` : band;
      const label = `${zone.name} · ${countText} · ${bandText}`;

      ctx.font = '600 12px "Public Sans", sans-serif';
      const textW = ctx.measureText(label).width;
      const boxW = textW + 16;
      const boxH = 24;
      const lx = clamp(cx - boxW / 2, 6, Math.max(6, width - boxW - 6));
      const ly = clamp(zone.points[0].y * height + 8, 6, Math.max(6, height - boxH - 6));

      ctx.fillStyle = 'rgba(8, 13, 26, 0.86)';
      ctx.fillRect(lx, ly, boxW, boxH);
      ctx.strokeStyle = colors.stroke;
      ctx.lineWidth = 1;
      ctx.strokeRect(lx, ly, boxW, boxH);
      ctx.fillStyle = colors.text;
      ctx.textBaseline = 'middle';
      ctx.fillText(label, lx + 8, ly + boxH / 2);

      // Direction arrow inside zone
      if (layers.directionArrows && zm) {
        if (zm.hasFlowData && zm.meanSpeedPxPerSec !== null && zm.dominantDirection) {
          const speed = zm.meanSpeedPxPerSec;
          const mag = Math.hypot(zm.meanVx, zm.meanVy);
          if (mag > 1) {
            const ux = zm.meanVx / mag;
            const uy = zm.meanVy / mag;
            const arrowLen = clamp(speed * 0.75, 18, 68);
            const endX = cx + ux * arrowLen;
            const endY = cy + uy * arrowLen;

            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(endX, endY);
            ctx.strokeStyle = '#e2e8f0';
            ctx.lineWidth = 2.5;
            ctx.stroke();

            // Arrowhead
            const angle = Math.atan2(uy, ux);
            const headLen = 9;
            ctx.beginPath();
            ctx.moveTo(endX, endY);
            ctx.lineTo(
              endX - headLen * Math.cos(angle - Math.PI / 6),
              endY - headLen * Math.sin(angle - Math.PI / 6)
            );
            ctx.lineTo(
              endX - headLen * Math.cos(angle + Math.PI / 6),
              endY - headLen * Math.sin(angle + Math.PI / 6)
            );
            ctx.closePath();
            ctx.fillStyle = '#e2e8f0';
            ctx.fill();

            ctx.font = '500 11px "JetBrains Mono", monospace';
            const dirLabel = `${zm.dominantDirection} · ${speed.toFixed(0)} px/s`;
            ctx.fillStyle = 'rgba(8, 13, 26, 0.82)';
            const dw = ctx.measureText(dirLabel).width + 10;
            ctx.fillRect(cx - dw / 2, cy + 12, dw, 18);
            ctx.fillStyle = '#f8fafc';
            ctx.fillText(dirLabel, cx - dw / 2 + 5, cy + 21);
          }
        } else {
          ctx.font = '500 11px "Public Sans", sans-serif';
          const msg = 'Insufficient tracking data';
          const mw = ctx.measureText(msg).width + 10;
          ctx.fillStyle = 'rgba(8, 13, 26, 0.78)';
          ctx.fillRect(cx - mw / 2, cy - 9, mw, 18);
          ctx.fillStyle = '#94a3b8';
          ctx.fillText(msg, cx - mw / 2 + 5, cy);
        }
      }
      ctx.restore();
    }
  }

  // 3. Movement trails for confirmed tracks
  if (layers.trails) {
    for (const track of tracks) {
      if (track.state !== 'confirmed' || track.history.length < 2) continue;
      ctx.save();
      ctx.beginPath();
      track.history.forEach((pt, idx) => {
        const px = pt.bottomX * scaleX;
        const py = pt.bottomY * scaleY;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = 'rgba(6, 182, 212, 0.75)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
  }

  // 4. Bounding boxes + anonymous track IDs
  if (layers.boxesAndIds) {
    // Draw raw detections lightly if not yet confirmed so user can inspect frame detections
    ctx.save();
    for (const det of detections) {
      const [x1, y1, x2, y2] = det.bbox;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(
        x1 * scaleX,
        y1 * scaleY,
        (x2 - x1) * scaleX,
        (y2 - y1) * scaleY
      );
    }
    ctx.restore();

    // Draw confirmed tracks prominently with anonymous integer IDs
    for (const track of tracks) {
      if (track.state !== 'confirmed') continue;
      const [x1, y1, x2, y2] = track.bbox;
      const bx = x1 * scaleX;
      const by = y1 * scaleY;
      const bw = (x2 - x1) * scaleX;
      const bh = (y2 - y1) * scaleY;

      ctx.save();
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2;
      ctx.strokeRect(bx, by, bw, bh);

      // Foot anchor dot (bottom-centre)
      const fx = bx + bw * 0.5;
      const fy = by + bh;
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(fx, fy, 3.5, 0, Math.PI * 2);
      ctx.fill();

      const tag = `ID ${track.id} · ${Math.round(track.confidence * 100)}%`;
      ctx.font = '600 11px "JetBrains Mono", monospace';
      const tw = ctx.measureText(tag).width + 8;
      const ty = by > 20 ? by - 19 : by + 2;
      ctx.fillStyle = 'rgba(8, 13, 26, 0.88)';
      ctx.fillRect(bx, ty, tw, 18);
      ctx.fillStyle = '#67e8f9';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, bx + 4, ty + 9);
      ctx.restore();
    }
  }

  // 5. Active zone-drawing preview
  if (drawMode === 'polygon' && drawingPoints.length > 0) {
    ctx.save();
    ctx.beginPath();
    drawingPoints.forEach((p, idx) => {
      const px = p.x * width;
      const py = p.y * height;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    if (hoverPoint) {
      ctx.lineTo(hoverPoint.x * width, hoverPoint.y * height);
    }
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.stroke();

    for (const p of drawingPoints) {
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.arc(p.x * width, p.y * height, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (drawMode === 'rectangle' && rectStart && hoverPoint) {
    ctx.save();
    const x = Math.min(rectStart.x, hoverPoint.x) * width;
    const y = Math.min(rectStart.y, hoverPoint.y) * height;
    const w = Math.abs(hoverPoint.x - rectStart.x) * width;
    const h = Math.abs(hoverPoint.y - rectStart.y) * height;
    ctx.fillStyle = 'rgba(34, 211, 238, 0.14)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }
}
