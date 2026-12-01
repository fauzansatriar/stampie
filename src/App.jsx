import React, { useState, useEffect, useRef, useCallback } from 'react';
import { GoogleGenAI } from '@google/genai';

const SWATCHES = [
  { id: 'paper', name: 'Krem Hangat', inner: '#F4EFE6', border: '#E5A93B' },
  { id: 'sky', name: 'Biru Langit', inner: '#A3CBE2', border: '#E07A5F' },
  { id: 'mustard', name: 'Kuning Mustard', inner: '#E9C46A', border: '#74A57F' },
  { id: 'pink', name: 'Pink Pastel', inner: '#F2B5C4', border: '#E59866' },
  { id: 'sage', name: 'Hijau Sage', inner: '#BAC8B1', border: '#D48C70' },
  { id: 'coral', name: 'Koral Cerah', inner: '#F4A261', border: '#E04842' },
];

const COLLAGE_TRANSFORMS = [
  'rotate(-3.1deg) translateY(0px) scale(1.01)',
  'rotate(2.4deg) translateY(10px) scale(0.98)',
  'rotate(1.8deg) translateY(-4px) scale(0.99)',
  'rotate(-2.6deg) translateY(8px) scale(1.02)',
  'rotate(-1.5deg) translateY(2px) scale(0.97)',
  'rotate(3.0deg) translateY(6px) scale(1.0)',
];

const STORAGE_KEY = 'stampie_archive_v1';

// Single black 5-year-old childlike marker logo SVG
function BrandLogo({ animated = false, className = 'brand-logo-svg' }) {
  return (
    <svg
      viewBox="0 0 245 74"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="stampie!"
    >
      {/* Handwritten 5-year-old child felt-tip marker lettering "stampie!" */}
      <g
        stroke="#181512"
        strokeWidth="5.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={animated ? 'draw-stroke' : ''}
      >
        {/* s */}
        <path d="M29 27 C20 24, 13 29, 17 35 C21 40, 31 39, 29 46 C27 52, 16 52, 13 47" />
        {/* t */}
        <path d="M44 15 L43 50 C43 53, 48 53, 51 50" />
        <path d="M35 28 L53 27" />
        {/* a */}
        <path d="M76 32 C68 27, 58 33, 59 43 C60 51, 70 51, 76 44 L77 31 L78 50" />
        {/* m */}
        <path d="M88 50 L89 31 C93 27, 99 29, 100 35 L100 49 M100 35 C104 27, 112 28, 113 35 L114 50" />
        {/* p */}
        <path d="M125 30 L124 63" />
        <path d="M125 32 C133 27, 142 32, 141 41 C140 49, 131 50, 125 46" />
        {/* i */}
        <path d="M153 31 L153 50" />
        <circle cx="153" cy="20" r="2.2" fill="#181512" />
        {/* e */}
        <path d="M165 40 L181 38 C182 30, 174 27, 168 31 C162 36, 163 48, 172 50 C177 51, 181 48, 183 45" />
        {/* ! */}
        <path d="M198 15 L196 40" />
        <circle cx="196" cy="50" r="2.5" fill="#181512" />
      </g>
      {/* Playful golden yellow marker swoosh */}
      <path
        d="M12 60 Q 108 54, 206 61"
        stroke="#E5A93B"
        strokeWidth="5"
        strokeLinecap="round"
        className={animated ? 'draw-underline' : ''}
      />
    </svg>
  );
}

