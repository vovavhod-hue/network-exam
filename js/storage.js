// Облачное хранилище на базе Supabase (Auth + Postgres + RLS + Edge Function).
// Все профили, статистика и админ-панель синхронизируются между любыми компьютерами и телефонами.
// В клиенте используется ТОЛЬКО публичный publishable-ключ; секретных ключей, паролей и хэшей в коде нет!
(function () {
  const SUPABASE_URL = 'https://tzsombyfgkioybzsdhsc.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_kNXsQXV_N7eE7Cr7gwOyLQ_QHVCi2uy';
  const EDGE_FN_URL = `${SUPABASE_URL}/functions/v1/exam-admin`;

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
    randomPracticalCount: 0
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
      && !(d.randomPracticalCount > 0);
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

  const sb = (window.supabase && window.supabase.createClient)
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
          // Защита от зависания navigator.locks при нескольких открытых вкладках (в т.ч. в Яндекс Браузере)
          lock: async (_name, _acquireTimeout, fn) => await fn()
        }
      })
    : null;

  let currentUser = null; // { id, key, displayName, role, createdAt, lastLoginAt, data }
  let adminUsersCache = [];
  let authEpoch = 0;
  let syncTimer = null;
  let syncInFlight = false;
  let syncPending = false;
  let lastSyncError = null;
  let syncListeners = [];

  function notifySync(status, err) {
    lastSyncError = err || null;
    syncListeners.forEach(fn => { try { fn(status, err); } catch (e) {} });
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

  async function callEdgeFunction(payload, requireAuth) {
    const headers = {
      'Content-Type': 'application/json',
      'apikey': SUPABASE_PUBLISHABLE_KEY
    };
    if (requireAuth) {
      const { data: sessData } = await sb.auth.getSession();
      const token = sessData && sessData.session ? sessData.session.access_token : '';
      if (!token) return { ok: false, error: 'Сессия истекла — войдите заново.' };
      headers['Authorization'] = `Bearer ${token}`;
    }
    const res = await fetch(EDGE_FN_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    });
    let json = {};
    try { json = await res.json(); } catch (e) {}
    if (!res.ok || !json.ok) {
      return { ok: false, error: json.error || `Ошибка сервера (${res.status})` };
    }
    return json;
  }

  async function withRetry(fn, attempts = 2, timeoutMs = 9000, msg = 'Таймаут ответа от Supabase.') {
    let lastErr = null;
    for (let i = 0; i < attempts; i++) {
      try {
        return await withTimeout(fn(), timeoutMs, msg);
      } catch (e) {
        lastErr = e;
        if (i + 1 < attempts) await new Promise(r => setTimeout(r, 350));
      }
    }
    throw lastErr;
  }

  async function loadProfileAndData(authUser, expectedEpoch) {
    // Параллельно загружаем профиль и прогресс с автоповтором при сбое HTTP/2
    const [profRes, progRes] = await withRetry(
      () => Promise.all([
        sb
          .from('profiles')
          .select('id, username_key, display_name, role, created_at, last_login_at')
          .eq('id', authUser.id)
          .maybeSingle(),
        sb
          .from('user_progress')
          .select('data, updated_at')
          .eq('user_id', authUser.id)
          .maybeSingle()
      ]),
      2,
      8000,
      'Таймаут загрузки профиля из Supabase.'
    );

    if (expectedEpoch !== undefined && expectedEpoch !== authEpoch) return null;

    if (profRes.error || !profRes.data) {
      throw new Error(profRes.error ? profRes.error.message : 'Профиль не найден в базе данных.');
    }
    if (progRes.error) throw new Error(progRes.error.message);

    const profile = profRes.data;
    let data = sanitizeData(progRes.data ? progRes.data.data : {});

    // Однократный перенос старого локального прогресса в фоне, если облако ещё пустое
    if (isEmptyData(data)) {
      const legacy = readLegacyProgressFor(profile.username_key);
      if (legacy) {
        data = legacy;
        sb.from('user_progress').upsert({ user_id: profile.id, data })
          .then(({ error }) => { if (!error) clearLegacyMigrated(profile.username_key); })
          .catch(() => {});
      }
    }

    // Роль admin проверяется по серверному app_metadata и profiles.role
    const isAdminFlag = profile.role === 'admin' && (authUser.app_metadata && authUser.app_metadata.role === 'admin');
    currentUser = {
      id: profile.id,
      key: profile.username_key,
      displayName: profile.display_name,
      role: isAdminFlag ? 'admin' : profile.role,
      createdAt: profile.created_at,
      lastLoginAt: profile.last_login_at,
      data
    };

    // Список всех пользователей для админа подгружаем в фоне — НЕ блокируем вход!
    if (currentUser.role === 'admin') {
      setTimeout(() => { adminRefreshUsers().catch(() => {}); }, 0);
    } else {
      adminUsersCache = [];
    }
    return currentUser;
  }

  async function flushSave() {
    if (!sb || !currentUser) return;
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
      const { error } = await sb
        .from('user_progress')
        .upsert({ user_id: currentUser.id, data: snapshot });
      if (error) {
        notifySync('error', error.message);
      } else {
        notifySync('saved');
      }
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
    if (document.visibilityState === 'hidden' && syncTimer) flushSave();
  });
  window.addEventListener('beforeunload', () => {
    if (syncTimer) flushSave();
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
        10000,
        'Таймаут подключения к Supabase (10 сек). Попробуйте войти вручную.'
      );
      if (myEpoch !== authEpoch) return { ok: true, authenticated: !!currentUser };
      if (error || !sessData || !sessData.session) {
        currentUser = null;
        return { ok: true, authenticated: false };
      }
      await withTimeout(
        loadProfileAndData(sessData.session.user, myEpoch),
        12000,
        'Таймаут загрузки профиля из Supabase. Нажмите «Войти» ещё раз.'
      );
      if (myEpoch !== authEpoch) return { ok: true, authenticated: !!currentUser };
      return { ok: true, authenticated: true, user: currentUser };
    } catch (e) {
      if (myEpoch !== authEpoch) return { ok: true, authenticated: !!currentUser };
      currentUser = null;
      return { ok: false, authenticated: false, error: e && e.message ? e.message : 'Ошибка подключения к Supabase.' };
    }
  }

  async function login(username, password) {
    if (!sb) return { ok: false, error: 'Supabase недоступен. Проверьте интернет.' };
    const key = normUserKey(username);
    if (!key) return { ok: false, error: 'Введите имя пользователя.' };
    if (!password) return { ok: false, error: 'Введите пароль.' };

    const myEpoch = ++authEpoch;
    const email = usernameToEmail(key);
    let authRes;
    try {
      authRes = await withTimeout(
        sb.auth.signInWithPassword({ email, password }),
        15000,
        'Supabase отвечает слишком долго (проверьте интернет или VPN).'
      );
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Ошибка соединения с Supabase.' };
    }

    if (authRes.error || !authRes.data || !authRes.data.user) {
      return { ok: false, error: 'Неверное имя или пароль.' };
    }

    try {
      await loadProfileAndData(authRes.data.user, myEpoch);
      // Обновляем last_login_at позже в фоне, чтобы не конкурировать с загрузкой профиля
      setTimeout(() => {
        sb.from('profiles')
          .update({ last_login_at: new Date().toISOString() })
          .eq('id', authRes.data.user.id)
          .then(() => {}, () => {});
      }, 600);
      return { ok: true, user: currentUser };
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Не удалось загрузить профиль.' };
    }
  }

  async function register(username, password, passwordConfirm) {
    if (!sb) return { ok: false, error: 'Supabase недоступен. Проверьте интернет.' };
    const displayName = String(username || '').trim().replace(/\s+/g, ' ');
    if (displayName.length < 2 || displayName.length > 32) {
      return { ok: false, error: 'Имя должно быть от 2 до 32 символов.' };
    }
    if (String(password || '').length < 6) {
      return { ok: false, error: 'Пароль должен быть минимум 6 символов.' };
    }
    if (passwordConfirm !== undefined && password !== passwordConfirm) {
      return { ok: false, error: 'Пароли не совпадают.' };
    }

    const regRes = await callEdgeFunction({ action: 'register', username: displayName, password }, false);
    if (!regRes.ok) return regRes;
    return login(displayName, password);
  }

  async function logout() {
    authEpoch++;
    await flushSave();
    currentUser = null;
    adminUsersCache = [];
    if (sb) {
      try { await sb.auth.signOut(); } catch (e) {}
    }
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

  // ===== Admin API =====
  function isAdmin() {
    return !!(currentUser && currentUser.role === 'admin');
  }

  async function adminRefreshUsers() {
    if (!sb || !isAdmin()) {
      adminUsersCache = [];
      return [];
    }
    const [profRes, progRes] = await withRetry(
      () => Promise.all([
        sb
          .from('profiles')
          .select('id, username_key, display_name, role, created_at, last_login_at')
          .order('created_at', { ascending: true }),
        sb
          .from('user_progress')
          .select('user_id, data, updated_at')
      ]),
      2,
      8000,
      'Таймаут загрузки списка пользователей.'
    );

    if (profRes.error || !profRes.data) throw new Error(profRes.error ? profRes.error.message : 'Ошибка загрузки пользователей.');
    if (progRes.error) throw new Error(progRes.error.message);

    const progMap = new Map();
    (progRes.data || []).forEach(r => progMap.set(r.user_id, r));

    adminUsersCache = profRes.data.map(p => {
      const pr = progMap.get(p.id);
      const data = sanitizeData(pr ? pr.data : {});
      return {
        id: p.id,
        key: p.username_key,
        displayName: p.display_name,
        role: p.role,
        createdAt: p.created_at,
        lastLoginAt: p.last_login_at,
        updatedAt: pr ? pr.updated_at : null,
        readiness: computeReadinessFor(data),
        data
      };
    });
    return adminUsersCache;
  }

  async function adminCreateUser(username, password) {
    if (!isAdmin()) return { ok: false, error: 'Недостаточно прав.' };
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
    const ratingMap = { weak: 25, mid: 60, good: 95 };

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
      cliSolved: cSolved,
      totalCli: cliList.length,
      fcKnown,
      totalFc: fcList.length,
      examsCount: history.length,
      bestExamPct,
      avgExamPct,
      mistakesCount
    };
  }

  function currentData() {
    return currentUser ? currentUser.data : clone(DEFAULT_DATA);
  }

  window.Store = {
    isCloud: true,
    init,
    onSyncChange: fn => { syncListeners.push(fn); },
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
    markCliCompleted(labId, mode) {
      const data = currentData();
      data.cliCompleted[labId] = { completed: true, mode: mode || 'build', at: Date.now() };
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
