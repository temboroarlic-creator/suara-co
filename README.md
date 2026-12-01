# FOUR VOICE AI — AI Meeting Room

**FOUR VOICE AI** adalah ruang rapat suara berbasis browser dengan empat persona AI yang berdiskusi otomatis. Pengguna dapat berbicara dan menyela kapan saja.

## Fitur
- Empat peserta: Raka (pemantik ide), Naya (analis), Dira (penelaah), Salma (mediator).
- Diskusi otomatis: peserta bergiliran, saling menanggapi, menyanggah, dan dapat memanggil peserta lain.
- Interupsi suara: Silero VAD mendeteksi saat pengguna mulai bicara, menghentikan suara AI, lalu Whisper mengubah ucapan menjadi teks.
- Tiga bahasa: Indonesia, Arab, dan Inggris.
- Suara neural Supertonic 3 dengan preset berbeda; fallback ke suara bawaan browser jika model neural gagal dimuat.
- Transkrip dapat ditampilkan/disembunyikan dan diunduh sebagai TXT.
- Tampilan desktop dan HP.
- Model berjalan di perangkat pengguna. Tidak ada API key dan tidak ada server AI berbayar.

## Mesin AI

| Fungsi | Teknologi |
|---|---|
| Deteksi suara/interupsi | Silero VAD v5 melalui `@ricky0123/vad-web` |
| Speech-to-text | Whisper Tiny multilingual |
| Otak diskusi | Qwen2.5-0.5B-Instruct |
| Text-to-speech | Supertonic 3 ONNX |
| Runtime | Transformers.js + ONNX Runtime Web |
| Hosting | GitHub Pages |

**Catatan:** empat persona memakai satu model Qwen yang sama dengan instruksi dan kepribadian berbeda. Bukan empat model terpisah. Suara disusun bergiliran agar tidak bertumpuk.

## Pasang ke GitHub Pages

1. Unduh ZIP lalu ekstrak.
2. Buat repository GitHub baru, misalnya `four-voice-ai`.
3. Upload **seluruh isi folder proyek ke root repository**. Pastikan `index.html`, `package.json`, `src/`, `public/`, dan `.github/` berada langsung di root.
4. Buka **Settings → Pages**.
5. Pada **Build and deployment → Source**, pilih **GitHub Actions**.
6. Buka tab **Actions** dan tunggu workflow `Deploy FOUR VOICE AI to GitHub Pages` selesai dengan status hijau.
7. Buka URL Pages yang diberikan GitHub.

Setiap push baru ke branch `main` akan menerbitkan ulang website otomatis.

**Jangan** hanya mengunggah `index.html`. Jangan pilih `Deploy from a branch`; gunakan **GitHub Actions**.

## Cara menggunakan

1. Buka website HTTPS di Chrome atau Edge terbaru.
2. Isi topik rapat, pilih bahasa dan gaya diskusi.
3. Tekan **Mulai rapat** dan izinkan akses mikrofon.
4. Tunggu model pertama kali diunduh dan dimuat. Biarkan tab tetap terbuka.
5. Raka membuka diskusi, lalu peserta lain menanggapi.
6. Untuk menyela, langsung bicara ke mikrofon atau tekan **Sela & bicara**. Bisa juga mengetik pada panel transkrip.
7. Tekan **Unduh .txt** untuk menyimpan catatan.

## Kebutuhan dan batasan

- Tidak memerlukan API key atau biaya inference. GitHub Pages meng-host website; bobot model diunduh dari Hugging Face/CDN.
- Koneksi internet diperlukan pada pemakaian pertama. Model dapat tersimpan di cache browser untuk sesi berikutnya.
- Model berjalan di perangkat. RAM/GPU terbatas dapat menyebabkan proses lambat atau kehabisan memori ketika model dimuat bersamaan.
- WebGPU mempercepat perangkat yang mendukungnya. Jika tidak tersedia, aplikasi mencoba WASM/CPU.
- Pengalaman terbaik diharapkan pada laptop/PC dengan RAM memadai. HP modern dapat dicoba, tetapi WebGPU tidak didukung semua browser HP.
- Mikrofon hanya dapat digunakan pada HTTPS atau localhost. Izinkan akses mikrofon.
- Interupsi dipengaruhi kualitas mikrofon, kebisingan, speaker, dan echo cancellation. Headset disarankan.
- Suara neural adalah suara sintetis, bukan rekaman manusia atau voice cloning. Fallback browser dapat memiliki karakter suara berbeda.
- Rekaman suara diproses oleh Whisper di browser, bukan dikirim ke server AI eksternal.

## Logo

Logo utama: `src/assets/four-voice-logo.svg`. Favicon: `public/favicon.svg`.
Untuk mengganti logo, ganti file SVG dengan nama yang sama, lalu deploy ulang.

## Jalankan lokal (opsional)

Butuh Node.js 20.19+.

```bash
npm install
npm run dev
```

Untuk build produksi:

```bash
npm run build
npm run preview
```

## Model dan lisensi

- Silero VAD: https://github.com/snakers4/silero-vad
- VAD Web: https://github.com/ricky0123/vad
- Whisper Tiny: https://huggingface.co/onnx-community/whisper-tiny
- Qwen2.5-0.5B-Instruct ONNX: https://huggingface.co/onnx-community/Qwen2.5-0.5B-Instruct
- Transformers.js: https://github.com/huggingface/transformers.js
- Supertonic 3 weights: https://huggingface.co/supertone-oss-archive/supertonic-3
- Supertonic browser implementation: https://github.com/supertone-oss-archive/supertonic/tree/main/web
- ONNX Runtime Web: https://github.com/microsoft/onnxruntime

Periksa lisensi masing-masing kode dan bobot model sebelum penggunaan komersial. Bobot Supertonic 3 menggunakan OpenRAIL-M; kode contoh Supertonic menggunakan MIT. Qwen2.5-0.5B-Instruct menggunakan Apache-2.0.
