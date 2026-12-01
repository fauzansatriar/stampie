import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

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
      return res.status(503).json({
        error:
          'GEMINI_API_KEY belum terpasang. Pilih atau pasang API key Gemini berbayar di Settings > Secrets untuk menggunakan Gemini Image.',
      });
    }

    let detectedTitle = "Koleksi '96";
    let subjectSummary = 'the main foreground subject';
    let colorNotes = 'authentic original colors from the photo';

    // Step A: Identify object, short Indonesian title, and exact original colors using gemini-4-hydrogen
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
              text: 'Identify ONLY the main foreground subject (person or object) in this photo. Return ONLY valid JSON with three keys: "title" (short 1-2 word Indonesian label, e.g. "Kamera", "Kopi Susu", "Sepatu", "Teman"), "subject" (concise English description of the main foreground subject and pose/props, excluding background clutter), and "colors" (precise English description of the subject\'s actual original colors in the photo).',
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
        },
      });

      const rawText = (metaResp.text || '').replace(/```json|```/g, '').trim();
      const parsed = JSON.parse(rawText);
      if (parsed.title) detectedTitle = String(parsed.title).slice(0, 24);
      if (parsed.subject) subjectSummary = String(parsed.subject);
      if (parsed.colors) colorNotes = String(parsed.colors);
    } catch {
      // Continue with defaults if metadata step fails
    }

    // Step B: Redraw as a 5-year-old child's felt-tip marker illustration using gemini-3.1-flash-lite-image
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
            text: `Create a completely newly drawn 2D illustration (NOT a photo filter) of ONLY ${subjectSummary} from this photo, drawn in the charming, playful style of a 5-year-old child using thick felt-tip markers on pure solid flat #FFFFFF white paper. Use bold, slightly wobbly #181512 black marker outlines and flat, solid felt-tip marker color fills that accurately match the original colors (${colorNotes}). Completely remove the room/background scenery so the subject floats centered with generous pure #FFFFFF white margin around all edges. No photorealism, no gradients, no drop shadows, no borders, no text.`,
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
      return res.status(502).json({
        error:
          'Gemini Image tidak mengembalikan hasil ilustrasi. Coba ambil foto ulang dengan objek lebih jelas.',
      });
    }

    return res.json({
      title: detectedTitle,
      rawGeneratedUrl,
    });
  } catch (err: unknown) {
    const errObj = err as { status?: number; message?: string } | undefined;
    const status = typeof errObj?.status === 'number' && errObj.status >= 400 ? errObj.status : 500;
    const message =
      err instanceof Error ? err.message : 'Gagal memproses gambar dengan Gemini Image. Coba lagi ya!';
    return res.status(status).json({ error: message });
  }
});

const isProd =
  process.env.NODE_ENV === 'production' ||
  process.env.npm_lifecycle_event === 'start';

if (!isProd) {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });
  app.use(vite.middlewares);
} else {
  const distDir = path.resolve(__dirname, 'dist');
  app.use(express.static(distDir));
  app.use((_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const port = Number(process.env.PORT) || 3000;
app.listen(port, '0.0.0.0', () => {
  console.log(`stampie! server listening on http://0.0.0.0:${port}`);
});
