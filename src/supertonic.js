// Compact browser-side Supertonic 3 ONNX runtime adapter.
// Model files are fetched from the public Hugging Face model repository.
let ort = null;

export function configureOrt(module) {
  ort = module;
}

function assertOrt() {
  if (!ort) throw new Error('ONNX Runtime belum diinisialisasi.');
}

function flatten(value) {
  return value.flat(Infinity);
}

function lengthToMask(lengths, maxLen = Math.max(...lengths)) {
  return lengths.map((length) => {
    const row = new Float32Array(maxLen);
    row.fill(0);
    row.fill(1, 0, Math.min(length, maxLen));
    return row;
  });
}

function splitText(text, maxLen = 280) {
  const paragraphs = String(text).trim().split(/\n\s*\n+/).filter(Boolean);
  const chunks = [];
  for (const paragraph of paragraphs) {
    const sentences = paragraph.match(/[^.!?؟。]+[.!?؟。]?/gu) || [paragraph];
    let current = '';
    for (const sentence of sentences) {
      const next = `${current} ${sentence}`.trim();
      if (next.length <= maxLen) current = next;
      else {
        if (current) chunks.push(current);
        if (sentence.length > maxLen) {
          for (let i = 0; i < sentence.length; i += maxLen) chunks.push(sentence.slice(i, i + maxLen));
          current = '';
        } else current = sentence.trim();
      }
    }
    if (current) chunks.push(current);
  }
  return chunks.length ? chunks : [String(text).trim()];
}

class UnicodeProcessor {
  constructor(indexer) { this.indexer = indexer; }

  preprocess(text, lang) {
    let value = String(text).normalize('NFKD');
    value = value.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '');
    value = value.replace(/[–‑—]/g, '-').replace(/[_|/#]/g, ' ');
    value = value.replace(/\s+/g, ' ').trim();
    if (!/[.!?؟;:،。]$/u.test(value)) value += '.';
    return `<${lang}>${value}</${lang}>`;
  }

  encode(texts, languages) {
    const encoded = texts.map((text, i) => Array.from(this.preprocess(text, languages[i]), (char) => {
      const code = char.codePointAt(0);
      return code < this.indexer.length ? this.indexer[code] : -1;
    }));
    const lengths = encoded.map((row) => row.length);
    const maxLen = Math.max(...lengths);
    const ids = encoded.map((row) => {
      const padded = new Array(maxLen).fill(0);
      row.forEach((value, index) => { padded[index] = value; });
      return padded;
    });
    const mask = lengthToMask(lengths, maxLen);
    return { ids, mask };
  }
}

class SupertonicEngine {
  constructor(cfg, processor, sessions) {
    this.cfg = cfg;
    this.processor = processor;
    [this.durationPredictor, this.textEncoder, this.vectorEstimator, this.vocoder] = sessions;
    this.sampleRate = cfg.ae.sample_rate || 44100;
  }

  async infer(text, lang, style, steps, speed, progress) {
    const { ids, mask } = this.processor.encode([text], [lang]);
    const batch = 1;
    const idsTensor = new ort.Tensor('int64', new BigInt64Array(ids.flat().map(BigInt)), [batch, ids[0].length]);
    const maskTensor = new ort.Tensor('float32', new Float32Array(mask[0]), [batch, 1, mask[0].length]);

    const durationOutput = await this.durationPredictor.run({
      text_ids: idsTensor,
      style_dp: style.dp,
      text_mask: maskTensor
    });
    const duration = Array.from(durationOutput.duration.data, (n) => n / speed);

    const encoded = await this.textEncoder.run({
      text_ids: idsTensor,
      style_ttl: style.ttl,
      text_mask: maskTensor
    });
    const textEmb = encoded.text_emb;

    const baseChunk = this.cfg.ae.base_chunk_size;
    const compress = this.cfg.ttl.chunk_compress_factor;
    const latentDim = this.cfg.ttl.latent_dim * compress;
    const chunkSize = baseChunk * compress;
    const wavLength = Math.floor(Math.max(...duration) * this.sampleRate);
    const latentLength = Math.floor((wavLength + chunkSize - 1) / chunkSize);
    const validLatent = Math.floor((Math.floor(duration[0] * this.sampleRate) + chunkSize - 1) / chunkSize);

    let latent = Array.from({ length: latentDim }, () => Array.from({ length: latentLength }, () => {
      const u1 = Math.max(0.0001, Math.random());
      const u2 = Math.random();
      return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    }));
    for (let d = 0; d < latent.length; d++) {
      for (let t = validLatent; t < latent[d].length; t++) latent[d][t] = 0;
    }
    const latentMaskArray = lengthToMask([validLatent], latentLength);
    const latentMask = new ort.Tensor('float32', latentMaskArray[0], [1, 1, latentLength]);
    const totalStepTensor = new ort.Tensor('float32', new Float32Array([steps]), [1]);

    for (let step = 0; step < steps; step++) {
      if (progress) progress(step + 1, steps);
      const latentTensor = new ort.Tensor('float32', new Float32Array(latent.flat()), [1, latentDim, latentLength]);
      const currentStep = new ort.Tensor('float32', new Float32Array([step]), [1]);
      const result = await this.vectorEstimator.run({
        noisy_latent: latentTensor,
        text_emb: textEmb,
        style_ttl: style.ttl,
        latent_mask: latentMask,
        text_mask: maskTensor,
        current_step: currentStep,
        total_step: totalStepTensor
      });
      const flat = result.denoised_latent.data;
      let offset = 0;
      latent = Array.from({ length: latentDim }, () => Array.from({ length: latentLength }, () => flat[offset++]));
    }

    const finalTensor = new ort.Tensor('float32', new Float32Array(latent.flat()), [1, latentDim, latentLength]);
    const audio = await this.vocoder.run({ latent: finalTensor });
    return { wav: Array.from(audio.wav_tts.data), duration };
  }

