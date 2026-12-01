import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

try {
  if (fs.existsSync('.env')) {
    process.loadEnvFile('.env');
  }
} catch {
  // Ignore if .env cannot be loaded
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '15mb' }));

function createAiClient() {
  const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY || '';
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sanitizeMarkerSvg(rawSvg: string): string | null {
  const match = rawSvg.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return null;

  let svg = match[0]
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)/g, '&amp;');

  if (!/xmlns\s*=/i.test(svg)) {
    svg = svg.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (!/viewBox\s*=/i.test(svg)) {
    svg = svg.replace(/<svg/i, '<svg viewBox="0 0 512 512"');
  }
  if (!/\bwidth\s*=/i.test(svg)) {
    svg = svg.replace(/<svg/i, '<svg width="512"');
  }
  if (!/\bheight\s*=/i.test(svg)) {
    svg = svg.replace(/<svg/i, '<svg height="512"');
  }

  return svg;
}

app.post('/api/stamp', async (req, res) => {
  try {
    const { base64Data, mimeType = 'image/jpeg' } = req.body || {};
    if (!base64Data || typeof base64Data !== 'string') {
      return res.status(400).json({ error: 'Data gambar tidak valid.' });
    }

    const ai = createAiClient();
    if (!ai) {
      return res.status(400).json({
        error:
          'GEMINI_API_KEY belum terpasang. Tambahkan GEMINI_API_KEY gratis Anda di Settings > Secrets lalu muat ulang aplikasi.',
      });
    }

    const prompt = `Look closely at the main foreground subject (person, animal, or object) in this photo.
Draw a brand-new, charming 5-year-old child's felt-tip marker illustration of ONLY that main foreground subject (completely omit walls, desks, rooms, and background clutter) as clean SVG vector art.

Requirements for the JSON output:
1. "title": A short 1-2 word Indonesian label for the main subject (e.g. "Kamera", "Kopi Susu", "Teman", "Sepatu", "Botol Minum").
2. "svg": A complete, valid standalone <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">...</svg> string:
   - Keep the background 100% transparent (DO NOT draw a full-canvas background <rect>).
   - Center the subject comfortably inside x: 56..456, y: 48..464.
   - Use bold, thick black felt-tip marker outlines: stroke="#181512" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" on all shapes.
   - Use flat, solid felt-tip marker fill colors that accurately match the subject's real original colors in the photo (hair, skin tone, glasses, shirt, object body, buttons, props, etc.).
   - Include recognizable details and personality (15 to 35 layered <path>, <ellipse>, <circle>, <rect> elements) with slight hand-drawn curve wobble so it looks genuinely sketched with markers by a cheerful 5-year-old.
   - Do not include text, watermarks, gradients, blur filters, or drop shadows inside the SVG.`;

    const resp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Data,
            },
          },
          {
            text: prompt,
          },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: {
              type: Type.STRING,
              description: 'Short 1-2 word Indonesian title for the foreground subject.',
            },
            svg: {
              type: Type.STRING,
              description:
                'Complete valid standalone SVG (<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">...</svg>) of the 5-year-old child marker illustration.',
            },
          },
          required: ['title', 'svg'],
        },
      },
    });

    const rawText = (resp.text || '').replace(/```json|```/gi, '').trim();
    let detectedTitle = "Koleksi '96";
    let rawSvg = '';

    try {
      const parsed = JSON.parse(rawText);
      if (typeof parsed?.title === 'string' && parsed.title.trim()) {
        detectedTitle = parsed.title.trim().slice(0, 24);
      }
      if (typeof parsed?.svg === 'string') {
        rawSvg = parsed.svg;
      }
    } catch {
      rawSvg = rawText;
    }

    const cleanSvg = rawSvg ? sanitizeMarkerSvg(rawSvg) : null;
    if (!cleanSvg) {
      return res.status(422).json({
        error:
          'Gemini belum berhasil membuat ilustrasi spidol dari foto ini. Coba ambil foto ulang dengan objek lebih jelas.',
      });
    }

    const svgBase64 = Buffer.from(cleanSvg, 'utf-8').toString('base64');
    const rawGeneratedUrl = `data:image/svg+xml;base64,${svgBase64}`;

    return res.json({
      title: detectedTitle,
      rawGeneratedUrl,
      isVectorSvg: true,
    });
  } catch (err: unknown) {
    const errObj = err as { status?: number; message?: string } | undefined;
    const rawStatus = typeof errObj?.status === 'number' && errObj.status >= 400 ? errObj.status : 500;
    const status = rawStatus === 502 || rawStatus === 503 || rawStatus === 504 ? 500 : rawStatus;
    const rawMessage = err instanceof Error ? err.message : '';

    let message = rawMessage || 'Gagal memproses gambar dengan Gemini. Coba lagi ya!';
    if (status === 400 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(rawMessage)) {
      message =
        'API key Gemini tidak valid atau tidak memiliki izin. Periksa GEMINI_API_KEY di Settings > Secrets.';
    } else if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(rawMessage)) {
      message = 'Kuota API Gemini sedang penuh (429). Coba lagi sebentar ya!';
    }

    return res.status(status).json({ error: message });
  }
});

const distDir = path.resolve(__dirname, 'dist');
const hasDist = fs.existsSync(path.join(distDir, 'index.html'));
const isDev =
  process.env.NODE_ENV === 'development' ||
  process.env.npm_lifecycle_event === 'dev' ||
  process.execArgv.some((arg) => arg.includes('tsx')) ||
  process.argv.some((arg) => arg.includes('tsx'));

if (isDev || !hasDist) {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });
  app.use(vite.middlewares);
} else {
  app.use(express.static(distDir));
  app.use((_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const port = Number(process.env.PORT) || 3000;
app.listen(port, '0.0.0.0', () => {
  console.log(`stampie! server listening on http://0.0.0.0:${port}`);
});
