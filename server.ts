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
      return res.json({
        hasApiKey: false,
        title: "Koleksi '96",
        rawGeneratedUrl: null,
      });
    }

    let detectedTitle = "Koleksi '96";
    let colorNotes = 'authentic original colors from the photo';

    // Step A: Identify object & exact original colors
    try {
      const metaResp = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [
          {
            inlineData: {
              mimeType,
              data: base64Data,
            },
          },
          {
            text: 'Identify the main foreground object in this photo. Return ONLY valid JSON with two keys: "title" (short 1-2 word Indonesian name, e.g. "Kamera", "Kopi Susu", "Sepatu") and "colors" (precise English description of the object\'s actual original colors in the photo).',
          },
        ],
      });

      const rawText = (metaResp.text || '').replace(/```json|```/g, '').trim();
      const parsed = JSON.parse(rawText);
      if (parsed.title) detectedTitle = parsed.title;
      if (parsed.colors) colorNotes = parsed.colors;
    } catch {
      // Continue with defaults if metadata step fails
    }

    // Step B: Generate 5-year-old child marker illustration on pure #FFFFFF preserving original colors
    const imgResp = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: [
        {
          inlineData: {
            mimeType,
            data: base64Data,
          },
        },
        {
          text: `Redraw ONLY the main foreground object from this photo as a charming 5-year-old child's hand-drawn felt-tip marker illustration on a pure solid flat #FFFFFF white background. Use thick slightly wobbly #181512 black marker outlines and flat solid marker color fills matching the exact original colors of the object (${colorNotes}). No shading, no gradients, no background scenery, no drop shadows, no text, centered isolated object with generous pure #FFFFFF white margin around it.`,
        },
      ],
    });

    const parts = imgResp?.candidates?.[0]?.content?.parts || [];
    const imgPart = parts.find((p) => p.inlineData && p.inlineData.data);
    const rawGeneratedUrl = imgPart
      ? `data:${imgPart.inlineData.mimeType || 'image/png'};base64,${imgPart.inlineData.data}`
      : null;

    return res.json({
      hasApiKey: true,
      title: detectedTitle,
      rawGeneratedUrl,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Gagal memproses gambar. Coba lagi ya!';
    return res.status(500).json({ error: message });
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