  async call(text, lang, style, steps = 6, speed = 1.0, silenceDuration = 0.18, progress) {
    const chunks = splitText(text, 280);
    const full = [];
    let totalDuration = 0;
    for (let i = 0; i < chunks.length; i++) {
      const result = await this.infer(chunks[i], lang, style, steps, speed, progress);
      const validLength = Math.floor(this.sampleRate * result.duration[0]);
      full.push(...result.wav.slice(0, validLength));
      totalDuration += result.duration[0];
      if (i < chunks.length - 1) {
        const silence = Math.floor(silenceDuration * this.sampleRate);
        for (let j = 0; j < silence; j++) full.push(0);
        totalDuration += silenceDuration;
      }
    }
    return { wav: full, duration: [totalDuration] };
  }
}

export async function loadVoiceStyle(url) {
  assertOrt();
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Gagal memuat voice style (${response.status}).`);
  const style = await response.json();
  return {
    ttl: new ort.Tensor('float32', new Float32Array(flatten(style.style_ttl.data)), style.style_ttl.dims),
    dp: new ort.Tensor('float32', new Float32Array(flatten(style.style_dp.data)), style.style_dp.dims)
  };
}

export async function loadSupertonic(baseUrl, onProgress) {
  assertOrt();
  const onnx = `${baseUrl}/onnx`;
  const cfgResponse = await fetch(`${onnx}/tts.json`);
  if (!cfgResponse.ok) throw new Error('File konfigurasi Supertonic tidak ditemukan.');
  const cfg = await cfgResponse.json();
  const indexResponse = await fetch(`${onnx}/unicode_indexer.json`);
  if (!indexResponse.ok) throw new Error('Unicode indexer Supertonic tidak ditemukan.');
  const indexer = await indexResponse.json();
  const processor = new UnicodeProcessor(indexer);

  const names = ['duration_predictor', 'text_encoder', 'vector_estimator', 'vocoder'];
  const sessions = [];
  for (let i = 0; i < names.length; i++) {
    onProgress?.(names[i], i + 1, names.length);
    sessions.push(await ort.InferenceSession.create(`${onnx}/${names[i]}.onnx`, {
      executionProviders: ['webgpu'],
      graphOptimizationLevel: 'all'
    }));
  }
  return new SupertonicEngine(cfg, processor, sessions);
}

export async function loadSupertonicWasm(baseUrl, onProgress) {
  assertOrt();
  const onnx = `${baseUrl}/onnx`;
  const cfg = await (await fetch(`${onnx}/tts.json`)).json();
  const indexer = await (await fetch(`${onnx}/unicode_indexer.json`)).json();
  const processor = new UnicodeProcessor(indexer);
  const names = ['duration_predictor', 'text_encoder', 'vector_estimator', 'vocoder'];
  const sessions = [];
  for (let i = 0; i < names.length; i++) {
    onProgress?.(names[i], i + 1, names.length);
    sessions.push(await ort.InferenceSession.create(`${onnx}/${names[i]}.onnx`, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all'
    }));
  }
  return new SupertonicEngine(cfg, processor, sessions);
}

export function wavBlob(samples, sampleRate = 44100) {
  const pcm = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) pcm[i] = Math.max(-1, Math.min(1, samples[i])) * 32767;
  const buffer = new ArrayBuffer(44 + pcm.byteLength);
  const view = new DataView(buffer);
  const write = (offset, value) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)); };
  write(0, 'RIFF'); view.setUint32(4, 36 + pcm.byteLength, true); write(8, 'WAVE');
  write(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, 1, true); view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true);
  view.setUint16(34, 16, true); write(36, 'data'); view.setUint32(40, pcm.byteLength, true);
  new Uint8Array(buffer, 44).set(new Uint8Array(pcm.buffer));
  return new Blob([buffer], { type: 'audio/wav' });
}
