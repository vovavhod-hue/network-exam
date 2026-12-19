// Голосовая диктовка ответов на русском языке:
// 1) Приоритет: локальный сервер faster-whisper (/api/transcribe) — работает в Яндекс Браузере, Chrome, Edge, Firefox, без Google API!
// 2) Автофоллбэк: встроенный Web Speech API (Chrome / Edge), если локальный сервер не запущен.
(function () {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition || null;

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

  let serverAvailable = null; // null | { ok, ready, loading, model, error }
  let activeKey = null;
  let activeEngine = null;    // 'whisper' | 'webspeech' | null
  let callbacks = null;

  // Web Speech state
  let recognition = null;
  let wantsListening = false;

  // Whisper / MediaRecorder state
  let mediaStream = null;
  let mediaRecorder = null;
  let audioChunks = [];
  let recordTimer = null;
  let recordSecs = 0;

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

  function pickMimeType() {
    if (typeof MediaRecorder === 'undefined') return '';
    const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
    for (const c of candidates) {
      if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(c)) return c;
    }
    return '';
  }

  function fmtSecs(s) {
    const m = Math.floor(s / 60);
    const r = String(s % 60).padStart(2, '0');
    return `${m}:${r}`;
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
    // Если идёт запись Whisper — завершаем и отправляем на расшифровку
    if (activeEngine === 'whisper' && mediaRecorder && mediaRecorder.state === 'recording') {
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
    if (callbacks && callbacks.onInterim) callbacks.onInterim(prevKey, '');
    if (callbacks && callbacks.onStateChange) callbacks.onStateChange(null);
  }

  async function startWhisper(key, cbs) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      if (cbs && cbs.onError) cbs.onError('Браузер не разрешает запись аудио (проверьте http://127.0.0.1 и настройки микрофона).');
      return false;
    }

    callbacks = cbs;
    activeKey = key;
    activeEngine = 'whisper';
    audioChunks = [];
    recordSecs = 0;

    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      activeKey = null;
      activeEngine = null;
      if (cbs && cbs.onError) {
        cbs.onError('Нет доступа к микрофону. Разрешите микрофон в настройках Яндекс Браузера / Chrome для 127.0.0.1.');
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
        if (callbacks && callbacks.onInterim) callbacks.onInterim(recKey, '');
        return;
      }

      if (callbacks && callbacks.onInterim) {
        callbacks.onInterim(recKey, 'Расшифровываю локально (Whisper)…', true);
      }

      try {
        const res = await fetch('/api/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': recMime },
          body: blob
        });
        const json = await res.json();
        if (!res.ok || !json.ok) {
          if (callbacks && callbacks.onError) callbacks.onError(json.error || 'Ошибка локального распознавания.');
        } else if (json.text && callbacks && callbacks.onFinal) {
          callbacks.onFinal(recKey, prettifyTranscript(json.text));
        }
      } catch (e) {
        if (callbacks && callbacks.onError) callbacks.onError('Потеряна связь с локальным сервером server.py.');
      } finally {
        if (callbacks && callbacks.onInterim) callbacks.onInterim(recKey, '', false);
      }
    };

    mediaRecorder.start(300);
    if (callbacks && callbacks.onStateChange) callbacks.onStateChange(key);
    if (callbacks && callbacks.onInterim) callbacks.onInterim(key, 'Идёт запись (локальный Whisper) · 0:00 — нажмите «Стоп» по окончании', true);

    recordTimer = setInterval(() => {
      recordSecs++;
      if (callbacks && callbacks.onInterim && activeKey === recKey) {
        callbacks.onInterim(recKey, `Идёт запись (локальный Whisper) · ${fmtSecs(recordSecs)} — нажмите «Стоп» для расшифровки`, true);
      }
      if (recordSecs >= 120) stop();
    }, 1000);

    return true;
  }

  function startWebSpeech(key, cbs) {
    if (!SpeechRecognition) {
      if (cbs && cbs.onError) {
        cbs.onError('Для диктовки в Яндекс Браузере запустите «Запустить_сайт.bat» (локальный Whisper без Google API) или нажмите Win + H в Windows.');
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
        let msg = `Ошибка микрофона: ${err}`;
        if (err === 'not-allowed' || err === 'service-not-allowed') {
          msg = 'Доступ к микрофону запрещён. В Яндекс Браузере лучше запускать через «Запустить_сайт.bat» (локальный Whisper).';
        } else if (err === 'audio-capture') {
          msg = 'Микрофон не найден. Проверьте подключение устройства ввода.';
        } else if (err === 'network') {
          msg = 'Яндекс Браузер не может подключиться к сервису Google Speech API (ошибка network). Запустите «Запустить_сайт.bat» — заработает локальный Whisper (или нажмите Win + H)!';
        }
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
        if (callbacks && callbacks.onError) callbacks.onError('Не удалось запустить микрофон. Попробуйте «Запустить_сайт.bat».');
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

    const srv = await probeServer(true);
    if (srv && srv.ready) {
      return startWhisper(key, cbs);
    }
    if (srv && srv.loading) {
      if (cbs && cbs.onError) cbs.onError('Локальная модель Whisper ещё загружается — подождите 5–10 секунд и нажмите «Надиктовать» ещё раз.');
      return false;
    }
    return startWebSpeech(key, cbs);
  }

  // Прогрев определения локального сервера при загрузке страницы (только на localhost/127.0.0.1)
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
    prettifyTranscript
  };
})();
