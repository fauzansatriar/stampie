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

const MARKER_EDIT_PROMPT =
  'Transform ONLY the main foreground subject into a charming colorful 2D vintage illustrated postage-stamp art style with bold, clean, slightly hand-inked black outlines and rich flat solid gouache color fills. Strictly preserve and match the exact original colors of the photographed person, skin tone, hair, clothing, or object in vibrant flat color blocks (full color, never monochrome). Clean indie storybook shapes with subtle matte ink texture, no gradients, no 3D shading, no photorealism. Completely erase all background scenery leaving ONLY the centered subject on a pure solid flat #FFFFFF white background, no border, no frame, no text';

function getHfToken(): string {
  return (
    process.env.HF_TOKEN ||
    process.env.HUGGINGFACE_TOKEN ||
    process.env.HF_API_KEY ||
    ''
  )
    .trim()
    .replace(/^["']|["']$/g, '');
}

function createGeminiClient() {
  const raw = process.env.GEMINI_API_KEY || process.env.API_KEY || '';
  const apiKey = raw.trim().replace(/^["']|["']$/g, '');
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseGradioSseOutput(sseText: string): { imageUrl?: string; errorMsg?: string } {
  const lines = sseText.split(/\r?\n/);
  let currentEvent = '';
  for (const line of lines) {
    if (line.startsWith('event:')) {
      currentEvent = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      const payload = line.slice(5).trim();
      if (currentEvent === 'error') {
        if (!payload || payload === 'null') {
          return { errorMsg: 'ZeroGPU quota or Space execution error' };
        }
        try {
          const parsed = JSON.parse(payload);
          return { errorMsg: parsed?.message || parsed?.error || payload || 'Gradio Space error' };
        } catch {
          return { errorMsg: payload || 'Gradio Space error' };
        }
      }
      if (currentEvent === 'complete') {
        try {
          const parsed = JSON.parse(payload);
          const first = Array.isArray(parsed) ? parsed[0] : parsed;
          const url = first?.url || (first?.path ? first.path : undefined);
          if (typeof url === 'string' && url.startsWith('http')) {
            return { imageUrl: url };
          }
        } catch {
          const match = payload.match(/"url":\s*"(https?:[^"]+)"/);
          if (match?.[1]) return { imageUrl: match[1] };
        }
      }
    }
  }
  return { errorMsg: 'Gradio Space did not return an image.' };
}

async function uploadToGradioSpace(
  host: string,
  imgBuffer: Buffer,
  mimeType: string,
  hfToken: string
): Promise<string> {
  const ext = mimeType.includes('png') ? 'png' : 'jpg';
  const form = new FormData();
  form.append('files', new Blob([imgBuffer], { type: mimeType }), `photo.${ext}`);

  const headers: Record<string, string> = {};
  if (hfToken) headers.Authorization = `Bearer ${hfToken}`;

  const uploadRes = await fetch(`${host}/gradio_api/upload`, {
    method: 'POST',
    headers,
    body: form,
    signal: AbortSignal.timeout(15000),
  });
  if (!uploadRes.ok) {
    throw new Error(`Upload failed (${uploadRes.status})`);
  }
  const uploaded = (await uploadRes.json()) as unknown;
  if (!Array.isArray(uploaded) || typeof uploaded[0] !== 'string') {
    throw new Error('Unexpected Gradio upload response');
  }
  return uploaded[0];
}

async function runGradioImageSpace(
  host: string,
  endpoint: string,
  buildArgs: (uploadedPath: string) => unknown[],
  imgBuffer: Buffer,
  mimeType: string,
  hfToken: string,
  timeoutMs = 55000
): Promise<string> {
  const uploadedPath = await uploadToGradioSpace(host, imgBuffer, mimeType, hfToken);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (hfToken) headers.Authorization = `Bearer ${hfToken}`;

  const callRes = await fetch(`${host}/gradio_api/call/${endpoint}`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ data: buildArgs(uploadedPath) }),
    signal: AbortSignal.timeout(15000),
  });
  if (!callRes.ok) {
    throw new Error(`Gradio call failed (${callRes.status})`);
  }
  const callJson = (await callRes.json()) as { event_id?: string };
  if (!callJson?.event_id) {
    throw new Error('Missing Gradio event_id');
  }

  const sseHeaders: Record<string, string> = {};
  if (hfToken) sseHeaders.Authorization = `Bearer ${hfToken}`;

  const sseRes = await fetch(`${host}/gradio_api/call/${endpoint}/${callJson.event_id}`, {
    headers: sseHeaders,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!sseRes.ok) {
    throw new Error(`Gradio stream failed (${sseRes.status})`);
  }
  const sseText = await sseRes.text();
  const parsed = parseGradioSseOutput(sseText);
  if (!parsed.imageUrl) {
    throw new Error(parsed.errorMsg || 'Open-source Space returned no image');
  }

  const imgRes = await fetch(parsed.imageUrl, {
    headers: sseHeaders,
    signal: AbortSignal.timeout(20000),
  });
  if (!imgRes.ok) {
    throw new Error(`Failed to download generated image (${imgRes.status})`);
  }
  const outBuf = Buffer.from(await imgRes.arrayBuffer());
  const outMime = imgRes.headers.get('content-type') || 'image/webp';
  return `data:${outMime};base64,${outBuf.toString('base64')}`;
}

app.post('/api/stamp', async (req, res) => {
  try {
    const { base64Data, mimeType = 'image/jpeg' } = req.body || {};
    if (!base64Data || typeof base64Data !== 'string') {
      return res.status(400).json({ error: 'Data gambar tidak valid.' });
    }

    const imgBuffer = Buffer.from(base64Data, 'base64');
    if (imgBuffer.length === 0) {
      return res.status(400).json({ error: 'Data gambar kosong.' });
    }

    const hfToken = getHfToken();
    let detectedTitle = "Koleksi '96";
    let rawGeneratedUrl: string | null = null;
    let modelUsed = 'flux-1-kontext-dev';
    const openSourceErrors: string[] = [];

    // 1. Primary: FLUX.1-Kontext-Dev (Open-weights Image-to-Image on Hugging Face ZeroGPU)
    try {
      rawGeneratedUrl = await runGradioImageSpace(
        'https://black-forest-labs-flux-1-kontext-dev.hf.space',
        'infer',
        (uploadedPath) => [
          { path: uploadedPath, meta: { _type: 'gradio.FileData' } },
          MARKER_EDIT_PROMPT,
          0,
          true,
          4.0,
          18,
        ],
        imgBuffer,
        mimeType,
        hfToken,
        50000
      );
    } catch (err) {
      openSourceErrors.push(err instanceof Error ? err.message : 'FLUX.1-Kontext-Dev gagal');
    }

    // 2. Fallback: Qwen-Image-Edit (Apache 2.0 Open-Source Image-to-Image)
    if (!rawGeneratedUrl) {
      try {
        modelUsed = 'qwen-image-edit';
        rawGeneratedUrl = await runGradioImageSpace(
          'https://qwen-qwen-image-edit.hf.space',
          'infer',
          (uploadedPath) => [
            { path: uploadedPath, meta: { _type: 'gradio.FileData' } },
            MARKER_EDIT_PROMPT,
            0,
            true,
            4.0,
            20,
            true,
          ],
          imgBuffer,
          mimeType,
          hfToken,
          55000
        );
      } catch (err) {
        openSourceErrors.push(err instanceof Error ? err.message : 'Qwen-Image-Edit gagal');
      }
    }

    // 3. Optional Gemini title/image fallback ONLY if GEMINI_API_KEY is configured
    const ai = createGeminiClient();
    if (ai) {
      let subjectSummary = 'the main foreground subject';
      let colorNotes = 'authentic original colors from the photo';
      try {
        const metaResp = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              { inlineData: { mimeType, data: base64Data } },
              {
                text: 'Identify ONLY the main foreground subject in this photo. Return JSON with keys: "title" (1-2 Indonesian words), "subject" (English description), "colors" (English color description).',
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
        const parsed = JSON.parse((metaResp.text || '').replace(/```json|```/gi, '').trim());
        if (parsed.title) detectedTitle = String(parsed.title).trim().slice(0, 24);
        if (parsed.subject) subjectSummary = String(parsed.subject);
        if (parsed.colors) colorNotes = String(parsed.colors);
      } catch {
        // Ignore title helper errors
      }

      if (!rawGeneratedUrl) {
        try {
          modelUsed = 'gemini-3.1-flash-lite-image';
          const imgResp = await ai.models.generateContent({
            model: 'gemini-3.1-flash-lite-image',
            contents: {
              parts: [
                { inlineData: { mimeType, data: base64Data } },
                {
                  text: `Create a brand-new colorful 2D vintage illustrated postage-stamp sticker art of ONLY ${subjectSummary} with bold, clean hand-inked #181512 black outlines and flat solid gouache color fills. Strictly use the exact original colors (${colorNotes}) of the photographed subject (full color, no gradients, no 3D shading, no photorealism) isolated on pure solid flat #FFFFFF white background with no frame or text.`,
                },
              ],
            },
            config: { imageConfig: { aspectRatio: '1:1' } },
          });
          for (const part of imgResp.candidates?.[0]?.content?.parts ?? []) {
            if (part.inlineData?.data) {
              const mime = part.inlineData.mimeType || 'image/png';
              rawGeneratedUrl = `data:${mime};base64,${part.inlineData.data}`;
              break;
            }
          }
        } catch (err) {
          openSourceErrors.push(err instanceof Error ? err.message : 'Gemini fallback failed');
        }
      }
    }

    if (!rawGeneratedUrl) {
      const detail = openSourceErrors.join(' | ');
      const quotaHit = /quota|exceeded|limit|ZeroGPU/i.test(detail);
      return res.status(422).json({
        error: quotaHit && !hfToken
          ? 'Kuota gratis anonim ZeroGPU untuk model open-source (FLUX.1-Kontext / Qwen-Image-Edit) sedang penuh. Tambahkan token gratis dari huggingface.co/settings/tokens sebagai secret HF_TOKEN di Settings > Secrets untuk membuka kuota akun gratis Anda.'
          : quotaHit
            ? 'Kuota ZeroGPU pada HF_TOKEN Anda sementara habis atau antrean penuh. Coba lagi sebentar ya!'
            : 'Model open-source belum berhasil menghasilkan ilustrasi. Coba lagi sebentar ya!',
      });
    }

    return res.json({
      title: detectedTitle,
      rawGeneratedUrl,
      modelUsed,
    });
  } catch (err: unknown) {
    const rawMessage = err instanceof Error ? err.message : '';
    console.error('[stamp] Server error:', rawMessage);
    return res.status(500).json({
      error: rawMessage || 'Gagal memproses gambar. Coba lagi ya!',
    });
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
