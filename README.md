# FOUR VOICE AI — AI Meeting Room

Ruang rapat suara dengan empat persona AI yang berdiskusi otomatis dan dapat disela pengguna. Dibuat sebagai website statis yang dapat dipublikasikan melalui GitHub Pages.

## Fitur

- Empat persona: Raka, Naya, Dira, dan Salma.
- Diskusi otomatis bergiliran dengan satu model LLM lokal dan empat system prompt/persona. Persona dapat memanggil peserta lain dengan `@Nama` untuk menentukan giliran berikutnya.
- Suara neural yang berbeda untuk setiap persona.
- Pengguna dapat menyela melalui mikrofon (Silero VAD) atau mengirim pesan teks.
- Bahasa diskusi: Indonesia, Arab, dan Inggris.
- Transkrip dapat ditampilkan atau disembunyikan.
- Tidak memerlukan akun AI, API key, atau server inference berbayar.
- Whisper, Qwen, dan Supertonic berjalan di browser/perangkat pengguna.

## Teknologi

| Bagian | Teknologi |
|---|---|
| Deteksi suara dan interupsi | Silero VAD melalui `@ricky0123/vad-web` |
| Speech-to-text | Whisper Tiny multilingual melalui Transformers.js |
| LLM | Qwen2.5-0.5B-Instruct melalui Transformers.js |
| Text-to-speech | Supertonic 3 ONNX, 10 preset voice styles |
| Runtime ONNX | ONNX Runtime Web |
| Hosting | GitHub Pages |

## Cara memasang di GitHub Pages

1. Unduh dan ekstrak ZIP proyek ini.
2. Buat repository GitHub baru, misalnya `four-voice-ai`.
3. Unggah seluruh isi folder proyek ke repository (pastikan `index.html`, `package.json`, `src/`, dan `.github/` berada di root repository).
4. Pilih branch `main` sebagai branch utama.
5. Buka **Settings → Pages**.
6. Pada **Build and deployment → Source**, pilih **GitHub Actions**.
7. Pastikan workflow `Deploy FOUR VOICE AI to GitHub Pages` berjalan pada tab **Actions**.
8. Setelah deployment berhasil, buka URL GitHub Pages yang ditampilkan GitHub.

Setiap push baru ke branch `main` akan membangun dan menerbitkan ulang website secara otomatis.

## Cara menggunakan

1. Buka website melalui HTTPS menggunakan Chrome atau Edge versi terbaru. Browser modern lain dapat dicoba, tetapi dukungan WebGPU berbeda-beda.
2. Isi topik rapat.
3. Pilih bahasa Indonesia, Arab, atau Inggris.
4. Tekan **Mulai rapat**.
5. Izinkan akses mikrofon.
6. Pada pemakaian pertama, tunggu model AI diunduh dan dimuat. Unduhan awal dapat memerlukan waktu dan ruang penyimpanan yang besar.
7. Setelah siap, empat peserta akan mulai berbicara bergiliran.
8. Untuk menyela, mulai bicara ke mikrofon atau tekan **Sela & bicara**. Kamu juga dapat mengetik pesan di panel transkrip.

## Catatan penting

- GitHub Pages hanya meng-host file website. Model AI tidak dijalankan di server GitHub; model diunduh ke browser dan diproses di perangkat pengguna.
- Tidak ada API key berbayar. Tetap diperlukan koneksi internet untuk mengunduh pustaka dan model pada pemakaian awal.
- Model yang diunduh dapat memakai ratusan MB hingga lebih dari 1 GB ruang cache, bergantung pada file model yang diminta browser.
- Perangkat dengan GPU dan WebGPU yang memadai akan bekerja lebih cepat. Mode WASM/CPU menjadi fallback, tetapi dapat terasa lambat untuk model bahasa dan sintesis suara.
- Ponsel lama atau perangkat dengan RAM/GPU terbatas mungkin tidak mampu menjalankan semua model bersamaan. Pengalaman di HP tidak dapat dijamin sama cepatnya dengan PC.
- Interupsi otomatis mengandalkan deteksi suara mikrofon dan echo cancellation browser. Kualitasnya dipengaruhi speaker, mikrofon, kebisingan ruangan, dan perangkat.
- Keempat peserta adalah persona yang menggunakan satu model Qwen lokal bersama, bukan empat model AI terpisah. Mereka menghasilkan tanggapan bergiliran dan dapat memanggil peserta lain untuk mengambil giliran berikutnya. Audio tidak ditumpuk bersamaan agar percakapan tetap jelas.
- Website ini merupakan prototipe lokal berbasis browser. Kualitas percakapan dan suara dapat berbeda menurut perangkat dan model yang berhasil dimuat.

## Model dan atribusi

- **Silero VAD** — https://github.com/snakers4/silero-vad
- **VAD Web** — https://github.com/ricky0123/vad
- **Whisper** — https://huggingface.co/onnx-community/whisper-tiny
- **Qwen2.5-0.5B-Instruct** — https://huggingface.co/onnx-community/Qwen2.5-0.5B-Instruct
- **Transformers.js** — https://github.com/huggingface/transformers.js
- **Supertonic 3** — https://github.com/supertone-oss-archive/supertonic
- **ONNX Runtime Web** — https://github.com/microsoft/onnxruntime

Periksa ketentuan lisensi masing-masing kode dan bobot model sebelum penggunaan komersial. Kode arsip Supertonic berada di bawah MIT, sedangkan bobot model Supertonic 3 memiliki ketentuan OpenRAIL-M. Repository upstream Supertonic telah diarsipkan dan tidak lagi menerima pembaruan atau dukungan resmi.

## Pengembangan lokal (opsional)

Persyaratan: Node.js 20 atau lebih baru.

```bash
npm install
npm run dev
```

Untuk membuat build produksi:

```bash
npm run build
npm run preview
```

Hasil build berada di folder `dist/`.
