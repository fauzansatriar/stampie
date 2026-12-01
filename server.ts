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
          'API Key Gemini belum terpasang. Pilih API key Anda pada dialog API Key atau atur GEMINI_API_KEY di Settings > Secrets.',
      });
    }

    let detectedTitle = "Koleksi '96";
    let subjectSummary = 'the main foreground subject';
    let colorNotes = 'authentic original colors from the photo';

    // Step A: Identify foreground subject, Indonesian title, and original colors
    try {
      const metaResp = await ai.models.generateContent({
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
              text: 'Identify ONLY the main foreground subject (person, pet, or object) in this photo. Return ONLY JSON with keys: "title" (short 1-2 word Indonesian name, e.g. "Kamera", "Kopi Susu", "Teman"), "subject" (concise English description of the subject and pose/props, excluding background clutter), and "colors" (precise English description of the subject\'s actual original colors).',
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              subject: { type: Type.STRING },
              colors: { type: Type.STRING },
            },
            required: ['title', 'subject', 'colors'],
          },
        },
      });

      const rawText = (metaResp.text || '').replace(/```json|```/gi, '').trim();
      const parsed = JSON.parse(rawText);
      if (parsed.title) detectedTitle = String(parsed.title).trim().slice(0, 24);
      if (parsed.subject) subjectSummary = String(parsed.subject);
      if (parsed.colors) colorNotes = String(parsed.colors);
    } catch {
      // Continue with defaults if metadata step fails
    }

    // Step B: Redraw with Gemini Image (gemini-3.1-flash-lite-image)
    const imgResp = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite-image',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Data,
            },
          },
          {
            text: `Create a brand-new 2D illustration (NOT a photo filter) of ONLY ${subjectSummary} from this photo, drawn in the charming, playful style of a 5-year-old child using thick felt-tip markers on pure solid flat #FFFFFF white paper. Use bold, slightly wobbly #181512 black marker outlines and flat, solid felt-tip marker color fills that accurately match the exact original colors (${colorNotes}). Completely remove all background scenery/room/desk so ONLY the centered subject floats with generous pure #FFFFFF white margin on all four sides. No photorealism, no gradients, no drop shadows, no borders, no text.`,
          },
        ],
      },
      config: {
        imageConfig: {
          aspectRatio: '1:1',
        },
      },
    });

    let rawGeneratedUrl: string | null = null;
    for (const part of imgResp.candidates?.[0]?.content?.parts ?? []) {
      if (part.inlineData?.data) {
        const mime = part.inlineData.mimeType || 'image/png';
        rawGeneratedUrl = `data:${mime};base64,${part.inlineData.data}`;
        break;
      }
    }

    if (!rawGeneratedUrl) {
      return res.status(422).json({
        error:
          'Gemini Image belum mengembalikan gambar ilustrasi. Coba ambil foto ulang dengan objek lebih jelas.',
      });
    }

    return res.json({
      title: detectedTitle,
      rawGeneratedUrl,
    });
  } catch (err: unknown) {
    const errObj = err as { status?: number; message?: string } | undefined;
    const rawStatus = typeof errObj?.status === 'number' && errObj.status >= 400 ? errObj.status : 500;
    const status = rawStatus === 502 || rawStatus === 503 || rawStatus === 504 ? 500 : rawStatus;
    const rawMessage = err instanceof Error ? err.message : '';

    let message = rawMessage || 'Gagal memproses gambar dengan Gemini Image. Coba lagi ya!';
    if (status === 400 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(rawMessage)) {
      message =
        'API key Gemini tidak valid atau belum memiliki izin untuk Gemini Image. Periksa API key Anda di Settings > Secrets.';
    } else if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(rawMessage)) {
      message =
        'Kuota Gemini Image habis (429). Pastikan Anda memilih API key berbayar yang aktif di Settings > Secrets.';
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