// Convert pure #FFFFFF background around isolated illustration into true alpha = 0 via edge BFS flood-fill
function removeWhiteBackgroundFloodFill(imageSrc) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const w = img.width;
      const h = img.height;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);

      const imageData = ctx.getImageData(0, 0, w, h);
      const data = imageData.data;
      const visited = new Uint8Array(w * h);
      const queue = new Int32Array(w * h);
      let head = 0;
      let tail = 0;

      const isNearWhite = (idx) => {
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        return r > 232 && g > 232 && b > 232;
      };

      const pushIfWhite = (x, y) => {
        if (x < 0 || x >= w || y < 0 || y >= h) return;
        const pos = y * w + x;
        if (visited[pos]) return;
        const idx = pos * 4;
        if (isNearWhite(idx)) {
          visited[pos] = 1;
          queue[tail++] = pos;
        }
      };

      // Seed from all four borders
      for (let x = 0; x < w; x++) {
        pushIfWhite(x, 0);
        pushIfWhite(x, h - 1);
      }
      for (let y = 0; y < h; y++) {
        pushIfWhite(0, y);
        pushIfWhite(w - 1, y);
      }

      while (head < tail) {
        const pos = queue[head++];
        const idx = pos * 4;
        data[idx + 3] = 0;

        const x = pos % w;
        const y = (pos - x) / w;
        pushIfWhite(x + 1, y);
        pushIfWhite(x - 1, y);
        pushIfWhite(x, y + 1);
        pushIfWhite(x, y - 1);
      }

      // Soften 1px anti-aliased fringe around transparent boundary
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const pos = y * w + x;
          if (!visited[pos]) {
            const idx = pos * 4;
            const lum = (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
            if (lum > 220) {
              const adjTransparent =
                visited[pos - 1] ||
                visited[pos + 1] ||
                visited[pos - w] ||
                visited[pos + w];
              if (adjTransparent) {
                data[idx + 3] = Math.max(0, Math.round((255 - lum) * 3.5));
              }
            }
          }
        }
      }

      ctx.putImageData(imageData, 0, 0);

      // Crop tight bounding box around non-transparent pixels
      let minX = w,
        minY = h,
        maxX = 0,
        maxY = 0;
      let found = false;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (data[(y * w + x) * 4 + 3] > 25) {
            found = true;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }

      if (!found) {
        resolve(canvas.toDataURL('image/png'));
        return;
      }

      const pad = 12;
      minX = Math.max(0, minX - pad);
      minY = Math.max(0, minY - pad);
      maxX = Math.min(w - 1, maxX + pad);
      maxY = Math.min(h - 1, maxY + pad);

      const cw = maxX - minX + 1;
      const ch = maxY - minY + 1;
      const cropCanvas = document.createElement('canvas');
      cropCanvas.width = cw;
      cropCanvas.height = ch;
      cropCanvas.getContext('2d').drawImage(canvas, minX, minY, cw, ch, 0, 0, cw, ch);
      resolve(cropCanvas.toDataURL('image/png'));
    };
    img.onerror = reject;
    img.src = imageSrc;
  });
}

// Color-preserving on-device 5-year-old marker renderer fallback (when offline/no key)
function fallbackMarkerVectorize(photoDataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const size = 420;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');

      const scale = Math.min(size / img.width, size / img.height);
      const dw = Math.round(img.width * scale);
      const dh = Math.round(img.height * scale);
      const dx = Math.floor((size - dw) / 2);
      const dy = Math.floor((size - dh) / 2);

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(img, dx, dy, dw, dh);

      const imgData = ctx.getImageData(0, 0, size, size);
      const d = imgData.data;

      // Sample corner background color to isolate central foreground object
      const bgR = (d[0] + d[(size - 1) * 4]) / 2;
      const bgG = (d[1] + d[(size - 1) * 4 + 1]) / 2;
      const bgB = (d[2] + d[(size - 1) * 4 + 2]) / 2;

      const mask = new Uint8Array(size * size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const i = (y * size + x) * 4;
          const distCenter = Math.hypot((x - size / 2) / (size * 0.42), (y - size / 2) / (size * 0.42));
          const colorDiff = Math.hypot(d[i] - bgR, d[i + 1] - bgG, d[i + 2] - bgB);
          if (distCenter < 1.05 && (colorDiff > 42 || distCenter < 0.58)) {
            mask[y * size + x] = 1;
            // Posterize to flat felt-tip marker colors preserving original hues
            d[i] = Math.min(255, Math.round(d[i] / 48) * 48 + 16);
            d[i + 1] = Math.min(255, Math.round(d[i + 1] / 48) * 48 + 16);
            d[i + 2] = Math.min(255, Math.round(d[i + 2] / 48) * 48 + 16);
            d[i + 3] = 255;
          } else {
            d[i + 3] = 0;
          }
        }
      }

      // Draw thick #181512 hand-marker outline around mask edges
      for (let y = 3; y < size - 3; y++) {
        for (let x = 3; x < size - 3; x++) {
          const p = y * size + x;
          if (mask[p]) {
            const isEdge =
              !mask[p - 2] ||
              !mask[p + 2] ||
              !mask[p - size * 2] ||
              !mask[p + size * 2];
            if (isEdge) {
              for (let oy = -2; oy <= 2; oy++) {
                for (let ox = -2; ox <= 2; ox++) {
                  const idx = ((y + oy) * size + (x + ox)) * 4;
                  d[idx] = 24;
                  d[idx + 1] = 21;
                  d[idx + 2] = 18;
                  d[idx + 3] = 255;
                }
              }
            }
          }
        }
      }

      ctx.putImageData(imgData, 0, 0);
      resolve(canvas.toDataURL('image/png'));
    };
    img.src = photoDataUrl;
  });
}

