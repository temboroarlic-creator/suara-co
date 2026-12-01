import './style.css';
import brandLogo from './assets/four-voice-logo.svg';
import { MicVAD } from '@ricky0123/vad-web';
import * as ort from 'onnxruntime-web/experimental';
import { configureOrt, loadSupertonic, loadSupertonicWasm, loadVoiceStyle, wavBlob } from './supertonic.js';

configureOrt(ort);
ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
ort.env.wasm.numThreads = 1;

const HF_REV = 'aafc6e32416a594460b32413efc49d7fe4ce6d46';
const SUPER_TONIC_BASE = `https://huggingface.co/supertone-oss-archive/supertonic-3/resolve/${HF_REV}`;
const VAD_ASSETS = 'https://cdn.jsdelivr.net/npm/@ricky0123/vad-web@0.0.31/dist/';
const ORT_ASSETS = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
const AUDIO_SAMPLE_RATE = 44100;

const AGENTS = [
  {
    id: 'raka', name: 'Raka', role: 'Pemantik gagasan', voice: 'M3',
    tone: 'berani, komunikatif, kritis, spontan, dan suka menguji pendapat',
    description: 'Menantang ide dan membuka sudut pandang baru',
    color: 'orange', initials: 'R'
  },
  {
    id: 'naya', name: 'Naya', role: 'Analis', voice: 'F1',
    tone: 'analitis, logis, teliti, berbasis bukti, dan sistematis',
    description: 'Menguji argumen dengan logika dan bukti',
    color: 'blue', initials: 'N'
  },
  {
    id: 'dira', name: 'Dira', role: 'Penelaah', voice: 'M2',
    tone: 'mendalam, terstruktur, cermat terhadap istilah, konsep, dan makna',
    description: 'Memeriksa konsep, bahasa, dan konsistensi',
    color: 'violet', initials: 'D'
  },
  {
    id: 'salma', name: 'Salma', role: 'Mediator', voice: 'F2',
    tone: 'tenang, bijaksana, objektif, empatik, dan pandai menyatukan pendapat',
    description: 'Merangkum perbedaan dan menjaga arah diskusi',
    color: 'green', initials: 'S'
  }
];

const LANGUAGES = {
  id: { label: 'Indonesia', whisper: 'indonesian', tts: 'id', prompt: 'Bahasa Indonesia yang alami, jelas, dan luwes' },
  ar: { label: 'العربية', whisper: 'arabic', tts: 'ar', prompt: 'العربية الفصحى المعاصرة، بأسلوب طبيعي وواضح' },
  en: { label: 'English', whisper: 'english', tts: 'en', prompt: 'natural, clear conversational English' }
};

const state = {
  worker: null,
  workerReady: null,
  workerPending: new Map(),
  requestId: 0,
  vad: null,
  tts: null,
  ttsBackend: 'unknown',
  voiceStyles: new Map(),
  enginesReady: false,
  starting: false,
  meetingActive: false,
  loopRunning: false,
  userSpeaking: false,
  transcribing: false,
  epoch: 0,
  nextAgent: 0,
  topic: '',
  language: 'id',
  transcript: [],
  currentAudioUrl: null,
  currentSpeaker: null,
  textVisible: true,
  startTime: null
};

const $ = (selector) => document.querySelector(selector);
const app = $('#app');

