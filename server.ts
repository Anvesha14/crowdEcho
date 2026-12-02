import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function hasConfiguredGeminiKey(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

function getGeminiClient(): GoogleGenAI | null {
  if (!hasConfiguredGeminiKey()) {
    return null;
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  // Check whether optional server-side Gemini summary is available
  app.get('/api/capabilities', (_req: Request, res: Response) => {
    res.json({
      geminiSummaryEnabled: hasConfiguredGeminiKey(),
    });
  });

  // Optional AI summary: accepts ONLY aggregate zone metrics and alert log (no images, no per-person data)
  app.post('/api/summary', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini summary is unavailable because GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    const body = req.body as {
      mode?: string;
      videoName?: string;
      durationSeconds?: number;
      zones?: Array<Record<string, unknown>>;
      alerts?: Array<Record<string, unknown>>;
    };

    if (!body || !Array.isArray(body.zones) || !Array.isArray(body.alerts)) {
      res.status(400).json({
        error: 'Invalid payload. Expected aggregated zones and alerts arrays.',
      });
      return;
    }

    // Strict sanitization: strip anything unexpected so only aggregate zone metrics & alerts are sent
    const sanitizedPayload = {
      mode: body.mode === 'demo' ? 'DEMO – simulated' : 'Live Analysis',
      videoName: typeof body.videoName === 'string' ? body.videoName.slice(0, 140) : 'Untitled session',
      durationSeconds: typeof body.durationSeconds === 'number' ? Number(body.durationSeconds.toFixed(1)) : 0,
      zones: body.zones.slice(0, 32).map((z) => ({
        name: String(z.name ?? 'Zone').slice(0, 64),
        count: Number(z.count ?? 0),
        capacity: Number(z.capacity ?? 0),
        occupancyPct: Number(z.occupancyPct ?? 0),
        inflow: Number(z.inflow ?? 0),
        outflow: Number(z.outflow ?? 0),
        netFlow: Number(z.netFlow ?? 0),
        meanSpeedPxPerSec: z.meanSpeedPxPerSec ?? null,
        dominantDirection: z.dominantDirection ?? null,
        projectedOccupancyPct: z.projectedOccupancyPct ?? null,
        riskScore: z.riskScore ?? null,
        riskBand: z.riskBand ?? 'Insufficient data',
      })),
      alerts: body.alerts.slice(0, 50).map((a) => ({
        videoTimeSec: Number(a.videoTimeSec ?? 0),
        zoneName: String(a.zoneName ?? '').slice(0, 64),
        message: String(a.message ?? '').slice(0, 200),
        band: String(a.band ?? ''),
      })),
    };

    const prompt = [
      'Summarize the following aggregated crowd-zone analytics session into a concise, plain-language operational briefing (4-6 sentences).',
      'Rules:',
      '- Use ONLY the numbers provided in the JSON payload. Do NOT recalculate or invent risk scores, counts, or accuracy percentages.',
      '- Do NOT claim safety guarantees or refer to risk scores as accident probabilities.',
      '- Clearly state if the session is "DEMO – simulated".',
      '- End with: "Note: Risk scores are unvalidated heuristics and suggestions are decision-support only, not emergency instructions."',
      '',
      JSON.stringify(sanitizedPayload, null, 2),
    ].join('\n');

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are an operations report writer summarizing aggregated crowd-analytics statistics. Never invent data or exaggerate safety claims.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const text = response.text?.trim();
      if (!text) {
        res.status(502).json({ error: 'Empty response from Gemini API.' });
        return;
      }

      res.json({ summary: text });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to generate AI event summary.';
      res.status(500).json({ error: message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          if (filePath.endsWith('.onnx')) {
            res.setHeader('Content-Type', 'application/octet-stream');
          } else if (filePath.endsWith('.wasm')) {
            res.setHeader('Content-Type', 'application/wasm');
          } else if (filePath.endsWith('.mjs')) {
            res.setHeader('Content-Type', 'application/javascript');
          }
        },
      })
    );
    app.get('/{*splat}', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CrowdEcho server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CrowdEcho server:', err);
  process.exit(1);
});
