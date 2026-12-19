// Мультипользовательское хранилище (localStorage): профили, авторизация, панель админа и расчёт готовности.
(function () {
  const LEGACY_KEY = 'net_exam_prep_v1';
  const USERS_KEY = 'net_exam_users_v1';
  const SESSION_KEY = 'net_exam_session_v1';
  const THEME_KEY = 'net_exam_theme_v1';

  const ADMIN_KEY = 'вова';
  const ADMIN_DEFAULT_NAME = 'Вова';
  // Хэш SHA-256 (чтобы пароль не лежал открытым текстом в публичном репозитории)
  const ADMIN_PASS_HASH = 'a22db5ac4806abe7f3d11c56ae6464bf54a080c3f818f81f16c2bd27a4d83a8a';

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

  function normUserKey(name) {
    return String(name || '').trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
  }

  // Компактный чистый SHA-256 с поддержкой UTF-8 (работает даже на file:// без HTTPS/crypto.subtle)
  function sha256Hex(asciiStr) {
    const bytes = new TextEncoder().encode(String(asciiStr));
    const l = bytes.length;
    const words = [];
    for (let i = 0; i < l; i++) {
      words[i >> 2] = (words[i >> 2] || 0) | (bytes[i] << (24 - (i % 4) * 8));
    }
    const bitLen = l * 8;
    words[l >> 2] = (words[l >> 2] || 0) | (0x80 << (24 - (l % 4) * 8));
    const padLen = (((l + 8) >> 6) + 1) * 16;
    while (words.length < padLen) words.push(0);
    words[padLen - 2] = Math.floor(bitLen / 0x100000000);
    words[padLen - 1] = bitLen >>> 0;

    const K = [
      0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
      0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
      0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
      0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
      0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
      0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
      0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
      0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
    ];
    let H = [
      0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,
      0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19
    ];
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    const W = new Array(64);
    for (let i = 0; i < words.length; i += 16) {
      for (let t = 0; t < 16; t++) W[t] = words[i + t] | 0;
      for (let t = 16; t < 64; t++) {
        const s0 = rotr(W[t - 15], 7) ^ rotr(W[t - 15], 18) ^ (W[t - 15] >>> 3);
        const s1 = rotr(W[t - 2], 17) ^ rotr(W[t - 2], 19) ^ (W[t - 2] >>> 10);
        W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let t = 0; t < 64; t++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ ((~e) & g);
        const T1 = (h + S1 + ch + K[t] + W[t]) | 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const T2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + T1) | 0;
        d = c; c = b; b = a; a = (T1 + T2) | 0;
      }
      H = [
        (H[0] + a) | 0, (H[1] + b) | 0, (H[2] + c) | 0, (H[3] + d) | 0,
        (H[4] + e) | 0, (H[5] + f) | 0, (H[6] + g) | 0, (H[7] + h) | 0
      ];
    }
    return H.map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
  }

  function hashPassword(userKey, password) {
    return sha256Hex(`netexam::${userKey}::${String(password || '')}`);
  }

  function sanitizeData(raw) {
    return Object.assign(clone(DEFAULT_DATA), raw && typeof raw === 'object' ? raw : {});
  }

  function readLegacyData() {
    try {
      const raw = localStorage.getItem(LEGACY_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function loadUsers() {
    let users = {};
    try {
      const raw = localStorage.getItem(USERS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') users = parsed;
      }
    } catch (e) {
      users = {};
    }

    // Гарантируем существование администратора
    if (!users[ADMIN_KEY]) {
      const legacy = readLegacyData();
      users[ADMIN_KEY] = {
        key: ADMIN_KEY,
        displayName: ADMIN_DEFAULT_NAME,
        role: 'admin',
        passHash: ADMIN_PASS_HASH,
        createdAt: Date.now(),
        lastLoginAt: null,
        data: sanitizeData(legacy)
      };
      if (legacy && legacy.theme) {
        try { localStorage.setItem(THEME_KEY, legacy.theme); } catch (e) {}
      }
      saveUsers(users);
    } else {
      // Гарантируем роль admin и целую структуру data
      users[ADMIN_KEY].role = 'admin';
      Object.keys(users).forEach(k => {
        users[k].key = k;
        users[k].data = sanitizeData(users[k].data);
      });
    }
    return users;
  }

  function saveUsers(uMap) {
    try {
      localStorage.setItem(USERS_KEY, JSON.stringify(uMap));
    } catch (e) {
      // Ignore quota errors
    }
  }

  let users = loadUsers();
  let currentUserKey = null;
  try {
    const savedKey = localStorage.getItem(SESSION_KEY);
    if (savedKey && users[savedKey]) currentUserKey = savedKey;
  } catch (e) {
    currentUserKey = null;
  }

  function currentUser() {
    return currentUserKey && users[currentUserKey] ? users[currentUserKey] : null;
  }

  function currentData() {
    const u = currentUser();
    return u ? u.data : clone(DEFAULT_DATA);
  }

  function saveCurrent() {
    saveUsers(users);
  }

  function getTheme() {
    try {
      return localStorage.getItem(THEME_KEY) || 'light';
    } catch (e) {
      return 'light';
    }
  }

  function setTheme(theme) {
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) {}
  }

  // ===== Auth API =====
  function login(username, password) {
    const key = normUserKey(username);
    if (!key) return { ok: false, error: 'Введите имя пользователя.' };
    if (!password) return { ok: false, error: 'Введите пароль.' };
    const u = users[key];
    if (!u) return { ok: false, error: 'Пользователь не найден. Нажмите «Регистрация», чтобы создать профиль.' };
    if (u.passHash !== hashPassword(key, password)) {
      return { ok: false, error: 'Неверный пароль.' };
    }
    currentUserKey = key;
    u.lastLoginAt = Date.now();
    saveUsers(users);
    try { localStorage.setItem(SESSION_KEY, key); } catch (e) {}
    return { ok: true, user: u };
  }

  function register(username, password, passwordConfirm) {
    const displayName = String(username || '').trim().replace(/\s+/g, ' ');
    const key = normUserKey(displayName);
    if (displayName.length < 2) return { ok: false, error: 'Имя должно быть минимум 2 символа.' };
    if (displayName.length > 32) return { ok: false, error: 'Имя слишком длинное (макс. 32 символа).' };
    if (String(password || '').length < 3) return { ok: false, error: 'Пароль должен быть минимум 3 символа.' };
    if (passwordConfirm !== undefined && password !== passwordConfirm) {
      return { ok: false, error: 'Пароли не совпадают.' };
    }
    if (users[key]) return { ok: false, error: 'Пользователь с таким именем уже существует.' };

    users[key] = {
      key,
      displayName,
      role: 'user',
      passHash: hashPassword(key, password),
      createdAt: Date.now(),
      lastLoginAt: Date.now(),
      data: clone(DEFAULT_DATA)
    };
    currentUserKey = key;
    saveUsers(users);
    try { localStorage.setItem(SESSION_KEY, key); } catch (e) {}
    return { ok: true, user: users[key] };
  }

  function logout() {
    currentUserKey = null;
    try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
  }

  function changePassword(oldPass, newPass, confirmPass) {
    const u = currentUser();
    if (!u) return { ok: false, error: 'Нет активного профиля.' };
    if (u.passHash !== hashPassword(u.key, oldPass)) return { ok: false, error: 'Текущий пароль указан неверно.' };
    if (String(newPass || '').length < 3) return { ok: false, error: 'Новый пароль должен быть минимум 3 символа.' };
    if (confirmPass !== undefined && newPass !== confirmPass) return { ok: false, error: 'Новые пароли не совпадают.' };
    u.passHash = hashPassword(u.key, newPass);
    saveUsers(users);
    return { ok: true };
  }

  // ===== Admin API =====
  function requireAdmin() {
    const u = currentUser();
    return !!(u && u.role === 'admin');
  }

  function adminCreateUser(username, password) {
    if (!requireAdmin()) return { ok: false, error: 'Недостаточно прав.' };
    const displayName = String(username || '').trim().replace(/\s+/g, ' ');
    const key = normUserKey(displayName);
    if (displayName.length < 2) return { ok: false, error: 'Имя минимум 2 символа.' };
    if (String(password || '').length < 3) return { ok: false, error: 'Пароль минимум 3 символа.' };
    if (users[key]) return { ok: false, error: 'Такой пользователь уже существует.' };
    users[key] = {
      key,
      displayName,
      role: 'user',
      passHash: hashPassword(key, password),
      createdAt: Date.now(),
      lastLoginAt: null,
      data: clone(DEFAULT_DATA)
    };
    saveUsers(users);
    return { ok: true, user: users[key] };
  }

  function adminResetPassword(targetKey, newPassword) {
    if (!requireAdmin()) return { ok: false, error: 'Недостаточно прав.' };
    const u = users[targetKey];
    if (!u) return { ok: false, error: 'Пользователь не найден.' };
    if (String(newPassword || '').length < 3) return { ok: false, error: 'Пароль минимум 3 символа.' };
    u.passHash = hashPassword(targetKey, newPassword);
    saveUsers(users);
    return { ok: true };
  }

  function adminDeleteUser(targetKey) {
    if (!requireAdmin()) return { ok: false, error: 'Недостаточно прав.' };
    if (targetKey === ADMIN_KEY) return { ok: false, error: 'Нельзя удалить главного администратора.' };
    if (!users[targetKey]) return { ok: false, error: 'Пользователь не найден.' };
    delete users[targetKey];
    saveUsers(users);
    return { ok: true };
  }

  function adminListUsers() {
    if (!requireAdmin()) return [];
    return Object.values(users).map(u => ({
      key: u.key,
      displayName: u.displayName,
      role: u.role,
      createdAt: u.createdAt,
      lastLoginAt: u.lastLoginAt,
      readiness: computeReadinessFor(u.data),
      data: u.data
    }));
  }

  function adminExportAll() {
    if (!requireAdmin()) return '{}';
    return JSON.stringify(users, null, 2);
  }

  // ===== Scoring helpers (reusable for any user's data!) =====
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
      pct,
      status,
      openPct,
      openAttempts: os ? os.attempts : 0,
      quizPct,
      rating,
      attempts: qs ? qs.total : 0,
      correct: qs ? qs.correct : 0
    };
  }

  function computeReadinessFor(data) {
    const theoryList = window.THEORY_DATA || [];
    const practicalList = window.PRACTICAL_DATA ? window.PRACTICAL_DATA.problems : [];
    const cliList = window.CLI_LABS || [];
    const fcList = window.FLASHCARDS_DATA || [];

    let theorySum = 0;
    let covered = 0;
    let weakCount = 0;
    let midCount = 0;
    let goodCount = 0;

    theoryList.forEach(t => {
      const s = computeTopicScoreFor(data, t.id);
      if (s.pct !== null) {
        covered++;
        theorySum += s.pct;
      }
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

  window.Store = {
    // Auth
    isAuthenticated: () => !!currentUser(),
    getUser: () => currentUser(),
    isAdmin: requireAdmin,
    login,
    register,
    logout,
    changePassword,
    // Admin
    adminListUsers,
    adminCreateUser,
    adminResetPassword,
    adminDeleteUser,
    adminExportAll,
    // Theme (global)
    getTheme,
    setTheme,
    // Per-user data API (backward-compatible)
    get: () => currentData(),
    save: saveCurrent,
    reset() {
      const u = currentUser();
      if (!u) return;
      u.data = clone(DEFAULT_DATA);
      saveCurrent();
    },
    exportJson() {
      return JSON.stringify(currentData(), null, 2);
    },
    importJson(raw) {
      const u = currentUser();
      if (!u) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') throw new Error('Invalid format');
      u.data = sanitizeData(parsed);
      saveCurrent();
    },
    setSelfRating(topicId, rating) {
      const data = currentData();
      if (data.selfRatings[topicId] === rating) delete data.selfRatings[topicId];
      else data.selfRatings[topicId] = rating;
      saveCurrent();
    },
    setNote(topicId, text) {
      const data = currentData();
      data.notes[topicId] = text;
      saveCurrent();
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
      saveCurrent();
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
      saveCurrent();
    },
    markPracticalSolved(problemId, solved) {
      const data = currentData();
      const prev = data.practicalSolved[problemId] || { solved: false, attempts: 0 };
      data.practicalSolved[problemId] = {
        solved: prev.solved || solved,
        attempts: prev.attempts + 1,
        lastAt: Date.now()
      };
      saveCurrent();
    },
    incRandomPractical() {
      const data = currentData();
      data.randomPracticalCount = (data.randomPracticalCount || 0) + 1;
      saveCurrent();
    },
    markCliCompleted(labId, mode) {
      const data = currentData();
      data.cliCompleted[labId] = { completed: true, mode: mode || 'build', at: Date.now() };
      saveCurrent();
    },
    rateFlashcard(cardId, rating) {
      const data = currentData();
      data.flashcards[cardId] = rating;
      saveCurrent();
    },
    pushExamResult(entry) {
      const data = currentData();
      data.examHistory.unshift(entry);
      if (data.examHistory.length > 30) data.examHistory = data.examHistory.slice(0, 30);
      saveCurrent();
    },
    getTopicScore: topicId => computeTopicScoreFor(currentData(), topicId),
    getOverallReadiness: () => computeReadinessFor(currentData()),
    computeTopicScoreFor,
    computeReadinessFor,
    _sha256: sha256Hex
  };
})();