app.innerHTML = `
  <div class="app-shell">
    <header class="topbar">
      <a class="brand" href="#" aria-label="FOUR VOICE AI home">
        <img class="brand-logo" src="${brandLogo}" alt="FOUR VOICE AI — AI Meeting Room" />
      </a>
      <div class="topbar-right">
        <span class="privacy-pill"><i></i> LOCAL AI · NO API KEY</span>
        <button class="icon-button" id="textToggle" title="Tampilkan atau sembunyikan transkrip" aria-label="Tampilkan atau sembunyikan transkrip"><span class="icon-lines">☷</span></button>
      </div>
    </header>

    <main class="main-grid">
      <section class="meeting-column">
        <div class="eyebrow"><span class="eyebrow-line"></span> THE ROOM IS YOURS</div>
        <div class="hero-row">
          <div>
            <h1>Ruang diskusi<br><em>tanpa batas.</em></h1>
            <p class="hero-sub">Empat pemikir AI. Satu meja diskusi. Kamu bebas masuk kapan saja.</p>
          </div>
          <div class="room-orbit" aria-hidden="true">
            <div class="orbit orbit-one"></div><div class="orbit orbit-two"></div>
            <div class="orbit-core"><span>4</span><small>VOICES</small></div>
            <b class="orbit-dot dot-a"></b><b class="orbit-dot dot-b"></b><b class="orbit-dot dot-c"></b><b class="orbit-dot dot-d"></b>
          </div>
        </div>

        <section class="setup-card" id="setupCard">
          <div class="card-heading">
            <div><span class="step-label">01 / SET THE AGENDA</span><h2>Topik rapat</h2></div>
            <span class="live-tag"><i></i> READY WHEN YOU ARE</span>
          </div>
          <label class="field-label" for="topicInput">Apa yang ingin dibahas hari ini?</label>
          <textarea id="topicInput" rows="2" placeholder="Contoh: Apakah AI akan meningkatkan kualitas pendidikan atau justru mengurangi peran guru?">Apakah kecerdasan buatan akan meningkatkan kualitas pendidikan di masa depan?</textarea>
          <div class="setup-options">
            <div class="language-control">
              <label class="field-label" for="languageSelect">Bahasa diskusi</label>
              <select id="languageSelect">
                <option value="id">🇮🇩 Bahasa Indonesia</option>
                <option value="ar">🇸🇦 العربية</option>
                <option value="en">🇬🇧 English</option>
              </select>
            </div>
            <div class="duration-control">
              <label class="field-label" for="turnLength">Gaya diskusi</label>
              <select id="turnLength">
                <option value="short">Ringkas & cepat</option>
                <option value="normal" selected>Seimbang</option>
                <option value="deep">Mendalam</option>
              </select>
            </div>
          </div>
          <div class="setup-actions">
            <button class="primary-button" id="startButton"><span class="button-play">▶</span><span>Mulai rapat</span><span class="button-arrow">↗</span></button>
            <button class="secondary-button" id="stopButton" disabled>Hentikan</button>
          </div>
          <div class="engine-progress hidden" id="engineProgress">
            <div class="progress-top"><span id="progressLabel">Menyiapkan mesin AI…</span><span id="progressPercent">0%</span></div>
            <div class="progress-track"><span id="progressBar"></span></div>
            <p id="progressNote">Model akan diunduh satu kali dan disimpan di cache browser.</p>
          </div>
          <div class="status-line" id="statusLine"><span class="status-dot"></span><span id="statusText">Siap memulai · Model belum dimuat</span></div>
        </section>

        <section class="participants-section">
          <div class="section-head"><div><span class="step-label">02 / YOUR PARTICIPANTS</span><h2>Meja diskusi</h2></div><span class="participant-count">04 PERSONAS</span></div>
          <div class="agent-grid" id="agentGrid">
            ${AGENTS.map((agent, index) => `
              <article class="agent-card agent-${agent.color}" data-agent="${agent.id}">
                <div class="agent-card-top"><span class="agent-number">0${index + 1}</span><span class="agent-state">STANDBY</span></div>
                <div class="agent-avatar"><span>${agent.initials}</span><i class="voice-ring"></i></div>
                <div class="agent-info"><h3>${agent.name}</h3><span class="agent-role">${agent.role}</span><p>${agent.description}</p></div>
                <div class="agent-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
              </article>`).join('')}
          </div>
        </section>

        <section class="conversation-stage" id="conversationStage">
          <div class="stage-top"><span class="step-label">03 / LIVE CONVERSATION</span><span class="session-clock" id="sessionClock">00:00</span></div>
          <div class="stage-content">
            <div class="sound-visual" id="soundVisual" aria-hidden="true">
              ${Array.from({ length: 31 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}
            </div>
            <div class="stage-caption" id="stageCaption">Diskusi belum dimulai</div>
            <div class="stage-subcaption" id="stageSubcaption">Tekan “Mulai rapat” untuk mengundang keempat AI.</div>
          </div>
          <div class="stage-controls">
            <button class="interrupt-button" id="interruptButton" disabled><span>Ⅱ</span> Sela & bicara</button>
            <span class="interrupt-hint">Kamu bisa menyela kapan saja</span>
          </div>
        </section>

        <div class="disclaimer"><span>✳</span><p>Empat persona memakai satu model bahasa lokal yang sama dengan karakter dan instruksi berbeda. Mereka berbicara bergantian agar percakapan tetap jelas, bukan empat model cloud terpisah.</p></div>
      </section>

      <aside class="transcript-column" id="transcriptPanel">
        <div class="transcript-header">
          <div><span class="step-label">MEETING NOTES</span><h2>Transkrip</h2></div>
          <div class="transcript-tools">
            <button class="text-action" id="exportTranscript" type="button" title="Unduh catatan rapat">Unduh .txt</button>
            <span class="transcript-live" id="transcriptLive"><i></i> LIVE</span>
          </div>
        </div>
        <div class="transcript-topic"><span>AGENDA</span><p id="agendaText">Apakah kecerdasan buatan akan meningkatkan kualitas pendidikan di masa depan?</p></div>
        <div class="transcript-list" id="transcriptList"><div class="empty-transcript"><div class="empty-icon">⌁</div><strong>Belum ada percakapan</strong><p>Catatan rapat akan muncul di sini saat diskusi dimulai.</p></div></div>
        <div class="transcript-compose">
          <label class="field-label" for="messageInput">Masuk ke diskusi</label>
          <div class="compose-box"><input id="messageInput" type="text" placeholder="Tulis pendapat atau pertanyaan…" autocomplete="off"/><button id="sendButton" aria-label="Kirim pesan">↑</button></div>
          <p>Atau bicara langsung. AI akan berhenti saat mendeteksi suaramu.</p>
        </div>
      </aside>
    </main>

    <footer class="footer"><span>FOUR VOICE AI <b>·</b> OPEN-SOURCE STACK</span><span>STT Whisper · VAD Silero · LLM Qwen · TTS Supertonic</span></footer>
  </div>
  <audio id="speakerAudio" playsinline></audio>
  <div class="toast" id="toast" role="status" aria-live="polite"></div>
`;

