// Голосовая диктовка ответов на русском языке (3 уровня, работает везде — даже на GitHub Pages в Яндекс Браузере!):
// 1) Локальный сервер faster-whisper (/api/transcribe), если сайт запущен через server.py на localhost/127.0.0.1.
// 2) Браузерный Whisper WASM (Transformers.js в Web Worker) — для Яндекс Браузера, Firefox и всех браузеров без Google API!
// 3) Встроенный Web Speech API (Chrome / Edge) — мгновенно без скачивания модели; при ошибке network сам переключается на (2).
(function () {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  const IS_YANDEX = /YaBrowser/i.test(navigator.userAgent || '');
  const IS_FIREFOX = /Firefox/i.test(navigator.userAgent || '');

  const SPOKEN_TERMS = [
    ['оу\\s*эс\\s*пи\\s*эф', 'OSPF'],
    ['о\\s*эс\\s*пэ\\s*эф', 'OSPF'],
    ['и\\s*ай\\s*джи\\s*ар\\s*пи', 'EIGRP'],
    ['ди\\s*эйч\\s*си\\s*пи', 'DHCP'],
    ['дэ\\s*аш\\s*цэ\\s*пэ', 'DHCP'],
    ['эс\\s*эм\\s*ти\\s*пи', 'SMTP'],
    ['эс\\s*эм\\s*тэ\\s*пэ', 'SMTP'],
    ['аш\\s*ти\\s*ти\\s*пи\\s*эс', 'HTTPS'],
    ['эйч\\s*ти\\s*ти\\s*пи\\s*эс', 'HTTPS'],
    ['аш\\s*ти\\s*ти\\s*пи', 'HTTP'],
    ['эйч\\s*ти\\s*ти\\s*пи', 'HTTP'],
    ['ти\\s*эф\\s*ти\\s*пи', 'TFTP'],
    ['эф\\s*ти\\s*пи', 'FTP'],
    ['эф\\s*тэ\\s*пэ', 'FTP'],
    ['ди\\s*эн\\s*эс', 'DNS'],
    ['дэ\\s*эн\\s*эс', 'DNS'],
    ['ти\\s*си\\s*пи', 'TCP'],
    ['тэ\\s*цэ\\s*пэ', 'TCP'],
    ['тэ\\s*сэ\\s*пэ', 'TCP'],
    ['ю\\s*ди\\s*пи', 'UDP'],
    ['ю\\s*дэ\\s*пэ', 'UDP'],
    ['эс\\s*эс\\s*эйч', 'SSH'],
    ['эс\\s*эс\\s*аш', 'SSH'],
    ['с\\s*с\\s*ш', 'SSH'],
    ['с\\s*с\\s*аш', 'SSH'],
    ['эс\\s*ти\\s*пи', 'STP'],
    ['эр\\s*эс\\s*ти\\s*пи', 'RSTP'],
    ['би\\s*пи\\s*ди\\s*ю', 'BPDU'],
    ['эль\\s*эй\\s*си\\s*пи', 'LACP'],
    ['пи\\s*эй\\s*джи\\s*пи', 'PAgP'],
    ['ви\\s*эл\\s*эс\\s*эм', 'VLSM'],
    ['си\\s*ай\\s*ди\\s*ар', 'CIDR'],
    ['эй\\s*си\\s*эл', 'ACL'],
    ['а\\s*цэ\\s*эл', 'ACL'],
    ['эй\\s*ар\\s*пи', 'ARP'],
    ['вэ?\\s*лан', 'VLAN'],
    ['поп\\s*три', 'POP3'],
    ['поп\\s*3', 'POP3'],
    ['ай\\s*мап', 'IMAP'],
    ['ай\\s*пи\\s*вэ?\\s*6', 'IPv6'],
    ['ай\\s*пи\\s*вэ?\\s*4', 'IPv4'],
    ['ай\\s*пи', 'IP'],
    ['мак\\s*адрес', 'MAC-адрес'],
    ['о\\s*эс\\s*ай', 'OSI'],
    ['оси', 'OSI'],
    ['л\\s*а\\s*н', 'LAN'],
    ['м\\s*а\\s*н', 'MAN'],
    ['в\\s*а\\s*н', 'WAN'],
    ['вай[\\s-]?фай', 'Wi-Fi'],
    ['тел\\s+нет', 'Telnet'],
    ['эзер\\s*чен[ен]л', 'EtherChannel'],
    ['д\\s*о\\s*р\\s*а', 'DORA']
  ].map(([pat, rep]) => [new RegExp(`(^|[^а-яёa-z0-9])(${pat})(?=$|[^а-яёa-z0-9])`, 'giu'), `$1${rep}`]);

  function prettifyTranscript(text) {
    let s = String(text || '').trim();
    if (!s) return '';
    for (const [re, rep] of SPOKEN_TERMS) {
      s = s.replace(re, rep);
    }
    return s;
  }

  function appendSpoken(existing, spoken) {
    const base = String(existing || '');
    const add = String(spoken || '').trim();
    if (!add) return base;
    if (!base.trim()) return add.charAt(0).toUpperCase() + add.slice(1);
    const sep = /\s$/.test(base) ? '' : ' ';
    return base + sep + add;
  }

  let serverAvailable = null;
  let activeKey = null;
  let activeEngine = null; // 'server' | 'wasm' | 'webspeech' | null
  let callbacks = null;

  // Web Speech API state
  let recognition = null;
  let wantsListening = false;

  // MediaRecorder state (shared by 'server' & 'wasm')
  let mediaStream = null;
  let mediaRecorder = null;
  let audioChunks = [];
  let recordTimer = null;
  let recordSecs = 0;

  // In-browser Whisper Web Worker state
  let worker = null;
  let workerReady = false;
  let workerReqSeq = 1;
  const workerPending = new Map();
  let wasmTargetKey = null;

  async function probeServer(force) {
    const isLocal = location.protocol.startsWith('http') &&
      (location.hostname === '127.0.0.1' || location.hostname === 'localhost');
    if (!isLocal) {
      serverAvailable = null;
      return null;
    }
    if (serverAvailable && serverAvailable.ready && !force) return serverAvailable;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 900);
    try {
      const res = await fetch('/api/health', { signal: ctrl.signal, cache: 'no-store' });
      clearTimeout(timer);
      if (!res.ok) { serverAvailable = null; return null; }
      const json = await res.json();
      if (json && json.ok && json.engine === 'faster-whisper') {
        serverAvailable = json;
        return json;
      }
      serverAvailable = null;
      return null;
    } catch (e) {
      clearTimeout(timer);
      serverAvailable = null;
      return null;
    }
  }

  function canUseWasmWorker() {
    return location.protocol.startsWith('http') &&
      typeof Worker !== 'undefined' &&
      typeof MediaRecorder !== 'undefined' &&
      !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }

  function getWorker() {
    if (worker) return worker;
    worker = new Worker('./js/whisper-worker.js', { type: 'module' });
    worker.onmessage = ev => {
      const msg = ev.data || {};
      if (msg.type === 'progress') {
        if (callbacks && callbacks.onInterim && wasmTargetKey) {
          callbacks.onInterim(
            wasmTargetKey,
            `Скачиваю модель Whisper для браузера (один раз): ${msg.pct}% (${msg.loadedMB} / ${msg.totalMB} МБ)…`,
            true
          );
        }
      } else if (msg.type === 'status') {
        if (callbacks && callbacks.onInterim && wasmTargetKey) {
          callbacks.onInterim(wasmTargetKey, msg.text, true);
        }
      } else if (msg.type === 'ready') {
        workerReady = true;
      } else if (msg.type === 'result') {
        const entry = workerPending.get(msg.id);
        if (entry) {
          workerPending.delete(msg.id);
          entry.resolve(msg.text || '');
        }
      } else if (msg.type === 'error') {
        if (msg.id && workerPending.has(msg.id)) {
          const entry = workerPending.get(msg.id);
          workerPending.delete(msg.id);
          entry.reject(new Error(msg.error || 'Ошибка Whisper WASM'));
        } else if (callbacks && callbacks.onError) {
          callbacks.onError(`Ошибка браузерного Whisper: ${msg.error}`);
        }
      }
    };
    worker.onerror = err => {
      for (const entry of workerPending.values()) {
        entry.reject(new Error('Не удалось запустить Web Worker распознавания речи.'));
      }
      workerPending.clear();
      worker = null;
      workerReady = false;
      if (callbacks && callbacks.onError) {
        callbacks.onError(`Не удалось загрузить модуль Whisper WASM: ${err.message || 'ошибка Worker'}`);
      }
    };
    return worker;
  }

  function transcribeInWorker(float32Audio) {
    return new Promise((resolve, reject) => {
      const w = getWorker();
      const id = workerReqSeq++;
      workerPending.set(id, { resolve, reject });
      // Передаём копию буфера без блокировки UI
      w.postMessage({ type: 'transcribe', id, audio: float32Audio }, [float32Audio.buffer]);
    });
  }

  async function decodeBlobTo16kMono(blob) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!AudioCtx || !OfflineCtx) {
      throw new Error('Браузер не поддерживает AudioContext для обработки записи.');
    }
    const arrayBuf = await blob.arrayBuffer();
    const ctx = new AudioCtx();
    let decoded;
    try {
      decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
    } finally {
      try { await ctx.close(); } catch (e) {}
    }

    const targetRate = 16000;
    const targetLen = Math.max(1, Math.ceil(decoded.duration * targetRate));
    const offline = new OfflineCtx(1, targetLen, targetRate);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start(0);
    const rendered = await offline.startRendering();
    // Возвращаем новый Float32Array для безопасного transfer в Worker
    return new Float32Array(rendered.getChannelData(0));
  }

  function pickMimeType() {
    if (typeof MediaRecorder === 'undefined') return '';
    const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
    for (const c of candidates) {
      if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(c)) return c;
    }
    return '';
  }

  function fmtSecs(s) {
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  function cleanupStream() {
    if (recordTimer) {
      clearInterval(recordTimer);
      recordTimer = null;
    }
    if (mediaStream) {
      mediaStream.getTracks().forEach(t => { try { t.stop(); } catch (e) {} });
      mediaStream = null;
    }
  }

  function stop() {
    if ((activeEngine === 'server' || activeEngine === 'wasm') && mediaRecorder && mediaRecorder.state === 'recording') {
      try { mediaRecorder.stop(); } catch (e) {}
      return;
    }
    wantsListening = false;
    const prevKey = activeKey;
    activeKey = null;
    activeEngine = null;
    if (recognition) {
      try {
        recognition.onend = null;
        recognition.onerror = null;
        recognition.onresult = null;
        recognition.stop();
      } catch (e) {}
      recognition = null;
    }
    cleanupStream();
    mediaRecorder = null;
    if (callbacks && callbacks.onInterim) callbacks.onInterim(prevKey, '', false);
    if (callbacks && callbacks.onStateChange) callbacks.onStateChange(null);
  }

  async function startRecorder(mode, key, cbs) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      if (cbs && cbs.onError) cbs.onError('Браузер не разрешает запись с микрофона (нужен https:// или http://127.0.0.1).');
      return false;
    }

    callbacks = cbs;
    activeKey = key;
    activeEngine = mode;
    audioChunks = [];
    recordSecs = 0;

    // Если режим WASM — заранее начинаем подгрузку модели в фоне, пока человек говорит!
    if (mode === 'wasm') {
      wasmTargetKey = key;
      if (!workerReady) {
        try {
          getWorker().postMessage({ type: 'preload' });
        } catch (e) {}
      }
    }

    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      activeKey = null;
      activeEngine = null;
      if (cbs && cbs.onError) {
        cbs.onError('Нет доступа к микрофону. Разрешите микрофон в настройках браузера (иконка замочка/камеры в адресной строке).');
      }
      return false;
    }

    const mime = pickMimeType();
    try {
      mediaRecorder = mime ? new MediaRecorder(mediaStream, { mimeType: mime }) : new MediaRecorder(mediaStream);
    } catch (e) {
      cleanupStream();
      activeKey = null;
      activeEngine = null;
      if (cbs && cbs.onError) cbs.onError('Не удалось запустить запись аудио.');
      return false;
    }

    const recKey = key;
    const modeLabel = mode === 'server' ? 'локальный Whisper' : 'браузерный Whisper';

    mediaRecorder.ondataavailable = ev => {
      if (ev.data && ev.data.size > 0) audioChunks.push(ev.data);
    };

    mediaRecorder.onstop = async () => {
      const recMime = (mediaRecorder && mediaRecorder.mimeType) || mime || 'audio/webm';
      const chunks = audioChunks.slice();
      audioChunks = [];
      cleanupStream();
      mediaRecorder = null;
      activeEngine = null;
      activeKey = null;

      if (callbacks && callbacks.onStateChange) callbacks.onStateChange(null);
      const blob = new Blob(chunks, { type: recMime });
      if (blob.size < 600) {
        wasmTargetKey = null;
        if (callbacks && callbacks.onInterim) callbacks.onInterim(recKey, '', false);
        return;
      }

      try {
        let recognized = '';
        if (mode === 'server') {
          if (callbacks && callbacks.onInterim) {
            callbacks.onInterim(recKey, 'Расшифровываю локально (server.py Whisper)…', true);
          }
          const res = await fetch('/api/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': recMime },
            body: blob
          });
          const json = await res.json();
          if (!res.ok || !json.ok) throw new Error(json.error || 'Ошибка локального сервера.');
          recognized = json.text || '';
        } else {
          wasmTargetKey = recKey;
          if (callbacks && callbacks.onInterim) {
            callbacks.onInterim(recKey, workerReady
              ? 'Расшифровываю речь прямо в браузере (Whisper)…'
              : 'Дозагружаю модель Whisper (~73 МБ один раз)…', true);
          }
          const f32 = await decodeBlobTo16kMono(blob);
          recognized = await transcribeInWorker(f32);
        }

        if (recognized && callbacks && callbacks.onFinal) {
          callbacks.onFinal(recKey, prettifyTranscript(recognized));
        }
      } catch (e) {
        if (callbacks && callbacks.onError) {
          callbacks.onError(e && e.message ? e.message : 'Ошибка распознавания речи.');
        }
      } finally {
        wasmTargetKey = null;
        if (callbacks && callbacks.onInterim) callbacks.onInterim(recKey, '', false);
      }
    };

    mediaRecorder.start(300);
    if (callbacks && callbacks.onStateChange) callbacks.onStateChange(key);
    if (callbacks && callbacks.onInterim) {
      callbacks.onInterim(
        key,
        `Идёт запись (${modeLabel}) · 0:00 — говорите и нажмите «Стоп» по окончании` +
          (mode === 'wasm' && !workerReady ? ' (первый раз подгружается модель ~73 МБ)' : ''),
        true
      );
    }

    recordTimer = setInterval(() => {
      recordSecs++;
      if (callbacks && callbacks.onInterim && activeKey === recKey) {
        callbacks.onInterim(recKey, `Идёт запись (${modeLabel}) · ${fmtSecs(recordSecs)} — нажмите «Стоп» для расшифровки`, true);
      }
      if (recordSecs >= 120) stop();
    }, 1000);

    return true;
  }

  function startWebSpeech(key, cbs) {
    if (!SpeechRecognition) {
      if (canUseWasmWorker()) return startRecorder('wasm', key, cbs);
      if (cbs && cbs.onError) {
        cbs.onError('Браузер не поддерживает диктовку. Используйте Chrome/Edge/Яндекс Браузер по https:// или нажмите Win + H.');
      }
      return false;
    }

    callbacks = cbs;
    activeKey = key;
    activeEngine = 'webspeech';
    wantsListening = true;

    const launch = () => {
      if (!wantsListening || activeKey !== key) return;
      const rec = new SpeechRecognition();
      rec.lang = 'ru-RU';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onresult = event => {
        let interim = '';
        let finalChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const txt = res[0] ? res[0].transcript : '';
          if (res.isFinal) finalChunk += txt + ' ';
          else interim += txt;
        }
        if (finalChunk.trim() && callbacks && callbacks.onFinal) {
          callbacks.onFinal(key, prettifyTranscript(finalChunk));
        }
        if (callbacks && callbacks.onInterim) {
          callbacks.onInterim(key, prettifyTranscript(interim), true);
        }
      };

      rec.onerror = event => {
        const err = event.error;
        if (err === 'no-speech' || err === 'aborted') return;
        if ((err === 'network' || err === 'service-not-allowed') && canUseWasmWorker()) {
          // Автопереключение на браузерный Whisper WASM без ошибки для пользователя!
          wantsListening = false;
          stop();
          if (cbs && cbs.onError) {
            cbs.onError('Google Speech API недоступен — переключаюсь на встроенный браузерный Whisper!');
          }
          startRecorder('wasm', key, cbs);
          return;
        }
        let msg = `Ошибка микрофона: ${err}`;
        if (err === 'not-allowed') msg = 'Доступ к микрофону запрещён. Разрешите микрофон в адресной строке браузера.';
        else if (err === 'audio-capture') msg = 'Микрофон не найден. Проверьте подключение устройства ввода.';
        else if (err === 'network') msg = 'Сервис распознавания речи недоступен. Попробуйте Win + H или локальный Запустить_сайт.bat.';
        wantsListening = false;
        if (callbacks && callbacks.onError) callbacks.onError(msg);
        stop();
      };

      rec.onend = () => {
        if (wantsListening && activeKey === key) {
          setTimeout(launch, 150);
        } else {
          if (callbacks && callbacks.onInterim) callbacks.onInterim(key, '', false);
          if (callbacks && callbacks.onStateChange) callbacks.onStateChange(null);
        }
      };

      recognition = rec;
      try {
        rec.start();
        if (callbacks && callbacks.onStateChange) callbacks.onStateChange(key);
      } catch (e) {
        if (canUseWasmWorker()) {
          wantsListening = false;
          stop();
          startRecorder('wasm', key, cbs);
          return;
        }
        if (callbacks && callbacks.onError) callbacks.onError('Не удалось запустить микрофон.');
        stop();
      }
    };

    launch();
    return true;
  }

  async function start(key, cbs) {
    if (activeKey === key) {
      stop();
      return false;
    }
    if (activeKey !== null) stop();

    // 1. Локальный Python-сервер (если запущен server.py)
    const srv = await probeServer(true);
    if (srv && srv.ready) return startRecorder('server', key, cbs);
    if (srv && srv.loading) {
      if (cbs && cbs.onError) cbs.onError('Локальная модель Whisper на server.py ещё загружается — подождите пару секунд.');
      return false;
    }

    // 2. Яндекс Браузер и Firefox сразу идут через браузерный Whisper WASM (минуя сломанный Google API!)
    if ((IS_YANDEX || IS_FIREFOX || !SpeechRecognition) && canUseWasmWorker()) {
      return startRecorder('wasm', key, cbs);
    }

    // 3. Chrome / Edge — быстрый Web Speech API с автопереключением на Whisper WASM при ошибке network
    return startWebSpeech(key, cbs);
  }

  // Прогрев определения локального сервера (только на localhost/127.0.0.1)
  if (location.protocol.startsWith('http') && (location.hostname === '127.0.0.1' || location.hostname === 'localhost')) {
    probeServer(false);
  }

  window.VoiceDictation = {
    isSupported: () => !!(SpeechRecognition || (navigator.mediaDevices && window.MediaRecorder)),
    getActiveKey: () => activeKey,
    getEngine: () => activeEngine,
    probeServer,
    start,
    stop,
    appendSpoken,
    prettifyTranscript,
    // Экспортируем тест-хук декодирования/транскрибации (для автопроверки)
    _transcribeBlobWasm: async (blob, key, cbs) => {
      callbacks = cbs || {};
      wasmTargetKey = key || 'test';
      const f32 = await decodeBlobTo16kMono(blob);
      const txt = await transcribeInWorker(f32);
      wasmTargetKey = null;
      return prettifyTranscript(txt);
    }
  };
})();
