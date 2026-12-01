<div align="center">
  <img src="./docs/stampie-cover.png" alt="stampie! Isometric Mobile UI Cover" width="100%" />

  <br /><br />

  <h1>
    <img src="./docs/stampie-logo.svg" alt="stampie!" height="62" />
  </h1>

  <p>
    Aplikasi kamera perangko ilustrasi spidol gaya gambar tangan anak usia 5 tahun dengan warna asli objek, hasil PNG transparan sejati (<code>alpha = 0</code>), efek gosok kertas kraft robek, inspeksi kemiringan 3D, umpan balik getar haptik, dan arsip kolase lembar perangko.
  </p>

  <p>
    <img src="./docs/powered-by-gemini.svg" alt="Powered by Gemini" height="44" />
  </p>
</div>

---

## Cara Penggunaan & Cara Pakai

1. **Buka Kamera atau Pilih Foto dari Galeri**  
   Saat pertama kali dibuka, `stampie!` menampilkan *viewfinder* kamera dengan bingkai panduan perangko. Arahkan kamera ke objek (atau orang) lalu tekan tombol **shutter merah** (dengan sensasi getar haptik), atau tekan tombol **galeri** di kiri bawah untuk mengunggah foto yang sudah ada.
2. **Proses Ilustrasi Spidol oleh Model Open-Source (dengan Opsional Gemini)**  
   Foto dikirim ke backend `/api/stamp`, lalu **`FLUX.1-Kontext-Dev`** (dan cadangan **`Qwen-Image-Edit`**) menggambar ulang objek utama foto menjadi ilustrasi spidol tangan dengan latar putih murni `#FFFFFF`. Jika `GEMINI_API_KEY` dikonfigurasi, aplikasi juga dapat memanfaatkan **`gemini-4-hydrogen`** dan **`gemini-3.1-flash-lite-image`**.
3. **Penghapusan Latar Otomatis (`alpha = 0`)**  
   Canvas client-side menjalankan *BFS flood-fill* dari seluruh tepi untuk menghapus latar putih menjadi transparan sejati (`alpha = 0`), memotong batas objek secara presisi, dan menyusunnya ke dalam bingkai perangko bergerigi lengkap dengan cap pos `POS KILAT stampie! '96`.
4. **Gosok Kertas Kraft untuk Membuka (`Rub-to-Reveal`)**  
   Usap/gosok pembungkus kertas cokelat dengan jari atau kursor (disertai serpihan kertas beterbangan dan getar haptik tekstur kertas) atau tekan **Lewati** untuk langsung membuka perangkomu.
5. **Kustomisasi Warna & Tulisan Tangan**  
   Pilih salah satu dari **6 palet warna perangko** (*Krem Hangat*, *Biru Langit*, *Kuning Mustard*, *Pink Pastel*, *Hijau Sage*, *Koral Cerah*) dan ubah teks *caption* tulisan tangan sesuai keinginan.
6. **Inspeksi 3D, Unduh PNG & Arsip Kolase**  
   Miringkan perangko dengan sentuhan jari atau gerakkan kursor untuk efek pantulan kilau 3D. Kamu bisa menekan **Unduh PNG** untuk menyimpan stiker perangko berlatar transparan, atau **Simpan ke Arsip** untuk mengumpulkannya di halaman kolase lembar filateli.

---

## Tech Stack

| Lapisan | Teknologi & Peran |
| :--- | :--- |
| **AI & Multimodal** | Open-Source **FLUX.1-Kontext-Dev** & **Qwen-Image-Edit** (via Hugging Face Spaces ZeroGPU), serta dukungan opsional **Google Gemini API** (`@google/genai`: `gemini-4-hydrogen`, `gemini-3.1-flash-lite-image`) |
| **Frontend** | **React 19**, **Vite 6**, Custom Hand-Drawn Marker CSS |
| **Backend Proxy** | **Node.js 22**, **Express 5**, **tsx** (`/api/stamp` server-side AI proxy) |
| **Grafis & Efek** | **HTML5 Canvas 2D** (BFS flood-fill transparansi `alpha = 0`, generator bingkai perangko bergerigi 720×880, kanvas gosok kertas kraft) |
| **Sensor & Penyimpanan** | **MediaDevices `getUserMedia`**, **Web Vibration API** (haptic feedback), **`localStorage`** |

---

## Powered by Gemini

Aplikasi ini ditenagai oleh **Google Gemini** melalui endpoint server-side `/api/stamp` sehingga `GEMINI_API_KEY` tetap aman di sisi server:

- **`gemini-4-hydrogen`** — Menganalisis subjek utama di dalam foto, mendeskripsikan warna asli objek secara presisi, dan memberi judul otomatis berbahasa Indonesia.
- **`gemini-3.1-flash-lite-image`** — Menggambar ulang subjek foto menjadi ilustrasi spidol felt-tip bergaya gambar tangan anak 5 tahun yang ekspresif dengan garis tinta `#181512` dan warna asli yang akurat.

---

## Cara Menjalankan Secara Lokal

1. **Instal dependensi**
   ```bash
   npm install
   ```
2. **Siapkan environment variable**  
   Salin `.env.example` menjadi `.env` (atau atur di **Settings > Secrets** pada Google AI Studio). Untuk kuota gratis akun pribadi pada model open-source Hugging Face ZeroGPU, isi `HF_TOKEN` gratis dari `huggingface.co/settings/tokens` (atau isi `GEMINI_API_KEY` jika memakai Gemini Image):
   ```env
   HF_TOKEN=your_free_huggingface_token_here
   GEMINI_API_KEY=your_gemini_api_key_here
   ```
3. **Jalankan server pengembangan (port `3000`)**
   ```bash
   npm run dev
   ```
4. **Build & jalankan versi produksi**
   ```bash
   npm run build
   npm start
   ```