const topicInput = $('#topicInput');
const languageSelect = $('#languageSelect');
const startButton = $('#startButton');
const stopButton = $('#stopButton');
const interruptButton = $('#interruptButton');
const messageInput = $('#messageInput');
const sendButton = $('#sendButton');
const audioElement = $('#speakerAudio');
const toast = $('#toast');

let toastTimer = null;
let clockTimer = null;
let manualPauseTimer = null;

function setStatus(message, mode = 'idle') {
  $('#statusText').textContent = message;
  const line = $('#statusLine');
  line.className = `status-line ${mode}`;
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 3600);
}

function setProgress(label, percent, note = '') {
  $('#engineProgress').classList.remove('hidden');
  $('#progressLabel').textContent = label;
  $('#progressPercent').textContent = `${Math.max(0, Math.min(100, Math.round(percent)))}%`;
  $('#progressBar').style.width = `${Math.max(0, Math.min(100, percent))}%`;
  $('#progressNote').textContent = note;
}

function setSpeaker(agentId, speaking = true) {
  state.currentSpeaker = speaking ? agentId : null;
  document.querySelectorAll('.agent-card').forEach((card) => {
    const active = speaking && card.dataset.agent === agentId;
    card.classList.toggle('is-speaking', active);
    const status = card.querySelector('.agent-state');
    status.textContent = active ? 'SPEAKING' : (state.meetingActive ? 'IN ROOM' : 'STANDBY');
  });
  $('#soundVisual').classList.toggle('is-active', speaking);
}

function updateStage(title, subtitle) {
  $('#stageCaption').textContent = title;
  $('#stageSubcaption').textContent = subtitle;
}

function addTranscript(speaker, text, kind = 'agent') {
  const entry = { speaker, text, kind, time: new Date() };
  state.transcript.push(entry);
  if (state.transcript.length > 80) state.transcript.shift();
  renderTranscript();
}