// Render final 720x880 true-transparent scalloped stamp PNG
function renderScallopedStamp({ cutoutDataUrl, swatch, caption }) {
  return new Promise((resolve) => {
    const W = 720;
    const H = 880;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    ctx.clearRect(0, 0, W, H);

    const pad = 34;
    const x0 = pad;
    const y0 = pad;
    const x1 = W - pad;
    const y1 = H - pad;
    const r = 16;

    // Build scalloped stamp perimeter path
    const buildStampPath = () => {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      // Top edge
      for (let x = x0; x < x1; x += r * 2) {
        ctx.lineTo(x + r * 0.4, y0);
        ctx.arc(x + r, y0, r * 0.62, Math.PI, 0, true);
        ctx.lineTo(Math.min(x1, x + r * 2), y0);
      }
      // Right edge
      for (let y = y0; y < y1; y += r * 2) {
        ctx.lineTo(x1, y + r * 0.4);
        ctx.arc(x1, y + r, r * 0.62, -Math.PI / 2, Math.PI / 2, true);
        ctx.lineTo(x1, Math.min(y1, y + r * 2));
      }
      // Bottom edge
      for (let x = x1; x > x0; x -= r * 2) {
        ctx.lineTo(x - r * 0.4, y1);
        ctx.arc(x - r, y1, r * 0.62, 0, Math.PI, true);
        ctx.lineTo(Math.max(x0, x - r * 2), y1);
      }
      // Left edge
      for (let y = y1; y > y0; y -= r * 2) {
        ctx.lineTo(x0, y - r * 0.4);
        ctx.arc(x0, y - r, r * 0.62, Math.PI / 2, -Math.PI / 2, true);
        ctx.lineTo(x0, Math.max(y0, y - r * 2));
      }
      ctx.closePath();
    };

    // Outer stamp border fill
    buildStampPath();
    ctx.fillStyle = swatch.border;
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#181512';
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Inner stamp window
    const inPad = 76;
    const inX = inPad;
    const inY = inPad;
    const inW = W - inPad * 2;
    const inH = H - inPad * 2;

    ctx.fillStyle = swatch.inner;
    ctx.fillRect(inX, inY, inW, inH);

    // Dotted inner perforation line
    ctx.save();
    ctx.strokeStyle = '#181512';
    ctx.lineWidth = 4;
    ctx.setLineDash([7, 11]);
    ctx.lineCap = 'round';
    ctx.strokeRect(inX + 12, inY + 12, inW - 24, inH - 24);
    ctx.restore();

    // Subtle vintage postmark top-right
    ctx.save();
    ctx.strokeStyle = 'rgba(24, 21, 18, 0.35)';
    ctx.fillStyle = 'rgba(24, 21, 18, 0.42)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(W - 155, 155, 44, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = '700 13px "Google Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('POS KILAT', W - 155, 151);
    ctx.fillText("stampie! '96", W - 155, 168);
    // Wavy cancellation lines
    for (let i = 0; i < 3; i++) {
      const wy = 143 + i * 12;
      ctx.beginPath();
      ctx.moveTo(W - 245, wy);
      ctx.quadraticCurveTo(W - 228, wy - 7, W - 212, wy);
      ctx.quadraticCurveTo(W - 198, wy + 7, W - 184, wy);
      ctx.stroke();
    }
    ctx.restore();

    // Small stampie! corner mark top-left
    ctx.save();
    ctx.font = '700 26px "Caveat", cursive';
    ctx.fillStyle = 'rgba(24, 21, 18, 0.72)';
    ctx.fillText('stampie!', inX + 28, inY + 46);
    ctx.restore();

    const finishRender = () => {
      // Bottom handwriting caption
      if (caption && caption.trim()) {
        ctx.save();
        ctx.font = '46px "Patrick Hand", cursive';
        ctx.fillStyle = '#181512';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(caption.trim().slice(0, 26), W / 2, H - 122);
        ctx.restore();
      }
      resolve(canvas.toDataURL('image/png'));
    };

    if (!cutoutDataUrl) {
      finishRender();
      return;
    }

    const artImg = new Image();
    artImg.onload = () => {
      const maxArtW = inW - 96;
      const maxArtH = inH - 190;
      const scale = Math.min(maxArtW / artImg.width, maxArtH / artImg.height);
      const aw = artImg.width * scale;
      const ah = artImg.height * scale;
      const ax = (W - aw) / 2;
      const ay = inY + 62 + (maxArtH - ah) / 2;

      ctx.drawImage(artImg, ax, ay, aw, ah);
      finishRender();
    };
    artImg.onerror = finishRender;
    artImg.src = cutoutDataUrl;
  });
}

