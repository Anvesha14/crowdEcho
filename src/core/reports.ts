import type { AlertItem, AppSettings, SampleRecord, Zone, ZoneMetrics } from '../types/crowd';

export function formatVideoTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function buildCodeEventSummary(params: {
  isDemo: boolean;
  videoName: string;
  zones: Zone[];
  zoneMetrics: ZoneMetrics[];
  samples: SampleRecord[];
  alerts: AlertItem[];
}): string {
  const { isDemo, videoName, zones, zoneMetrics, samples, alerts } = params;
  const headerPrefix = isDemo ? 'DEMO – simulated' : 'Live Analysis';

  if (samples.length === 0 && zoneMetrics.length === 0) {
    return `[${headerPrefix}] No recorded analytics samples yet for "${videoName || 'current session'}". Load a video, configure zones, and run analysis to generate a report.`;
  }

  const duration =
    samples.length > 0
      ? samples[samples.length - 1].videoTimeSec - samples[0].videoTimeSec
      : 0;

  let peakConfirmed = 0;
  for (const s of samples) {
    if (s.totalConfirmed > peakConfirmed) peakConfirmed = s.totalConfirmed;
  }

  const highestRiskZone = [...zoneMetrics]
    .filter((z) => z.riskScore !== null)
    .sort((a, b) => (b.riskScore ?? 0) - (a.riskScore ?? 0))[0];

  const lines: string[] = [
    `CrowdEcho Event Summary (${headerPrefix})`,
    `Source: ${videoName || 'Uploaded video'}`,
    `Samples recorded: ${samples.length} over ${duration.toFixed(1)}s of video mediaTime`,
    `Configured zones: ${zones.length} · Peak confirmed detected persons across session: ${peakConfirmed}`,
  ];

  if (highestRiskZone) {
    lines.push(
      `Highest current heuristic risk: ${highestRiskZone.zoneName} (${highestRiskZone.riskBand}, ${highestRiskZone.riskScore}/100, ${highestRiskZone.count}/${highestRiskZone.capacity} user-assumed capacity).`
    );
  }

  if (zoneMetrics.length > 0) {
    lines.push('', 'Latest Zone Breakdown:');
    for (const zm of zoneMetrics) {
      const riskText =
        zm.riskScore !== null ? `${zm.riskBand} (${zm.riskScore}/100)` : 'Insufficient data';
      const speedText =
        zm.meanSpeedPxPerSec !== null
          ? `${zm.meanSpeedPxPerSec.toFixed(1)} px/s (uncalibrated)`
          : 'Insufficient tracking data';
      lines.push(
        `- ${zm.zoneName}: ${zm.count} detected persons / ${zm.capacity} assumed cap (${zm.occupancyPct.toFixed(
          0
        )}%), inflow ${zm.inflow}, outflow ${zm.outflow}, net ${
          zm.netFlow >= 0 ? `+${zm.netFlow}` : zm.netFlow
        }, speed ${speedText}, heuristic risk ${riskText}.`
      );
    }
  }

  lines.push('', `Alerts logged (${alerts.length}):`);
  if (alerts.length === 0) {
    lines.push('- No threshold alerts triggered during this session.');
  } else {
    for (const a of alerts.slice(-10)) {
      lines.push(`- [${formatVideoTime(a.videoTimeSec)}] (${a.band}) ${a.message}`);
    }
  }

  lines.push(
    '',
    'Disclaimer: Heuristic estimate. Weights and thresholds are initial assumptions and have not been scientifically validated. This is not a probability of an accident. Decision-support suggestions only, not emergency instructions.'
  );

  return lines.join('\n');
}

export function buildSessionJsonExport(params: {
  isDemo: boolean;
  videoName: string;
  settings: AppSettings;
  zones: Zone[];
  samples: SampleRecord[];
  alerts: AlertItem[];
}): string {
  const { isDemo, videoName, settings, zones, samples, alerts } = params;
  // Strictly aggregate zone statistics only: NO images, NO per-person trajectories.
  const payload = {
    mode: isDemo ? 'DEMO – simulated' : 'Live Analysis',
    exportedAt: new Date().toISOString(),
    disclaimer:
      'Heuristic estimate. Weights and thresholds are initial assumptions and have not been scientifically validated. This is not a probability of an accident.',
    privacyNote: 'No video frames, images, or per-person track histories are included.',
    videoName,
    settings,
    zones: zones.map((z) => ({
      id: z.id,
      name: z.name,
      capacityAssumption: z.capacity,
      normalizedPolygon: z.points,
    })),
    aggregateSamples: samples,
    alerts,
  };
  return JSON.stringify(payload, null, 2);
}

export function buildTimeSeriesCsvExport(params: {
  isDemo: boolean;
  zones: Zone[];
  samples: SampleRecord[];
}): string {
  const { isDemo, zones, samples } = params;
  const headerCols = [
    'mode',
    'video_time_sec',
    'zone_id',
    'zone_name',
    'detected_persons',
    'user_assumed_capacity',
    'occupancy_pct',
    'inflow',
    'outflow',
    'net_flow',
    'mean_speed_px_per_sec_uncalibrated',
    'heuristic_risk_score',
    'heuristic_risk_band',
  ];

  const rows: string[] = [];
  if (isDemo) {
    rows.push('# DEMO – simulated values (NOT from real detection)');
  }
  rows.push(headerCols.join(','));

  const zoneNameMap = new Map(zones.map((z) => [z.id, z.name]));
  const zoneCapMap = new Map(zones.map((z) => [z.id, z.capacity]));

  for (const sample of samples) {
    for (const [zoneId, z] of Object.entries(sample.zones)) {
      const name = (zoneNameMap.get(zoneId) ?? zoneId).replace(/"/g, '""');
      const cap = zoneCapMap.get(zoneId) ?? 0;
      rows.push(
        [
          isDemo ? '"DEMO – simulated"' : '"Live Analysis"',
          sample.videoTimeSec.toFixed(2),
          `"${zoneId}"`,
          `"${name}"`,
          z.count,
          cap,
          z.occupancyPct.toFixed(1),
          z.inflow,
          z.outflow,
          z.netFlow,
          z.meanSpeedPxPerSec !== null ? z.meanSpeedPxPerSec.toFixed(2) : '',
          z.riskScore !== null ? z.riskScore : '',
          `"${z.riskBand}"`,
        ].join(',')
      );
    }
  }

  return rows.join('\n');
}

export function triggerTextDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