function renderTranscript() {
  const list = $('#transcriptList');
  if (!state.transcript.length) {
    list.innerHTML = '<div class="empty-transcript"><div class="empty-icon">⌁</div><strong>Belum ada percakapan</strong><p>Catatan rapat akan muncul di sini saat diskusi dimulai.</p></div>';
    return;
  }
  list.innerHTML = state.transcript.map((item) => {
    const agent = AGENTS.find((person) => person.name === item.speaker);
    const color = item.kind === 'user' ? 'user' : (agent?.color || 'blue');
    const initials = item.kind === 'user' ? 'K' : (agent?.initials || '?');
    const time = item.time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return `<article class="transcript-entry entry-${color}">
      <div class="entry-avatar">${initials}</div>
      <div class="entry-body"><div class="entry-meta"><strong>${escapeHtml(item.speaker)}</strong><time>${time}</time></div><p>${escapeHtml(item.text)}</p></div>
    </article>`;
  }).join('');
  list.scrollTop = list.scrollHeight;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function setTranscriptVisible(visible) {
  state.textVisible = visible;
  $('#transcriptPanel').classList.toggle('is-hidden', !visible);
  $('.main-grid').classList.toggle('transcript-hidden', !visible);
  $('#textToggle').classList.toggle('is-active', visible);
}

function updateClock() {
  if (!state.startTime) return;
  const seconds = Math.floor((Date.now() - state.startTime) / 1000);
  const minutes = String(Math.floor(seconds / 60)).padStart(2, '0');
  const remainder = String(seconds % 60).padStart(2, '0');
  $('#sessionClock').textContent = `${minutes}:${remainder}`;
}

function workerRequest(type, payload = {}, transfer = []) {
  if (!state.worker) return Promise.reject(new Error('Mesin AI belum disiapkan.'));
  const id = ++state.requestId;
  return new Promise((resolve, reject) => {
    state.workerPending.set(id, { resolve, reject });
    const message = { type, id, ...payload };
    if (transfer.length) state.worker.postMessage(message, transfer);
    else state.worker.postMessage(message);
  });
}

function createWorker() {
  if (state.worker) return;
  state.worker = new Worker(new URL('./ai.worker.js', import.meta.url), { type: 'module' });
  state.worker.onmessage = (event) => {
    const message = event.data;
    if (message.type === 'progress') {
      const stageName = message.stage === 'asr' ? 'Whisper · pengenal suara' : 'Qwen · mesin penalaran';
      const label = message.label || `${stageName}: ${message.file || 'mengunduh model'}`;
      const percent = Number(message.progress || 0);
      setProgress(label, percent, 'Model berjalan di perangkatmu. Unduhan pertama dapat memerlukan waktu.');
      return;
    }
    if (message.type === 'ready') {
      state.workerReadyResolve?.(message);
      state.workerReadyResolve = null;
      state.workerReadyReject = null;
      return;
    }
    if (message.type === 'transcript' || message.type === 'generated') {
      const pending = state.workerPending.get(message.id);
      if (pending) {
        pending.resolve(message.text);
        state.workerPending.delete(message.id);
      }
      return;
    }
    if (message.type === 'error') {
      const pending = state.workerPending.get(message.id);
      if (pending) {
        if (message.aborted) pending.resolve('');
        else pending.reject(new Error(message.message));
        state.workerPending.delete(message.id);
      } else if (state.workerReadyReject) {
        state.workerReadyReject(new Error(message.message));
        state.workerReadyResolve = null;
        state.workerReadyReject = null;
      }
    }
  };
  state.worker.onerror = (event) => {
    const error = new Error(event.message || 'Worker AI gagal dijalankan.');
    state.workerReadyReject?.(error);
    state.workerPending.forEach((pending) => pending.reject(error));
    state.workerPending.clear();
  };
}

async function loadLanguageModels() {
  createWorker();
  setProgress('Memuat Whisper dan Qwen…', 1, 'Whisper mengenali bahasa Indonesia, Arab, dan Inggris. Qwen menjadi otak empat persona.');
  state.workerReady = new Promise((resolve, reject) => {
    state.workerReadyResolve = resolve;
    state.workerReadyReject = reject;
  });
  state.worker.postMessage({ type: 'init', device: navigator.gpu ? 'webgpu' : 'wasm' });
  const result = await state.workerReady;
  return result;
}

async function loadTtsModel() {
  setProgress('Memuat Supertonic 3…', 3, 'Menyiapkan suara neural multibahasa Indonesia, Arab, dan Inggris.');
  try {
    state.tts = await loadSupertonic(SUPER_TONIC_BASE, (name, current, total) => {
      setProgress(`Memuat suara · ${name.replaceAll('_', ' ')}…`, 4 + (current / total) * 82, 'Model suara dimuat langsung di browser. Audio tidak dikirim ke server AI.');
    });
    state.ttsBackend = 'webgpu';
    return;
  } catch (gpuError) {
    console.warn('Supertonic WebGPU tidak tersedia; mencoba WASM.', gpuError);
  }
  try {
    setProgress('GPU tidak tersedia · beralih ke CPU…', 8, 'Mode CPU/WASM lebih kompatibel, tetapi dapat lebih lambat.');
    state.tts = await loadSupertonicWasm(SUPER_TONIC_BASE, (name, current, total) => {
      setProgress(`Memuat suara · ${name.replaceAll('_', ' ')}…`, 8 + (current / total) * 78, 'Mode CPU/WASM aktif.');
    });
    state.ttsBackend = 'wasm';
  } catch (wasmError) {
    console.warn('Supertonic tidak dapat dimuat. Menggunakan suara bawaan browser sebagai cadangan.', wasmError);
    state.tts = null;
    state.ttsBackend = 'browser';
    setProgress('Suara neural tidak tersedia · memakai suara browser', 86,
      'Model TTS gagal dimuat pada perangkat ini. Rapat tetap dapat berjalan dengan suara bawaan browser.');
  }
}

async function loadVoice(agent) {
  if (state.voiceStyles.has(agent.voice)) return state.voiceStyles.get(agent.voice);
  const url = `${SUPER_TONIC_BASE}/voice_styles/${agent.voice}.json`;
  const style = await loadVoiceStyle(url);
  state.voiceStyles.set(agent.voice, style);
  return style;
}

async function prepareEngines() {
  if (state.enginesReady) return;
  startButton.classList.add('is-loading');
  setStatus('Mengunduh model AI ke perangkat…', 'loading');
  try {
    await loadLanguageModels();
    await loadTtsModel();
    setProgress('Memeriksa mikrofon…', 98, 'Berikan izin mikrofon agar kamu dapat menyela diskusi dengan suara.');
    if (state.tts) {
      try {
        await Promise.all(AGENTS.map((agent) => loadVoice(agent)));
      } catch (voiceError) {
        console.warn('Voice style tidak lengkap; beralih ke suara browser.', voiceError);
        state.tts = null;
        state.ttsBackend = 'browser';
      }
    }
    state.enginesReady = true;
    const ttsNote = state.ttsBackend === 'browser'
      ? 'Whisper dan Qwen siap. Suara memakai mesin bawaan browser karena model neural tidak tersedia.'
      : 'Whisper, Qwen, Silero VAD, dan Supertonic siap. Model tersimpan di cache browser.';
    setProgress('Semua mesin siap.', 100, ttsNote);
    setStatus('Mesin AI siap · Menunggu rapat dimulai', 'ready');
  } catch (error) {
    console.error(error);
    setStatus('Gagal memuat model AI', 'error');
    showToast(`Gagal menyiapkan AI: ${error.message}`);
    throw error;
  } finally {
    startButton.classList.remove('is-loading');
  }
}

async function startVad() {
  if (state.vad) return;
  state.vad = await MicVAD.new({
    model: 'v5',
    baseAssetPath: VAD_ASSETS,
    onnxWASMBasePath: ORT_ASSETS,
    getStream: async () => navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }
    }),
    positiveSpeechThreshold: 0.45,
    negativeSpeechThreshold: 0.3,
    redemptionMs: 700,
    preSpeechPadMs: 500,
    minSpeechMs: 280,
    onSpeechStart: () => {
      if (!state.meetingActive) return;
      clearTimeout(manualPauseTimer);
      manualPauseTimer = null;
      state.userSpeaking = true;
      interruptCurrentSpeech(false);
      setStatus('Mendengarkan suaramu…', 'listening');
      updateStage('Kamu sedang berbicara', 'Keempat AI sedang mendengarkan.');
      $('#interruptButton').classList.add('is-listening');
    },
    onSpeechEnd: (audio) => {
      if (!state.meetingActive) return;
      clearTimeout(manualPauseTimer);
      manualPauseTimer = null;
      state.userSpeaking = false;
      state.transcribing = true;
      $('#interruptButton').classList.remove('is-listening');
      setStatus('Mengubah suara menjadi teks…', 'loading');
      transcribeUserAudio(audio);
    },
    onVADMisfire: () => {
      clearTimeout(manualPauseTimer);
      manualPauseTimer = null;
      state.userSpeaking = false;
      $('#interruptButton').classList.remove('is-listening');
    }
  });
  state.vad.start();
}