// Decode & resize uploaded/captured image safely across Chrome Android/iOS/Desktop
async function decodeAndCompressImage(file) {
  const maxDim = 820;
  try {
    if ('createImageBitmap' in window) {
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
      const w = Math.round(bmp.width * scale);
      const h = Math.round(bmp.height * scale);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      canvas.getContext('2d').drawImage(bmp, 0, 0, w, h);
      bmp.close();
      return canvas.toDataURL('image/jpeg', 0.86);
    }
  } catch {
    // Fallback to FileReader + Image
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function App() {
  const [splashDone, setSplashDone] = useState(false);
  const [view, setView] = useState('camera'); // 'camera' | 'processing' | 'result' | 'archive'
  const [facingMode, setFacingMode] = useState('environment');
  const [isLiveCamera, setIsLiveCamera] = useState(false);

  // Stamp state
  const [cutoutUrl, setCutoutUrl] = useState('');
  const [stampUrl, setStampUrl] = useState('');
  const [selectedSwatch, setSelectedSwatch] = useState(SWATCHES[0]);
  const [caption, setCaption] = useState("Koleksi '96");
  const [scratched, setScratched] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [lastPhotoUrl, setLastPhotoUrl] = useState('');

  // Archive & Inspection modal
  const [archive, setArchive] = useState([]);
  const [inspectedStamp, setInspectedStamp] = useState(null);

  // Refs
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const nativeCamInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const scratchCanvasRef = useRef(null);
  const scratchCardRef = useRef(null);
  const isScratchingRef = useRef(false);
  const scratchCountRef = useRef(0);

  // 1. Splash screen auto-dismiss (logo-only marker stroke draw)
  useEffect(() => {
    const t = setTimeout(() => setSplashDone(true), 1250);
    return () => clearTimeout(t);
  }, []);

  // 2. Load saved stamps from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setArchive(parsed);
      }
    } catch {
      // Ignore storage errors in incognito
    }
  }, []);

  const persistArchive = (nextList) => {
    setArchive(nextList);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextList));
    } catch {
      // Ignore quota exceeded
    }
  };

  // 3. Live Camera Manager
  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setIsLiveCamera(false);
  }, []);

  const startCamera = useCallback(
    async (mode = facingMode) => {
      stopCamera();
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setIsLiveCamera(false);
        return;
      }
      let cancelled = false;
      const watchdog = setTimeout(() => {
        if (!cancelled && (!videoRef.current || videoRef.current.videoWidth === 0)) {
          setIsLiveCamera(false);
        }
      }, 1100);

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: mode } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          if (videoRef.current.videoWidth > 0) {
            setIsLiveCamera(true);
          }
        }
      } catch {
        setIsLiveCamera(false);
      } finally {
        clearTimeout(watchdog);
      }

      return () => {
        cancelled = true;
        clearTimeout(watchdog);
      };
    },
    [facingMode, stopCamera]
  );

  useEffect(() => {
    if (view === 'camera') {
      startCamera(facingMode);
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [view, facingMode, startCamera, stopCamera]);

  // 4. Generate 5-year-old child marker illustration preserving original colors
  const processPhotoToStamp = async (photoDataUrl) => {
    setLastPhotoUrl(photoDataUrl);
    setView('processing');
    setErrorMsg('');
    setScratched(false);
    scratchCountRef.current = 0;

    const apiKey =
      (typeof process !== 'undefined' && process.env && (process.env.GEMINI_API_KEY || process.env.API_KEY)) ||
      (import.meta.env && import.meta.env.VITE_GEMINI_API_KEY) ||
      '';

    const base64Data = photoDataUrl.split(',')[1];
    let detectedTitle = "Koleksi '96";
    let colorNotes = 'authentic original colors from the photo';
    let isolatedCutout = '';

    try {
      if (apiKey) {
        const ai = new GoogleGenAI({ apiKey });

        // Step A: Identify object & exact original colors
        try {
          const metaResp = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: [
              {
                inlineData: {
                  mimeType: 'image/jpeg',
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
                mimeType: 'image/jpeg',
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
        if (imgPart) {
          const rawGeneratedUrl = `data:${imgPart.inlineData.mimeType || 'image/png'};base64,${imgPart.inlineData.data}`;
          isolatedCutout = await removeWhiteBackgroundFloodFill(rawGeneratedUrl);
        }
      }

      // Fallback to color-preserving on-device marker renderer if offline or no image part returned
      if (!isolatedCutout) {
        isolatedCutout = await fallbackMarkerVectorize(photoDataUrl);
      }

      setCaption(detectedTitle);
      setCutoutUrl(isolatedCutout);
      const rendered = await renderScallopedStamp({
        cutoutDataUrl: isolatedCutout,
        swatch: selectedSwatch,
        caption: detectedTitle,
      });
      setStampUrl(rendered);
      setView('result');
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal memproses gambar. Coba lagi ya!');
    }
  };

  // Re-render stamp whenever background swatch or caption changes
  useEffect(() => {
    if (view !== 'result' || !cutoutUrl) return;
    let active = true;
    renderScallopedStamp({
      cutoutDataUrl: cutoutUrl,
      swatch: selectedSwatch,
      caption,
    }).then((url) => {
      if (active) setStampUrl(url);
    });
    return () => {
      active = false;
    };
  }, [selectedSwatch, caption, cutoutUrl, view]);

  // 5. Capture from Live Video or Trigger Native Camera
  const handleShutterClick = () => {
    const video = videoRef.current;
    if (isLiveCamera && video && video.videoWidth > 0) {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (facingMode === 'user') {
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
      processPhotoToStamp(dataUrl);
    } else if (nativeCamInputRef.current) {
      nativeCamInputRef.current.click();
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const compressed = await decodeAndCompressImage(file);
    processPhotoToStamp(compressed);
  };

  // 6. Torn-Paper Rub-to-Reveal Scratch Canvas
  useEffect(() => {
    if (view !== 'result' || scratched || !scratchCanvasRef.current) return;
    const canvas = scratchCanvasRef.current;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(240, Math.round(rect.width * 2));
    canvas.height = Math.max(300, Math.round(rect.height * 2));
    const ctx = canvas.getContext('2d');

    // Kraft wrapping paper texture
    ctx.fillStyle = '#D9B98C';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle paper fiber lines
    ctx.strokeStyle = 'rgba(24, 21, 18, 0.08)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 48; i++) {
      const rx = Math.random() * canvas.width;
      const ry = Math.random() * canvas.height;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx + 18, ry + (Math.random() - 0.5) * 10);
      ctx.stroke();
    }

    // Hand-drawn ink border on Kraft wrapper
    ctx.strokeStyle = '#181512';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);

    // Hand-drawn prompt text on wrapper
    ctx.fillStyle = '#181512';
    ctx.font = 'bold 34px "Patrick Hand", cursive';
    ctx.textAlign = 'center';
    ctx.fillText('Gosok untuk membuka!', canvas.width / 2, canvas.height / 2);
  }, [view, scratched]);

  const spawnPaperScrap = (clientX, clientY) => {
    if (!scratchCardRef.current) return;
    const rect = scratchCardRef.current.getBoundingClientRect();
    const scrap = document.createElement('div');
    scrap.className = 'paper-scrap';
    scrap.style.left = `${clientX - rect.left}px`;
    scrap.style.top = `${clientY - rect.top}px`;
    scrap.style.setProperty('--dx', `${(Math.random() - 0.5) * 90}px`);
    scrap.style.setProperty('--dy', `${40 + Math.random() * 60}px`);
    scratchCardRef.current.appendChild(scrap);
    setTimeout(() => scrap.remove(), 680);
  };

  const handleScratchMove = (e) => {
    if (!isScratchingRef.current || scratched || !scratchCanvasRef.current) return;
    const touch = e.touches ? e.touches[0] : e;
    const canvas = scratchCanvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (touch.clientX - rect.left) * scaleX;
    const y = (touch.clientY - rect.top) * scaleY;

    const ctx = canvas.getContext('2d');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(x, y, 42, 0, Math.PI * 2);
    ctx.fill();

    scratchCountRef.current += 1;
    if (scratchCountRef.current % 4 === 0) {
      spawnPaperScrap(touch.clientX, touch.clientY);
    }
    if (scratchCountRef.current > 24) {
      setScratched(true);
    }
  };

  // 7. 3D Finger-Tilt Physics
  const handleTiltMove = (e) => {
    const el = e.currentTarget;
    const pt = e.touches ? e.touches[0] : e;
    const rect = el.getBoundingClientRect();
    const nx = (pt.clientX - rect.left) / rect.width - 0.5;
    const ny = (pt.clientY - rect.top) / rect.height - 0.5;
    el.style.transform = `rotateY(${nx * 24}deg) rotateX(${-ny * 24}deg) scale(1.03)`;
    el.style.setProperty('--mx', `${(nx + 0.5) * 100}%`);
    el.style.setProperty('--my', `${(ny + 0.5) * 100}%`);
    el.style.setProperty('--sheen-op', '1');
  };

  const handleTiltEnd = (e) => {
    const el = e.currentTarget;
    el.style.transform = 'rotateY(0deg) rotateX(0deg) scale(1)';
    el.style.setProperty('--sheen-op', '0');
  };

  // 8. Download & Archive Actions
  const downloadPng = (dataUrl, name = 'stampie') => {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'stampie'}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleSaveToArchive = () => {
    if (!stampUrl) return;
    const entry = {
      id: Date.now().toString(),
      stampUrl,
      caption: caption.trim() || "Koleksi '96",
    };
    persistArchive([entry, ...archive]);
    setView('archive');
  };

  const handleDeleteArchiveItem = (id) => {
    persistArchive(archive.filter((item) => item.id !== id));
    setInspectedStamp(null);
  };

  return (
    <div className="app-shell">
      {/* Hidden Separate File Inputs */}
      <input
        ref={nativeCamInputRef}
        type="file"
        accept="image/*"
        capture={facingMode}
        onChange={handleFileChange}
        className="sr-only-input"
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="sr-only-input"
      />

      {/* Splash Screen: Logo Only Marker Stroke Draw */}
      <div className={`splash-overlay ${splashDone ? 'hidden' : ''}`}>
        <BrandLogo animated className="splash-logo-svg" />
      </div>

      {/* Persistent Minimal Header: Single Black Logo + Archive Count Pill */}
      <header className="top-bar">
        <button
          type="button"
          className="brand-btn"
          onClick={() => setView('camera')}
          aria-label="Kembali ke kamera"
        >
          <BrandLogo />
        </button>

        <button
          type="button"
          className="wobble-pill archive-btn"
          onClick={() => setView(view === 'archive' ? 'camera' : 'archive')}
          aria-label="Arsip stampie"
        >
          {/* Hand-drawn envelope icon */}
          <svg width="20" height="16" viewBox="0 0 24 18" fill="none">
            <rect
              x="1.5"
              y="1.5"
              width="21"
              height="15"
              rx="3"
              stroke="#181512"
              strokeWidth="2.2"
            />
            <path
              d="M2.5 3 C8 9, 16 9, 21.5 3"
              stroke="#181512"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </svg>
          <span className="archive-count-badge">{archive.length}</span>
        </button>
      </header>

      {/* VIEW 1: CAMERA */}
      {view === 'camera' && (
        <main className="camera-screen">
          <div className="viewfinder-card">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              onLoadedMetadata={() => {
                if (videoRef.current && videoRef.current.videoWidth > 0) {
                  setIsLiveCamera(true);
                }
              }}
              className={`camera-video ${facingMode === 'user' ? 'mirrored' : ''}`}
            />

            {/* Scalloped Stamp Viewfinder Frame */}
            <div className="stamp-guide-overlay">
              <svg viewBox="0 0 240 290" fill="none" className="stamp-guide-svg">
                <rect
                  x="14"
                  y="14"
                  width="212"
                  height="262"
                  rx="14"
                  stroke="#FFFDF8"
                  strokeWidth="3.2"
                  strokeDasharray="10 10"
                />
              </svg>
            </div>

            {/* Automatic Native Camera Fallback Button if Live Stream Blocked */}
            {!isLiveCamera && (
              <button
                type="button"
                className="wobble-pill fallback-camera-trigger"
                onClick={() => nativeCamInputRef.current && nativeCamInputRef.current.click()}
              >
                Buka Kamera
              </button>
            )}
          </div>

          <div className="camera-controls">
            {/* Gallery Button */}
            <button
              type="button"
              className="wobble-circle side-cam-btn"
              onClick={() => galleryInputRef.current && galleryInputRef.current.click()}
              aria-label="Pilih dari galeri"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                <rect
                  x="3"
                  y="4"
                  width="18"
                  height="16"
                  rx="3"
                  stroke="#181512"
                  strokeWidth="2.2"
                />
                <circle cx="8.5" cy="9.5" r="1.8" fill="#181512" />
                <path
                  d="M4 17 L9.5 12 L13.5 15.5 L16.5 13 L20 17"
                  stroke="#181512"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>

            {/* Clean Icon-Free Red Shutter Button */}
            <button
              type="button"
              className="shutter-outer"
              onClick={handleShutterClick}
              aria-label="Ambil foto"
            >
              <span className="shutter-inner" />
            </button>

            {/* Flip Camera Button */}
            <button
              type="button"
              className="wobble-circle side-cam-btn"
              onClick={() =>
                setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
              }
              aria-label="Balik kamera"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                <path
                  d="M4 10 C5 6, 9 4, 14 5 C17 5.6, 19.2 7.5, 20 10"
                  stroke="#181512"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <path
                  d="M17 10 H20.5 V6.5"
                  stroke="#181512"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M20 14 C19 18, 15 20, 10 19 C7 18.4, 4.8 16.5, 4 14"
                  stroke="#181512"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <path
                  d="M7 14 H3.5 V17.5"
                  stroke="#181512"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </div>
        </main>
      )}

      {/* VIEW 2: PHOTO-FREE HAND-DRAWN SKETCH LOADING */}
      {view === 'processing' && (
        <main className="processing-screen">
          {errorMsg ? (
            <div className="error-card">
              <p style={{ fontWeight: 600, fontSize: 15 }}>{errorMsg}</p>
              <div style={{ display: 'flex', gap: 10 }}>
                {lastPhotoUrl && (
                  <button
                    type="button"
                    className="wobble-pill"
                    style={{ padding: '9px 16px', background: '#E5A93B' }}
                    onClick={() => processPhotoToStamp(lastPhotoUrl)}
                  >
                    Coba Lagi
                  </button>
                )}
                <button
                  type="button"
                  className="wobble-pill"
                  style={{ padding: '9px 16px' }}
                  onClick={() => setView('camera')}
                >
                  Kembali
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="sketch-loader-box">
                <svg width="200" height="240" viewBox="0 0 200 240" fill="none">
                  {/* Hand-drawn serrated stamp sketch */}
                  <rect
                    x="22"
                    y="20"
                    width="156"
                    height="200"
                    rx="14"
                    stroke="#181512"
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeDasharray="10 8"
                    className="sketch-stamp-path"
                  />
                  {/* Animated Felt-Tip Marker Pen */}
                  <g className="marker-pen-group">
                    <rect
                      x="86"
                      y="78"
                      width="24"
                      height="68"
                      rx="6"
                      transform="rotate(28 98 112)"
                      fill="#E5A93B"
                      stroke="#181512"
                      strokeWidth="3.2"
                    />
                    <polygon
                      points="74,142 86,148 72,162"
                      fill="#181512"
                    />
                  </g>
                </svg>
              </div>
              <div className="ink-dots-row">
                <span className="ink-dot" />
                <span className="ink-dot" />
                <span className="ink-dot" />
              </div>
            </>
          )}
        </main>
      )}

      {/* VIEW 3: STAMP RESULT + TORN-PAPER RUB + 3D TILT */}
      {view === 'result' && (
        <main className="result-screen">
          <div className="stamp-stage-wrapper" ref={scratchCardRef}>
            <div
              className="stamp-3d-card"
              onMouseMove={handleTiltMove}
              onMouseLeave={handleTiltEnd}
              onTouchMove={handleTiltMove}
              onTouchEnd={handleTiltEnd}
            >
              {stampUrl && (
                <img src={stampUrl} alt="Perangko stampie!" className="stamp-output-img" />
              )}
              <div className="stamp-sheen" />

              {!scratched && (
                <div className="scratch-overlay">
                  <canvas
                    ref={scratchCanvasRef}
                    className="scratch-canvas"
                    onMouseDown={() => {
                      isScratchingRef.current = true;
                    }}
                    onMouseUp={() => {
                      isScratchingRef.current = false;
                    }}
                    onMouseMove={handleScratchMove}
                    onTouchStart={() => {
                      isScratchingRef.current = true;
                    }}
                    onTouchEnd={() => {
                      isScratchingRef.current = false;
                    }}
                    onTouchMove={handleScratchMove}
                  />
                  <button
                    type="button"
                    className="skip-scratch-btn"
                    onClick={() => setScratched(true)}
                  >
                    Lewati
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="editor-controls">
            {/* 6 Stamp Background Swatches */}
            <div className="swatch-row">
              {SWATCHES.map((sw) => (
                <button
                  key={sw.id}
                  type="button"
                  aria-label={sw.name}
                  onClick={() => setSelectedSwatch(sw)}
                  className={`swatch-dot ${selectedSwatch.id === sw.id ? 'active' : ''}`}
                  style={{ backgroundColor: sw.inner }}
                />
              ))}
            </div>

            {/* Editable Handwriting Caption */}
            <div className="caption-input-wrap">
              <input
                type="text"
                maxLength={24}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                className="caption-input"
                aria-label="Teks perangko"
              />
            </div>

            {/* Action Buttons */}
            <div className="action-grid">
              <button
                type="button"
                className="wobble-pill btn-primary-yellow"
                onClick={handleSaveToArchive}
              >
                Simpan ke Arsip
              </button>
              <button
                type="button"
                className="wobble-pill btn-secondary"
                onClick={() => downloadPng(stampUrl, caption)}
              >
                Unduh PNG
              </button>
              <button
                type="button"
                className="wobble-pill btn-sky"
                onClick={() => setView('camera')}
              >
                Foto Lagi
              </button>
            </div>
          </div>
        </main>
      )}

      {/* VIEW 4: FRAME-FREE PHILATELY STAMP SHEET COLLAGE ARCHIVE */}
      {view === 'archive' && (
        <main className="archive-screen">
          {archive.length === 0 ? (
            <div className="empty-archive-state">
              <button
                type="button"
                className="wobble-pill"
                style={{ padding: '12px 22px', background: '#E5A93B' }}
                onClick={() => setView('camera')}
              >
                Foto Lagi
              </button>
            </div>
          ) : (
            <div className="stamp-collage-grid">
              {archive.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  className="collage-stamp-btn"
                  style={{
                    transform: COLLAGE_TRANSFORMS[idx % COLLAGE_TRANSFORMS.length],
                  }}
                  onClick={() => setInspectedStamp(item)}
                >
                  <img
                    src={item.stampUrl}
                    alt={item.caption || 'Perangko'}
                    className="collage-stamp-img"
                  />
                </button>
              ))}
            </div>
          )}
        </main>
      )}

      {/* 3D Stamp Inspection Modal */}
      {inspectedStamp && (
        <div className="modal-backdrop" onClick={() => setInspectedStamp(null)}>
          <button
            type="button"
            className="wobble-circle modal-close-btn"
            onClick={() => setInspectedStamp(null)}
            aria-label="Tutup"
          >
            ✕
          </button>

          <div
            className="stamp-3d-card"
            onClick={(e) => e.stopPropagation()}
            onMouseMove={handleTiltMove}
            onMouseLeave={handleTiltEnd}
            onTouchMove={handleTiltMove}
            onTouchEnd={handleTiltEnd}
          >
            <img
              src={inspectedStamp.stampUrl}
              alt={inspectedStamp.caption}
              className="stamp-output-img"
            />
            <div className="stamp-sheen" />
          </div>

          <div className="modal-actions" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="wobble-pill"
              style={{ background: '#E5A93B' }}
              onClick={() => downloadPng(inspectedStamp.stampUrl, inspectedStamp.caption)}
            >
              Unduh PNG
            </button>
            <button
              type="button"
              className="wobble-pill"
              style={{ background: '#F2B5C4' }}
              onClick={() => handleDeleteArchiveItem(inspectedStamp.id)}
            >
              Hapus
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
