import type { Zone } from '../types/crowd';

const STORAGE_PREFIX = 'crowdecho_zones_v1:';

export const ZONE_PALETTE = [
  '#06b6d4', // cyan
  '#3b82f6', // blue
  '#f59e0b', // amber
  '#10b981', // emerald
  '#8b5cf6', // violet
  '#f97316', // orange
];

export function loadZonesForVideo(videoFileName: string): Zone[] {
  if (!videoFileName) return [];
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${videoFileName}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (z): z is Zone =>
        Boolean(z) &&
        typeof z.id === 'string' &&
        typeof z.name === 'string' &&
        Array.isArray(z.points) &&
        z.points.length >= 3 &&
        typeof z.capacity === 'number'
    );
  } catch {
    return [];
  }
}

export function saveZonesForVideo(videoFileName: string, zones: Zone[]): void {
  if (!videoFileName) return;
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${videoFileName}`, JSON.stringify(zones));
  } catch {
    // Ignore storage quota or private-mode errors safely
  }
}

export function createGridZones(rows: number, cols: number, defaultCapacity = 20): Zone[] {
  const zones: Zone[] = [];
  const margin = 0.02;
  const usableW = 1 - margin * 2;
  const usableH = 1 - margin * 2;
  const cellW = usableW / cols;
  const cellH = usableH / rows;
  const gap = 0.01;

  let idx = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x1 = margin + c * cellW + gap * 0.5;
      const y1 = margin + r * cellH + gap * 0.5;
      const x2 = margin + (c + 1) * cellW - gap * 0.5;
      const y2 = margin + (r + 1) * cellH - gap * 0.5;
      idx += 1;
      zones.push({
        id: `zone-grid-${rows}x${cols}-${idx}-${Date.now()}`,
        name: `Zone ${String.fromCharCode(64 + idx)}`,
        capacity: defaultCapacity,
        color: ZONE_PALETTE[(idx - 1) % ZONE_PALETTE.length],
        points: [
          { x: Number(x1.toFixed(4)), y: Number(y1.toFixed(4)) },
          { x: Number(x2.toFixed(4)), y: Number(y1.toFixed(4)) },
          { x: Number(x2.toFixed(4)), y: Number(y2.toFixed(4)) },
          { x: Number(x1.toFixed(4)), y: Number(y2.toFixed(4)) },
        ],
      });
    }
  }
  return zones;
}