async function transcribeUserAudio(audio) {
  const epochAtStart = state.epoch;
  try {
    const language = LANGUAGES[state.language].whisper;
    const transcript = await workerRequest('transcribe', { audio, language }, [audio.buffer]);
    if (epochAtStart !== state.epoch && !state.meetingActive) return;
    if (transcript && transcript.trim()) {
      addTranscript('Kamu', transcript.trim(), 'user');
      updateStage('Pendapatmu masuk ke rapat', 'Para peserta sedang menyiapkan tanggapan.');
    }
  } catch (error) {
    console.error(error);
    showToast(`Suara belum terbaca: ${error.message}`);
  } finally {
    state.transcribing = false;
    if (state.meetingActive) {
      setStatus('Diskusi berjalan · Mikrofon aktif', 'live');
      if (!state.loopRunning) runMeetingLoop();
    }
  }
}

function interruptCurrentSpeech(fromButton = true) {
  state.epoch++;
  state.worker?.postMessage({ type: 'abort' });
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  if (!audioElement.paused) audioElement.pause();
  audioElement.currentTime = 0;
  setSpeaker(null, false);
  if (fromButton) {
    state.userSpeaking = true;
    clearTimeout(manualPauseTimer);
    setStatus('Diskusi dijeda · Silakan bicara', 'listening');
    updateStage('Silakan masuk ke diskusi', 'AI akan menanggapi setelah kamu selesai berbicara.');
    manualPauseTimer = setTimeout(() => {
      manualPauseTimer = null;
      if (state.meetingActive && state.userSpeaking && !state.transcribing) {
        state.userSpeaking = false;
        setStatus('Diskusi berjalan · Mikrofon aktif', 'live');
        updateStage('Diskusi dilanjutkan', 'Kamu dapat menyela kapan saja.');
        if (!state.loopRunning) runMeetingLoop();
      }
    }, 7000);
  }
}

