// Облачное хранилище на базе Supabase (Auth + Postgres + RLS + Edge Function).
// Все профили, статистика и админ-панель синхронизируются между любыми компьютерами и телефонами.
// В клиенте используется ТОЛЬКО публичный publishable-ключ; секретных ключей, паролей и хэшей в коде нет!
(function () {
  // Основной адрес — прокси в Yandex Cloud (РФ, работает быстро без VPN); запасной — прямой Supabase
  const PROXY_SUPABASE_URL = 'https://d5dgraikc9m9teuvqkjj.sive1a5y.apigw.yandexcloud.net';
  const DIRECT_SUPABASE_URL = 'https://tzsombyfgkioybzsdhsc.supabase.co';
  const SUPABASE_URL = PROXY_SUPABASE_URL;
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_kNXsQXV_N7eE7Cr7gwOyLQ_QHVCi2uy';
  const EDGE_FN_PATH = '/functions/v1/exam-admin';

  const THEME_KEY = 'net_exam_theme_v1';
  const LEGACY_USERS_KEY = 'net_exam_users_v1';
  const LEGACY_PREP_KEY = 'net_exam_prep_v1';

  const DEFAULT_DATA = {
    selfRatings: {},     // { [topicId]: 'weak' | 'mid' | 'good' }
    notes: {},           // { [topicId]: string }
    openStats: {},       // { [topicId]: { lastPct, bestPct, attempts } }
    quizStats: {},       // { [topicId]: { correct: n, total: n } }
    questionHistory: {}, // { [quizId]: { lastCorrect: bool, attempts: n, wrongCount: n } }
    mistakes: [],        // array of quizId strings
    practicalSolved: {}, // { [problemId]: { solved: bool, attempts: n, lastAt: ts } }
    cliCompleted: {},    // { [labId]: { completed: bool, mode: string } }
    flashcards: {},      // { [cardId]: 'weak' | 'mid' | 'good' }
    examHistory: [],     // [{ date, score, max, pct, label }]
    randomPracticalCount: 0,
    blitzSubnetCount: 0,
    configBugsSolved: {} // { [bugId]: { solved: bool, attempts: n, at: ts } }
  };

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function sanitizeData(raw) {
    return Object.assign(clone(DEFAULT_DATA), raw && typeof raw === 'object' ? raw : {});
  }

  function isEmptyData(d) {
    if (!d || typeof d !== 'object') return true;
    return Object.keys(d.selfRatings || {}).length === 0
      && Object.keys(d.notes || {}).length === 0
      && Object.keys(d.openStats || {}).length === 0
      && Object.keys(d.quizStats || {}).length === 0
      && Object.keys(d.practicalSolved || {}).length === 0
      && Object.keys(d.cliCompleted || {}).length === 0
      && Object.keys(d.flashcards || {}).length === 0
      && (d.examHistory || []).length === 0
      && !(d.randomPracticalCount > 0)
      && !(d.blitzSubnetCount > 0)
      && Object.keys(d.configBugsSolved || {}).length === 0;
  }

  // ===== Nickname censorship (RU + EN + homoglyphs + leetspeak, mirrors Postgres constraint) =====
  const VISUAL_LAT_TO_CYR = {
    a: 'а', b: 'в', c: 'с', e: 'е', h: 'н', k: 'к', m: 'м', o: 'о', p: 'р', t: 'т', x: 'х', y: 'у',
    '0': 'о', '1': 'и', '3': 'з', '4': 'ч', '6': 'б', '@': 'а', '$': 'с', 'ё': 'е'
  };
  const DIGIT_TO_LAT = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '6': 'b', '@': 'a', '$': 's' };
  const BAD_CYR_SUBSTR = /(хуй|хуя|хуе|хуи|хую|поху|наху|ахуе|охуе|пизд|пздц|сучк|сучар|сучонок|сучий|пидор|пидар|пидри|педик|педераст|мудак|мудил|мудень|мудозв|гандон|гондон|залуп|шлюх|шлюш|дрочил|дрочун|дрочк|дрочить|уеб|выеб|заеб|наеб|поеб|проеб|отъеб|съеб|разъеб|объеб|доеб|приеб|въеб|долбоеб|долбаеб|мозгоеб|ебтвою|ублюд|мраз|пиздабол|нигер|гитлер|нацист|фашист|сперм|минет|жоп|говн|дебил|кретин|рукожоп)/;
  const BAD_CYR_WORD = /(^|[^а-я])(бля|блять|блядь|блядск|блядств|блядин|бляди|бляц|сука|суки|суку|суке|сукой|ебан|ебат|ебал|ебаш|ебать|ебнут|ебну|ебуч|ебун|еблан|ебло|еблив|ебыр|еб|еби|ебись|ебите|ебем|ебет|хул|хер|хрен|манда|манду|манды|манде|мандой|лох|даун|тварь|твари|гнида|гниды|шваль|чурка|чурки|хач|хачи|хохол|хохлы|кацап|жид|жиды|негр|негры|пидр|долбо|анальн|анал)(?=$|[^а-я])/;
  const BAD_CYR_PREFIX = /(^|[^а-я])(блят|бляд|бляц|ебан|ебат|ебал|ебаш|ебнут|ебну|ебуч|ебун|еблан|ебло|еблив|ебыр)/;
  const BAD_LAT_SUBSTR = /(fuck|shit|bitch|cunt|niger|niga|fagot|whore|slut|ashole|dickhead|cocksuck|motherfuck|bastard|retard|hitler|nazi|blowjob|porn|kike|chink|pizd|blyat|blyad|xuy|huy|ebat|eblan|pidor|pidar|mudak|gandon|zalupa|shlyuh|govno)/;
  const BAD_LAT_WORD = /(^|[^a-z])(dick|cock|pusy|fag|fags|penis|tit|tits|cum|sex|suka|cyka|blya|hui|huy|xui|xuy|pizda|loh|daun)(?=$|[^a-z])/;
  const BAD_LAT_EXACT = /(^|[^a-z])(ass|asses)(?=$|[^a-z])/;

  function stripInvisible(s) {
    return String(s || '').replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '');
  }

  function collapseRepeats(s) {
    return s.replace(/(.)\1+/g, '$1');
  }

  function normCyrCensor(s) {
    let out = '';
    for (const ch of stripInvisible(s).toLowerCase()) out += VISUAL_LAT_TO_CYR[ch] || ch;
    return out;
  }

  function normLatCensor(s) {
    let out = '';
    for (const ch of stripInvisible(s).toLowerCase()) out += DIGIT_TO_LAT[ch] || ch;
    return out;
  }

  function isBadNicknameWord(tok) {
    const cyr = normCyrCensor(tok);
    const cyrNoRep = collapseRepeats(cyr.replace(/[^а-я]+/g, ''));
    const lat = normLatCensor(tok);
    const latNoRep = collapseRepeats(lat.replace(/[^a-z]+/g, ''));
    if (cyrNoRep && (BAD_CYR_SUBSTR.test(cyrNoRep) || BAD_CYR_WORD.test(cyrNoRep) || BAD_CYR_PREFIX.test(cyrNoRep))) return true;
    if (latNoRep && (BAD_LAT_SUBSTR.test(latNoRep) || BAD_LAT_WORD.test(latNoRep))) return true;
    if (BAD_LAT_EXACT.test(lat)) return true;
    return false;
  }

  function isBadNickname(name) {
    const raw = stripInvisible(name);
    const cyr = normCyrCensor(raw);
    const cyrTokens = cyr.split(/[^а-я]+/).filter(Boolean).map(collapseRepeats).join(' ');
    const cyrFlat = collapseRepeats(cyr.replace(/[^а-я]+/g, ''));
    const lat = normLatCensor(raw);
    const latTokens = lat.split(/[^a-z]+/).filter(Boolean).map(collapseRepeats).join(' ');
    const latFlat = collapseRepeats(lat.replace(/[^a-z]+/g, ''));

    const spaced = raw.toLowerCase().replace(/[^a-zа-яё0-9@$]+/gi, ' ').trim();
    const isSingleCharRun = /^(?:[a-zа-яё0-9@$]\s+){2,}[a-zа-яё0-9@$]$/i.test(spaced);
    const hasDotted = /([a-zа-яё0-9@$][._\-*+]){2,}[a-zа-яё0-9@$]/i.test(raw);

    if (BAD_CYR_SUBSTR.test(cyrTokens) || BAD_CYR_SUBSTR.test(cyrFlat)) return true;
    if (BAD_CYR_WORD.test(cyrTokens) || BAD_CYR_PREFIX.test(cyrTokens)) return true;
    if (isSingleCharRun && (BAD_CYR_WORD.test(cyrFlat) || BAD_CYR_PREFIX.test(cyrFlat))) return true;
    if (hasDotted && (BAD_CYR_WORD.test(cyrFlat) || BAD_CYR_PREFIX.test(cyrFlat) || BAD_LAT_WORD.test(latFlat))) return true;
    if (BAD_LAT_SUBSTR.test(latTokens) || BAD_LAT_SUBSTR.test(latFlat)) return true;
    if (BAD_LAT_WORD.test(latTokens)) return true;
    if (BAD_LAT_EXACT.test(lat)) return true;
    if (isSingleCharRun && BAD_LAT_WORD.test(latFlat)) return true;
    return false;
  }

  function censorNickname(name) {
    const s = stripInvisible(name).trim().replace(/\s+/g, ' ');
    if (!s) return '';
    if (!isBadNickname(s)) return s;
    const masked = s.split(/\s+/).map(p => isBadNicknameWord(p) ? '***' : p).join(' ');
    return isBadNickname(masked) ? '***' : masked;
  }

  const AVATAR_PRESETS = [
    { id: 'preset:net', emoji: '🌐', label: 'Сеть', bg: 'linear-gradient(135deg, #2563eb, #0ea5e9)' },
    { id: 'preset:sat', emoji: '🛰️', label: 'Спутник', bg: 'linear-gradient(135deg, #4f46e5, #06b6d4)' },
    { id: 'preset:shield', emoji: '🛡️', label: 'Защита', bg: 'linear-gradient(135deg, #059669, #10b981)' },
    { id: 'preset:bolt', emoji: '⚡', label: 'Молния', bg: 'linear-gradient(135deg, #d97706, #facc15)' },
    { id: 'preset:brain', emoji: '🧠', label: 'Мозг', bg: 'linear-gradient(135deg, #db2777, #a855f7)' },
    { id: 'preset:rocket', emoji: '🚀', label: 'Ракета', bg: 'linear-gradient(135deg, #ea580c, #ef4444)' },
    { id: 'preset:fox', emoji: '🦊', label: 'Лиса', bg: 'linear-gradient(135deg, #f97316, #fb923c)' },
    { id: 'preset:cat', emoji: '🐱', label: 'Кот', bg: 'linear-gradient(135deg, #64748b, #94a3b8)' }
  ];

  function sanitizeAvatarUrl(raw) {
    if (!raw) return null;
    const s = String(raw).trim();
    if (/^preset:(net|sat|shield|bolt|brain|rocket|fox|cat)$/.test(s)) return s;
    if (s.length <= 45000 && /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(s)) return s;
    return null;
  }

  function normUserKey(name) {
    return String(name || '').trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
  }

  function usernameToEmail(usernameKey) {
    const bytes = new TextEncoder().encode(usernameKey);
    let hex = '';
    for (const b of bytes) hex += b.toString(16).padStart(2, '0');
    return `u_${hex}@example.com`;
  }

  function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
  }

  function abortableFetch(input, init = {}, timeoutMs = 5000) {
    const ctrl = new AbortController();
    let timedOut = false;
    const onExtAbort = () => ctrl.abort();
    if (init && init.signal) {
      if (init.signal.aborted) ctrl.abort();
      else init.signal.addEventListener('abort', onExtAbort, { once: true });
    }
    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, timeoutMs);

    const reqInit = Object.assign({ cache: 'no-store' }, init, { signal: ctrl.signal });
    return fetch(input, reqInit).catch(err => {
      if (timedOut) {
        const te = new Error(`Таймаут ответа от Supabase (${Math.round(timeoutMs / 1000)} сек).`);
        te.name = 'TimeoutError';
        te.isTimeout = true;
        throw te;
      }
      throw err;
    }).finally(() => {
      clearTimeout(timer);
      if (init && init.signal) init.signal.removeEventListener('abort', onExtAbort);
    });
  }

  // Полный fetch с таймаутом на ВЕСЬ ответ (включая чтение тела!), а не только на заголовки
  async function fetchBodyOnce(url, init = {}, timeoutMs = 4000, timeoutMsg = 'Таймаут ответа от Supabase.') {
    const ctrl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, timeoutMs);
    try {
      const reqInit = Object.assign({ cache: 'no-store' }, init, { signal: ctrl.signal });
      const res = await fetch(url, reqInit);
      const text = await res.text();
      return { ok: res.ok, status: res.status, text };
    } catch (err) {
      if (timedOut) {
        const te = new Error(timeoutMsg);
        te.name = 'TimeoutError';
        te.isTimeout = true;
        throw te;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  function isAbortOrNetworkErr(err) {
    if (!err) return false;
    const msg = String(err.message || '');
    return err.isTimeout
      || err.name === 'AbortError'
      || err.name === 'TimeoutError'
      || err.name === 'TypeError'
      || err.status === 0
      || /fetch|network|timeout|таймаут|abort|failed to fetch|http2|reset/i.test(msg);
  }

  async function fetchBodyWithRetry(url, init = {}, opts = {}) {
    const timeouts = Array.isArray(opts.timeouts) ? opts.timeouts : [3500, 5000, 7000];
    const attempts = opts.attempts || timeouts.length;
    const msg = opts.timeoutMsg || 'Таймаут ответа от Supabase.';
    // Фиксированный credentials: 'omit' сохраняет браузерный кэш CORS preflight (Access-Control-Max-Age: 3600)
    const reqInit = init.credentials ? init : Object.assign({}, init, { credentials: 'omit' });
    let lastErr = null;
    for (let i = 0; i < attempts; i++) {
      const tMs = timeouts[i] || timeouts[timeouts.length - 1];
      try {
        const res = await fetchBodyOnce(url, reqInit, tMs, msg);
        // Не повторяем при клиентских ошибках (400/401/403/404), повторяем при временных 502/503/504
        if (res.status >= 502 && res.status <= 504 && i + 1 < attempts) {
          if (opts.onRetry) { try { opts.onRetry(i + 2, attempts); } catch (e) {} }
          await sleep(250);
          continue;
        }
        return res;
      } catch (e) {
        lastErr = e;
        if (i + 1 < attempts && isAbortOrNetworkErr(e)) {
          if (opts.onRetry) { try { opts.onRetry(i + 2, attempts); } catch (e2) {} }
          await sleep(250);
          continue;
        }
        throw e;
      }
    }
    throw lastErr || new Error(msg);
  }

  async function fetchPathWithFailover(pathAndQuery, init = {}, opts = {}) {
    const primaryTimeouts = Array.isArray(opts.timeouts) ? opts.timeouts : [4000, 6000];
    const fallbackTimeouts = Array.isArray(opts.fallbackTimeouts) ? opts.fallbackTimeouts : [4000, 6000];
    const msg = opts.timeoutMsg || 'Таймаут ответа от Supabase.';
    try {
      const res = await fetchBodyWithRetry(
        `${PROXY_SUPABASE_URL}${pathAndQuery}`,
        init,
        { timeouts: primaryTimeouts, onRetry: opts.onRetry, timeoutMsg: msg }
      );
      if (res.status >= 502 && res.status <= 504 && !opts.noFailover) {
        if (opts.onRetry) { try { opts.onRetry(primaryTimeouts.length + 1, primaryTimeouts.length + fallbackTimeouts.length); } catch (e) {} }
        return await fetchBodyWithRetry(
          `${DIRECT_SUPABASE_URL}${pathAndQuery}`,
          init,
          { timeouts: fallbackTimeouts, timeoutMsg: msg }
        );
      }
      return res;
    } catch (primaryErr) {
      if (opts.noFailover || !isAbortOrNetworkErr(primaryErr)) throw primaryErr;
      if (opts.onRetry) { try { opts.onRetry(primaryTimeouts.length + 1, primaryTimeouts.length + fallbackTimeouts.length); } catch (e) {} }
      return await fetchBodyWithRetry(
        `${DIRECT_SUPABASE_URL}${pathAndQuery}`,
        init,
        { timeouts: fallbackTimeouts, timeoutMsg: msg }
      );
    }
  }

  function supabaseFetchWithFailover(input, init) {
    const urlStr = typeof input === 'string' ? input : (input && input.url ? input.url : String(input));
    return abortableFetch(input, init, 5500).then(res => {
      if (res.status >= 502 && res.status <= 504 && urlStr.startsWith(PROXY_SUPABASE_URL)) {
        const directUrl = DIRECT_SUPABASE_URL + urlStr.slice(PROXY_SUPABASE_URL.length);
        return abortableFetch(directUrl, init, 5500);
      }
      return res;
    }).catch(err => {
      if (urlStr.startsWith(PROXY_SUPABASE_URL) && isAbortOrNetworkErr(err)) {
        const directUrl = DIRECT_SUPABASE_URL + urlStr.slice(PROXY_SUPABASE_URL.length);
        return abortableFetch(directUrl, init, 5500);
      }
      throw err;
    });
  }

  function tryParseJson(text) {
    if (!text) return null;
    try { return JSON.parse(text); } catch (e) { return null; }
  }

  function restHeaders(accessToken, extra = {}, method = 'GET') {
    const h = { 'apikey': SUPABASE_PUBLISHABLE_KEY };
    const m = String(method || 'GET').toUpperCase();
    if (m !== 'GET' && m !== 'HEAD') h['Content-Type'] = 'application/json';
    if (accessToken) h['Authorization'] = `Bearer ${accessToken}`;
    return Object.assign(h, extra);
  }

  function extractProgressRow(embedded) {
    if (!embedded) return null;
    if (Array.isArray(embedded)) return embedded[0] || null;
    if (typeof embedded === 'object') return embedded;
    return null;
  }

  const SUPABASE_AUTH_STORAGE_KEY = 'sb-tzsombyfgkioybzsdhsc-auth-token';

  const sb = (window.supabase && window.supabase.createClient)
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        global: {
          fetch: supabaseFetchWithFailover
        },
        auth: {
          // Фиксированный ключ сессии: пользователи остаются в аккаунте после переезда на прокси!
          storageKey: SUPABASE_AUTH_STORAGE_KEY,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
          // Защита от зависания navigator.locks при нескольких открытых вкладках (в т.ч. в Яндекс Браузере)
          lock: async (_name, _acquireTimeout, fn) => await fn()
        }
      })
    : null;

  let currentUser = null; // { id, key, displayName, role, createdAt, lastLoginAt, data }
  let currentAccessToken = '';
  let progressHydrated = false;
  let hydrateRetryTimer = null;
  let adminUsersCache = [];
  let adminRefreshPromise = null;
  let adminLoading = false;
  let adminError = '';
  let leaderboardCache = [];
  let leaderboardPromise = null;
  let leaderboardLoading = false;
  let leaderboardError = '';
  let feedbackMineCache = [];
  let feedbackMineLoading = false;
  let feedbackMineError = '';
  let feedbackAdminCache = [];
  let feedbackAdminLoading = false;
  let feedbackAdminError = '';
  let reviewsCache = [];
  let reviewsPromise = null;
  let reviewsLoading = false;
  let reviewsError = '';
  let chatCache = [];
  let chatPromise = null;
  let chatLoading = false;
  let chatError = '';
  let chatOnlineCount = 0;
  let chatLatestAt = null;
  let chatPinned = null;
  let dailyCache = [];
  let dailyPromise = null;
  let dailyLoading = false;
  let dailyError = '';
  const EMPTY_DUEL_STATS = { rating: 1000, peakRating: 1000, wins: 0, losses: 0, draws: 0, streak: 0, bestStreak: 0 };
  let duelsOverview = { myStats: Object.assign({}, EMPTY_DUEL_STATS), openCount: 0, openDuels: [], myDuels: [], leaderboard: [] };
  let duelsPromise = null;
  let duelsLoading = false;
  let duelsError = '';
  let dmThreadsCache = [];
  let dmUnreadCount = 0;
  let dmMessagesCache = {};
  let directoryUsersCache = [];
  let dmLoading = false;
  let dmError = '';
  let adminDmThreadsCache = [];
  let adminDmMessagesCache = {};
  let adminDmLoading = false;
  let adminDmError = '';
  let authEpoch = 0;
  let syncTimer = null;
  let syncInFlight = false;
  let syncPending = false;
  let lastSyncError = null;
  let syncListeners = [];
  let hydrateListeners = [];
  let adminListeners = [];
  let leaderboardListeners = [];
  let feedbackListeners = [];
  let reviewsListeners = [];
  let chatListeners = [];
  let chatMetaListeners = [];
  let dailyListeners = [];
  let duelsListeners = [];
  let dmListeners = [];
  let adminDmListeners = [];

  function notifyDm() {
    dmListeners.forEach(fn => { try { fn(); } catch (e) {} });
  }

  function notifyAdminDm() {
    adminDmListeners.forEach(fn => { try { fn(); } catch (e) {} });
  }

  function notifyDuels() {
    duelsListeners.forEach(fn => { try { fn(); } catch (e) {} });
  }

  function notifyChatMeta() {
    chatMetaListeners.forEach(fn => { try { fn(); } catch (e) {} });
  }

  function notifyDaily() {
    dailyListeners.forEach(fn => { try { fn(); } catch (e) {} });
  }

  function notifyAdmin() {
    adminListeners.forEach(fn => { try { fn(adminUsersCache.slice(), adminLoading, adminError); } catch (e) {} });
  }

  function notifyLeaderboard() {
    leaderboardListeners.forEach(fn => { try { fn(leaderboardCache.slice(), leaderboardLoading, leaderboardError); } catch (e) {} });
  }

  function notifyFeedback() {
    feedbackListeners.forEach(fn => { try { fn(); } catch (e) {} });
  }

  function notifyReviews() {
    reviewsListeners.forEach(fn => { try { fn(); } catch (e) {} });
  }

  function notifyChat() {
    chatListeners.forEach(fn => { try { fn(); } catch (e) {} });
  }

  if (sb && sb.auth && sb.auth.onAuthStateChange) {
    sb.auth.onAuthStateChange((event, session) => {
      // Только синхронное обновление токена — никаких DB-запросов внутри колбэка!
      if (session && session.access_token) {
        currentAccessToken = session.access_token;
      } else if (event === 'SIGNED_OUT') {
        currentAccessToken = '';
      }
    });
  }

  function notifySync(status, err) {
    lastSyncError = err || null;
    syncListeners.forEach(fn => { try { fn(status, err); } catch (e) {} });
  }

  function notifyHydrate(user) {
    hydrateListeners.forEach(fn => { try { fn(user); } catch (e) {} });
  }

  function clearHydrateRetry() {
    if (hydrateRetryTimer) {
      clearTimeout(hydrateRetryTimer);
      hydrateRetryTimer = null;
    }
  }

  function getTheme() {
    try { return localStorage.getItem(THEME_KEY) || 'light'; } catch (e) { return 'light'; }
  }

  function setTheme(theme) {
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) {}
  }

  function readLegacyProgressFor(userKey) {
    try {
      const rawUsers = localStorage.getItem(LEGACY_USERS_KEY);
      if (rawUsers) {
        const parsed = JSON.parse(rawUsers);
        if (parsed && parsed[userKey] && parsed[userKey].data && !isEmptyData(parsed[userKey].data)) {
          return sanitizeData(parsed[userKey].data);
        }
      }
      if (userKey === 'вова') {
        const rawPrep = localStorage.getItem(LEGACY_PREP_KEY);
        if (rawPrep) {
          const p = JSON.parse(rawPrep);
          if (p && typeof p === 'object' && !isEmptyData(p)) {
            return sanitizeData(p);
          }
        }
      }
    } catch (e) {}
    return null;
  }

  function clearLegacyMigrated(userKey) {
    try {
      const rawUsers = localStorage.getItem(LEGACY_USERS_KEY);
      if (rawUsers) {
        const parsed = JSON.parse(rawUsers);
        if (parsed && parsed[userKey]) {
          delete parsed[userKey];
          if (Object.keys(parsed).length === 0) localStorage.removeItem(LEGACY_USERS_KEY);
          else localStorage.setItem(LEGACY_USERS_KEY, JSON.stringify(parsed));
        }
      }
      if (userKey === 'вова') localStorage.removeItem(LEGACY_PREP_KEY);
    } catch (e) {}
  }

  async function resolveFreshToken(overrideToken) {
    if (overrideToken) return overrideToken;
    if (currentAccessToken) return currentAccessToken;
    if (!sb) return '';
    try {
      const { data: sessData } = await withTimeout(sb.auth.getSession(), 5000, 'Таймаут получения сессии.');
      const t = sessData && sessData.session ? sessData.session.access_token : '';
      if (t) currentAccessToken = t;
      return t;
    } catch (e) {
      return '';
    }
  }

  async function refreshTokenOnce() {
    if (!sb) return '';
    try {
      const { data, error } = await withTimeout(sb.auth.refreshSession(), 6000, 'Таймаут обновления сессии.');
      if (!error && data && data.session && data.session.access_token) {
        currentAccessToken = data.session.access_token;
        return currentAccessToken;
      }
    } catch (e) {}
    return '';
  }

  async function restFetch(pathAndQuery, init = {}, opts = {}) {
    let token = await resolveFreshToken(opts.token);
    if (!token && !opts.allowAnon) {
      throw new Error('Сессия истекла — войдите заново.');
    }
    const relPath = `/rest/v1/${pathAndQuery}`;
    const makeInit = tk => Object.assign({}, init, {
      headers: restHeaders(tk, init.headers || {}, init.method || 'GET')
    });
    let res = await fetchPathWithFailover(relPath, makeInit(token), opts);
    if (res.status === 401 && !opts.noRefresh) {
      const fresh = await refreshTokenOnce();
      if (fresh) res = await fetchPathWithFailover(relPath, makeInit(fresh), { timeouts: [4500], fallbackTimeouts: [4500], timeoutMsg: opts.timeoutMsg });
    }
    return res;
  }

  async function callEdgeFunction(payload, requireAuth, opts = {}) {
    const headers = {
      'Content-Type': 'application/json',
      'apikey': SUPABASE_PUBLISHABLE_KEY
    };
    if (requireAuth) {
      const token = await resolveFreshToken();
      if (!token) return { ok: false, error: 'Сессия истекла — войдите заново.' };
      headers['Authorization'] = `Bearer ${token}`;
    }
    let res;
    try {
      res = await fetchPathWithFailover(EDGE_FN_PATH, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      }, {
        timeouts: opts.timeouts || [5000, 7500],
        fallbackTimeouts: [6000, 8000],
        onRetry: opts.onRetry,
        timeoutMsg: 'Сервер отвечает слишком долго (таймаут).'
      });
    } catch (e) {
      return { ok: false, isNetworkError: true, error: e && e.message ? e.message : 'Нет связи с сервером.' };
    }
    const json = tryParseJson(res.text) || {};
    if (!res.ok || !json.ok) {
      return { ok: false, status: res.status, error: json.error || `Ошибка сервера (${res.status})` };
    }
    return json;
  }

  function parseRestError(res, fallback) {
    const body = tryParseJson(res.text);
    if (body && (body.message || body.error)) return body.message || body.error;
    return `${fallback} (${res.status})`;
  }

  async function upsertProgressRaw(userId, data, token) {
    const res = await restFetch('user_progress?on_conflict=user_id', {
      method: 'POST',
      headers: { 'Prefer': 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ user_id: userId, data })
    }, { token, timeouts: [3500, 5000, 7000], timeoutMsg: 'Таймаут сохранения прогресса.' });
    if (!res.ok) {
      throw new Error(parseRestError(res, 'Ошибка сохранения прогресса'));
    }
  }

  async function fetchSingleProfileEmbedded(userId, accessToken, timeouts) {
    const q = `profiles?select=id,username_key,display_name,avatar_url,role,created_at,last_login_at,user_progress(data,updated_at)&id=eq.${encodeURIComponent(userId)}`;
    const res = await restFetch(q, { method: 'GET' }, {
      token: accessToken,
      timeouts: timeouts || [3500, 5000, 7000],
      timeoutMsg: 'Таймаут загрузки профиля из Supabase.'
    });
    if (!res.ok) {
      const err = new Error(parseRestError(res, 'Ошибка загрузки профиля'));
      err.status = res.status;
      throw err;
    }
    const rows = tryParseJson(res.text);
    const profile = Array.isArray(rows) ? rows[0] : rows;
    if (!profile) {
      const err = new Error('Профиль не найден в базе данных.');
      err.status = 404;
      throw err;
    }
    return profile;
  }

  function applyCloudProfile(authUser, profile, accessToken) {
    const progRow = extractProgressRow(profile.user_progress);
    let data = sanitizeData(progRow ? progRow.data : {});

    // Однократный перенос старого локального прогресса в фоне, если облако ещё пустое
    if (isEmptyData(data)) {
      const legacy = readLegacyProgressFor(profile.username_key);
      if (legacy) {
        data = legacy;
        upsertProgressRaw(profile.id, data, accessToken)
          .then(() => clearLegacyMigrated(profile.username_key))
          .catch(() => {});
      } else if (currentUser && currentUser.id === profile.id && !progressHydrated && !isEmptyData(currentUser.data)) {
        data = sanitizeData(currentUser.data);
      }
    }

    // Роль admin проверяется строго по серверному app_metadata и profiles.role
    const isAdminFlag = profile.role === 'admin' && (authUser.app_metadata && authUser.app_metadata.role === 'admin');
    progressHydrated = true;
    clearHydrateRetry();
    currentUser = {
      id: profile.id,
      key: profile.username_key,
      displayName: profile.display_name,
      avatarUrl: sanitizeAvatarUrl(profile.avatar_url),
      role: isAdminFlag ? 'admin' : profile.role,
      createdAt: profile.created_at,
      lastLoginAt: profile.last_login_at,
      data
    };

    // Список всех пользователей и обращений для админа подгружаем в фоне — НЕ блокируем вход!
    if (currentUser.role === 'admin') {
      setTimeout(() => {
        adminRefreshUsers().catch(() => {});
        adminRefreshFeedback().catch(() => {});
        adminRefreshDmThreads().catch(() => {});
      }, 0);
    } else {
      adminUsersCache = [];
      feedbackAdminCache = [];
      adminDmThreadsCache = [];
      adminDmMessagesCache = {};
    }
    setTimeout(() => {
      refreshMyFeedback().catch(() => {});
      pingOnline().catch(() => {});
      refreshChatMeta().catch(() => {});
      refreshDuelsOverview(true).catch(() => {});
      refreshDmUnreadCount().catch(() => {});
    }, 250);
    return currentUser;
  }

  function buildFallbackUser(authUser, usernameHint) {
    const key = normUserKey(usernameHint || (authUser.user_metadata && authUser.user_metadata.username_key) || (authUser.user_metadata && authUser.user_metadata.display_name) || 'Пользователь');
    const displayName = String(
      (authUser.user_metadata && authUser.user_metadata.display_name)
      || usernameHint
      || key
    ).trim();
    // Авторизация только по серверному app_metadata (user_metadata никогда не даёт прав admin!)
    const isAdminFlag = !!(authUser.app_metadata && authUser.app_metadata.role === 'admin');
    const legacy = readLegacyProgressFor(key);
    return {
      id: authUser.id,
      key,
      displayName,
      role: isAdminFlag ? 'admin' : 'user',
      createdAt: authUser.created_at || null,
      lastLoginAt: authUser.last_sign_in_at || new Date().toISOString(),
      data: legacy ? legacy : clone(DEFAULT_DATA)
    };
  }

  function scheduleHydrateRetry(authUser, expectedEpoch, delayMs = 2000) {
    clearHydrateRetry();
    hydrateRetryTimer = setTimeout(async () => {
      if (expectedEpoch !== authEpoch || !currentUser || progressHydrated) return;
      try {
        const profile = await fetchSingleProfileEmbedded(authUser.id, '');
        if (expectedEpoch !== authEpoch) return;
        applyCloudProfile(authUser, profile, '');
        notifySync('saved');
        notifyHydrate(currentUser);
      } catch (e) {
        if (expectedEpoch === authEpoch && !progressHydrated) {
          scheduleHydrateRetry(authUser, expectedEpoch, Math.min(delayMs * 1.5, 8000));
        }
      }
    }, delayMs);
  }

  async function loadProfileAndData(authUser, accessToken, expectedEpoch, opts = {}) {
    if (accessToken) currentAccessToken = accessToken;
    try {
      const profile = await fetchSingleProfileEmbedded(authUser.id, accessToken, opts.timeouts);
      if (expectedEpoch !== undefined && expectedEpoch !== authEpoch) return null;
      return applyCloudProfile(authUser, profile, accessToken);
    } catch (e) {
      if (expectedEpoch !== undefined && expectedEpoch !== authEpoch) return null;
      // Если авторизация прошла успешно (валидный JWT), а запрос профиля временно отвалился по сети —
      // НЕ выбрасываем пользователя с фейковым «таймаутом», а пускаем внутрь и догружаем профиль в фоне!
      if (opts.allowFallback && isAbortOrNetworkErr(e)) {
        progressHydrated = false;
        currentUser = buildFallbackUser(authUser, opts.usernameHint);
        notifySync('syncing');
        scheduleHydrateRetry(authUser, expectedEpoch, 1500);
        return currentUser;
      }
      throw e;
    }
  }

  async function flushSave() {
    if (!sb || !currentUser) return;
    if (!progressHydrated) {
      // Не перезаписываем облачный прогресс, пока он не загрузился после временного сбоя
      notifySync('syncing');
      return;
    }
    if (syncTimer) {
      clearTimeout(syncTimer);
      syncTimer = null;
    }
    if (syncInFlight) {
      syncPending = true;
      return;
    }
    syncInFlight = true;
    notifySync('saving');
    try {
      const snapshot = clone(currentUser.data);
      await upsertProgressRaw(currentUser.id, snapshot, '');
      notifySync('saved');
    } catch (e) {
      notifySync('error', e && e.message ? e.message : 'Нет связи с Supabase');
    } finally {
      syncInFlight = false;
      if (syncPending) {
        syncPending = false;
        flushSave();
      }
    }
  }

  function scheduleSave() {
    if (!sb || !currentUser) return;
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(flushSave, 450);
  }

  // Сохранение перед закрытием/сворачиванием вкладки
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && syncTimer && progressHydrated) flushSave();
  });
  window.addEventListener('beforeunload', () => {
    if (syncTimer && progressHydrated) flushSave();
  });

  function withTimeout(promise, ms, msg) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(msg)), ms);
      Promise.resolve(promise).then(
        v => { clearTimeout(t); resolve(v); },
        e => { clearTimeout(t); reject(e); }
      );
    });
  }

  // ===== Init & Auth API =====
  async function init() {
    if (!sb) {
      return { ok: false, error: 'Не удалось загрузить библиотеку Supabase. Проверьте интернет или отключите блокировщик для cdn.jsdelivr.net.' };
    }
    const myEpoch = authEpoch;
    try {
      const { data: sessData, error } = await withTimeout(
        sb.auth.getSession(),
        9000,
        'Таймаут подключения к Supabase (9 сек). Попробуйте войти вручную.'
      );
      if (myEpoch !== authEpoch) return { ok: true, authenticated: !!currentUser };
      if (error || !sessData || !sessData.session) {
        currentUser = null;
        currentAccessToken = '';
        progressHydrated = false;
        return { ok: true, authenticated: false };
      }
      const session = sessData.session;
      currentAccessToken = session.access_token || '';
      await loadProfileAndData(session.user, currentAccessToken, myEpoch, {
        allowFallback: true,
        timeouts: [2500]
      });
      if (myEpoch !== authEpoch) return { ok: true, authenticated: !!currentUser };
      return { ok: true, authenticated: true, user: currentUser, pendingSync: !progressHydrated };
    } catch (e) {
      if (myEpoch !== authEpoch) return { ok: true, authenticated: !!currentUser };
      currentUser = null;
      progressHydrated = false;
      return { ok: false, authenticated: false, error: e && e.message ? e.message : 'Ошибка подключения к Supabase.' };
    }
  }

  async function login(username, password, onStatus) {
    if (!sb) return { ok: false, error: 'Supabase недоступен. Проверьте интернет.' };
    const displayHint = String(username || '').trim().replace(/\s+/g, ' ');
    const key = normUserKey(displayHint);
    if (!key) return { ok: false, error: 'Введите имя пользователя.' };
    if (!password) return { ok: false, error: 'Введите пароль.' };

    const myEpoch = ++authEpoch;
    clearHydrateRetry();
    const email = usernameToEmail(key);

    // Прямой fetch с таймаутом на ВЕСЬ ответ (заголовки + тело), чтобы исключить зависание «Входим…»
    // Четыре попытки (3.5+5+7+9 с) переживают 20-секундный сброс зависшего HTTP/2-соединения у провайдера.
    let tokenRes;
    try {
      tokenRes = await fetchPathWithFailover(
        '/auth/v1/token?grant_type=password',
        {
          method: 'POST',
          headers: restHeaders('', {}, 'POST'),
          body: JSON.stringify({ email, password })
        },
        {
          timeouts: [4500, 6500],
          fallbackTimeouts: [4500, 6500],
          onRetry: (nextAttempt, total) => {
            if (myEpoch === authEpoch && onStatus) {
              onStatus(`Связь нестабильна, повтор (${nextAttempt}/${total})…`);
            }
          },
          timeoutMsg: 'Сервер отвечает слишком долго. Проверьте интернет и попробуйте ещё раз.'
        }
      );
    } catch (e) {
      if (myEpoch !== authEpoch) return { ok: false, error: 'Вход отменён.' };
      return { ok: false, error: 'Не удалось связаться с Supabase (проверьте интернет или VPN) и попробуйте ещё раз.' };
    }

    if (myEpoch !== authEpoch) return { ok: false, error: 'Вход отменён.' };

    const sessionPayload = tryParseJson(tokenRes.text);
    if (!tokenRes.ok) {
      if (tokenRes.status >= 400 && tokenRes.status < 500) {
        return { ok: false, error: 'Неверное имя или пароль.' };
      }
      return { ok: false, error: `Ошибка сервера Supabase (${tokenRes.status}). Попробуйте ещё раз.` };
    }
    if (!sessionPayload || !sessionPayload.access_token || !sessionPayload.refresh_token || !sessionPayload.user) {
      return { ok: false, error: 'Некорректный ответ авторизации от Supabase.' };
    }

    // Синхронно сохраняем сессию в формате supabase-js v2 — без лишних сетевых запросов!
    const storedSession = Object.assign({}, sessionPayload, {
      expires_at: sessionPayload.expires_at || (Math.floor(Date.now() / 1000) + (sessionPayload.expires_in || 3600))
    });
    try {
      localStorage.setItem(SUPABASE_AUTH_STORAGE_KEY, JSON.stringify(storedSession));
    } catch (e) {}

    const authUser = sessionPayload.user;
    const accessToken = sessionPayload.access_token;
    currentAccessToken = accessToken;

    try {
      // Быстрая попытка загрузить профиль (2.5 с): если провайдер тормозит HTTP/2,
      // сразу пускаем пользователя внутрь, а статистику тихо догружаем в фоне!
      await loadProfileAndData(authUser, accessToken, myEpoch, {
        allowFallback: true,
        usernameHint: displayHint,
        timeouts: [2500]
      });
      if (myEpoch !== authEpoch) return { ok: false, error: 'Вход отменён.' };

      // Обновляем last_login_at позже в фоне прямым fetch с тем же токеном
      setTimeout(() => {
        if (myEpoch !== authEpoch) return;
        restFetch(`profiles?id=eq.${encodeURIComponent(authUser.id)}`, {
          method: 'PATCH',
          headers: { 'Prefer': 'return=minimal' },
          body: JSON.stringify({ last_login_at: new Date().toISOString() })
        }, { token: accessToken, noRefresh: true, timeouts: [3500, 5000] }).catch(() => {});
      }, 800);

      return { ok: true, user: currentUser, pendingSync: !progressHydrated };
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Не удалось загрузить профиль.' };
    }
  }

  async function register(username, password, passwordConfirm, onStatus) {
    if (!sb) return { ok: false, error: 'Supabase недоступен. Проверьте интернет.' };
    const displayName = String(username || '').trim().replace(/\s+/g, ' ');
    if (displayName.length < 2 || displayName.length > 32) {
      return { ok: false, error: 'Имя должно быть от 2 до 32 символов.' };
    }
    if (isBadNickname(displayName)) {
      return { ok: false, error: 'Недопустимое имя пользователя — уберите нецензурные выражения.' };
    }
    if (String(password || '').length < 6) {
      return { ok: false, error: 'Пароль должен быть минимум 6 символов.' };
    }
    if (passwordConfirm !== undefined && password !== passwordConfirm) {
      return { ok: false, error: 'Пароли не совпадают.' };
    }

    const regRes = await callEdgeFunction(
      { action: 'register', username: displayName, password },
      false,
      {
        timeouts: [4500, 6500, 10000],
        onRetry: (nextAttempt, total) => {
          if (onStatus) onStatus(`Связь нестабильна, повтор (${nextAttempt}/${total})…`);
        }
      }
    );
    if (!regRes.ok) {
      // Если ответ оборвался, но аккаунт успел создаться на сервере — пробуем сразу войти
      if (regRes.isNetworkError) {
        const tryLogin = await login(displayName, password, onStatus);
        if (tryLogin.ok) return tryLogin;
      }
      return regRes;
    }
    return login(displayName, password, onStatus);
  }

  async function logout() {
    authEpoch++;
    clearHydrateRetry();
    if (syncTimer && progressHydrated) {
      await Promise.race([flushSave(), sleep(2000)]);
    } else if (syncTimer) {
      clearTimeout(syncTimer);
      syncTimer = null;
    }
    currentUser = null;
    currentAccessToken = '';
    progressHydrated = false;
    adminUsersCache = [];
    adminRefreshPromise = null;
    adminLoading = false;
    adminError = '';
    leaderboardCache = [];
    leaderboardPromise = null;
    leaderboardLoading = false;
    leaderboardError = '';
    feedbackMineCache = [];
    feedbackMineLoading = false;
    feedbackMineError = '';
    feedbackAdminCache = [];
    feedbackAdminLoading = false;
    feedbackAdminError = '';
    reviewsCache = [];
    reviewsPromise = null;
    reviewsLoading = false;
    reviewsError = '';
    chatCache = [];
    chatPromise = null;
    chatLoading = false;
    chatError = '';
    chatOnlineCount = 0;
    chatLatestAt = null;
    chatPinned = null;
    dailyCache = [];
    dailyPromise = null;
    dailyLoading = false;
    dailyError = '';
    duelsOverview = { myStats: Object.assign({}, EMPTY_DUEL_STATS), openCount: 0, openDuels: [], myDuels: [], leaderboard: [] };
    duelsPromise = null;
    duelsLoading = false;
    duelsError = '';
    dmThreadsCache = [];
    dmUnreadCount = 0;
    dmMessagesCache = {};
    directoryUsersCache = [];
    dmLoading = false;
    dmError = '';
    adminDmThreadsCache = [];
    adminDmMessagesCache = {};
    adminDmLoading = false;
    adminDmError = '';
    if (sb) {
      // Локальный выход с ограничением по времени + гарантированная очистка токена
      try { await Promise.race([sb.auth.signOut({ scope: 'local' }), sleep(1200)]); } catch (e) {}
    }
    try { localStorage.removeItem(SUPABASE_AUTH_STORAGE_KEY); } catch (e) {}
  }

  async function changePassword(oldPass, newPass, confirmPass) {
    if (!sb || !currentUser) return { ok: false, error: 'Нет активного профиля.' };
    if (String(newPass || '').length < 6) return { ok: false, error: 'Новый пароль должен быть минимум 6 символов.' };
    if (confirmPass !== undefined && newPass !== confirmPass) return { ok: false, error: 'Новые пароли не совпадают.' };

    // Подтверждаем текущий пароль повторным входом
    const email = usernameToEmail(currentUser.key);
    const { error: checkErr } = await sb.auth.signInWithPassword({ email, password: oldPass });
    if (checkErr) return { ok: false, error: 'Текущий пароль указан неверно.' };

    const { error } = await sb.auth.updateUser({ password: newPass });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }

  async function changeNickname(newName) {
    if (!sb || !currentUser) return { ok: false, error: 'Нет активного профиля.' };
    const displayName = String(newName || '').trim().replace(/\s+/g, ' ');
    if (displayName.length < 2 || displayName.length > 32) {
      return { ok: false, error: 'Имя должно быть от 2 до 32 символов.' };
    }
    if (isBadNickname(displayName)) {
      return { ok: false, error: 'Недопустимое имя пользователя — уберите нецензурные выражения.' };
    }
    let res;
    try {
      res = await restFetch('rpc/change_my_nickname', {
        method: 'POST',
        body: JSON.stringify({ new_name: displayName })
      }, {
        timeouts: [5000, 7500],
        fallbackTimeouts: [5000, 7500],
        timeoutMsg: 'Таймаут смены никнейма.'
      });
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Нет связи с сервером.' };
    }
    if (!res.ok) {
      return { ok: false, error: parseRestError(res, 'Не удалось сменить никнейм') };
    }
    const body = tryParseJson(res.text) || {};
    const nextKey = body.username_key || normUserKey(displayName);
    const nextDisplay = body.display_name || displayName;
    currentUser.key = nextKey;
    currentUser.displayName = nextDisplay;

    // Обновляем локальный кэш сессии, чтобы отображение было консистентным до следующего refresh
    try {
      const rawSess = localStorage.getItem(SUPABASE_AUTH_STORAGE_KEY);
      if (rawSess) {
        const parsed = JSON.parse(rawSess);
        if (parsed && parsed.user) {
          parsed.user.email = usernameToEmail(nextKey);
          parsed.user.user_metadata = Object.assign({}, parsed.user.user_metadata || {}, { display_name: nextDisplay });
          localStorage.setItem(SUPABASE_AUTH_STORAGE_KEY, JSON.stringify(parsed));
        }
      }
    } catch (e) {}

    // Обновляем кэши лидерборда и админки
    leaderboardCache = leaderboardCache.map(r => r.isMe ? Object.assign({}, r, { displayName: nextDisplay }) : r);
    adminUsersCache = adminUsersCache.map(u => u.id === currentUser.id ? Object.assign({}, u, { key: nextKey, displayName: nextDisplay }) : u);
    notifyLeaderboard();
    notifyAdmin();
    return { ok: true, user: currentUser };
  }

  async function updateAvatar(avatarUrl) {
    if (!sb || !currentUser) return { ok: false, error: 'Нет активного профиля.' };
    const clean = sanitizeAvatarUrl(avatarUrl);
    if (avatarUrl && !clean) {
      return { ok: false, error: 'Неподдерживаемый формат или размер аватарки (макс. ~32 КБ после сжатия).' };
    }
    let res;
    try {
      res = await restFetch(`profiles?id=eq.${encodeURIComponent(currentUser.id)}`, {
        method: 'PATCH',
        headers: { 'Prefer': 'return=minimal' },
        body: JSON.stringify({ avatar_url: clean })
      }, {
        timeouts: [5000, 7500],
        fallbackTimeouts: [5000, 7500],
        timeoutMsg: 'Таймаут сохранения аватарки.'
      });
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Нет связи с сервером.' };
    }
    if (!res.ok) {
      return { ok: false, error: parseRestError(res, 'Не удалось сохранить аватарку') };
    }
    currentUser.avatarUrl = clean;
    leaderboardCache = leaderboardCache.map(r => r.isMe ? Object.assign({}, r, { avatarUrl: clean }) : r);
    adminUsersCache = adminUsersCache.map(u => u.id === currentUser.id ? Object.assign({}, u, { avatarUrl: clean }) : u);
    notifyLeaderboard();
    notifyAdmin();
    return { ok: true, avatarUrl: clean };
  }

  async function adminClearAvatar(userId) {
    if (!isAdmin()) return { ok: false, error: 'Недостаточно прав.' };
    if (!userId) return { ok: false, error: 'Не указан пользователь.' };
    let res;
    try {
      res = await restFetch('rpc/admin_clear_avatar', {
        method: 'POST',
        body: JSON.stringify({ target_user_id: userId })
      }, {
        timeouts: [5000, 7500],
        fallbackTimeouts: [5000, 7500],
        timeoutMsg: 'Таймаут сброса аватарки.'
      });
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Нет связи с сервером.' };
    }
    if (!res.ok) return { ok: false, error: parseRestError(res, 'Не удалось сбросить аватарку') };
    adminUsersCache = adminUsersCache.map(u => u.id === userId ? Object.assign({}, u, { avatarUrl: null }) : u);
    if (currentUser && currentUser.id === userId) currentUser.avatarUrl = null;
    notifyAdmin();
    return { ok: true };
  }

  // ===== Feedback API (user -> admin messages + admin replies) =====
  function fbSeenStorageKey() {
    return currentUser ? `net_exam_fb_seen_${currentUser.id}` : '';
  }

  function getFeedbackSeenTs() {
    const k = fbSeenStorageKey();
    if (!k) return 0;
    try { return Number(localStorage.getItem(k) || 0) || 0; } catch (e) { return 0; }
  }

  function markUserRepliesSeen() {
    const k = fbSeenStorageKey();
    if (!k) return;
    let maxTs = getFeedbackSeenTs();
    feedbackMineCache.forEach(m => {
      if (m.repliedAt) {
        const ts = Date.parse(m.repliedAt) || 0;
        if (ts > maxTs) maxTs = ts;
      }
    });
    if (maxTs > 0) {
      try { localStorage.setItem(k, String(maxTs)); } catch (e) {}
    }
    notifyFeedback();
  }

  function getUnreadUserRepliesCount() {
    const seen = getFeedbackSeenTs();
    return feedbackMineCache.filter(m => m.adminReply && m.repliedAt && (Date.parse(m.repliedAt) || 0) > seen).length;
  }

  function getUnreadAdminFeedbackCount() {
    if (!isAdmin()) return 0;
    return feedbackAdminCache.filter(m => m.status === 'open').length;
  }

  function mapFeedbackRow(r) {
    const prof = r.profiles && typeof r.profiles === 'object' ? (Array.isArray(r.profiles) ? r.profiles[0] : r.profiles) : null;
    return {
      id: r.id,
      userId: r.user_id || null,
      senderName: censorNickname((prof && prof.display_name) || (currentUser ? currentUser.displayName : 'Участник')),
      senderIsAdmin: !!(prof && prof.role === 'admin'),
      category: r.category || 'other',
      message: r.message || '',
      status: r.status || 'open',
      adminReply: r.admin_reply || '',
      repliedAt: r.replied_at || null,
      createdAt: r.created_at || null
    };
  }

  async function refreshMyFeedback() {
    if (!sb || !currentUser) {
      feedbackMineCache = [];
      feedbackMineLoading = false;
      feedbackMineError = '';
      return [];
    }
    const myEpoch = authEpoch;
    feedbackMineLoading = true;
    feedbackMineError = '';
    notifyFeedback();
    try {
      const q = `feedback_messages?select=id,user_id,category,message,status,admin_reply,replied_at,created_at&user_id=eq.${encodeURIComponent(currentUser.id)}&order=created_at.desc&limit=30`;
      const res = await restFetch(q, { method: 'GET' }, {
        timeouts: [4500, 6500],
        fallbackTimeouts: [4500, 6500],
        timeoutMsg: 'Таймаут загрузки обращений.'
      });
      if (!res.ok) throw new Error(parseRestError(res, 'Ошибка загрузки обращений'));
      const rows = tryParseJson(res.text) || [];
      if (myEpoch !== authEpoch || !currentUser) return [];
      feedbackMineCache = rows.map(mapFeedbackRow);
      feedbackMineError = '';
      return feedbackMineCache;
    } catch (e) {
      if (myEpoch === authEpoch) feedbackMineError = e && e.message ? e.message : 'Ошибка загрузки обращений.';
      throw e;
    } finally {
      feedbackMineLoading = false;
      notifyFeedback();
    }
  }

  async function sendFeedback(category, message) {
    if (!sb || !currentUser) return { ok: false, error: 'Сначала войдите в профиль.' };
    const cleanCat = ['bug', 'idea', 'question', 'other'].includes(category) ? category : 'other';
    const text = String(message || '').trim();
    if (text.length < 3) return { ok: false, error: 'Напишите хотя бы 3 символа.' };
    if (text.length > 2000) return { ok: false, error: 'Сообщение слишком длинное (макс. 2000 символов).' };

    let res;
    try {
      res = await restFetch('feedback_messages', {
        method: 'POST',
        headers: { 'Prefer': 'return=representation' },
        body: JSON.stringify({ user_id: currentUser.id, category: cleanCat, message: text })
      }, {
        timeouts: [5000, 7500],
        fallbackTimeouts: [5000, 7500],
        timeoutMsg: 'Таймаут отправки сообщения.'
      });
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Нет связи с сервером.' };
    }
    if (!res.ok) {
      return { ok: false, error: parseRestError(res, 'Не удалось отправить сообщение') };
    }
    const rows = tryParseJson(res.text) || [];
    const created = rows[0] ? mapFeedbackRow(rows[0]) : null;
    if (created) {
      feedbackMineCache = [created, ...feedbackMineCache];
      if (isAdmin()) feedbackAdminCache = [Object.assign({}, created, { senderName: censorNickname(currentUser.displayName), senderIsAdmin: true }), ...feedbackAdminCache];
      notifyFeedback();
    }
    return { ok: true, item: created };
  }

  async function adminRefreshFeedback() {
    if (!sb || !isAdmin()) {
      feedbackAdminCache = [];
      feedbackAdminLoading = false;
      feedbackAdminError = '';
      return [];
    }
    const myEpoch = authEpoch;
    feedbackAdminLoading = true;
    feedbackAdminError = '';
    notifyFeedback();
    try {
      const q = 'feedback_messages?select=id,user_id,category,message,status,admin_reply,replied_at,created_at,profiles(display_name,role)&order=created_at.desc&limit=100';
      const res = await restFetch(q, { method: 'GET' }, {
        timeouts: [4500, 6500],
        fallbackTimeouts: [4500, 6500],
        timeoutMsg: 'Таймаут загрузки обратной связи.'
      });
      if (!res.ok) throw new Error(parseRestError(res, 'Ошибка загрузки обратной связи'));
      const rows = tryParseJson(res.text) || [];
      if (myEpoch !== authEpoch || !isAdmin()) return [];
      feedbackAdminCache = rows.map(mapFeedbackRow);
      feedbackAdminError = '';
      return feedbackAdminCache;
    } catch (e) {
      if (myEpoch === authEpoch) feedbackAdminError = e && e.message ? e.message : 'Ошибка загрузки обратной связи.';
      throw e;
    } finally {
      feedbackAdminLoading = false;
      notifyFeedback();
    }
  }

  async function adminUpdateFeedback(id, patch) {
    if (!isAdmin()) return { ok: false, error: 'Недостаточно прав.' };
    if (!id) return { ok: false, error: 'Не указано сообщение.' };
    const payload = {};
    if (patch.status !== undefined) payload.status = patch.status;
    if (patch.adminReply !== undefined) {
      const r = String(patch.adminReply || '').trim();
      if (r.length > 2000) return { ok: false, error: 'Ответ слишком длинный (макс. 2000 символов).' };
      payload.admin_reply = r || null;
      payload.replied_at = r ? new Date().toISOString() : null;
    }
    let res;
    try {
      res = await restFetch(`feedback_messages?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Prefer': 'return=representation' },
        body: JSON.stringify(payload)
      }, {
        timeouts: [5000, 7500],
        fallbackTimeouts: [5000, 7500],
        timeoutMsg: 'Таймаут сохранения ответа.'
      });
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Нет связи с сервером.' };
    }
    if (!res.ok) return { ok: false, error: parseRestError(res, 'Ошибка сохранения ответа') };
    feedbackAdminCache = feedbackAdminCache.map(m => {
      if (m.id !== id) return m;
      return Object.assign({}, m, {
        status: payload.status !== undefined ? payload.status : m.status,
        adminReply: payload.admin_reply !== undefined ? (payload.admin_reply || '') : m.adminReply,
        repliedAt: payload.replied_at !== undefined ? payload.replied_at : m.repliedAt
      });
    });
    feedbackMineCache = feedbackMineCache.map(m => {
      if (m.id !== id) return m;
      return Object.assign({}, m, {
        status: payload.status !== undefined ? payload.status : m.status,
        adminReply: payload.admin_reply !== undefined ? (payload.admin_reply || '') : m.adminReply,
        repliedAt: payload.replied_at !== undefined ? payload.replied_at : m.repliedAt
      });
    });
    notifyFeedback();
    return { ok: true };
  }

  async function adminDeleteFeedback(id) {
    if (!isAdmin()) return { ok: false, error: 'Недостаточно прав.' };
    let res;
    try {
      res = await restFetch(`feedback_messages?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'Prefer': 'return=minimal' }
      }, {
        timeouts: [5000, 7500],
        fallbackTimeouts: [5000, 7500],
        timeoutMsg: 'Таймаут удаления сообщения.'
      });
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Нет связи с сервером.' };
    }
    if (!res.ok) return { ok: false, error: parseRestError(res, 'Ошибка удаления сообщения') };
    feedbackAdminCache = feedbackAdminCache.filter(m => m.id !== id);
    feedbackMineCache = feedbackMineCache.filter(m => m.id !== id);
    notifyFeedback();
    return { ok: true };
  }

  // ===== Admin API =====
  function isAdmin() {
    return !!(currentUser && currentUser.role === 'admin');
  }

  async function adminRefreshUsers() {
    if (!sb || !isAdmin()) {
      adminUsersCache = [];
      adminLoading = false;
      adminError = '';
      return [];
    }
    if (adminRefreshPromise) return adminRefreshPromise;

    const myEpoch = authEpoch;
    adminLoading = true;
    adminError = '';
    notifyAdmin();
    adminRefreshPromise = (async () => {
      const mapRows = (rows, prevMap) => (rows || []).map(p => {
        const pr = extractProgressRow(p.user_progress);
        const prev = prevMap ? prevMap.get(p.id) : null;
        const data = pr ? sanitizeData(pr.data) : (prev ? prev.data : sanitizeData({}));
        return {
          id: p.id,
          key: p.username_key,
          displayName: p.display_name,
          avatarUrl: sanitizeAvatarUrl(p.avatar_url),
          role: p.role,
          createdAt: p.created_at,
          lastLoginAt: p.last_login_at,
          updatedAt: pr ? pr.updated_at : (prev ? prev.updatedAt : null),
          readiness: computeReadinessFor(data),
          data
        };
      });

      const prevMap = new Map(adminUsersCache.map(u => [u.id, u]));
      const qFull = 'profiles?select=id,username_key,display_name,avatar_url,role,created_at,last_login_at,user_progress(data,updated_at)&order=created_at.asc';
      let res;
      try {
        res = await restFetch(qFull, { method: 'GET' }, {
          timeouts: [4000, 6000, 9000],
          timeoutMsg: 'Таймаут загрузки списка пользователей'
        });
      } catch (fullErr) {
        // Запасной облегчённый запрос только метаданных профилей (~0.5 КБ), чтобы таблица не была пустой
        if (!isAbortOrNetworkErr(fullErr)) throw fullErr;
        const qLight = 'profiles?select=id,username_key,display_name,role,created_at,last_login_at&order=created_at.asc';
        const lightRes = await restFetch(qLight, { method: 'GET' }, {
          timeouts: [4000, 6000],
          timeoutMsg: 'Таймаут загрузки списка пользователей'
        });
        if (!lightRes.ok) {
          throw new Error(parseRestError(lightRes, 'Ошибка загрузки пользователей'));
        }
        const lightRows = tryParseJson(lightRes.text) || [];
        if (myEpoch !== authEpoch || !isAdmin()) return [];
        adminUsersCache = mapRows(lightRows, prevMap);
        adminError = 'Показаны только профили (статистика не успела загрузиться — нажмите «Обновить список»)';
        return adminUsersCache;
      }

      if (!res.ok) {
        throw new Error(parseRestError(res, 'Ошибка загрузки пользователей'));
      }
      const rows = tryParseJson(res.text) || [];
      if (myEpoch !== authEpoch || !isAdmin()) return [];

      adminUsersCache = mapRows(rows, prevMap);
      adminError = '';
      return adminUsersCache;
    })();

    try {
      return await adminRefreshPromise;
    } catch (err) {
      if (myEpoch === authEpoch) {
        adminError = err && err.message ? err.message : 'Ошибка загрузки списка пользователей.';
      }
      throw err;
    } finally {
      adminRefreshPromise = null;
      adminLoading = false;
      notifyAdmin();
    }
  }

  // ===== Reviews API (public authenticated reviews; own/admin delete) =====
  async function refreshReviews() {
    if (!sb || !currentUser) {
      reviewsCache = [];
      reviewsLoading = false;
      reviewsError = '';
      return [];
    }
    if (reviewsPromise) return reviewsPromise;

    const myEpoch = authEpoch;
    reviewsLoading = true;
    reviewsError = '';
    notifyReviews();
    reviewsPromise = (async () => {
      const res = await restFetch('rpc/get_reviews', {
        method: 'POST',
        body: '{}'
      }, {
        timeouts: [4500, 6500],
        fallbackTimeouts: [4500, 6500],
        timeoutMsg: 'Таймаут загрузки отзывов.'
      });
      if (!res.ok) throw new Error(parseRestError(res, 'Ошибка загрузки отзывов'));
      const rows = tryParseJson(res.text) || [];
      if (myEpoch !== authEpoch || !currentUser) return [];

      reviewsCache = rows.map(r => ({
        id: r.id,
        authorId: r.author_id || null,
        isMine: !!r.is_mine,
        authorName: censorNickname(r.author_name || 'Участник'),
        authorAvatar: sanitizeAvatarUrl(r.author_avatar),
        authorIsAdmin: !!r.author_is_admin,
        rating: Number(r.rating) || 5,
        text: String(r.text || ''),
        createdAt: r.created_at || null,
        updatedAt: r.updated_at || null
      }));
      reviewsError = '';
      return reviewsCache;
    })();

    try {
      return await reviewsPromise;
    } catch (err) {
      if (myEpoch === authEpoch) reviewsError = err && err.message ? err.message : 'Ошибка загрузки отзывов.';
      throw err;
    } finally {
      reviewsPromise = null;
      reviewsLoading = false;
      notifyReviews();
    }
  }

  async function addReview(rating, text) {
    if (!sb || !currentUser) return { ok: false, error: 'Сначала войдите в профиль.' };
    const stars = Math.max(1, Math.min(5, Math.round(Number(rating) || 0)));
    const cleanText = String(text || '').trim();
    if (stars < 1 || stars > 5) return { ok: false, error: 'Выберите оценку от 1 до 5 звёзд.' };
    if (cleanText.length < 3) return { ok: false, error: 'Напишите хотя бы 3 символа.' };
    if (cleanText.length > 1000) return { ok: false, error: 'Отзыв слишком длинный (макс. 1000 символов).' };

    let res;
    try {
      res = await restFetch('reviews', {
        method: 'POST',
        headers: { 'Prefer': 'return=representation' },
        body: JSON.stringify({ user_id: currentUser.id, rating: stars, text: cleanText })
      }, {
        timeouts: [5000, 7500],
        fallbackTimeouts: [5000, 7500],
        timeoutMsg: 'Таймаут публикации отзыва.'
      });
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Нет связи с сервером.' };
    }
    if (!res.ok) return { ok: false, error: parseRestError(res, 'Не удалось опубликовать отзыв') };
    const rows = tryParseJson(res.text) || [];
    if (rows[0]) {
      const created = {
        id: rows[0].id,
        isMine: true,
        authorName: censorNickname(currentUser.displayName),
        authorAvatar: sanitizeAvatarUrl(currentUser.avatarUrl),
        authorIsAdmin: isAdmin(),
        rating: Number(rows[0].rating) || stars,
        text: String(rows[0].text || cleanText),
        createdAt: rows[0].created_at || new Date().toISOString(),
        updatedAt: rows[0].updated_at || null
      };
      reviewsCache = [created, ...reviewsCache];
      notifyReviews();
    }
    return { ok: true };
  }

  async function deleteReview(id) {
    if (!sb || !currentUser || !id) return { ok: false, error: 'Не удалось удалить отзыв.' };
    let res;
    try {
      res = await restFetch(`reviews?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'Prefer': 'return=minimal' }
      }, {
        timeouts: [5000, 7500],
        fallbackTimeouts: [5000, 7500],
        timeoutMsg: 'Таймаут удаления отзыва.'
      });
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Нет связи с сервером.' };
    }
    if (!res.ok) return { ok: false, error: parseRestError(res, 'Не удалось удалить отзыв') };
    reviewsCache = reviewsCache.filter(r => r.id !== id);
    notifyReviews();
    return { ok: true };
  }

  async function updateReview(id, rating, text) {
    if (!sb || !currentUser || !id) return { ok: false, error: 'Не удалось обновить отзыв.' };
    const stars = Math.max(1, Math.min(5, Math.round(Number(rating) || 0)));
    const cleanText = String(text || '').trim();
    if (stars < 1 || stars > 5) return { ok: false, error: 'Выберите оценку от 1 до 5 звёзд.' };
    if (cleanText.length < 3) return { ok: false, error: 'Напишите хотя бы 3 символа.' };
    if (cleanText.length > 1000) return { ok: false, error: 'Отзыв слишком длинный (макс. 1000 символов).' };

    let res;
    try {
      res = await restFetch(`reviews?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Prefer': 'return=representation' },
        body: JSON.stringify({ rating: stars, text: cleanText })
      }, {
        timeouts: [5000, 7500],
        fallbackTimeouts: [5000, 7500],
        timeoutMsg: 'Таймаут сохранения отзыва.'
      });
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Нет связи с сервером.' };
    }
    if (!res.ok) return { ok: false, error: parseRestError(res, 'Не удалось обновить отзыв') };
    const rows = tryParseJson(res.text) || [];
    const updated = rows[0];
    if (!updated) return { ok: false, error: 'Нет прав на редактирование этого отзыва.' };
    reviewsCache = reviewsCache.map(r => r.id === id ? Object.assign({}, r, {
      rating: Number(updated.rating) || stars,
      text: String(updated.text || cleanText),
      updatedAt: updated.updated_at || new Date().toISOString()
    }) : r);
    notifyReviews();
    return { ok: true };
  }

  // ===== Community Chat API (all signed-in users can read/post; reactions, pin, online & unread) =====
  const CHAT_EMOJIS = ['👍', '🔥', '❤️', '😂', '👏'];

  function chatSeenStorageKey() {
    return currentUser ? `net_exam_chat_seen_${currentUser.id}` : '';
  }

  function getChatSeenTs() {
    const k = chatSeenStorageKey();
    if (!k) return 0;
    try { return Number(localStorage.getItem(k) || 0) || 0; } catch (e) { return 0; }
  }

  function markChatSeen() {
    const k = chatSeenStorageKey();
    if (!k) return;
    let latest = getChatSeenTs();
    const metaTs = chatLatestAt ? (Date.parse(chatLatestAt) || 0) : 0;
    if (metaTs > latest) latest = metaTs;
    chatCache.forEach(m => {
      const ts = m.createdAt ? (Date.parse(m.createdAt) || 0) : 0;
      if (ts > latest) latest = ts;
    });
    if (!latest) latest = Date.now();
    try { localStorage.setItem(k, String(latest)); } catch (e) {}
    notifyChatMeta();
  }

  function hasUnreadChat() {
    if (!currentUser || !chatLatestAt) return false;
    const latestTs = Date.parse(chatLatestAt) || 0;
    if (!latestTs) return false;
    return latestTs > getChatSeenTs();
  }

  function normalizeReactions(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(x => x && CHAT_EMOJIS.includes(x.emoji) && Number(x.count) > 0)
      .map(x => ({ emoji: x.emoji, count: Number(x.count) || 0, mine: !!x.mine }));
  }

  function mapChatRow(m) {
    return {
      id: m.id,
      authorId: m.author_id || null,
      isMine: !!m.is_mine,
      isPinned: !!m.is_pinned,
      authorName: censorNickname(m.author_name || 'Участник'),
      authorAvatar: sanitizeAvatarUrl(m.author_avatar),
      authorIsAdmin: !!m.author_is_admin,
      message: String(m.message || ''),
      reactions: normalizeReactions(m.reactions),
      createdAt: m.created_at || null
    };
  }

  async function refreshChatMeta() {
    if (!sb || !currentUser) return null;
    const myEpoch = authEpoch;
    try {
      const res = await restFetch('rpc/get_chat_meta', {
        method: 'POST',
        body: '{}'
      }, {
        timeouts: [4000, 6000],
        fallbackTimeouts: [4000, 6000],
        timeoutMsg: 'Таймаут метаданных чата.'
      });
      if (!res.ok) return null;
      const body = tryParseJson(res.text) || {};
      if (myEpoch !== authEpoch || !currentUser) return null;
      chatOnlineCount = Number(body.online_count) || 0;
      chatLatestAt = body.latest_msg_at || null;
      chatPinned = body.pinned ? {
        id: body.pinned.id,
        authorName: censorNickname(body.pinned.author_name || 'Админ'),
        message: String(body.pinned.message || ''),
        createdAt: body.pinned.created_at || null
      } : null;
      notifyChatMeta();
      return body;
    } catch (e) {
      return null;
    }
  }

  async function pingOnline() {
    if (!sb || !currentUser) return 0;
    const myEpoch = authEpoch;
    try {
      const res = await restFetch('rpc/ping_online', {
        method: 'POST',
        body: '{}'
      }, {
        timeouts: [4000, 6000],
        fallbackTimeouts: [4000, 6000],
        timeoutMsg: 'Таймаут онлайна.'
      });
      if (!res.ok) return chatOnlineCount;
      const val = tryParseJson(res.text);
      if (myEpoch !== authEpoch || !currentUser) return 0;
      if (typeof val === 'number') {
        chatOnlineCount = val;
        notifyChatMeta();
      }
      return chatOnlineCount;
    } catch (e) {
      return chatOnlineCount;
    }
  }

  async function refreshChat(silent = false) {
    if (!sb || !currentUser) {
      chatCache = [];
      chatLoading = false;
      chatError = '';
      return [];
    }
    if (chatPromise) return chatPromise;

    const myEpoch = authEpoch;
    if (!silent) {
      chatLoading = true;
      chatError = '';
      notifyChat();
    }
    chatPromise = (async () => {
      const res = await restFetch('rpc/get_chat_messages', {
        method: 'POST',
        body: JSON.stringify({ p_limit: 80 })
      }, {
        timeouts: [4500, 6500],
        fallbackTimeouts: [4500, 6500],
        timeoutMsg: 'Таймаут загрузки чата.'
      });
      if (!res.ok) throw new Error(parseRestError(res, 'Ошибка загрузки чата'));
      const rows = tryParseJson(res.text) || [];
      if (myEpoch !== authEpoch || !currentUser) return [];

      chatCache = rows.map(mapChatRow);
      const pinnedMsg = chatCache.find(m => m.isPinned);
      if (pinnedMsg) {
        chatPinned = { id: pinnedMsg.id, authorName: pinnedMsg.authorName, message: pinnedMsg.message, createdAt: pinnedMsg.createdAt };
      } else if (chatCache.length > 0 && chatPinned && chatCache.some(m => m.id === chatPinned.id)) {
        chatPinned = null;
      }
      if (chatCache.length) {
        const lastTs = chatCache[chatCache.length - 1].createdAt;
        if (lastTs && (!chatLatestAt || Date.parse(lastTs) > Date.parse(chatLatestAt))) chatLatestAt = lastTs;
      }
      chatError = '';
      notifyChatMeta();
      return chatCache;
    })();

    try {
      return await chatPromise;
    } catch (err) {
      if (myEpoch === authEpoch && !silent) chatError = err && err.message ? err.message : 'Ошибка загрузки чата.';
      throw err;
    } finally {
      chatPromise = null;
      chatLoading = false;
      notifyChat();
    }
  }

  async function sendChatMessage(message) {
    if (!sb || !currentUser) return { ok: false, error: 'Сначала войдите в профиль.' };
    const text = String(message || '').trim();
    if (!text.length) return { ok: false, error: 'Введите сообщение.' };
    if (text.length > 600) return { ok: false, error: 'Сообщение слишком длинное (макс. 600 символов).' };

    let res;
    try {
      res = await restFetch('chat_messages', {
        method: 'POST',
        headers: { 'Prefer': 'return=representation' },
        body: JSON.stringify({ user_id: currentUser.id, message: text })
      }, {
        timeouts: [5000, 7500],
        fallbackTimeouts: [5000, 7500],
        timeoutMsg: 'Таймаут отправки сообщения.'
      });
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Нет связи с сервером.' };
    }
    if (!res.ok) return { ok: false, error: parseRestError(res, 'Не удалось отправить сообщение') };
    const rows = tryParseJson(res.text) || [];
    if (rows[0]) {
      const created = {
        id: rows[0].id,
        isMine: true,
        isPinned: false,
        authorName: censorNickname(currentUser.displayName),
        authorAvatar: sanitizeAvatarUrl(currentUser.avatarUrl),
        authorIsAdmin: isAdmin(),
        message: String(rows[0].message || text),
        reactions: [],
        createdAt: rows[0].created_at || new Date().toISOString()
      };
      chatCache = [...chatCache, created];
      if (chatCache.length > 100) chatCache = chatCache.slice(-100);
      chatLatestAt = created.createdAt;
      markChatSeen();
      notifyChat();
    }
    return { ok: true };
  }

  async function toggleChatReaction(messageId, emoji) {
    if (!sb || !currentUser || !messageId || !CHAT_EMOJIS.includes(emoji)) {
      return { ok: false, error: 'Недопустимая реакция.' };
    }
    let res;
    try {
      res = await restFetch('rpc/toggle_chat_reaction', {
        method: 'POST',
        body: JSON.stringify({ p_message_id: messageId, p_emoji: emoji })
      }, {
        timeouts: [4500, 6500],
        fallbackTimeouts: [4500, 6500],
        timeoutMsg: 'Таймаут реакции.'
      });
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Нет связи с сервером.' };
    }
    if (!res.ok) return { ok: false, error: parseRestError(res, 'Не удалось поставить реакцию') };
    const body = tryParseJson(res.text) || {};
    const added = !!body.added;
    chatCache = chatCache.map(m => {
      if (m.id !== messageId) return m;
      const list = (m.reactions || []).slice();
      const idx = list.findIndex(r => r.emoji === emoji);
      if (added) {
        if (idx >= 0) list[idx] = { emoji, count: list[idx].count + 1, mine: true };
        else list.push({ emoji, count: 1, mine: true });
      } else if (idx >= 0) {
        const nextCount = list[idx].count - 1;
        if (nextCount <= 0) list.splice(idx, 1);
        else list[idx] = { emoji, count: nextCount, mine: false };
      }
      return Object.assign({}, m, { reactions: list });
    });
    notifyChat();
    return { ok: true, added };
  }

  async function adminTogglePinChat(messageId, pin) {
    if (!isAdmin() || !messageId) return { ok: false, error: 'Недостаточно прав.' };
    let res;
    try {
      res = await restFetch('rpc/admin_toggle_pin_chat', {
        method: 'POST',
        body: JSON.stringify({ target_id: messageId, pin: !!pin })
      }, {
        timeouts: [5000, 7500],
        fallbackTimeouts: [5000, 7500],
        timeoutMsg: 'Таймаут закрепления.'
      });
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Нет связи с сервером.' };
    }
    if (!res.ok) return { ok: false, error: parseRestError(res, 'Не удалось обновить закреп') };
    chatCache = chatCache.map(m => Object.assign({}, m, { isPinned: pin ? (m.id === messageId) : (m.id === messageId ? false : m.isPinned) }));
    const pm = chatCache.find(m => m.isPinned);
    chatPinned = pm ? { id: pm.id, authorName: pm.authorName, message: pm.message, createdAt: pm.createdAt } : null;
    notifyChat();
    notifyChatMeta();
    return { ok: true };
  }

  async function deleteChatMessage(id) {
    if (!sb || !currentUser || !id) return { ok: false, error: 'Не удалось удалить сообщение.' };
    let res;
    try {
      res = await restFetch(`chat_messages?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'Prefer': 'return=minimal' }
      }, {
        timeouts: [5000, 7500],
        fallbackTimeouts: [5000, 7500],
        timeoutMsg: 'Таймаут удаления сообщения.'
      });
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Нет связи с сервером.' };
    }
    if (!res.ok) return { ok: false, error: parseRestError(res, 'Не удалось удалить сообщение') };
    if (chatPinned && chatPinned.id === id) chatPinned = null;
    chatCache = chatCache.filter(m => m.id !== id);
    notifyChat();
    notifyChatMeta();
    return { ok: true };
  }

  // ===== Daily Challenge («Билет дня», deterministic per Moscow date) =====
  function getMoscowDay() {
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    } catch (e) {
      const d = new Date(Date.now() + 3 * 3600 * 1000);
      return d.toISOString().slice(0, 10);
    }
  }

  function hashDaySeed(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function seededRand(seedRef) {
    let t = (seedRef.s += 0x6D2B79F5) >>> 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function getDailyChallengeSpec(dayStr) {
    const day = dayStr || getMoscowDay();
    const list = window.THEORY_DATA || [];
    const sr = { s: hashDaySeed(`net-exam-daily:${day}`) };
    const topicIdx = list.length ? Math.floor(seededRand(sr) * list.length) : 0;
    const topic = list[topicIdx] || null;

    const prefixes = [25, 26, 27, 28, 29, 30, 22, 23];
    const prefix = prefixes[Math.floor(seededRand(sr) * prefixes.length)];
    let ipInt;
    if (prefix >= 24) {
      const o2 = 1 + Math.floor(seededRand(sr) * 250);
      const o3 = 1 + Math.floor(seededRand(sr) * 253);
      ipInt = ((192 << 24) | (168 << 16) | (o2 << 8) | o3) >>> 0;
    } else {
      const o2 = 16 + Math.floor(seededRand(sr) * 16);
      const o3 = 1 + Math.floor(seededRand(sr) * 253);
      const o4 = 1 + Math.floor(seededRand(sr) * 253);
      ipInt = ((172 << 24) | (o2 << 16) | (o3 << 8) | o4) >>> 0;
    }
    const maskInt = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    const netInt = (ipInt & maskInt) >>> 0;
    const size = Math.pow(2, 32 - prefix);
    const bcastInt = (netInt + size - 1) >>> 0;
    const toStr = v => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255].join('.');

    const blitz = {
      id: `daily-blitz-${day}`,
      ip: toStr(ipInt),
      prefix,
      hard: prefix < 24,
      mask: toStr(maskInt),
      net: toStr(netInt),
      first: toStr((netInt + 1) >>> 0),
      last: toStr((bcastInt - 1) >>> 0),
      broadcast: toStr(bcastInt),
      size,
      usableHosts: size - 2
    };
    return { day, topic, blitz };
  }

  async function refreshDailyChallenge(dayStr) {
    if (!sb || !currentUser) {
      dailyCache = [];
      return [];
    }
    if (dailyPromise) return dailyPromise;
    const day = dayStr || getMoscowDay();
    const myEpoch = authEpoch;
    dailyLoading = true;
    dailyError = '';
    notifyDaily();
    dailyPromise = (async () => {
      const res = await restFetch('rpc/get_daily_challenge', {
        method: 'POST',
        body: JSON.stringify({ p_day: day })
      }, {
        timeouts: [4500, 6500],
        fallbackTimeouts: [4500, 6500],
        timeoutMsg: 'Таймаут загрузки билета дня.'
      });
      if (!res.ok) throw new Error(parseRestError(res, 'Ошибка загрузки билета дня'));
      const rows = tryParseJson(res.text) || [];
      if (myEpoch !== authEpoch || !currentUser) return [];
      dailyCache = rows.map(r => ({
        rank: Number(r.rank) || 0,
        userId: r.user_id || null,
        displayName: censorNickname(r.display_name || 'Участник'),
        avatarUrl: sanitizeAvatarUrl(r.avatar_url),
        isMe: !!r.is_me,
        openPct: Number(r.open_pct) || 0,
        blitzOk: !!r.blitz_ok,
        score: Number(r.score) || 0,
        completedAt: r.completed_at || null
      }));
      dailyError = '';
      return dailyCache;
    })();
    try {
      return await dailyPromise;
    } catch (err) {
      if (myEpoch === authEpoch) dailyError = err && err.message ? err.message : 'Ошибка загрузки билета дня.';
      throw err;
    } finally {
      dailyPromise = null;
      dailyLoading = false;
      notifyDaily();
    }
  }

  async function submitDailyChallenge(dayStr, topicId, openPct, blitzOk) {
    if (!sb || !currentUser) return { ok: false, error: 'Сначала войдите в профиль.' };
    const day = dayStr || getMoscowDay();
    const clampedOpen = Math.max(0, Math.min(100, Math.round(Number(openPct) || 0)));
    const bOk = !!blitzOk;
    // score строго в [0..100] согласно CHECK-ограничению БД
    const newScore = Math.max(0, Math.min(100, Math.round(clampedOpen * 0.65 + (bOk ? 35 : 0))));
    const prevMine = dailyCache.find(r => r.isMe);
    if (prevMine && prevMine.score > newScore) {
      return { ok: true, score: prevMine.score, keptBest: true };
    }

    let res;
    try {
      res = await restFetch('daily_challenge_results?on_conflict=day,user_id', {
        method: 'POST',
        headers: { 'Prefer': 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({
          day,
          user_id: currentUser.id,
          topic_id: Number(topicId),
          open_pct: clampedOpen,
          blitz_ok: bOk,
          score: newScore,
          completed_at: new Date().toISOString()
        })
      }, {
        timeouts: [5000, 7500],
        fallbackTimeouts: [5000, 7500],
        timeoutMsg: 'Таймаут сохранения результата билета дня.'
      });
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Нет связи с сервером.' };
    }
    if (!res.ok) return { ok: false, error: parseRestError(res, 'Не удалось сохранить результат') };
    await refreshDailyChallenge(day).catch(() => {});
    return { ok: true, score: newScore, keptBest: false };
  }

  // ===== Duels & Elo Rating API (server-timed, atomic Elo in Postgres) =====
  function getDuelRankTier(rating) {
    const r = Number(rating) || 1000;
    if (r >= 1500) return { id: 'legend', icon: '👑', label: 'Легенда', color: '#7c3aed' };
    if (r >= 1350) return { id: 'diamond', icon: '🔷', label: 'Алмаз', color: '#2563eb' };
    if (r >= 1200) return { id: 'platinum', icon: '💎', label: 'Платина', color: '#0891b2' };
    if (r >= 1050) return { id: 'gold', icon: '🥇', label: 'Золото', color: '#ca8a04' };
    if (r >= 900) return { id: 'silver', icon: '🥈', label: 'Серебро', color: '#64748b' };
    return { id: 'bronze', icon: '🥉', label: 'Бронза', color: '#b45309' };
  }

  function buildDuelSubnetProblem(seed) {
    const sr = { s: hashDaySeed(`net-exam-duel:${seed || 'default'}`) };
    const prefixes = [25, 26, 27, 28, 29, 30, 21, 22, 23];
    const prefix = prefixes[Math.floor(seededRand(sr) * prefixes.length)];
    let ipInt;
    if (prefix >= 24) {
      const o2 = 1 + Math.floor(seededRand(sr) * 250);
      const o3 = 1 + Math.floor(seededRand(sr) * 253);
      ipInt = ((192 << 24) | (168 << 16) | (o2 << 8) | o3) >>> 0;
    } else {
      const o2 = 16 + Math.floor(seededRand(sr) * 16);
      const o3 = 1 + Math.floor(seededRand(sr) * 253);
      const o4 = 1 + Math.floor(seededRand(sr) * 253);
      ipInt = ((172 << 24) | (o2 << 16) | (o3 << 8) | o4) >>> 0;
    }
    const maskInt = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    const netInt = (ipInt & maskInt) >>> 0;
    const size = Math.pow(2, 32 - prefix);
    const bcastInt = (netInt + size - 1) >>> 0;
    const toStr = v => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255].join('.');
    return {
      id: `duel-subnet-${seed}`,
      ip: toStr(ipInt),
      prefix,
      hard: prefix < 24,
      mask: toStr(maskInt),
      net: toStr(netInt),
      first: toStr((netInt + 1) >>> 0),
      last: toStr((bcastInt - 1) >>> 0),
      broadcast: toStr(bcastInt),
      size,
      usableHosts: size - 2
    };
  }

  function mapDuelSide(s) {
    if (!s || typeof s !== 'object') return null;
    return {
      userId: s.user_id || null,
      name: censorNickname(s.name || 'Игрок'),
      avatarUrl: sanitizeAvatarUrl(s.avatar_url),
      rating: Number(s.rating) || 1000,
      eloDelta: s.elo_delta === null || s.elo_delta === undefined ? null : Number(s.elo_delta),
      isMe: !!s.is_me,
      started: !!s.started,
      startedAt: s.started_at || null,
      submitted: !!s.submitted,
      score: s.score === null || s.score === undefined ? null : Number(s.score),
      solved: s.solved === null || s.solved === undefined ? null : !!s.solved,
      timeMs: s.time_ms === null || s.time_ms === undefined ? null : Number(s.time_ms),
      summary: s.summary || ''
    };
  }

  function mapDuel(d) {
    if (!d || typeof d !== 'object') return null;
    return {
      id: d.id,
      roomCode: d.room_code || null,
      mode: d.mode || 'subnet',
      challengeKey: d.challenge_key || '',
      seed: d.seed || '',
      isPrivate: !!d.is_private,
      status: d.status || 'waiting',
      mySide: d.my_side || null,
      winnerSide: d.winner_side || null,
      createdAt: d.created_at || null,
      acceptedAt: d.accepted_at || null,
      finishedAt: d.finished_at || null,
      expiresAt: d.expires_at || null,
      challenger: mapDuelSide(d.challenger),
      opponent: mapDuelSide(d.opponent)
    };
  }

  async function refreshDuelsOverview(silent = false) {
    if (!sb || !currentUser) {
      duelsOverview = { myStats: Object.assign({}, EMPTY_DUEL_STATS), openCount: 0, openDuels: [], myDuels: [], leaderboard: [] };
      return duelsOverview;
    }
    if (duelsPromise) return duelsPromise;
    const myEpoch = authEpoch;
    if (!silent) {
      duelsLoading = true;
      duelsError = '';
      notifyDuels();
    }
    duelsPromise = (async () => {
      const res = await restFetch('rpc/get_duels_overview', {
        method: 'POST',
        body: '{}'
      }, {
        timeouts: [4500, 6500],
        fallbackTimeouts: [4500, 6500],
        timeoutMsg: 'Таймаут загрузки дуэлей.'
      });
      if (!res.ok) throw new Error(parseRestError(res, 'Ошибка загрузки дуэлей'));
      const b = tryParseJson(res.text) || {};
      if (myEpoch !== authEpoch || !currentUser) return duelsOverview;
      const ms = b.my_stats || {};
      duelsOverview = {
        myStats: {
          rating: Number(ms.rating) || 1000,
          peakRating: Number(ms.peak_rating) || 1000,
          wins: Number(ms.wins) || 0,
          losses: Number(ms.losses) || 0,
          draws: Number(ms.draws) || 0,
          streak: Number(ms.streak) || 0,
          bestStreak: Number(ms.best_streak) || 0
        },
        openCount: Number(b.open_count) || 0,
        openDuels: Array.isArray(b.open_duels) ? b.open_duels.map(mapDuel).filter(Boolean) : [],
        myDuels: Array.isArray(b.my_duels) ? b.my_duels.map(mapDuel).filter(Boolean) : [],
        leaderboard: Array.isArray(b.leaderboard) ? b.leaderboard.map(r => ({
          rank: Number(r.rank) || 0,
          userId: r.user_id || null,
          displayName: censorNickname(r.display_name || 'Игрок'),
          avatarUrl: sanitizeAvatarUrl(r.avatar_url),
          isMe: !!r.is_me,
          rating: Number(r.rating) || 1000,
          peakRating: Number(r.peak_rating) || 1000,
          wins: Number(r.wins) || 0,
          losses: Number(r.losses) || 0,
          draws: Number(r.draws) || 0,
          streak: Number(r.streak) || 0,
          bestStreak: Number(r.best_streak) || 0
        })) : []
      };
      duelsError = '';
      return duelsOverview;
    })();
    try {
      return await duelsPromise;
    } catch (err) {
      if (myEpoch === authEpoch && !silent) duelsError = err && err.message ? err.message : 'Ошибка загрузки дуэлей.';
      throw err;
    } finally {
      duelsPromise = null;
      duelsLoading = false;
      notifyDuels();
    }
  }

  async function callDuelRpc(fnName, body, fallbackErr) {
    if (!sb || !currentUser) return { ok: false, error: 'Сначала войдите в профиль.' };
    let res;
    try {
      res = await restFetch(`rpc/${fnName}`, {
        method: 'POST',
        body: JSON.stringify(body || {})
      }, {
        timeouts: [5000, 7500],
        fallbackTimeouts: [5000, 7500],
        timeoutMsg: 'Таймаут запроса дуэли.'
      });
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Нет связи с сервером.' };
    }
    if (!res.ok) return { ok: false, error: parseRestError(res, fallbackErr) };
    const data = tryParseJson(res.text);
    return { ok: true, duel: data && data.id ? mapDuel(data) : null, raw: data };
  }

  async function createDuel(mode, isPrivate) {
    const res = await callDuelRpc('create_duel', { p_mode: mode || 'mix', p_is_private: !!isPrivate }, 'Не удалось создать дуэль');
    if (res.ok) refreshDuelsOverview(true).catch(() => {});
    return res;
  }

  async function acceptDuel(duelId) {
    const res = await callDuelRpc('accept_duel', { p_duel_id: duelId }, 'Не удалось принять дуэль');
    if (res.ok) refreshDuelsOverview(true).catch(() => {});
    return res;
  }

  async function joinDuelByCode(code) {
    const res = await callDuelRpc('join_duel_by_code', { p_code: String(code || '').trim().toUpperCase() }, 'Не удалось найти дуэль по коду');
    if (res.ok) refreshDuelsOverview(true).catch(() => {});
    return res;
  }

  async function startDuelAttempt(duelId) {
    return callDuelRpc('start_duel_attempt', { p_duel_id: duelId }, 'Не удалось начать дуэль');
  }

  async function submitDuelAttempt(duelId, score, solved, summary) {
    const res = await callDuelRpc('submit_duel_attempt', {
      p_duel_id: duelId,
      p_score: Math.max(0, Math.min(100, Math.round(Number(score) || 0))),
      p_solved: !!solved,
      p_summary: String(summary || '').slice(0, 240)
    }, 'Не удалось отправить результат');
    if (res.ok) refreshDuelsOverview(true).catch(() => {});
    return res;
  }

  async function cancelDuel(duelId) {
    const res = await callDuelRpc('cancel_duel', { p_duel_id: duelId }, 'Не удалось отменить дуэль');
    if (res.ok) refreshDuelsOverview(true).catch(() => {});
    return res;
  }

  async function getDuelDetail(duelId) {
    return callDuelRpc('get_duel_detail', { p_duel_id: duelId }, 'Не удалось загрузить дуэль');
  }

  // ===== Direct Messages (DM), Directory, Public Profiles & Admin DM Reader =====
  function dmPairKey(a, b) {
    return [String(a || ''), String(b || '')].sort().join('::');
  }

  async function refreshDmUnreadCount() {
    if (!sb || !currentUser) { dmUnreadCount = 0; return 0; }
    const myEpoch = authEpoch;
    try {
      const res = await restFetch('rpc/get_dm_unread_count', { method: 'POST', body: '{}' }, {
        timeouts: [4000, 6000],
        fallbackTimeouts: [4000, 6000],
        timeoutMsg: 'Таймаут счётчика ЛС.'
      });
      if (!res.ok) return dmUnreadCount;
      const val = tryParseJson(res.text);
      if (myEpoch !== authEpoch || !currentUser) return 0;
      if (typeof val === 'number') {
        dmUnreadCount = val;
        notifyDm();
      }
      return dmUnreadCount;
    } catch (e) {
      return dmUnreadCount;
    }
  }

  async function refreshDirectoryUsers() {
    if (!sb || !currentUser) { directoryUsersCache = []; return []; }
    const myEpoch = authEpoch;
    const res = await restFetch('rpc/get_directory_users', { method: 'POST', body: '{}' }, {
      timeouts: [4500, 6500],
      fallbackTimeouts: [4500, 6500],
      timeoutMsg: 'Таймаут списка участников.'
    });
    if (!res.ok) throw new Error(parseRestError(res, 'Не удалось загрузить участников'));
    const rows = tryParseJson(res.text) || [];
    if (myEpoch !== authEpoch || !currentUser) return [];
    directoryUsersCache = rows.map(u => ({
      userId: u.user_id,
      displayName: censorNickname(u.display_name || 'Участник'),
      avatarUrl: sanitizeAvatarUrl(u.avatar_url),
      isAdmin: !!u.is_admin,
      isOnline: !!u.is_online,
      isMe: u.user_id === currentUser.id
    }));
    notifyDm();
    return directoryUsersCache;
  }

  async function refreshDmThreads(silent = false) {
    if (!sb || !currentUser) { dmThreadsCache = []; return []; }
    const myEpoch = authEpoch;
    if (!silent) { dmLoading = true; dmError = ''; notifyDm(); }
    try {
      const res = await restFetch('rpc/get_dm_threads', { method: 'POST', body: '{}' }, {
        timeouts: [4500, 6500],
        fallbackTimeouts: [4500, 6500],
        timeoutMsg: 'Таймаут загрузки диалогов.'
      });
      if (!res.ok) throw new Error(parseRestError(res, 'Ошибка загрузки диалогов'));
      const rows = tryParseJson(res.text) || [];
      if (myEpoch !== authEpoch || !currentUser) return [];
      dmThreadsCache = rows.map(t => ({
        peerId: t.peer_id,
        peerName: censorNickname(t.peer_name || 'Участник'),
        peerAvatar: sanitizeAvatarUrl(t.peer_avatar),
        peerIsAdmin: !!t.peer_is_admin,
        peerOnline: !!t.peer_online,
        lastMessage: String(t.last_message || ''),
        lastAt: t.last_at || null,
        lastFromMe: !!t.last_from_me,
        unreadCount: Number(t.unread_count) || 0
      }));
      dmUnreadCount = dmThreadsCache.reduce((sum, t) => sum + t.unreadCount, 0);
      dmError = '';
      return dmThreadsCache;
    } catch (e) {
      if (myEpoch === authEpoch && !silent) dmError = e && e.message ? e.message : 'Ошибка загрузки диалогов.';
      throw e;
    } finally {
      dmLoading = false;
      notifyDm();
    }
  }

  async function refreshDmMessages(peerId, silent = false) {
    if (!sb || !currentUser || !peerId) return [];
    const myEpoch = authEpoch;
    if (!silent) { dmLoading = true; dmError = ''; notifyDm(); }
    try {
      const res = await restFetch('rpc/get_dm_messages', {
        method: 'POST',
        body: JSON.stringify({ p_peer_id: peerId, p_limit: 100 })
      }, {
        timeouts: [4500, 6500],
        fallbackTimeouts: [4500, 6500],
        timeoutMsg: 'Таймаут загрузки переписки.'
      });
      if (!res.ok) throw new Error(parseRestError(res, 'Ошибка загрузки сообщений'));
      const rows = tryParseJson(res.text) || [];
      if (myEpoch !== authEpoch || !currentUser) return [];
      dmMessagesCache[peerId] = rows.map(m => ({
        id: m.id,
        isMine: !!m.is_mine,
        senderId: m.sender_id,
        senderName: censorNickname(m.sender_name || 'Участник'),
        senderAvatar: sanitizeAvatarUrl(m.sender_avatar),
        senderIsAdmin: !!m.sender_is_admin,
        message: String(m.message || ''),
        readAt: m.read_at || null,
        createdAt: m.created_at || null
      }));
      // Обновляем локальный счётчик непрочитанных по этому диалогу
      dmThreadsCache = dmThreadsCache.map(t => t.peerId === peerId ? Object.assign({}, t, { unreadCount: 0 }) : t);
      dmUnreadCount = dmThreadsCache.reduce((sum, t) => sum + t.unreadCount, 0);
      dmError = '';
      return dmMessagesCache[peerId];
    } catch (e) {
      if (myEpoch === authEpoch && !silent) dmError = e && e.message ? e.message : 'Ошибка загрузки переписки.';
      throw e;
    } finally {
      dmLoading = false;
      notifyDm();
    }
  }

  async function sendDm(recipientId, message) {
    if (!sb || !currentUser) return { ok: false, error: 'Сначала войдите в профиль.' };
    const text = String(message || '').trim();
    if (!text) return { ok: false, error: 'Введите сообщение.' };
    if (text.length > 1000) return { ok: false, error: 'Сообщение слишком длинное (макс. 1000 символов).' };
    let res;
    try {
      res = await restFetch('rpc/send_dm', {
        method: 'POST',
        body: JSON.stringify({ p_recipient_id: recipientId, p_message: text })
      }, {
        timeouts: [5000, 7500],
        fallbackTimeouts: [5000, 7500],
        timeoutMsg: 'Таймаут отправки сообщения.'
      });
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Нет связи с сервером.' };
    }
    if (!res.ok) return { ok: false, error: parseRestError(res, 'Не удалось отправить сообщение') };
    const row = tryParseJson(res.text);
    if (row && row.id) {
      const msg = {
        id: row.id,
        isMine: true,
        senderId: currentUser.id,
        senderName: censorNickname(currentUser.displayName),
        senderAvatar: sanitizeAvatarUrl(currentUser.avatarUrl),
        senderIsAdmin: isAdmin(),
        message: String(row.message || text),
        readAt: row.read_at || null,
        createdAt: row.created_at || new Date().toISOString()
      };
      const cur = dmMessagesCache[recipientId] || [];
      dmMessagesCache[recipientId] = [...cur, msg];
      notifyDm();
      refreshDmThreads(true).catch(() => {});
    }
    return { ok: true };
  }

  async function deleteDm(messageId, peerId) {
    if (!sb || !currentUser || !messageId) return { ok: false, error: 'Не удалось удалить сообщение.' };
    let res;
    try {
      res = await restFetch('rpc/delete_dm', {
        method: 'POST',
        body: JSON.stringify({ p_message_id: messageId })
      }, {
        timeouts: [5000, 7500],
        fallbackTimeouts: [5000, 7500],
        timeoutMsg: 'Таймаут удаления.'
      });
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Нет связи с сервером.' };
    }
    if (!res.ok) return { ok: false, error: parseRestError(res, 'Не удалось удалить сообщение') };
    if (peerId && dmMessagesCache[peerId]) {
      dmMessagesCache[peerId] = dmMessagesCache[peerId].filter(m => m.id !== messageId);
    }
    notifyDm();
    refreshDmThreads(true).catch(() => {});
    return { ok: true };
  }

  async function adminRefreshDmThreads() {
    if (!sb || !isAdmin()) { adminDmThreadsCache = []; return []; }
    const myEpoch = authEpoch;
    adminDmLoading = true;
    adminDmError = '';
    notifyAdminDm();
    try {
      const res = await restFetch('rpc/admin_get_dm_threads', { method: 'POST', body: '{}' }, {
        timeouts: [4500, 6500],
        fallbackTimeouts: [4500, 6500],
        timeoutMsg: 'Таймаут загрузки личных чатов.'
      });
      if (!res.ok) throw new Error(parseRestError(res, 'Ошибка загрузки личных чатов'));
      const rows = tryParseJson(res.text) || [];
      if (myEpoch !== authEpoch || !isAdmin()) return [];
      adminDmThreadsCache = rows.map(t => ({
        userAId: t.user_a_id,
        userAName: censorNickname(t.user_a_name || 'Участник'),
        userAAvatar: sanitizeAvatarUrl(t.user_a_avatar),
        userBId: t.user_b_id,
        userBName: censorNickname(t.user_b_name || 'Участник'),
        userBAvatar: sanitizeAvatarUrl(t.user_b_avatar),
        msgCount: Number(t.msg_count) || 0,
        lastMessage: String(t.last_message || ''),
        lastAt: t.last_at || null
      }));
      adminDmError = '';
      return adminDmThreadsCache;
    } catch (e) {
      if (myEpoch === authEpoch) adminDmError = e && e.message ? e.message : 'Ошибка загрузки переписок.';
      throw e;
    } finally {
      adminDmLoading = false;
      notifyAdminDm();
    }
  }

  async function adminRefreshDmMessages(userA, userB) {
    if (!sb || !isAdmin() || !userA || !userB) return [];
    const myEpoch = authEpoch;
    adminDmLoading = true;
    adminDmError = '';
    notifyAdminDm();
    try {
      const res = await restFetch('rpc/admin_get_dm_messages', {
        method: 'POST',
        body: JSON.stringify({ p_user_a: userA, p_user_b: userB, p_limit: 200 })
      }, {
        timeouts: [4500, 6500],
        fallbackTimeouts: [4500, 6500],
        timeoutMsg: 'Таймаут загрузки переписки.'
      });
      if (!res.ok) throw new Error(parseRestError(res, 'Ошибка загрузки переписки'));
      const rows = tryParseJson(res.text) || [];
      if (myEpoch !== authEpoch || !isAdmin()) return [];
      const key = dmPairKey(userA, userB);
      adminDmMessagesCache[key] = rows.map(m => ({
        id: m.id,
        senderId: m.sender_id,
        senderName: censorNickname(m.sender_name || 'Участник'),
        senderAvatar: sanitizeAvatarUrl(m.sender_avatar),
        recipientName: censorNickname(m.recipient_name || 'Участник'),
        message: String(m.message || ''),
        readAt: m.read_at || null,
        createdAt: m.created_at || null
      }));
      adminDmError = '';
      return adminDmMessagesCache[key];
    } catch (e) {
      if (myEpoch === authEpoch) adminDmError = e && e.message ? e.message : 'Ошибка загрузки переписки.';
      throw e;
    } finally {
      adminDmLoading = false;
      notifyAdminDm();
    }
  }

  async function fetchPublicProfile(userId) {
    if (!sb || !currentUser || !userId) return { ok: false, error: 'Профиль недоступен.' };
    let res;
    try {
      res = await restFetch('rpc/get_public_profile', {
        method: 'POST',
        body: JSON.stringify({ p_user_id: userId })
      }, {
        timeouts: [5000, 7500],
        fallbackTimeouts: [5000, 7500],
        timeoutMsg: 'Таймаут загрузки профиля.'
      });
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Нет связи с сервером.' };
    }
    if (!res.ok) return { ok: false, error: parseRestError(res, 'Не удалось загрузить профиль') };
    const p = tryParseJson(res.text);
    if (!p || !p.user_id) return { ok: false, error: 'Профиль не найден.' };
    const d = p.duels || {};
    return {
      ok: true,
      profile: {
        userId: p.user_id,
        displayName: censorNickname(p.display_name || 'Участник'),
        avatarUrl: sanitizeAvatarUrl(p.avatar_url),
        isAdmin: !!p.is_admin,
        isMe: !!p.is_me,
        canViewAnswers: !!p.can_view_answers,
        createdAt: p.created_at || null,
        lastSeenAt: p.last_seen_at || null,
        isOnline: !!p.is_online,
        overall: Number(p.overall) || 0,
        theoryPct: Number(p.theory_pct) || 0,
        covered: Number(p.covered) || 0,
        practicalSolved: Number(p.practical_solved) || 0,
        customSolved: Number(p.custom_solved) || 0,
        cliSolved: Number(p.cli_solved) || 0,
        bugsSolved: Number(p.bugs_solved) || 0,
        fcKnown: Number(p.fc_known) || 0,
        examsCount: Number(p.exams_count) || 0,
        bestExamPct: p.best_exam_pct === null || p.best_exam_pct === undefined ? null : Number(p.best_exam_pct),
        openAttempts: Number(p.open_attempts) || 0,
        blitzCount: Number(p.blitz_count) || 0,
        randomPracticalCount: Number(p.random_practical_count) || 0,
        reviewsCount: Number(p.reviews_count) || 0,
        lbRank: p.lb_rank ? Number(p.lb_rank) : null,
        topics: Array.isArray(p.topics) ? p.topics.map(t => ({
          id: Number(t.id),
          pct: t.pct === null || t.pct === undefined ? null : Number(t.pct),
          status: t.status || 'none',
          openPct: t.open_pct === null || t.open_pct === undefined ? null : Number(t.open_pct),
          openBest: t.open_best === null || t.open_best === undefined ? null : Number(t.open_best),
          openAttempts: Number(t.open_attempts) || 0,
          quizCorrect: Number(t.quiz_correct) || 0,
          quizTotal: Number(t.quiz_total) || 0,
          selfRating: t.self_rating || null,
          hasAnswer: !!t.has_answer,
          answer: typeof t.answer === 'string' ? t.answer : null
        })) : [],
        duels: {
          rating: Number(d.rating) || 1000,
          peakRating: Number(d.peak_rating) || 1000,
          wins: Number(d.wins) || 0,
          losses: Number(d.losses) || 0,
          draws: Number(d.draws) || 0,
          streak: Number(d.streak) || 0,
          bestStreak: Number(d.best_streak) || 0
        }
      }
    };
  }

  // ===== Leaderboard API (server-side SECURITY DEFINER RPC, zero PII leak) =====
  async function refreshLeaderboard() {
    if (!sb || !currentUser) {
      leaderboardCache = [];
      leaderboardLoading = false;
      leaderboardError = '';
      return [];
    }
    if (leaderboardPromise) return leaderboardPromise;

    const myEpoch = authEpoch;
    leaderboardLoading = true;
    leaderboardError = '';
    notifyLeaderboard();
    leaderboardPromise = (async () => {
      const res = await restFetch('rpc/get_leaderboard', {
        method: 'POST',
        body: '{}'
      }, {
        timeouts: [4000, 6000, 9000],
        timeoutMsg: 'Таймаут загрузки таблицы лидеров'
      });
      if (!res.ok) {
        throw new Error(parseRestError(res, 'Ошибка загрузки таблицы лидеров'));
      }
      const rows = tryParseJson(res.text) || [];
      if (myEpoch !== authEpoch || !currentUser) return [];

      leaderboardCache = rows.map(r => ({
        rank: Number(r.rank) || 0,
        userId: r.user_id || null,
        displayName: censorNickname(r.display_name || 'Участник'),
        avatarUrl: sanitizeAvatarUrl(r.avatar_url),
        isAdmin: !!r.is_admin,
        isMe: !!r.is_me,
        overall: Number(r.overall) || 0,
        theoryPct: Number(r.theory_pct) || 0,
        covered: Number(r.covered) || 0,
        practicalSolved: Number(r.practical_solved) || 0,
        cliSolved: Number(r.cli_solved) || 0,
        fcKnown: Number(r.fc_known) || 0,
        examsCount: Number(r.exams_count) || 0,
        bestExamPct: r.best_exam_pct === null || r.best_exam_pct === undefined ? null : Number(r.best_exam_pct),
        randomPracticalCount: Number(r.random_practical_count) || 0,
        updatedAt: r.updated_at || null
      }));
      leaderboardError = '';
      return leaderboardCache;
    })();

    try {
      return await leaderboardPromise;
    } catch (err) {
      if (myEpoch === authEpoch) {
        leaderboardError = err && err.message ? err.message : 'Ошибка загрузки таблицы лидеров';
      }
      throw err;
    } finally {
      leaderboardPromise = null;
      leaderboardLoading = false;
      notifyLeaderboard();
    }
  }

  async function adminCreateUser(username, password) {
    if (!isAdmin()) return { ok: false, error: 'Недостаточно прав.' };
    if (isBadNickname(username)) {
      return { ok: false, error: 'Недопустимое имя пользователя — уберите нецензурные выражения.' };
    }
    const res = await callEdgeFunction({ action: 'admin_create_user', username, password }, true);
    if (!res.ok) return res;
    await adminRefreshUsers();
    return { ok: true, user: { id: res.userId, key: res.usernameKey, displayName: res.displayName } };
  }

  async function adminResetPassword(userId, newPassword) {
    if (!isAdmin()) return { ok: false, error: 'Недостаточно прав.' };
    return callEdgeFunction({ action: 'admin_reset_password', userId, password: newPassword }, true);
  }

  async function adminDeleteUser(userId) {
    if (!isAdmin()) return { ok: false, error: 'Недостаточно прав.' };
    const res = await callEdgeFunction({ action: 'admin_delete_user', userId }, true);
    if (!res.ok) return res;
    await adminRefreshUsers();
    return { ok: true };
  }

  function adminExportAll() {
    if (!isAdmin()) return '[]';
    return JSON.stringify(adminUsersCache, null, 2);
  }

  // ===== Scoring helpers =====
  function computeTopicScoreFor(data, topicId) {
    const os = data.openStats && data.openStats[topicId];
    const qs = data.quizStats && data.quizStats[topicId];
    const rating = (data.selfRatings && data.selfRatings[topicId]) || null;
    const ratingMap = { weak: 25, mid: 60, good: 100 };

    const openPct = os && os.attempts > 0 ? os.lastPct : null;
    const quizPct = qs && qs.total > 0 ? Math.round((qs.correct / qs.total) * 100) : null;

    let pct = null;
    if (openPct !== null && rating) {
      pct = Math.round(openPct * 0.65 + ratingMap[rating] * 0.35);
    } else if (openPct !== null) {
      pct = openPct;
    } else if (rating && quizPct !== null) {
      pct = Math.round(ratingMap[rating] * 0.60 + quizPct * 0.40);
    } else if (rating) {
      pct = ratingMap[rating];
    } else if (quizPct !== null) {
      pct = quizPct;
    }

    let status = 'none';
    if (pct !== null) {
      if (pct >= 75) status = 'good';
      else if (pct >= 45) status = 'mid';
      else status = 'weak';
    }

    return {
      pct, status, openPct,
      openAttempts: os ? os.attempts : 0,
      quizPct, rating,
      attempts: qs ? qs.total : 0,
      correct: qs ? qs.correct : 0
    };
  }

  function computeReadinessFor(data) {
    const theoryList = window.THEORY_DATA || [];
    const practicalList = window.PRACTICAL_DATA ? window.PRACTICAL_DATA.problems : [];
    const cliList = window.CLI_LABS || [];
    const fcList = window.FLASHCARDS_DATA || [];

    let theorySum = 0, covered = 0, weakCount = 0, midCount = 0, goodCount = 0;
    theoryList.forEach(t => {
      const s = computeTopicScoreFor(data, t.id);
      if (s.pct !== null) { covered++; theorySum += s.pct; }
      if (s.status === 'good') goodCount++;
      else if (s.status === 'mid') midCount++;
      else if (s.status === 'weak') weakCount++;
    });

    const theoryAvg = theoryList.length ? theorySum / theoryList.length : 0;
    const pSolved = practicalList.filter(p => data.practicalSolved && data.practicalSolved[p.id] && data.practicalSolved[p.id].solved).length;
    const pPct = practicalList.length ? (pSolved / practicalList.length) * 100 : 0;
    const cSolved = cliList.filter(l => data.cliCompleted && data.cliCompleted[l.id] && data.cliCompleted[l.id].completed).length;
    const cPct = cliList.length ? (cSolved / cliList.length) * 100 : 0;
    const fcKnown = fcList.filter(c => data.flashcards && data.flashcards[c.id] === 'good').length;
    const bugsList = window.CONFIG_BUGS || [];
    const bugsSolved = bugsList.filter(b => data.configBugsSolved && data.configBugsSolved[b.id] && data.configBugsSolved[b.id].solved).length;
    const customList = (window.PRACTICAL_DATA && Array.isArray(window.PRACTICAL_DATA.customProblems)) ? window.PRACTICAL_DATA.customProblems : [];
    const customSolved = customList.filter(p => data.practicalSolved && data.practicalSolved[p.id] && data.practicalSolved[p.id].solved).length;

    const overall = Math.round(theoryAvg * 0.65 + pPct * 0.25 + cPct * 0.10);
    const activeQuizIds = new Set((window.QUIZ_DATA || []).map(q => q.id));
    const mistakesCount = (data.mistakes || []).filter(id => activeQuizIds.has(id)).length;
    const history = data.examHistory || [];
    const bestExamPct = history.length ? Math.max(...history.map(h => h.pct || 0)) : null;
    const avgExamPct = history.length ? Math.round(history.reduce((a, h) => a + (h.pct || 0), 0) / history.length) : null;

    return {
      overall,
      theoryPct: Math.round(theoryAvg),
      covered,
      totalTheory: theoryList.length,
      weakCount,
      midCount,
      goodCount,
      practicalSolved: pSolved,
      totalPractical: practicalList.length,
      customSolved,
      totalCustom: customList.length,
      cliSolved: cSolved,
      totalCli: cliList.length,
      bugsSolved,
      totalBugs: bugsList.length,
      fcKnown,
      totalFc: fcList.length,
      examsCount: history.length,
      bestExamPct,
      avgExamPct,
      mistakesCount
    };
  }

  function computeAchievementsFor(data, lbRank) {
    const r = computeReadinessFor(data || DEFAULT_DATA);
    const openAttempts = Object.values((data && data.openStats) || {}).reduce((acc, s) => acc + (s && s.attempts ? s.attempts : 0), 0);
    const blitzCount = Number((data && data.blitzSubnetCount) || 0);
    return [
      { id: 'first_open', icon: '🎯', title: 'Первый ответ', desc: 'Проверить суть хотя бы в 1 билете', unlocked: openAttempts >= 1 },
      { id: 'all_theory', icon: '📚', title: 'Знаток теории', desc: `Разобрать все ${r.totalTheory} билетов`, unlocked: r.totalTheory > 0 && r.covered >= r.totalTheory },
      { id: 'all_pdf', icon: '🧮', title: 'Мастер подсетей', desc: `Решить все ${r.totalPractical} официальных задач`, unlocked: r.totalPractical > 0 && r.practicalSolved >= r.totalPractical },
      { id: 'all_custom', icon: '🧩', title: 'Вне программы', desc: `Решить все ${r.totalCustom} авторских задач (П7–П14)`, unlocked: r.totalCustom > 0 && r.customSolved >= r.totalCustom },
      { id: 'blitz_5', icon: '⚡', title: 'Блиц-молния', desc: 'Решить 5+ задач блица IP/CIDR', unlocked: blitzCount >= 5 },
      { id: 'all_cli', icon: '💻', title: 'Админ Cisco IOS', desc: `Пройти все ${r.totalCli} CLI-лабораторных`, unlocked: r.totalCli > 0 && r.cliSolved >= r.totalCli },
      { id: 'bugs_5', icon: '🕵️', title: 'Охотник на баги', desc: 'Найти ошибку в 5+ конфигах Cisco', unlocked: r.bugsSolved >= 5 },
      { id: 'perfect_100', icon: '💯', title: 'Абсолют 100%', desc: 'Достигнуть честной готовности 100%', unlocked: r.overall >= 100 },
      { id: 'crown', icon: '👑', title: 'Корона лидера', desc: 'Занять 1-е место в таблице лидеров', unlocked: lbRank === 1 && r.overall > 0 }
    ];
  }

  function currentData() {
    return currentUser ? currentUser.data : clone(DEFAULT_DATA);
  }

  window.Store = {
    isCloud: true,
    init,
    onSyncChange: fn => { syncListeners.push(fn); },
    onHydrate: fn => { hydrateListeners.push(fn); },
    onAdminChange: fn => { adminListeners.push(fn); },
    isHydrated: () => progressHydrated,
    isAdminLoading: () => adminLoading,
    getAdminError: () => adminError,
    getLastSyncError: () => lastSyncError,
    flushSave,
    // Auth
    isAuthenticated: () => !!currentUser,
    getUser: () => currentUser,
    isAdmin,
    login,
    register,
    logout,
    changePassword,
    changeNickname,
    // Avatars
    AVATAR_PRESETS,
    sanitizeAvatarUrl,
    updateAvatar,
    adminClearAvatar,
    // Feedback
    getMyFeedback: () => feedbackMineCache.slice(),
    isMyFeedbackLoading: () => feedbackMineLoading,
    getMyFeedbackError: () => feedbackMineError,
    refreshMyFeedback,
    sendFeedback,
    getUnreadUserRepliesCount,
    markUserRepliesSeen,
    adminGetFeedback: () => feedbackAdminCache.slice(),
    isAdminFeedbackLoading: () => feedbackAdminLoading,
    getAdminFeedbackError: () => feedbackAdminError,
    adminRefreshFeedback,
    adminUpdateFeedback,
    adminDeleteFeedback,
    getUnreadAdminFeedbackCount,
    onFeedbackChange: fn => { feedbackListeners.push(fn); },
    // Reviews & Chat
    getReviews: () => reviewsCache.slice(),
    isReviewsLoading: () => reviewsLoading,
    getReviewsError: () => reviewsError,
    refreshReviews,
    addReview,
    updateReview,
    deleteReview,
    onReviewsChange: fn => { reviewsListeners.push(fn); },
    CHAT_EMOJIS,
    getChatMessages: () => chatCache.slice(),
    isChatLoading: () => chatLoading,
    getChatError: () => chatError,
    getChatOnlineCount: () => chatOnlineCount,
    getChatPinned: () => chatPinned,
    hasUnreadChat,
    markChatSeen,
    refreshChatMeta,
    pingOnline,
    refreshChat,
    sendChatMessage,
    toggleChatReaction,
    adminTogglePinChat,
    deleteChatMessage,
    onChatChange: fn => { chatListeners.push(fn); },
    onChatMetaChange: fn => { chatMetaListeners.push(fn); },
    // Daily Challenge
    getMoscowDay,
    getDailyChallengeSpec,
    getDailyResults: () => dailyCache.slice(),
    isDailyLoading: () => dailyLoading,
    getDailyError: () => dailyError,
    refreshDailyChallenge,
    submitDailyChallenge,
    onDailyChange: fn => { dailyListeners.push(fn); },
    // Duels & Elo Rating
    getDuelRankTier,
    buildDuelSubnetProblem,
    getDuelsOverview: () => duelsOverview,
    isDuelsLoading: () => duelsLoading,
    getDuelsError: () => duelsError,
    refreshDuelsOverview,
    createDuel,
    acceptDuel,
    joinDuelByCode,
    startDuelAttempt,
    submitDuelAttempt,
    cancelDuel,
    getDuelDetail,
    onDuelsChange: fn => { duelsListeners.push(fn); },
    // DMs, Directory, Public Profiles & Admin DM Reader
    dmPairKey,
    getDmThreads: () => dmThreadsCache.slice(),
    getDmMessages: peerId => (dmMessagesCache[peerId] || []).slice(),
    getDmUnreadCount: () => dmUnreadCount,
    getDirectoryUsers: () => directoryUsersCache.slice(),
    isDmLoading: () => dmLoading,
    getDmError: () => dmError,
    refreshDmUnreadCount,
    refreshDirectoryUsers,
    refreshDmThreads,
    refreshDmMessages,
    sendDm,
    deleteDm,
    onDmChange: fn => { dmListeners.push(fn); },
    adminGetDmThreads: () => adminDmThreadsCache.slice(),
    adminGetDmMessages: (a, b) => (adminDmMessagesCache[dmPairKey(a, b)] || []).slice(),
    isAdminDmLoading: () => adminDmLoading,
    getAdminDmError: () => adminDmError,
    adminRefreshDmThreads,
    adminRefreshDmMessages,
    onAdminDmChange: fn => { adminDmListeners.push(fn); },
    fetchPublicProfile,
    // Achievements
    computeAchievementsFor,
    // Leaderboard & nickname filter
    isBadNickname,
    censorNickname,
    getLeaderboard: () => leaderboardCache.slice(),
    refreshLeaderboard,
    isLeaderboardLoading: () => leaderboardLoading,
    getLeaderboardError: () => leaderboardError,
    onLeaderboardChange: fn => { leaderboardListeners.push(fn); },
    // Admin
    adminListUsers: () => adminUsersCache.slice(),
    adminRefreshUsers,
    adminCreateUser,
    adminResetPassword,
    adminDeleteUser,
    adminExportAll,
    // Theme
    getTheme,
    setTheme,
    // Per-user data API
    get: currentData,
    save: scheduleSave,
    reset() {
      if (!currentUser) return;
      currentUser.data = clone(DEFAULT_DATA);
      flushSave();
    },
    exportJson() {
      return JSON.stringify(currentData(), null, 2);
    },
    importJson(raw) {
      if (!currentUser) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') throw new Error('Invalid format');
      currentUser.data = sanitizeData(parsed);
      flushSave();
    },
    setSelfRating(topicId, rating) {
      const data = currentData();
      if (data.selfRatings[topicId] === rating) delete data.selfRatings[topicId];
      else data.selfRatings[topicId] = rating;
      scheduleSave();
    },
    setNote(topicId, text) {
      const data = currentData();
      data.notes[topicId] = text;
      scheduleSave();
    },
    recordOpenAnswer(topicId, pct) {
      const data = currentData();
      if (!data.openStats) data.openStats = {};
      const prev = data.openStats[topicId] || { lastPct: 0, bestPct: 0, attempts: 0 };
      data.openStats[topicId] = {
        lastPct: pct,
        bestPct: Math.max(prev.bestPct, pct),
        attempts: prev.attempts + 1
      };
      scheduleSave();
    },
    recordQuizAnswer(question, isCorrect) {
      const data = currentData();
      const tid = question.topicId;
      if (!data.quizStats[tid]) data.quizStats[tid] = { correct: 0, total: 0 };
      data.quizStats[tid].total += 1;
      if (isCorrect) data.quizStats[tid].correct += 1;

      if (!data.questionHistory[question.id]) {
        data.questionHistory[question.id] = { lastCorrect: isCorrect, attempts: 0, wrongCount: 0 };
      }
      const qh = data.questionHistory[question.id];
      qh.attempts += 1;
      qh.lastCorrect = isCorrect;
      if (!isCorrect) {
        qh.wrongCount += 1;
        if (!data.mistakes.includes(question.id)) data.mistakes.push(question.id);
      } else {
        data.mistakes = data.mistakes.filter(id => id !== question.id);
      }
      scheduleSave();
    },
    markPracticalSolved(problemId, solved) {
      const data = currentData();
      const prev = data.practicalSolved[problemId] || { solved: false, attempts: 0 };
      data.practicalSolved[problemId] = {
        solved: prev.solved || solved,
        attempts: prev.attempts + 1,
        lastAt: Date.now()
      };
      scheduleSave();
    },
    incRandomPractical() {
      const data = currentData();
      data.randomPracticalCount = (data.randomPracticalCount || 0) + 1;
      scheduleSave();
    },
    incBlitzSubnet() {
      const data = currentData();
      data.blitzSubnetCount = (data.blitzSubnetCount || 0) + 1;
      scheduleSave();
    },
    markCliCompleted(labId, mode) {
      const data = currentData();
      data.cliCompleted[labId] = { completed: true, mode: mode || 'build', at: Date.now() };
      scheduleSave();
    },
    markConfigBugSolved(bugId, solved) {
      const data = currentData();
      if (!data.configBugsSolved) data.configBugsSolved = {};
      const prev = data.configBugsSolved[bugId] || { solved: false, attempts: 0 };
      data.configBugsSolved[bugId] = {
        solved: prev.solved || !!solved,
        attempts: prev.attempts + 1,
        at: Date.now()
      };
      scheduleSave();
    },
    rateFlashcard(cardId, rating) {
      const data = currentData();
      data.flashcards[cardId] = rating;
      scheduleSave();
    },
    pushExamResult(entry) {
      const data = currentData();
      data.examHistory.unshift(entry);
      if (data.examHistory.length > 30) data.examHistory = data.examHistory.slice(0, 30);
      scheduleSave();
    },
    getTopicScore: topicId => computeTopicScoreFor(currentData(), topicId),
    getOverallReadiness: () => computeReadinessFor(currentData()),
    computeTopicScoreFor,
    computeReadinessFor
  };
})();
