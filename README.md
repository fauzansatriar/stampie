# stampie!

Aplikasi kamera perangko ilustrasi spidol gaya gambar tangan anak usia 5 tahun dengan warna asli objek, hasil PNG transparan sejati (`alpha = 0`), efek gosok kertas robek, inspeksi kemiringan 3D, dan arsip kolase lembar perangko.

## Cara Import ke Google AI Studio

1. Buka [Google AI Studio](https://aistudio.google.com/) dan masuk ke menu **Build** (`Apps`).
2. Pilih **Import** (atau unggah file ZIP / hubungkan repository GitHub yang berisi proyek ini).
3. Google AI Studio akan otomatis mendeteksi `metadata.json` (`requestFramePermissions: ["camera"]`), `package.json` (`@google/genai`), dan `vite.config.js` lalu menyuntikkan `GEMINI_API_KEY` secara otomatis ke dalam lingkungan aplikasi.