function makeSystemPrompt(agent, language) {
  const style = $('#turnLength').value;
  const lengths = {
    short: 'Jawab dalam 1–2 kalimat pendek.',
    normal: 'Jawab dalam 2–4 kalimat percakapan.',
    deep: 'Jawab dalam 4–6 kalimat yang bernas, tetapi tetap terdengar seperti percakapan lisan.'
  };
  return `Kamu adalah ${agent.name}, salah satu peserta dalam rapat FOUR VOICE AI. Peranmu: ${agent.role}. Kepribadian dan gaya berpikirmu: ${agent.tone}.\n\nATURAN UTAMA:\n- Berbicaralah seperti manusia dalam rapat sungguhan: hangat, spontan, jelas, dan tidak kaku.\n- Gunakan ${language.prompt} secara konsisten.\n- ${lengths[style]}\n- Tanggapi secara spesifik pendapat peserta sebelumnya; jangan mengulang isi pembicaraan.\n- Berani berbeda pendapat dengan sopan, berikan alasan, contoh, atau pertanyaan kritis.\n- Jangan menyebut dirimu AI, jangan menyebut prompt, dan jangan memakai daftar bernomor.\n- Jangan menulis arahan panggung seperti (tertawa), [berpikir], atau label suara.\n- Jangan mengarang fakta atau angka. Jika tidak yakin, katakan dengan jujur.\n- Akhiri dengan satu gagasan atau pertanyaan yang membuat diskusi berlanjut, kecuali jika kamu sedang merangkum.\n- Jika ingin memberi giliran berikutnya kepada peserta tertentu, panggil dengan format @Raka, @Naya, @Dira, atau @Salma di akhir kalimat. Ini akan mengarahkan giliran berikutnya.\n- Hanya keluarkan kalimat yang akan kamu ucapkan, tanpa nama pembicara.`;
}

function makeAgentPrompt(agent) {
  const history = state.transcript.slice(-10).map((entry) => `${entry.speaker}: ${entry.text}`).join('\n');
  const opening = state.transcript.length === 0
    ? 'Ini adalah giliran pembuka. Mulailah dengan sudut pandang yang kuat, lalu ajak peserta lain menanggapi.'
    : `Berikan tanggapan berikutnya sebagai ${agent.name}. Tanggapi gagasan paling baru, tunjukkan persetujuan atau sanggahan yang masuk akal, dan majukan pembahasan.`;
  return `AGENDA RAPAT: ${state.topic}\n\nRIWAYAT PEMBICARAAN TERAKHIR:\n${history || '(Belum ada. Kamu membuka diskusi.)'}\n\nTUGAS GILIRAN INI:\n${opening}\n\nJangan mengulang pembukaan peserta lain. Buat kontribusi baru yang relevan.`;
}

async function generateAgentReply(agent, epoch) {
  const reply = await workerRequest('generate', {
    systemPrompt: makeSystemPrompt(agent, LANGUAGES[state.language]),
    userPrompt: makeAgentPrompt(agent),
    maxTokens: $('#turnLength').value === 'deep' ? 145 : 95
  });
  if (epoch !== state.epoch || !state.meetingActive) return '';
  return reply.replace(new RegExp(`^\\s*${agent.name}\\s*:\\s*`, 'i'), '').trim();
}

function selectNextAgentFromReply(reply) {
  const match = reply.match(/@(Raka|Naya|Dira|Salma)\b/i);
  if (!match) return;
  const selected = AGENTS.findIndex((person) => person.name.toLowerCase() === match[1].toLowerCase());
  if (selected >= 0) state.nextAgent = selected;
}

function playAudio(blob, epoch) {
  return new Promise((resolve, reject) => {
    if (epoch !== state.epoch || !state.meetingActive) return resolve(false);
    if (state.currentAudioUrl) URL.revokeObjectURL(state.currentAudioUrl);
    state.currentAudioUrl = URL.createObjectURL(blob);
    audioElement.src = state.currentAudioUrl;
    const cleanup = () => {
      audioElement.onended = null;
      audioElement.onpause = null;
      audioElement.onerror = null;
    };
    audioElement.onended = () => { cleanup(); resolve(true); };
    audioElement.onpause = () => { cleanup(); resolve(false); };
    audioElement.onerror = () => { cleanup(); reject(new Error('Audio tidak dapat diputar oleh browser.')); };
    audioElement.play().catch((error) => { cleanup(); reject(error); });
  });
}

