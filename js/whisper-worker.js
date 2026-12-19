// Web Worker: локальное распознавание русской речи прямо в браузере (Transformers.js + ONNX Whisper WASM).
// Работает на GitHub Pages, в Яндекс Браузере, Firefox, Chrome и Edge — без Python-сервера и без Google API!
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3';

env.allowLocalModels = false;
env.useBrowserCache = true;
// GitHub Pages не отдаёт заголовки COOP/COEP для SharedArrayBuffer — явно ставим однопоточный WASM для надёжной работы везде
if (env.backends && env.backends.onnx && env.backends.onnx.wasm) {
  env.backends.onnx.wasm.numThreads = 1;
}

const MODEL_ID = 'onnx-community/whisper-base';
let transcriberPromise = null;

async function getTranscriber() {
  if (!transcriberPromise) {
    const fileProgress = new Map();
    let lastEmit = 0;

    transcriberPromise = pipeline('automatic-speech-recognition', MODEL_ID, {
      device: 'wasm',
      dtype: 'q8',
      progress_callback: info => {
        if (info.status === 'progress' && info.file) {
          fileProgress.set(info.file, { loaded: info.loaded || 0, total: info.total || 0 });
          const now = Date.now();
          if (now - lastEmit < 120 && info.progress < 100) return;
          lastEmit = now;

          let loaded = 0;
          let total = 0;
          for (const v of fileProgress.values()) {
            loaded += v.loaded;
            total += v.total;
          }
          const pct = total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : Math.round(info.progress || 0);
          self.postMessage({
            type: 'progress',
            pct,
            loadedMB: (loaded / 1048576).toFixed(1),
            totalMB: total > 0 ? (total / 1048576).toFixed(1) : '73',
            file: info.file
          });
        } else if (info.status === 'ready') {
          self.postMessage({ type: 'ready' });
        }
      }
    }).catch(err => {
      transcriberPromise = null;
      throw err;
    });
  }
  return transcriberPromise;
}

self.addEventListener('message', async event => {
  const msg = event.data || {};
  try {
    if (msg.type === 'preload') {
      self.postMessage({ type: 'status', text: 'Подготовка модели Whisper (73 МБ один раз, потом из кэша)…' });
      await getTranscriber();
      self.postMessage({ type: 'ready' });
      return;
    }

    if (msg.type === 'transcribe') {
      const audio = msg.audio; // Float32Array @ 16kHz mono
      if (!(audio instanceof Float32Array) || audio.length < 1600) {
        self.postMessage({ type: 'result', id: msg.id, text: '' });
        return;
      }

      self.postMessage({ type: 'status', text: 'Загрузка локальной модели Whisper (при первом запуске ~73 МБ)…' });
      const asr = await getTranscriber();

      self.postMessage({ type: 'status', text: 'Расшифровываю речь прямо в браузере (Whisper)…' });
      const out = await asr(audio, {
        language: 'russian',
        task: 'transcribe',
        chunk_length_s: 30,
        stride_length_s: 5,
        return_timestamps: false
      });

      const text = out && typeof out.text === 'string' ? out.text.trim() : '';
      self.postMessage({ type: 'result', id: msg.id, text });
    }
  } catch (err) {
    self.postMessage({
      type: 'error',
      id: msg.id,
      error: err && err.message ? err.message : String(err)
    });
  }
});
