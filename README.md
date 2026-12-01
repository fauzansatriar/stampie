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
2. **Proses Ilustrasi Spidol oleh Gemini**  
   Foto dikirim ke backend `/api/stamp`. Model **`gemini-4-hydrogen`** (tersedia dengan API key Gemini gratis) menganalisis subjek utama, warna asli objek, serta memberi label singkat bahasa Indonesia, lalu menggambar ulang subjek tersebut menjadi ilustrasi spidol tangan bergaya anak 5 tahun berlatar transparan.
3. **Crop Presisi & Bingkai Perangko (`alpha = 0`)**  
   Canvas client-side melakukan rasterisasi beresolusi tinggi dengan latar transparan sejati (`alpha = 0`), memotong batas objek secara presisi, dan menyusunnya ke dalam bingkai perangko bergerigi lengkap dengan cap pos `POS KILAT stampie! '96`.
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
| **AI & Multimodal** | **Google Gemini API** via [`@google/genai`](https://www.npmjs.com/package/@google/genai) (`gemini-4-hydrogen` — gratis, deteksi objek, warna asli, & ilustrasi spidol vektor) |
| **Frontend** | **React 19**, **Vite 6**, Custom Hand-Drawn Marker CSS |
| **Backend Proxy** | **Node.js 22**, **Express 5**, **tsx** (`/api/stamp` server-side Gemini proxy) |
| **Grafis & Efek** | **HTML5 Canvas 2D** (rasterisasi & crop transparansi `alpha = 0`, generator bingkai perangko bergerigi 720×880, kanvas gosok kertas kraft) |
| **Sensor & Penyimpanan** | **MediaDevices `getUserMedia`**, **Web Vibration API** (haptic feedback), **`localStorage`** |

---

## Powered by Gemini

Aplikasi ini ditenagai oleh **Google Gemini** (`gemini-4-hydrogen`) melalui endpoint server-side `/api/stamp` sehingga `GEMINI_API_KEY` (termasuk tier gratis) tetap aman di sisi server:

- **Deteksi Subjek & Warna Asli** — Menganalisis subjek utama di dalam foto, mendeskripsikan warna asli objek, dan memberi judul otomatis berbahasa Indonesia.
- **Ilustrasi Spidol Anak 5 Tahun** — Menggambar ulang subjek foto menjadi ilustrasi spidol felt-tip bergaya gambar tangan yang ekspresif dengan garis tinta `#181512` dan warna asli yang akurat.

---

## Cara Menjalankan Secara Lokal

1. **Instal dependensi**
   ```bash
   npm install
   ```
2. **Siapkan environment variable**  
   Salin `.env.example` menjadi `.env` (atau atur di **Settings > Secrets** pada Google AI Studio) dan isi `GEMINI_API_KEY` dengan API key Gemini gratis:
   ```env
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
