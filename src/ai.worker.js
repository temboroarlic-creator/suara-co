import { env, pipeline } from '@huggingface/transformers';

env.allowLocalModels = false;
env.useBrowserCache = true;
try {
  env.backends.onnx.wasm.numThreads = 1;
} catch {
  // Keep Transformers.js defaults when this runtime does not expose the setting.
}

let whisper = null;
let generator = null;
let abortController = null;

function sendProgress(stage, data) {
  self.postMessage({ type: 'progress', stage, ...data });
}

async function loadPipeline(task, model, options, stage) {
  return pipeline(task, model, {
    ...options,
    progress_callback: (info) => {
      if (info.status === 'progress' || info.status === 'progress_total') {
        sendProgress(stage, {
          file: info.file || info.name || model,
          progress: Math.round(info.progress || 0),
          loaded: info.loaded || 0,
          total: info.total || 0
        });
      }
    }
  });
}

self.onmessage = async (event) => {
  const message = event.data;
  try {
    if (message.type === 'init') {
      const preferred = message.device || (self.navigator?.gpu ? 'webgpu' : 'wasm');
      sendProgress('asr', { label: 'Whisper multilingual sedang dimuat…', progress: 0 });
      try {
        whisper = await loadPipeline(
          'automatic-speech-recognition',
          'onnx-community/whisper-tiny',
          { device: preferred, dtype: preferred === 'webgpu' ? 'fp16' : 'q8' },
          'asr'
        );
      } catch (error) {
        if (preferred !== 'webgpu') throw error;
        sendProgress('asr', { label: 'GPU tidak cocok; mencoba mode CPU…', progress: 0 });
        whisper = await loadPipeline('automatic-speech-recognition', 'onnx-community/whisper-tiny', { device: 'wasm', dtype: 'q8' }, 'asr');
      }

      sendProgress('llm', { label: 'Qwen lokal sedang dimuat…', progress: 0 });
      try {
        generator = await loadPipeline(
          'text-generation',
          'onnx-community/Qwen2.5-0.5B-Instruct',
          { device: preferred, dtype: 'q4' },
          'llm'
        );
      } catch (error) {
        if (preferred !== 'webgpu') throw error;
        sendProgress('llm', { label: 'GPU tidak cocok; mencoba mode CPU…', progress: 0 });
        generator = await loadPipeline('text-generation', 'onnx-community/Qwen2.5-0.5B-Instruct', { device: 'wasm', dtype: 'q4' }, 'llm');
      }
      self.postMessage({ type: 'ready', device: preferred });
      return;
    }

    if (message.type === 'abort') {
      abortController?.abort();
      abortController = null;
      return;
    }

    if (message.type === 'transcribe') {
      if (!whisper) throw new Error('Whisper belum siap.');
      const result = await whisper(message.audio, {
        sampling_rate: 16000,
        language: message.language,
        task: 'transcribe'
      });
      self.postMessage({ type: 'transcript', id: message.id, text: result?.text?.trim() || '' });
      return;
    }

    if (message.type === 'generate') {
      if (!generator) throw new Error('LLM belum siap.');
      abortController = new AbortController();
      const chat = [
        { role: 'system', content: message.systemPrompt },
        { role: 'user', content: message.userPrompt }
      ];
      const output = await generator(chat, {
        max_new_tokens: message.maxTokens || 105,
        temperature: 0.78,
        top_p: 0.9,
        repetition_penalty: 1.12,
        do_sample: true,
        return_full_text: false,
        signal: abortController.signal
      });
      const first = Array.isArray(output) ? output[0] : output;
      const generated = first?.generated_text;
      let text = '';
      if (typeof generated === 'string') text = generated;
      else if (Array.isArray(generated)) text = generated.at(-1)?.content || '';
      text = String(text)
        .replace(/<\|[^|]+\|>/g, '')
        .replace(/^assistant\s*/i, '')
        .trim();
      self.postMessage({ type: 'generated', id: message.id, text });
      abortController = null;
    }
  } catch (error) {
    const aborted = error?.name === 'AbortError' || String(error).toLowerCase().includes('aborted');
    self.postMessage({ type: 'error', id: message.id, stage: message.type, aborted, message: String(error?.message || error) });
  }
};