function speakWithBrowser(text, agent, epoch) {
  return new Promise((resolve, reject) => {
    if (!('speechSynthesis' in window) || !window.SpeechSynthesisUtterance) {
      reject(new Error('Browser tidak menyediakan mesin suara cadangan.'));
      return;
    }
    if (epoch !== state.epoch || !state.meetingActive) {
      resolve(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const locale = { id: 'id-ID', ar: 'ar-SA', en: 'en-US' }[state.language] || 'id-ID';
    utterance.lang = locale;
    utterance.rate = 1.0;
    utterance.pitch = ({ raka: 1.02, naya: 1.12, dira: 0.96, salma: 0.9 })[agent.id] || 1;
    const available = window.speechSynthesis.getVoices();
    const matching = available.filter((voice) => voice.lang?.toLowerCase().startsWith(locale.slice(0, 2).toLowerCase()));
    const genderHint = agent.voice.startsWith('F')
      ? /female|woman|girl|zira|samantha|susan|aria|jenny/i
      : /male|man|david|mark|guy|alex|daniel/i;
    utterance.voice = matching.find((voice) => genderHint.test(voice.name)) || matching[0] || null;
    utterance.onend = () => resolve(true);
    utterance.onerror = (event) => {
      if (event.error === 'canceled' || event.error === 'interrupted') resolve(false);
      else reject(new Error(`Suara browser gagal: ${event.error || 'unknown error'}`));
    };
    window.speechSynthesis.speak(utterance);
  });
}

async function speakAgent(agent, text, epoch) {
  if (!text || epoch !== state.epoch) return;
  setSpeaker(agent.id, true);
  updateStage(`${agent.name} sedang berbicara`, `${agent.role} · ${agent.description}`);
  setStatus(`${agent.name} berbicara · Kamu bisa menyela`, 'speaking');
  const spokenText = text.replace(/@(Raka|Naya|Dira|Salma)\b/gi, '$1');
  let transcriptAdded = false;
  try {
    if (state.tts) {
      try {
        const style = await loadVoice(agent);
        const result = await state.tts.call(spokenText, LANGUAGES[state.language].tts, style, 6, 1.03, 0.16);
        if (epoch !== state.epoch || !state.meetingActive) return;
        const validSamples = Math.min(result.wav.length, Math.floor(state.tts.sampleRate * result.duration[0]));
        const blob = wavBlob(result.wav.slice(0, validSamples), state.tts.sampleRate);
        if (epoch !== state.epoch || !state.meetingActive) return;
        addTranscript(agent.name, text, 'agent');
        transcriptAdded = true;
        await playAudio(blob, epoch);
        return;
      } catch (ttsError) {
        console.warn('Supertonic gagal pada giliran ini; memakai suara browser.', ttsError);
        if (epoch !== state.epoch || !state.meetingActive) return;
        state.tts = null;
        state.ttsBackend = 'browser';
        showToast('Suara neural bermasalah. Sementara memakai suara bawaan browser.');
      }
    }
    if (!transcriptAdded) addTranscript(agent.name, text, 'agent');
    await speakWithBrowser(spokenText, agent, epoch);
  } finally {
    if (epoch === state.epoch) setSpeaker(null, false);
  }
}

async function runMeetingLoop() {
  if (state.loopRunning || !state.meetingActive) return;
  state.loopRunning = true;
  try {
    while (state.meetingActive) {
      if (state.userSpeaking || state.transcribing) {
        await delay(120);
        continue;
      }
      const agent = AGENTS[state.nextAgent % AGENTS.length];
      state.nextAgent++;
      const epoch = state.epoch;
      try {
        const reply = await generateAgentReply(agent, epoch);
        if (epoch !== state.epoch || !state.meetingActive) continue;
        if (!reply) {
          await delay(250);
          continue;
        }
        selectNextAgentFromReply(reply);
        await speakAgent(agent, reply, epoch);
      } catch (error) {
        if (epoch !== state.epoch || !state.meetingActive) continue;
        console.error(error);
        setStatus('Ada kendala pada giliran AI', 'error');
        showToast(`Giliran ${agent.name} gagal: ${error.message}`);
        await delay(1000);
      }
      if (state.meetingActive && !state.userSpeaking && !state.transcribing) {
        setStatus('Diskusi berjalan · Mikrofon aktif', 'live');
        await delay(450);
      }
    }
  } finally {
    state.loopRunning = false;
    setSpeaker(null, false);
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function unlockAudioOutput() {
  if (audioElement.dataset.unlocked === 'true') return;
  const silentBlob = wavBlob(new Float32Array(2205), AUDIO_SAMPLE_RATE);
  const silentUrl = URL.createObjectURL(silentBlob);
  audioElement.muted = true;
  audioElement.src = silentUrl;
  try {
    // Start muted playback inside the user's click gesture to unlock later speech.
    await audioElement.play();
    audioElement.pause();
    audioElement.currentTime = 0;
    audioElement.dataset.unlocked = 'true';
  } catch (error) {
    console.warn('Browser audio unlock did not complete; playback will be attempted later.', error);
  } finally {
    audioElement.muted = false;
    audioElement.removeAttribute('src');
    audioElement.load();
    URL.revokeObjectURL(silentUrl);
  }
}

async function startMeeting() {
  if (state.starting || state.meetingActive) return;
  const topic = topicInput.value.trim();
  if (!topic) {
    showToast('Tulis topik rapat terlebih dahulu.');
    topicInput.focus();
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    showToast('Browser ini tidak mendukung akses mikrofon. Buka melalui HTTPS di Chrome atau Edge.');
    return;
  }
  state.starting = true;
  startButton.disabled = true;
  try {
    clearTimeout(manualPauseTimer);
    manualPauseTimer = null;
    await unlockAudioOutput();
    await prepareEngines();
    state.topic = topic;
    state.language = languageSelect.value;
    state.meetingActive = true;
    state.nextAgent = 0;
    state.epoch++;
    state.startTime = Date.now();
    state.transcript = [];
    $('#agendaText').textContent = topic;
    renderTranscript();
    await startVad();
    state.starting = false;
    startButton.disabled = true;
    stopButton.disabled = false;
    interruptButton.disabled = false;
    languageSelect.disabled = true;
    topicInput.disabled = true;
    setStatus('Diskusi berjalan · Mikrofon aktif', 'live');
    updateStage('Rapat dimulai', 'Raka akan membuka diskusi, lalu peserta lain menanggapi.');
    $('#transcriptLive').classList.add('is-live');
    clockTimer = setInterval(updateClock, 1000);
    updateClock();
    showToast('Rapat dimulai. Kamu bisa menyela kapan saja.');
    runMeetingLoop();
  } catch (error) {
    console.error(error);
    state.meetingActive = false;
    state.starting = false;
    clearTimeout(manualPauseTimer);
    manualPauseTimer = null;
    if (state.vad) {
      try { state.vad.pause?.(); } catch { /* Ignore microphone cleanup errors. */ }
      state.vad = null;
    }
    showToast(`Rapat gagal dimulai: ${error.message}`);
    startButton.disabled = false;
    stopButton.disabled = true;
    interruptButton.disabled = true;
    languageSelect.disabled = false;
    topicInput.disabled = false;
    setStatus('Rapat belum dapat dimulai', 'error');
  }
}

function stopMeeting() {
  state.meetingActive = false;
  state.epoch++;
  state.userSpeaking = false;
  state.transcribing = false;
  clearTimeout(manualPauseTimer);
  manualPauseTimer = null;
  state.worker?.postMessage({ type: 'abort' });
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  if (!audioElement.paused) audioElement.pause();
  audioElement.currentTime = 0;
  if (state.currentAudioUrl) {
    URL.revokeObjectURL(state.currentAudioUrl);
    state.currentAudioUrl = null;
  }
  if (state.vad) {
    try { state.vad.pause?.(); state.vad.destroy?.(); } catch { /* Ignore microphone cleanup errors. */ }
    state.vad = null;
  }
  setSpeaker(null, false);
  clearInterval(clockTimer);
  state.startTime = null;
  $('#sessionClock').textContent = '00:00';
  const waitForTurnToFinish = state.loopRunning;
  startButton.disabled = waitForTurnToFinish;
  if (waitForTurnToFinish) {
    (async () => {
      while (state.loopRunning) await delay(60);
      if (!state.meetingActive) startButton.disabled = false;
    })();
  }
  stopButton.disabled = true;
  interruptButton.disabled = true;
  languageSelect.disabled = false;
  topicInput.disabled = false;
  $('#transcriptLive').classList.remove('is-live');
  setStatus('Rapat dihentikan', 'idle');
  updateStage('Diskusi selesai', 'Kamu dapat memulai rapat baru dengan topik berbeda.');
  showToast('Rapat telah dihentikan.');
}

function exportTranscript() {
  if (!state.transcript.length) {
    showToast('Belum ada catatan rapat untuk diunduh.');
    return;
  }
  const header = [
    'FOUR VOICE AI — CATATAN RAPAT',
    `Topik: ${state.topic || topicInput.value.trim() || '-'}`,
    `Bahasa: ${LANGUAGES[state.language]?.label || 'Indonesia'}`,
    `Diekspor: ${new Date().toLocaleString()}`,
    '',
    '----------------------------------------',
    ''
  ];
  const lines = state.transcript.map((entry) => {
    const time = entry.time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    return `[${time}] ${entry.speaker}:\n${entry.text}\n`;
  });
  const blob = new Blob([[...header, ...lines].join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `four-voice-catatan-${new Date().toISOString().slice(0,10)}.txt`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
}

function sendTypedMessage() {
  const text = messageInput.value.trim();
  if (!text) return;
  if (!state.meetingActive) {
    showToast('Mulai rapat terlebih dahulu untuk bergabung dalam diskusi.');
    return;
  }
  interruptCurrentSpeech(false);
  state.userSpeaking = false;
  addTranscript('Kamu', text, 'user');
  messageInput.value = '';
  updateStage('Pendapatmu masuk ke rapat', 'Para peserta sedang menyiapkan tanggapan.');
  setStatus('Pesan diterima · AI sedang menanggapi', 'live');
  if (!state.loopRunning) runMeetingLoop();
}

startButton.addEventListener('click', startMeeting);
stopButton.addEventListener('click', stopMeeting);
interruptButton.addEventListener('click', () => {
  if (!state.meetingActive) return;
  interruptCurrentSpeech(true);
  showToast('AI dihentikan. Silakan bicara melalui mikrofon.');
});
sendButton.addEventListener('click', sendTypedMessage);
$('#exportTranscript').addEventListener('click', exportTranscript);
messageInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') sendTypedMessage();
});
$('#textToggle').addEventListener('click', () => setTranscriptVisible(!state.textVisible));
languageSelect.addEventListener('change', () => { state.language = languageSelect.value; });

setTranscriptVisible(true);
setStatus('Siap memulai · Model akan dimuat saat rapat pertama', 'idle');
$('#textToggle').classList.add('is-active');
