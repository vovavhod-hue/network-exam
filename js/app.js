// Main SPA Controller — «Сетевой Экзамен»
(function () {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function toast(msg, ms = 2600) {
    const stack = $('#toastStack');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    stack.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity 0.2s'; }, ms);
    setTimeout(() => el.remove(), ms + 250);
  }

  function highlightCli(text) {
    return esc(text)
      .split('\n')
      .map(line => {
        const idx = line.indexOf('!');
        if (idx === -1) return line;
        return line.slice(0, idx) + `<span class="cm">${line.slice(idx)}</span>`;
      })
      .join('\n');
  }

  // ===== View Metadata =====
  const VIEW_META = {
    dashboard: { title: 'Дашборд готовности', sub: 'Честная оценка по 22 билетам (суть ответов) и 6 практическим задачам' },
    exam: { title: 'Экзаменационный билет (2 + 1)', sub: '2 развёрнутых вопроса по сути + 1 практическая задача — как на реальном экзамене' },
    theory: { title: 'Экзаменационные билеты (22)', sub: 'Потренируйте письменный ответ с автопроверкой сути по каждому вопросу' },
    practice: { title: 'Практикум: подсети и VLSM', sub: '6 официальных задач + 8 авторских + блиц IP/CIDR + генератор' },
    cli: { title: 'CLI-тренажёр (Cisco IOS)', sub: 'Пошаговая сборка и ручной ввод команд для Q7, Q8, Q11, Q14, Q15, Q18, Q19' },
    flashcards: { title: 'Карточки для запоминания', sub: '49 быстрых карточек: порты, OSI, AD, STP, формулы и команды' },
    cheatsheet: { title: 'Шпаргалка к экзамену', sub: 'Компактные сводные таблицы (удобно распечатать или сохранить в PDF)' },
    leaderboard: { title: 'Таблица лидеров', sub: 'Рейтинг участников по общей готовности — первому месту достаётся корона' },
    duels: { title: 'Дуэли и рейтинг (Elo)', sub: 'Кто быстрее настроит роутер/коммутатор, разобьёт подсеть или ответит на билет' },
    chat: { title: 'Общий чат', sub: 'Живое общение всех участников — задавайте вопросы и помогайте друг другу' },
    dm: { title: 'Личные чаты', sub: 'Переписка с участниками один на один — нажмите на любого ученика, чтобы открыть диалог' },
    reviews: { title: 'Отзывы о сайте', sub: 'Оценка и впечатления участников — администратор может модерировать отзывы' },
    quiz: { title: 'Тест-разминка (опционально)', sub: 'На экзамене теста нет — используйте для быстрой проверки терминов и портов' },
    profile: { title: 'Мой профиль и статистика', sub: 'Личная успеваемость, история билетов, смена пароля и резервная копия прогресса' },
    admin: { title: 'Панель администратора', sub: 'Просмотр пользователей, их готовности, статистики и управление аккаунтами' }
  };

  function countWords(text) {
    const clean = String(text || '').trim();
    return clean ? clean.split(/\s+/).filter(Boolean).length : 0;
  }

  function renderEssencePanelHtml(grade, opts = {}) {
    if (!grade) return '';
    const barCls = grade.status === 'good' ? 'good' : grade.status === 'mid' ? 'mid' : 'low';
    const items = [
      ...grade.hit.map(c => `
        <div class="essence-item hit">
          <span class="essence-icon">✓</span>
          <div><b>${esc(c.label)}</b> — суть отражена</div>
        </div>
      `),
      ...grade.missed.map(c => `
        <div class="essence-item miss">
          <span class="essence-icon">!</span>
          <div>
            <b>${esc(c.label)}</b> — не хватает в ответе
            <span class="essence-tip">${esc(c.tip)}</span>
          </div>
        </div>
      `)
    ].join('');

    return `
      <div class="essence-panel ${grade.status}">
        <div class="row-wrap" style="justify-content:space-between">
          <div>
            <strong>Раскрытие сути: ${grade.pct}% (${grade.points}/2 балла)</strong>
            <div class="text-sm text-muted">${esc(grade.verdict)}</div>
          </div>
          <span class="chip ${grade.status === 'good' ? 'green' : grade.status === 'mid' ? 'amber' : 'red'}">
            ${grade.hit.length} из ${grade.hit.length + grade.missed.length} мыслей
          </span>
        </div>
        <div class="progress-track mt-8"><div class="progress-fill ${barCls}" style="width:${grade.pct}%"></div></div>
        <div class="essence-list">${items}</div>
        ${opts.showNote !== false ? `<div class="text-sm text-soft mt-8">Проверка ищет ключевые смысловые блоки и связи по-русски. Если вы выразили мысль иначе — можете скорректировать оценку вручную.</div>` : ''}
      </div>
    `;
  }

  // ===== App UI State (ephemeral) =====
  let currentView = 'dashboard';

  const ui = {
    // Quiz
    quizSession: null, // { title, questions, index, selected, answered, results: [] }
    // Theory
    theoryModule: 'all',
    theoryStatus: 'all',
    theoryOnlyWeak: false,
    theorySearch: '',
    theoryOralMode: true,
    theoryExpanded: new Set(),
    theoryRevealed: new Set(),
    theoryEssence: {},
    // Practice
    practiceId: 'p1',
    randomProblem: null,
    classfulState: { cls: '', impossible: false, mask: '', sBits: '', hBits: '', result: null, showHint: false, showSolution: false },
    vlsmState: { rows: [{},{},{}], result: null, showHint: false, showSolution: false },
    // CLI & Config Bug-Hunt
    cliViewMode: 'labs', // 'labs' | 'bugs'
    cliLabId: 'cli-ssh',
    cliMode: 'build', // 'build' | 'type'
    cliStep: 0,
    cliChips: [],
    cliLog: [],
    cliWrongFlash: null,
    bugIdx: 0,
    bugSelected: new Set(),
    bugChecked: false,
    bugShowFix: false,
    // Flashcards
    fcCat: 'all',
    fcOnlyWeak: false,
    fcList: [],
    fcIndex: 0,
    fcFlipped: false,
    // Cheatsheet Subnet Calculator
    calcInput: '192.168.10.42/26',
    // Exam Simulator (2 open questions + 1 practical task)
    examPracticeMode: 'any', // 'any' | 'official' | 'classful' | 'vlsm'
    exam: null,
    examTimerId: null,
    // Auth & Admin UI
    authTab: 'login',
    authError: '',
    adminSearch: '',
    adminExpandedKey: null,
    adminSelectedTopicId: null,
    adminTopicShowEssence: false,
    fbFilter: 'all',
    fbModalOpen: false,
    fbDraftCat: 'question',
    fbDraftMsg: '',
    // Reviews & Chat
    revDraftRating: 5,
    revDraftText: '',
    revEditingId: null,
    revEditRating: 5,
    revEditText: '',
    chatDraft: '',
    chatPollId: null,
    onlineHeartbeatId: null,
    // Direct Messages & Public Profile Modal
    dmPeerId: null,
    dmSearch: '',
    dmDraft: '',
    dmPollId: null,
    pubProfileOpen: false,
    adminDmPair: null, // { userAId, userAName, userBId, userBName }
    adminDmSearch: '',
    // Duels & Elo
    duelsTab: 'lobby', // 'lobby' | 'mine' | 'rating'
    duelCreateMode: 'mix',
    duelCreatePrivate: false,
    duelJoinCode: '',
    activeDuel: null,
    duelPlaying: false,
    duelPollId: null,
    duelTimerId: null,
    duelSubnetProb: null,
    duelSubnetAns: { mask: '', net: '', first: '', last: '', broadcast: '', hosts: '' },
    duelCliLab: null,
    duelCliMode: 'build',
    duelCliStep: 0,
    duelCliChips: [],
    duelCliLog: [],
    duelCliWrong: null,
    duelBug: null,
    duelBugSelected: new Set(),
    duelTheoryTopic: null,
    duelTheoryText: '',
    // Daily Challenge
    dailyOpen: false,
    dailyAnswer: '',
    dailyGrade: null,
    dailyBlitzAns: { mask: '', net: '', first: '', last: '', broadcast: '', hosts: '', result: null },
    // Blitz IP/CIDR trainer
    blitzActive: false,
    blitzHard: false,
    blitzProblem: null,
    blitzAns: { mask: '', net: '', first: '', last: '', broadcast: '', hosts: '', result: null, showSolution: false }
  };

  function stopOnlineHeartbeat() {
    if (ui.onlineHeartbeatId) {
      clearInterval(ui.onlineHeartbeatId);
      ui.onlineHeartbeatId = null;
    }
  }

  function startOnlineHeartbeat() {
    stopOnlineHeartbeat();
    ui.onlineHeartbeatId = setInterval(() => {
      if (document.visibilityState !== 'visible' || !Store.isAuthenticated()) return;
      if (Store.pingOnline) Store.pingOnline().catch(() => {});
      if (Store.refreshChatMeta) Store.refreshChatMeta().catch(() => {});
      if (Store.refreshDmUnreadCount) Store.refreshDmUnreadCount().catch(() => {});
    }, 60000);
  }

  function updateChatUnreadBadge() {
    const b = $('#badgeChatUnread');
    if (!b || !Store.hasUnreadChat) return;
    const show = Store.isAuthenticated() && currentView !== 'chat' && Store.hasUnreadChat();
    b.hidden = !show;
  }

  function stopChatPolling() {
    if (ui.chatPollId) {
      clearInterval(ui.chatPollId);
      ui.chatPollId = null;
    }
  }

  function startChatPolling() {
    stopChatPolling();
    ui.chatPollId = setInterval(() => {
      if (currentView !== 'chat' || document.visibilityState !== 'visible' || !Store.isAuthenticated()) return;
      Store.refreshChat(true).catch(() => {});
    }, 12000);
  }

  const FB_CAT_LABELS = {
    bug: 'Ошибка / баг',
    idea: 'Идея',
    question: 'Вопрос',
    other: 'Другое'
  };

  const FB_STATUS_LABELS = {
    open: { label: 'Ожидает ответа', cls: 'amber' },
    answered: { label: 'Есть ответ', cls: 'green' },
    closed: { label: 'Закрыто', cls: '' }
  };

  function updateFeedbackBadges() {
    const repBadge = $('#badgeFeedbackReply');
    if (repBadge && Store.getUnreadUserRepliesCount) {
      const n = Store.isAuthenticated() ? Store.getUnreadUserRepliesCount() : 0;
      repBadge.hidden = n <= 0;
      repBadge.textContent = String(n);
    }
    const openBadge = $('#badgeFeedbackOpen');
    if (openBadge && Store.getUnreadAdminFeedbackCount) {
      const n = Store.isAdmin() ? Store.getUnreadAdminFeedbackCount() : 0;
      openBadge.hidden = n <= 0;
      openBadge.textContent = String(n);
    }
  }

  function renderMyFeedbackListHtml() {
    const items = Store.getMyFeedback ? Store.getMyFeedback() : [];
    const loading = Store.isMyFeedbackLoading ? Store.isMyFeedbackLoading() : false;
    const err = Store.getMyFeedbackError ? Store.getMyFeedbackError() : '';
    if (!items.length) {
      if (loading) return '<div class="text-sm text-soft">Загрузка ваших обращений…</div>';
      if (err) return `<div class="result-box bad">${esc(err)}</div>`;
      return '<div class="text-sm text-soft">Вы пока не отправляли сообщений администратору.</div>';
    }
    return `
      <div class="fb-list">
        ${items.map(m => {
          const st = FB_STATUS_LABELS[m.status] || FB_STATUS_LABELS.open;
          return `
            <div class="fb-item status-${esc(m.status)}">
              <div class="fb-item-head">
                <div class="row-wrap" style="gap:6px">
                  <span class="chip blue">${esc(FB_CAT_LABELS[m.category] || 'Другое')}</span>
                  <span class="chip ${st.cls}">${esc(st.label)}</span>
                </div>
                <span class="text-sm text-soft">${esc(fmtDate(m.createdAt))}</span>
              </div>
              <div class="fb-msg-text">${esc(m.message)}</div>
              ${m.adminReply ? `
                <div class="fb-reply-box">
                  <strong>Ответ администратора · ${esc(fmtDate(m.repliedAt))}</strong>
                  <div>${esc(m.adminReply)}</div>
                </div>
              ` : ''}
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function closeFeedbackModal() {
    ui.fbModalOpen = false;
    const modal = $('#feedbackModal');
    if (modal) {
      modal.hidden = true;
      modal.innerHTML = '';
    }
  }

  function openFeedbackModal() {
    if (!Store.isAuthenticated()) {
      toast('Сначала войдите в профиль');
      return;
    }
    ui.fbModalOpen = true;
    const modal = $('#feedbackModal');
    if (!modal) return;
    modal.hidden = false;
    modal.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="fbModalTitle">
        <div class="modal-head">
          <div>
            <h3 id="fbModalTitle">Обратная связь с администратором</h3>
            <p>Сообщите об ошибке, предложите идею или задайте вопрос — ответ появится прямо здесь</p>
          </div>
          <button class="icon-btn" type="button" id="fbCloseBtn" aria-label="Закрыть">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
        </div>
        <div class="modal-body">
          <form id="fbSendForm" class="stack-12">
            <div class="field">
              <label for="fbCategory">Тема обращения</label>
              <select id="fbCategory" class="select">
                <option value="question" ${ui.fbDraftCat === 'question' ? 'selected' : ''}>Вопрос</option>
                <option value="bug" ${ui.fbDraftCat === 'bug' ? 'selected' : ''}>Ошибка / баг на сайте</option>
                <option value="idea" ${ui.fbDraftCat === 'idea' ? 'selected' : ''}>Идея / предложение</option>
                <option value="other" ${ui.fbDraftCat === 'other' ? 'selected' : ''}>Другое</option>
              </select>
            </div>
            <div class="field">
              <div class="row-wrap" style="justify-content:space-between">
                <label for="fbMessage">Сообщение</label>
                <span class="text-sm text-soft mono" id="fbCharCount">${ui.fbDraftMsg.length}/2000</span>
              </div>
              <textarea id="fbMessage" class="textarea" maxlength="2000" placeholder="Опишите вопрос, проблему или пожелание..." required>${esc(ui.fbDraftMsg)}</textarea>
            </div>
            <div class="row-wrap" style="justify-content:flex-end">
              <button type="button" class="btn btn-sm" id="fbCancelBtn">Отмена</button>
              <button type="submit" class="btn btn-primary btn-sm" id="fbSubmitBtn">Отправить сообщение</button>
            </div>
          </form>

          <div class="fb-divider">
            <div class="row-wrap mb-12" style="justify-content:space-between">
              <strong style="font-size:14px">Мои обращения</strong>
              <button type="button" class="btn btn-sm" id="fbRefreshMineBtn">Обновить</button>
            </div>
            <div id="fbMineWrap">${renderMyFeedbackListHtml()}</div>
          </div>
        </div>
      </div>
    `;

    $('#fbCloseBtn').onclick = closeFeedbackModal;
    $('#fbCancelBtn').onclick = closeFeedbackModal;
    modal.onclick = e => { if (e.target === modal) closeFeedbackModal(); };
    $('#fbCategory').onchange = e => { ui.fbDraftCat = e.target.value; };
    $('#fbMessage').oninput = e => {
      ui.fbDraftMsg = e.target.value;
      const cnt = $('#fbCharCount');
      if (cnt) cnt.textContent = `${ui.fbDraftMsg.length}/2000`;
    };
    $('#fbRefreshMineBtn').onclick = async () => {
      const btn = $('#fbRefreshMineBtn');
      btn.disabled = true;
      btn.textContent = 'Обновляем…';
      try {
        await Store.refreshMyFeedback();
        Store.markUserRepliesSeen();
      } catch (err) {
        toast(err && err.message ? err.message : 'Ошибка обновления', 4500);
      }
      if (ui.fbModalOpen) {
        const wrap = $('#fbMineWrap');
        if (wrap) wrap.innerHTML = renderMyFeedbackListHtml();
        const b2 = $('#fbRefreshMineBtn');
        if (b2) { b2.disabled = false; b2.textContent = 'Обновить'; }
      }
    };
    $('#fbSendForm').onsubmit = async e => {
      e.preventDefault();
      const btn = $('#fbSubmitBtn');
      if (btn) { btn.disabled = true; btn.textContent = 'Отправляем…'; }
      const res = await Store.sendFeedback($('#fbCategory').value, $('#fbMessage').value);
      if (btn) { btn.disabled = false; btn.textContent = 'Отправить сообщение'; }
      if (!res.ok) { toast(res.error, 4500); return; }
      ui.fbDraftMsg = '';
      $('#fbMessage').value = '';
      $('#fbCharCount').textContent = '0/2000';
      const wrap = $('#fbMineWrap');
      if (wrap) wrap.innerHTML = renderMyFeedbackListHtml();
      toast('Сообщение отправлено администратору!');
    };

    Store.refreshMyFeedback()
      .then(() => {
        Store.markUserRepliesSeen();
        if (ui.fbModalOpen) {
          const wrap = $('#fbMineWrap');
          if (wrap) wrap.innerHTML = renderMyFeedbackListHtml();
        }
      })
      .catch(() => {});
  }

  function fmtDate(ts) {
    if (!ts) return '—';
    try {
      return new Date(ts).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return '—';
    }
  }

  function stopDuelsTimers() {
    if (ui.duelPollId) { clearInterval(ui.duelPollId); ui.duelPollId = null; }
    if (ui.duelTimerId) { clearInterval(ui.duelTimerId); ui.duelTimerId = null; }
  }

  function updateDuelsBadge() {
    const b = $('#badgeDuelsOpen');
    if (!b || !Store.getDuelsOverview) return;
    const n = Store.isAuthenticated() ? (Store.getDuelsOverview().openCount || 0) : 0;
    b.hidden = n <= 0;
    b.textContent = String(n);
  }

  function resetDuelArenaState() {
    if (ui.duelTimerId) { clearInterval(ui.duelTimerId); ui.duelTimerId = null; }
    ui.duelPlaying = false;
    ui.duelSubnetProb = null;
    ui.duelSubnetAns = { mask: '', net: '', first: '', last: '', broadcast: '', hosts: '' };
    ui.duelCliLab = null;
    ui.duelCliMode = 'build';
    ui.duelCliStep = 0;
    ui.duelCliChips = [];
    ui.duelCliLog = [];
    ui.duelCliWrong = null;
    ui.duelBug = null;
    ui.duelBugSelected = new Set();
    ui.duelTheoryTopic = null;
    ui.duelTheoryText = '';
  }

  function stopDmPolling() {
    if (ui.dmPollId) { clearInterval(ui.dmPollId); ui.dmPollId = null; }
  }

  function startDmPolling() {
    stopDmPolling();
    ui.dmPollId = setInterval(() => {
      if (currentView !== 'dm' || document.visibilityState !== 'visible' || !Store.isAuthenticated()) return;
      if (ui.dmPeerId && Store.refreshDmMessages) {
        Store.refreshDmMessages(ui.dmPeerId, true).then(() => { if (currentView === 'dm') updateDmMessagesDom(false); }).catch(() => {});
      }
      if (Store.refreshDmThreads) Store.refreshDmThreads(true).catch(() => {});
    }, 6000);
  }

  function updateDmBadge() {
    const b = $('#badgeDmUnread');
    if (!b || !Store.getDmUnreadCount) return;
    const n = Store.isAuthenticated() ? (Store.getDmUnreadCount() || 0) : 0;
    b.hidden = n <= 0;
    b.textContent = String(n);
  }

  function closePublicProfileModal() {
    ui.pubProfileOpen = false;
    const m = $('#publicProfileModal');
    if (m) { m.hidden = true; m.innerHTML = ''; }
  }

  function openDmWithUser(userId) {
    if (!userId) return;
    const me = Store.getUser();
    if (me && me.id === userId) { navigate('profile'); return; }
    ui.dmPeerId = userId;
    ui.dmDraft = '';
    closePublicProfileModal();
    navigate('dm');
  }

  function userLinkAttr(userId) {
    return userId ? `data-open-profile="${esc(userId)}"` : '';
  }

  function resetEphemeralUserState() {
    stopExamTimer();
    stopChatPolling();
    stopOnlineHeartbeat();
    stopDuelsTimers();
    stopDmPolling();
    closePublicProfileModal();
    ui.dmPeerId = null;
    ui.dmSearch = '';
    ui.dmDraft = '';
    ui.adminDmPair = null;
    ui.adminDmSearch = '';
    ui.activeDuel = null;
    resetDuelArenaState();
    ui.duelsTab = 'lobby';
    ui.duelJoinCode = '';
    if (window.VoiceDictation) VoiceDictation.stop();
    ui.quizSession = null;
    ui.theoryOnlyWeak = false;
    ui.theoryExpanded = new Set();
    ui.theoryRevealed = new Set();
    ui.theoryEssence = {};
    ui.cliViewMode = 'labs';
    ui.bugIdx = 0;
    ui.bugSelected = new Set();
    ui.bugChecked = false;
    ui.bugShowFix = false;
    ui.randomProblem = null;
    ui.blitzActive = false;
    ui.blitzProblem = null;
    ui.chatDraft = '';
    ui.revDraftText = '';
    ui.revDraftRating = 5;
    ui.revEditingId = null;
    ui.revEditText = '';
    ui.dailyOpen = false;
    ui.dailyAnswer = '';
    ui.dailyGrade = null;
    ui.dailyBlitzAns = { mask: '', net: '', first: '', last: '', broadcast: '', hosts: '', result: null };
    resetPracticeFormState();
    ui.exam = null;
    ui.adminExpandedKey = null;
    ui.adminSelectedTopicId = null;
    ui.adminTopicShowEssence = false;
    ui.adminSearch = '';
    ui.fbFilter = 'all';
    ui.fbDraftMsg = '';
    closeFeedbackModal();
    initCliLab('cli-ssh');
    rebuildFcList(false);
  }

  function safeDisplayName(name) {
    return (Store.censorNickname ? Store.censorNickname(name) : String(name || ''));
  }

  function findAvatarPreset(url) {
    const list = Store.AVATAR_PRESETS || [];
    return list.find(p => p.id === url) || null;
  }

  function renderAvatarHtml(name, rawAvatarUrl, extraCls = '') {
    const safeUrl = Store.sanitizeAvatarUrl ? Store.sanitizeAvatarUrl(rawAvatarUrl) : null;
    const preset = safeUrl ? findAvatarPreset(safeUrl) : null;
    const letter = esc((name || '?').trim().charAt(0).toUpperCase());
    if (preset) {
      return `<div class="user-avatar has-preset ${extraCls}" style="background:${preset.bg}" title="${esc(preset.label)}">${preset.emoji}</div>`;
    }
    if (safeUrl) {
      return `<div class="user-avatar has-photo ${extraCls}"><img class="avatar-img" src="${safeUrl}" alt="" loading="lazy" /></div>`;
    }
    return `<div class="user-avatar ${extraCls}">${letter}</div>`;
  }

  function applyAvatarToEl(el, name, rawAvatarUrl, isAdminFlag) {
    if (!el) return;
    const safeUrl = Store.sanitizeAvatarUrl ? Store.sanitizeAvatarUrl(rawAvatarUrl) : null;
    const preset = safeUrl ? findAvatarPreset(safeUrl) : null;
    el.classList.toggle('admin', !!isAdminFlag);
    el.classList.toggle('has-preset', !!preset);
    el.classList.toggle('has-photo', !!safeUrl && !preset);
    if (preset) {
      el.style.background = preset.bg;
      el.textContent = preset.emoji;
    } else if (safeUrl) {
      el.style.background = '';
      el.innerHTML = `<img class="avatar-img" src="${safeUrl}" alt="" />`;
    } else {
      el.style.background = '';
      el.textContent = (name || '?').trim().charAt(0).toUpperCase();
    }
  }

  function processAvatarFile(file) {
    return new Promise((resolve, reject) => {
      if (!file) { reject(new Error('Файл не выбран.')); return; }
      const okTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
      if (!okTypes.includes(file.type)) {
        reject(new Error('Поддерживаются только PNG, JPG, WebP или GIF (SVG запрещён).'));
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        reject(new Error('Файл слишком большой (макс. 10 МБ).'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Не удалось прочитать файл.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Не удалось открыть изображение.'));
        img.onload = () => {
          const nw = img.naturalWidth || img.width;
          const nh = img.naturalHeight || img.height;
          if (!nw || !nh) { reject(new Error('Пустое изображение.')); return; }
          const side = Math.min(nw, nh);
          const sx = Math.round((nw - side) / 2);
          const sy = Math.round((nh - side) / 2);

          const tryEncode = (px, mime, quality) => {
            const c = document.createElement('canvas');
            c.width = px;
            c.height = px;
            const ctx = c.getContext('2d');
            if (mime === 'image/jpeg') {
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, px, px);
            }
            ctx.drawImage(img, sx, sy, side, side, 0, 0, px, px);
            const url = c.toDataURL(mime, quality);
            return url.startsWith(`data:${mime};base64,`) ? url : '';
          };

          const attempts = [
            [112, 'image/webp', 0.78],
            [112, 'image/jpeg', 0.78],
            [112, 'image/jpeg', 0.60],
            [96, 'image/jpeg', 0.58]
          ];
          for (const [px, mime, q] of attempts) {
            const out = tryEncode(px, mime, q);
            if (out && out.length <= 44000) {
              resolve(out);
              return;
            }
          }
          reject(new Error('Не удалось сжать изображение до 32 КБ — попробуйте другое фото.'));
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
  }

  function crownIconSvg(cls = 'sm') {
    return `<span class="lb-crown-icon ${cls}" aria-hidden="true" title="Лидер рейтинга"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 18h18l-1.35-10.2-4.65 4.2L12 5l-3 7-4.65-4.2L3 18zm1 2.2h16v1.8H4v-1.8z"/></svg></span>`;
  }

  function syncSidebarUser() {
    const u = Store.getUser();
    const navAdmin = $('#navAdmin');
    if (navAdmin) navAdmin.hidden = !Store.isAdmin();
    if (!u) return;
    const shownName = safeDisplayName(u.displayName);
    applyAvatarToEl($('#suAvatar'), shownName, u.avatarUrl, u.role === 'admin');
    const nm = $('#suName');
    if (nm) nm.textContent = shownName;
    const rl = $('#suRole');
    if (rl) rl.textContent = u.role === 'admin' ? 'Администратор' : 'Ученик';
  }

  // ===== Sidebar & Theme =====
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    $('#themeLabel').textContent = theme === 'dark' ? 'Светлая тема' : 'Тёмная тема';
  }

  function updateSidebarStats() {
    const r = Store.getOverallReadiness();
    $('#srPercent').textContent = `${r.overall}%`;
    const bar = $('#srBar');
    bar.style.width = `${r.overall}%`;
    bar.className = 'progress-fill ' + (r.overall >= 75 ? 'good' : r.overall >= 45 ? 'mid' : r.overall > 0 ? 'low' : '');
    $('#srMeta').textContent = `Темы: ${r.covered}/${r.totalTheory} · Задачи: ${r.practicalSolved}/${r.totalPractical} · CLI: ${r.cliSolved}/${r.totalCli}`;

    const bm = $('#badgeMistakes');
    if (r.mistakesCount > 0) {
      bm.hidden = false;
      bm.textContent = r.mistakesCount;
    } else {
      bm.hidden = true;
    }
    $('#badgePractical').textContent = `${r.practicalSolved}/${r.totalPractical}`;
    $('#badgeCli').textContent = `${r.cliSolved}/${r.totalCli}`;
    updateFeedbackBadges();
    updateChatUnreadBadge();
    updateDuelsBadge();
    updateDmBadge();
  }

  function stopExamTimer() {
    if (ui.examTimerId) {
      clearInterval(ui.examTimerId);
      ui.examTimerId = null;
    }
  }

  function micIconSvg(listening) {
    if (listening) {
      return '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>';
    }
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z"/><path d="M19 10v2a7 7 0 01-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>';
  }

  function micBtnHtml(key) {
    const active = window.VoiceDictation && VoiceDictation.getActiveKey() === key;
    return `<button class="btn btn-sm btn-mic ${active ? 'listening' : ''}" type="button" data-mic="${esc(key)}" title="Диктовать ответ голосом (ru-RU)">${micIconSvg(active)}<span>${active ? 'Стоп (слушаю…)' : 'Надиктовать'}</span></button>`;
  }

  function voiceInterimHtml(key) {
    return `<div class="voice-interim" data-interim="${esc(key)}" hidden><span class="voice-dot"></span><span data-interim-text="${esc(key)}">Слушаю… говорите по-русски</span></div>`;
  }

  function syncMicUi(root, activeKey) {
    $$('[data-mic]', root).forEach(btn => {
      const k = btn.dataset.mic;
      const isAct = k === activeKey;
      btn.classList.toggle('listening', isAct);
      btn.innerHTML = `${micIconSvg(isAct)}<span>${isAct ? 'Стоп (слушаю…)' : 'Надиктовать'}</span>`;
    });
    $$('[data-interim]', root).forEach(box => {
      const k = box.dataset.interim;
      box.hidden = k !== activeKey;
      if (k !== activeKey) {
        const span = $(`[data-interim-text="${k}"]`, root);
        if (span) span.textContent = 'Слушаю… говорите по-русски';
      }
    });
  }

  function bindMicButtons(root, onFinalAppend) {
    if (!window.VoiceDictation) return;
    syncMicUi(root, VoiceDictation.getActiveKey());
    $$('[data-mic]', root).forEach(btn => {
      btn.onclick = () => {
        const key = btn.dataset.mic;
        VoiceDictation.start(key, {
          onFinal(k, text) {
            onFinalAppend(k, text);
          },
          onInterim(k, text, forceShow) {
            const box = $(`[data-interim="${k}"]`, root);
            const span = $(`[data-interim-text="${k}"]`, root);
            if (!box || !span) return;
            const visible = forceShow === true || (forceShow !== false && VoiceDictation.getActiveKey() === k);
            box.hidden = !visible;
            if (visible) {
              span.textContent = text ? text : 'Слушаю… говорите по-русски';
            }
          },
          onStateChange(activeKey) {
            syncMicUi(root, activeKey);
          },
          onError(msg) {
            toast(msg, 5200);
          }
        });
      };
    });
  }

  function navigate(view) {
    if (!VIEW_META[view]) return;
    if (view === 'admin' && !Store.isAdmin()) {
      toast('Доступ только для администратора');
      return;
    }
    if (window.VoiceDictation) VoiceDictation.stop();
    if (view !== 'chat') stopChatPolling();
    if (view !== 'duels') stopDuelsTimers();
    if (view !== 'dm') stopDmPolling();
    currentView = view;
    $$('.nav-item').forEach(btn => btn.classList.toggle('active', btn.dataset.view === view));
    $('#pageTitle').textContent = VIEW_META[view].title;
    $('#pageSubtitle').textContent = VIEW_META[view].sub;
    closeMobileMenu();
    render();
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (view === 'admin' && Store.isAdmin() && Store.adminRefreshUsers) {
      Store.adminRefreshUsers()
        .then(() => { if (currentView === 'admin') render(); })
        .catch(() => { if (currentView === 'admin') render(); });
      if (Store.adminRefreshFeedback) {
        Store.adminRefreshFeedback()
          .then(() => { if (currentView === 'admin') render(); })
          .catch(() => {});
      }
      if (Store.adminRefreshDmThreads) {
        Store.adminRefreshDmThreads()
          .then(() => { if (currentView === 'admin') render(); })
          .catch(() => {});
      }
    }
    if (view === 'dm' && Store.refreshDmThreads) {
      startDmPolling();
      Promise.all([
        Store.refreshDmThreads(false).catch(() => {}),
        Store.refreshDirectoryUsers ? Store.refreshDirectoryUsers().catch(() => {}) : Promise.resolve(),
        ui.dmPeerId && Store.refreshDmMessages ? Store.refreshDmMessages(ui.dmPeerId, false).catch(() => {}) : Promise.resolve()
      ]).then(() => {
        updateDmBadge();
        if (currentView === 'dm') render();
      });
    }
    if (view === 'leaderboard' && Store.refreshLeaderboard) {
      Store.refreshLeaderboard()
        .then(() => { if (currentView === 'leaderboard') render(); })
        .catch(() => { if (currentView === 'leaderboard') render(); });
    }
    if (view === 'reviews' && Store.refreshReviews) {
      Store.refreshReviews()
        .then(() => { if (currentView === 'reviews') render(); })
        .catch(() => { if (currentView === 'reviews') render(); });
    }
    if (view === 'chat' && Store.refreshChat) {
      if (Store.markChatSeen) Store.markChatSeen();
      updateChatUnreadBadge();
      startChatPolling();
      if (Store.refreshChatMeta) Store.refreshChatMeta().catch(() => {});
      Store.refreshChat(false)
        .then(() => {
          if (Store.markChatSeen) Store.markChatSeen();
          if (currentView === 'chat') {
            updateChatHeaderMetaDom();
            updateChatListDom(true);
          }
          updateChatUnreadBadge();
        })
        .catch(() => {});
    }
    if (view === 'dashboard' && Store.refreshDailyChallenge) {
      Store.refreshDailyChallenge().then(() => { if (currentView === 'dashboard') render(); }).catch(() => {});
    }
    if (view === 'duels' && Store.refreshDuelsOverview) {
      startDuelsPolling();
      Store.refreshDuelsOverview(false)
        .then(() => { updateDuelsBadge(); if (currentView === 'duels') render(); })
        .catch(() => { if (currentView === 'duels') render(); });
    }
  }

  function closeMobileMenu() {
    $('#sidebar').classList.remove('open');
    $('#sidebarBackdrop').classList.remove('open');
  }

  function renderAuthGate() {
    const gate = $('#authGate');
    const shell = $('#appShell');
    gate.hidden = false;
    shell.hidden = true;
    const isReg = ui.authTab === 'register';

    gate.innerHTML = `
      <div class="auth-card">
        <div class="auth-brand">
          <img src="icons/icon-192.png?v=14" alt="" class="brand-logo-img" />
          <div>
            <h1>Сетевой Экзамен</h1>
            <p>Войдите, чтобы сохранять статистику и историю билетов</p>
          </div>
        </div>

        <div class="auth-tabs">
          <button type="button" class="auth-tab ${!isReg ? 'active' : ''}" data-atab="login">Вход</button>
          <button type="button" class="auth-tab ${isReg ? 'active' : ''}" data-atab="register">Регистрация</button>
        </div>

        ${ui.authError ? `<div class="auth-error">${esc(ui.authError)}</div>` : ''}

        <form id="authForm" class="stack-12" autocomplete="off">
          <div class="field">
            <label for="authUser">Имя пользователя</label>
            <input id="authUser" class="input" type="text" placeholder="${isReg ? 'Имя без мата (2–32 символа)' : 'Например: Алексей'}" maxlength="32" required autofocus />
          </div>
          <div class="field">
            <label for="authPass">Пароль</label>
            <input id="authPass" class="input" type="password" placeholder="${isReg ? 'Минимум 6 символов' : 'Введите пароль'}" required />
          </div>
          ${isReg ? `
            <div class="field">
              <label for="authPass2">Повторите пароль</label>
              <input id="authPass2" class="input" type="password" placeholder="Повторите пароль" required />
            </div>
          ` : ''}
          <button type="submit" id="authSubmitBtn" class="btn btn-primary btn-lg" style="width:100%; margin-top:4px">
            ${isReg ? 'Создать профиль и войти' : 'Войти в профиль'}
          </button>
        </form>

        <div class="auth-foot">
          <span>☁️ Профили и статистика синхронизируются в облаке Supabase между всеми устройствами.</span>
          <button type="button" class="btn btn-sm btn-ghost" id="authThemeBtn">${Store.getTheme() === 'dark' ? '☀️' : '🌙'}</button>
        </div>
      </div>
    `;

    $$('[data-atab]', gate).forEach(b => b.onclick = () => {
      ui.authTab = b.dataset.atab;
      ui.authError = '';
      renderAuthGate();
    });

    $('#authThemeBtn').onclick = () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      Store.setTheme(next);
      renderAuthGate();
    };

    $('#authForm').onsubmit = async e => {
      e.preventDefault();
      const btn = $('#authSubmitBtn');
      const name = $('#authUser').value;
      const pass = $('#authPass').value;
      const pass2 = isReg ? $('#authPass2').value : undefined;
      if (btn) {
        btn.disabled = true;
        btn.textContent = isReg ? 'Создаём профиль…' : 'Входим…';
      }
      let res;
      try {
        const onStatus = msg => { if (btn) btn.textContent = msg; };
        res = isReg
          ? await Store.register(name, pass, pass2, onStatus)
          : await Store.login(name, pass, onStatus);
      } catch (err) {
        res = { ok: false, error: err && err.message ? err.message : 'Ошибка соединения с сервером.' };
      }
      if (!res.ok) {
        ui.authError = res.error;
        renderAuthGate();
        return;
      }
      ui.authError = '';
      resetEphemeralUserState();
      startOnlineHeartbeat();
      gate.hidden = true;
      shell.hidden = false;
      currentView = 'dashboard';
      $$('.nav-item').forEach(btnEl => btnEl.classList.toggle('active', btnEl.dataset.view === 'dashboard'));
      $('#pageTitle').textContent = VIEW_META.dashboard.title;
      $('#pageSubtitle').textContent = VIEW_META.dashboard.sub;
      toast(res.pendingSync
        ? `Добро пожаловать, ${res.user.displayName}! Догружаем статистику из облака…`
        : `Добро пожаловать, ${res.user.displayName}!`, res.pendingSync ? 4200 : 2600);
      render();
      if (Store.refreshDailyChallenge) Store.refreshDailyChallenge().catch(() => {});
      if (Store.refreshDmUnreadCount) Store.refreshDmUnreadCount().catch(() => {});
      if (Store.refreshDuelsOverview) Store.refreshDuelsOverview(true).catch(() => {});
    };
  }

  function render() {
    if (!Store.isAuthenticated()) {
      renderAuthGate();
      return;
    }
    $('#authGate').hidden = true;
    $('#appShell').hidden = false;
    syncSidebarUser();
    updateSidebarStats();
    const root = $('#viewContainer');
    if (currentView === 'dashboard') renderDashboard(root);
    else if (currentView === 'quiz') renderQuiz(root);
    else if (currentView === 'theory') renderTheory(root);
    else if (currentView === 'practice') renderPractice(root);
    else if (currentView === 'cli') renderCli(root);
    else if (currentView === 'flashcards') renderFlashcards(root);
    else if (currentView === 'cheatsheet') renderCheatsheet(root);
    else if (currentView === 'leaderboard') renderLeaderboard(root);
    else if (currentView === 'duels') renderDuels(root);
    else if (currentView === 'chat') renderChat(root);
    else if (currentView === 'dm') renderDm(root);
    else if (currentView === 'reviews') renderReviews(root);
    else if (currentView === 'exam') renderExam(root);
    else if (currentView === 'profile') renderProfile(root);
    else if (currentView === 'admin') {
      if (!Store.isAdmin()) { navigate('dashboard'); return; }
      renderAdmin(root);
    }
  }

  // =========================================================
  // 1. DASHBOARD
  // =========================================================
  function renderDashboard(root) {
    const r = Store.getOverallReadiness();
    const state = Store.get();
    const circ = 2 * Math.PI * 68;
    const offset = circ - (r.overall / 100) * circ;
    let ringColor = '#2563eb';
    let verdict = 'Вытяните первый пробный билет (2 + 1)';
    let advice = 'На реальном экзамене нужно отвечать развёрнуто, а не выбирать варианты в тесте. Вытяните билет из 2 вопросов + 1 практической задачи или тренируйте ответы по отдельным билетам — сайт проверит, раскрыта ли главная суть.';
    if (r.overall >= 80) {
      ringColor = '#059669';
      verdict = 'Отличная готовность к экзамену!';
      advice = 'Вы уверенно владеете теорией и практикой. Пройдите пару случайных билетов в симуляторе экзамена и порешайте рандомный VLSM для закрепления.';
    } else if (r.overall >= 55) {
      ringColor = '#d97706';
      verdict = 'Хорошая база, но есть пробелы';
      advice = 'Сосредоточьтесь на красных и жёлтых плитках ниже, а также дорешайте оставшиеся официальные задачи по подсетям и CLI-лабы.';
    } else if (r.covered > 0 || r.practicalSolved > 0 || r.cliSolved > 0) {
      ringColor = '#dc2626';
      verdict = 'Пока рано на экзамен — есть слабые зоны';
      advice = 'Не переживайте: начните с блока «Что повторить прямо сейчас», разберите конспекты слабых вопросов и прорешайте все 6 практических задач.';
    }

    // Priority list: weak first, then mid, then untested
    const scored = THEORY_DATA.map(t => ({ topic: t, s: Store.getTopicScore(t.id) }));
    const priority = scored
      .filter(x => x.s.status !== 'good')
      .sort((a, b) => {
        const order = { weak: 0, mid: 1, none: 2 };
        if (order[a.s.status] !== order[b.s.status]) return order[a.s.status] - order[b.s.status];
        return (a.s.pct ?? 50) - (b.s.pct ?? 50);
      })
      .slice(0, 6);

    const theoryTiles = scored.map(({ topic, s }) => `
      <button class="heat-tile state-${s.status}" data-open-topic="${topic.id}" title="Q${topic.id}: ${esc(topic.title)}">
        <span class="ht-id">Q${topic.id}</span>
        <span class="ht-val">${s.pct !== null ? s.pct + '%' : '—'}</span>
      </button>
    `).join('');

    const practicalTiles = PRACTICAL_DATA.problems.map(p => {
      const done = state.practicalSolved[p.id] && state.practicalSolved[p.id].solved;
      const att = state.practicalSolved[p.id] ? state.practicalSolved[p.id].attempts : 0;
      const st = done ? 'good' : att > 0 ? 'weak' : 'none';
      return `
        <button class="heat-tile state-${st}" data-open-practical="${p.id}" title="${esc(p.prompt)}">
          <span class="ht-id">П${p.num}</span>
          <span class="ht-val">${done ? 'Решено' : att > 0 ? 'Ошибка' : '—'}</span>
        </button>
      `;
    }).join('');

    const historyHtml = state.examHistory.length
      ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Дата</th><th>Результат</th><th>Процент</th><th>Оценка</th></tr></thead><tbody>
          ${state.examHistory.slice(0, 6).map(h => `
            <tr>
              <td class="mono text-sm">${esc(h.date)}</td>
              <td class="mono">${h.score} / ${h.max}</td>
              <td><span class="chip ${h.pct >= 75 ? 'green' : h.pct >= 50 ? 'amber' : 'red'}">${h.pct}%</span></td>
              <td>${esc(h.label)}</td>
            </tr>`).join('')}
        </tbody></table></div>`
      : `<div class="empty-state">Вы ещё не сдавали пробный экзамен. Запустите симулятор, чтобы получить реалистичную проверку!</div>`;

    const dailySpec = Store.getDailyChallengeSpec ? Store.getDailyChallengeSpec() : null;
    const dailyRows = Store.getDailyResults ? Store.getDailyResults() : [];
    const dailyMe = dailyRows.find(x => x.isMe) || null;
    const dTopic = dailySpec && dailySpec.topic;
    const dBlitz = dailySpec && dailySpec.blitz;
    const dAns = ui.dailyBlitzAns || {};

    const dailyCardHtml = (dailySpec && dTopic && dBlitz) ? `
      <div class="card daily-card">
        <div class="card-header">
          <div>
            <div class="row-wrap" style="gap:8px">
              <span class="chip blue">Билет дня · ${esc(dailySpec.day)}</span>
              ${dailyMe ? `<span class="chip green">Сдано: ${dailyMe.score}/100</span>` : '<span class="chip amber">Единый для всей группы</span>'}
            </div>
            <h3 class="card-title mt-8">Q${dTopic.id}: ${esc(dTopic.title)} + блиц <code>${esc(dBlitz.ip)}/${dBlitz.prefix}</code></h3>
            <p class="card-subtitle">Один вопрос по сути (65 баллов) + одна задача IP/CIDR (35 баллов). Лучший результат дня попадает в мини-топ!</p>
          </div>
          <div class="row-wrap">
            <button type="button" class="btn btn-primary btn-sm" id="dailyToggleBtn">${ui.dailyOpen ? 'Свернуть' : (dailyMe ? 'Улучшить результат' : 'Решить билет дня')}</button>
          </div>
        </div>
        ${ui.dailyOpen ? `
          <div class="stack-12 mt-12">
            <div>
              <div class="exam-q-head mb-8">
                <strong>1. Вопрос по сути (Q${dTopic.id})</strong>
                <span class="word-counter" id="dailyWc">Слов: ${countWords(ui.dailyAnswer)}</span>
              </div>
              <textarea id="dailyAnswerTa" class="textarea answer-textarea-lg" style="min-height:110px" placeholder="Раскройте главную суть своими словами или нажмите «Надиктовать»…">${esc(ui.dailyAnswer)}</textarea>
              ${voiceInterimHtml('daily-q')}
              <div class="row-wrap mt-8">
                ${micBtnHtml('daily-q')}
                <button type="button" class="btn btn-sm btn-ghost" data-open-topic="${dTopic.id}">Открыть конспект Q${dTopic.id}</button>
              </div>
              ${ui.dailyGrade ? renderEssencePanelHtml(ui.dailyGrade, { showNote: false }) : ''}
            </div>
            <div>
              <strong style="display:block; margin-bottom:8px">2. Блиц IP/CIDR: <code>${esc(dBlitz.ip)}/${dBlitz.prefix}</code></strong>
              <div class="grid-3">
                <div class="field"><label>Маска</label><input class="input mono" id="dBlitzMask" placeholder="255.255.255.192" value="${esc(dAns.mask || '')}" /></div>
                <div class="field"><label>Адрес сети</label><input class="input mono" id="dBlitzNet" placeholder="192.168.1.0" value="${esc(dAns.net || '')}" /></div>
                <div class="field"><label>Первый хост</label><input class="input mono" id="dBlitzFirst" placeholder="192.168.1.1" value="${esc(dAns.first || '')}" /></div>
                <div class="field"><label>Последний хост</label><input class="input mono" id="dBlitzLast" placeholder="192.168.1.62" value="${esc(dAns.last || '')}" /></div>
                <div class="field"><label>Broadcast</label><input class="input mono" id="dBlitzBcast" placeholder="192.168.1.63" value="${esc(dAns.broadcast || '')}" /></div>
                <div class="field"><label>Доступно хостов</label><input class="input mono" id="dBlitzHosts" placeholder="62" value="${esc(dAns.hosts || '')}" /></div>
              </div>
              ${dAns.result ? `
                <div class="result-box ${dAns.result.ok ? 'ok' : 'bad'} mt-8">
                  <strong>${dAns.result.ok ? 'Блиц решён верно! (+35 баллов)' : 'В блице есть неточности (+0 баллов)'}</strong>
                  ${dAns.result.msgs.length ? `<ul style="margin:4px 0 0 16px">${dAns.result.msgs.map(m => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}
                </div>
              ` : ''}
            </div>
            <div class="row-wrap">
              <button type="button" class="btn btn-primary" id="dailySubmitBtn">Проверить и сохранить результат дня</button>
            </div>
          </div>
        ` : ''}
        ${dailyRows.length ? `
          <div class="mt-12">
            <div class="text-sm text-soft mb-8"><b>Топ дня (${dailyRows.length}):</b></div>
            <div class="daily-top-list">
              ${dailyRows.slice(0, 5).map(dr => `
                <div class="daily-top-row ${dr.isMe ? 'is-me' : ''}">
                  <div class="row-wrap" style="gap:8px">
                    <span class="mono" style="min-width:22px"><b>${dr.rank === 1 ? '🥇' : dr.rank === 2 ? '🥈' : dr.rank === 3 ? '🥉' : '#' + dr.rank}</b></span>
                    <button type="button" class="user-link-btn" ${userLinkAttr(dr.userId)}>
                      ${renderAvatarHtml(safeDisplayName(dr.displayName), dr.avatarUrl, '')}
                      <span class="user-link-name"><b>${esc(safeDisplayName(dr.displayName))}</b></span>
                    </button>
                    ${dr.isMe ? '<span class="chip blue">Вы</span>' : ''}
                  </div>
                  <div class="row-wrap" style="gap:8px">
                    <span class="text-sm text-soft">Суть ${dr.openPct}% · Блиц ${dr.blitzOk ? '✓' : '×'}</span>
                    <span class="chip ${dr.score >= 80 ? 'green' : dr.score >= 50 ? 'amber' : ''}">${dr.score}/100</span>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        ` : `<div class="text-sm text-soft mt-12">Сегодня ещё никто не сдал билет дня — станьте первым!</div>`}
      </div>
    ` : '';

    root.innerHTML = `
      <div class="stack-16">
        <div class="card hero-card">
          <div class="ring-wrap">
            <svg viewBox="0 0 160 160">
              <circle class="ring-bg" cx="80" cy="80" r="68"></circle>
              <circle class="ring-fg" cx="80" cy="80" r="68" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}" style="stroke:${ringColor}"></circle>
            </svg>
            <div class="ring-center">
              <strong style="color:${ringColor}">${r.overall}%</strong>
              <span>готовность</span>
            </div>
          </div>
          <div class="hero-body">
            <h2>${verdict}</h2>
            <p>${advice}</p>
            <div class="row-wrap">
              <button class="btn btn-primary" id="heroExamBtn">Вытянуть билет (2 вопроса + 1 практика)</button>
              <button class="btn" id="heroWeakBtn">Повторить слабые места</button>
              <button class="btn" id="heroTheoryBtn">Все билеты (22)</button>
              <button class="btn" id="heroPracticeBtn">Решать подсети</button>
            </div>
          </div>
        </div>

        <div class="grid-4">
          <div class="card stat-card">
            <span class="stat-label">Теория / суть (вес 65%)</span>
            <span class="stat-value">${r.theoryPct}%</span>
            <span class="stat-sub">Проверено ${r.covered} из ${r.totalTheory} билетов</span>
          </div>
          <div class="card stat-card">
            <span class="stat-label">Подсети и VLSM (вес 25%)</span>
            <span class="stat-value">${r.practicalSolved}/${r.totalPractical}</span>
            <span class="stat-sub">Официальных + ${r.customSolved}/${r.totalCustom} доп. · ${state.randomPracticalCount || 0} трен.</span>
          </div>
          <div class="card stat-card">
            <span class="stat-label">CLI-лабы (вес 10%)</span>
            <span class="stat-value">${r.cliSolved}/${r.totalCli}</span>
            <span class="stat-sub">Баги Cisco: ${r.bugsSolved}/${r.totalBugs}</span>
          </div>
          <div class="card stat-card">
            <span class="stat-label">Сдано билетов (2+1)</span>
            <span class="stat-value">${state.examHistory.length}</span>
            <span class="stat-sub">${state.examHistory.length ? `Последний: ${state.examHistory[0].pct}% (${state.examHistory[0].label})` : 'Проверьте себя в реальном формате'}</span>
          </div>
        </div>

        ${dailyCardHtml}

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Карта знаний по всем вопросам экзамена</h3>
              <p class="card-subtitle">Нажмите на любую плитку Q1–Q23 или П1–П6, чтобы сразу перейти к теме или задаче</p>
            </div>
            <div class="legend">
              <span class="legend-item"><span class="legend-dot"></span>Не проверено</span>
              <span class="legend-item"><span class="legend-dot weak"></span>Слабо (&lt;45%)</span>
              <span class="legend-item"><span class="legend-dot mid"></span>Средне (45–74%)</span>
              <span class="legend-item"><span class="legend-dot good"></span>Уверенно (≥75%)</span>
            </div>
          </div>
          <div class="text-sm text-soft mb-8">Теоретические вопросы (22, без Q22 и Q24–Q26)</div>
          <div class="heatmap mb-16">${theoryTiles}</div>
          <div class="text-sm text-soft mb-8">Практические задачи (6): П1–П3 классовая, П4–П6 VLSM</div>
          <div class="heatmap">${practicalTiles}</div>
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">Что повторить прямо сейчас</h3>
                <p class="card-subtitle">Темы, которые сильнее всего тянут оценку вниз</p>
              </div>
              <button class="btn btn-sm" id="drillWeakBtn">Тест по слабым</button>
            </div>
            <div class="stack-12">
              ${priority.length ? priority.map(({ topic, s }) => `
                <div class="weak-item">
                  <span class="weak-num ${s.status === 'mid' ? 'mid' : s.status === 'none' ? 'none' : ''}">Q${topic.id}</span>
                  <div class="weak-info">
                    <strong>${esc(topic.title)}</strong>
                    <span>${s.status === 'none' ? 'Ещё не проверялось' : s.status === 'weak' ? `Слабо · ${s.pct}%` : `Нужно закрепить · ${s.pct}%`} · ${esc(topic.source)}</span>
                  </div>
                  <button class="btn btn-sm" data-open-topic="${topic.id}">Открыть</button>
                </div>
              `).join('') : '<div class="empty-state">Все 22 теоретических билета отмечены уверенно (≥75%)! Вы отлично подготовлены.</div>'}
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">История пробных экзаменов</h3>
                <p class="card-subtitle">Прогресс хранится локально в браузере (работает офлайн)</p>
              </div>
              <button class="btn btn-sm btn-primary" id="histExamBtn">Начать</button>
            </div>
            ${historyHtml}
            <div class="row-wrap mt-16">
              <button class="btn btn-sm" id="exportBtn">Экспорт прогресса</button>
              <button class="btn btn-sm" id="importBtn">Импорт JSON</button>
              <button class="btn btn-sm btn-danger" id="resetBtn">Сбросить прогресс</button>
            </div>
          </div>
        </div>
      </div>
    `;

    $('#heroTheoryBtn').onclick = () => { ui.theoryOnlyWeak = false; navigate('theory'); };
    if ($('#heroWeakBtn')) $('#heroWeakBtn').onclick = () => openWeakTheoryReview();
    $('#heroExamBtn').onclick = () => navigate('exam');
    $('#histExamBtn').onclick = () => navigate('exam');
    $('#heroPracticeBtn').onclick = () => navigate('practice');
    $('#drillWeakBtn').onclick = () => startWeakQuiz();

    if ($('#dailyToggleBtn')) {
      $('#dailyToggleBtn').onclick = () => {
        ui.dailyOpen = !ui.dailyOpen;
        render();
      };
    }
    if ($('#dailyAnswerTa')) {
      $('#dailyAnswerTa').oninput = e => {
        ui.dailyAnswer = e.target.value;
        const wc = $('#dailyWc');
        if (wc) wc.textContent = `Слов: ${countWords(ui.dailyAnswer)}`;
      };
      bindMicButtons(root, (_k, spoken) => {
        const ta = $('#dailyAnswerTa');
        const next = window.VoiceDictation && VoiceDictation.appendSpoken
          ? VoiceDictation.appendSpoken(ui.dailyAnswer || '', spoken)
          : ((ui.dailyAnswer.trim() ? ui.dailyAnswer.trim() + ' ' : '') + String(spoken || '').trim());
        ui.dailyAnswer = next;
        if (ta) ta.value = next;
        const wc = $('#dailyWc');
        if (wc) wc.textContent = `Слов: ${countWords(ui.dailyAnswer)}`;
      });
    }
    const syncDailyBlitz = () => {
      if ($('#dBlitzMask')) ui.dailyBlitzAns.mask = $('#dBlitzMask').value;
      if ($('#dBlitzNet')) ui.dailyBlitzAns.net = $('#dBlitzNet').value;
      if ($('#dBlitzFirst')) ui.dailyBlitzAns.first = $('#dBlitzFirst').value;
      if ($('#dBlitzLast')) ui.dailyBlitzAns.last = $('#dBlitzLast').value;
      if ($('#dBlitzBcast')) ui.dailyBlitzAns.broadcast = $('#dBlitzBcast').value;
      if ($('#dBlitzHosts')) ui.dailyBlitzAns.hosts = $('#dBlitzHosts').value;
    };
    ['#dBlitzMask', '#dBlitzNet', '#dBlitzFirst', '#dBlitzLast', '#dBlitzBcast', '#dBlitzHosts'].forEach(sel => {
      const el = $(sel);
      if (el) el.oninput = syncDailyBlitz;
    });
    if ($('#dailySubmitBtn') && dailySpec && dTopic && dBlitz) {
      $('#dailySubmitBtn').onclick = async () => {
        syncDailyBlitz();
        const btn = $('#dailySubmitBtn');
        btn.disabled = true;
        btn.textContent = 'Проверяем…';
        const grade = AnswerGrader.gradeOpenAnswer(dTopic.id, ui.dailyAnswer || '');
        const bRes = SubnetEngine.checkBlitzAnswer(dBlitz, ui.dailyBlitzAns);
        ui.dailyGrade = grade;
        ui.dailyBlitzAns.result = bRes;
        if ((ui.dailyAnswer || '').trim()) Store.recordOpenAnswer(dTopic.id, grade.pct);
        if (bRes.ok && !dailyMe) Store.incBlitzSubnet();
        const saveRes = await Store.submitDailyChallenge(dailySpec.day, dTopic.id, grade.pct, bRes.ok);
        if (!saveRes.ok) toast(saveRes.error, 4500);
        else toast(saveRes.keptBest ? `Сохранено лучшее: ${saveRes.score}/100` : `Билет дня сдан: ${saveRes.score}/100!`);
        if (currentView === 'dashboard') render();
      };
    }

    $$('[data-open-topic]', root).forEach(btn => {
      btn.onclick = () => openTheoryTopic(Number(btn.dataset.openTopic));
    });
    $$('[data-open-practical]', root).forEach(btn => {
      btn.onclick = () => {
        ui.practiceId = btn.dataset.openPractical;
        ui.randomProblem = null;
        resetPracticeFormState();
        navigate('practice');
      };
    });

    $('#exportBtn').onclick = () => {
      const blob = new Blob([Store.exportJson()], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `network-exam-progress-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      toast('Прогресс сохранён в JSON');
    };
    $('#importBtn').onclick = () => $('#importProgressInput').click();
    $('#resetBtn').onclick = () => {
      if (confirm('Точно сбросить весь прогресс (оценки, тесты, задачи, CLI, историю)?')) {
        Store.reset();
        render();
        toast('Прогресс сброшен');
      }
    };
  }

  // =========================================================
  // 2. QUIZ & DIAGNOSTIC
  // =========================================================
  function startQuizSession(title, questions) {
    if (!questions.length) {
      toast('Нет подходящих вопросов для этого режима');
      return;
    }
    ui.quizSession = {
      title,
      questions: shuffle(questions),
      index: 0,
      selected: [],
      answered: false,
      results: []
    };
    navigate('quiz');
  }

  function startExpressDiagnostic() {
    const picked = THEORY_DATA.map(t => {
      const pool = QUIZ_DATA.filter(q => q.topicId === t.id);
      return pool[Math.floor(Math.random() * pool.length)];
    }).filter(Boolean);
    startQuizSession('Экспресс-диагностика (по 1 вопросу на каждый из 22 билетов)', picked);
  }

  function startWeakQuiz() {
    const weakTopics = THEORY_DATA
      .filter(t => Store.getTopicScore(t.id).status !== 'good')
      .map(t => t.id);
    if (!weakTopics.length) {
      toast('Все темы уже уверенные! Запускаем полный банк.');
      startQuizSession('Полное повторение (30 случайных вопросов)', shuffle(QUIZ_DATA).slice(0, 30));
      return;
    }
    const pool = QUIZ_DATA.filter(q => weakTopics.includes(q.topicId));
    startQuizSession(`Тренировка слабых / новых тем (${weakTopics.length} тем)`, shuffle(pool).slice(0, Math.min(24, pool.length)));
  }

  function renderQuiz(root) {
    if (!ui.quizSession) {
      const mistakes = Store.get().mistakes;
      const weakCount = THEORY_DATA.filter(t => {
        const st = Store.getTopicScore(t.id).status;
        return st === 'weak' || st === 'mid';
      }).length;
      root.innerHTML = `
        <div class="stack-16">
          <div class="grid-3">
            <div class="quiz-mode-card" id="qzExpress">
              <span class="chip blue">Рекомендуем для старта</span>
              <h3>Экспресс-диагностика</h3>
              <p>22 вопроса — ровно по 1 на каждый актуальный билет экзамена. Моментально строит карту сильных и слабых тем.</p>
              <span class="text-sm text-muted">~5 минут · 22 вопроса</span>
            </div>
            <div class="quiz-mode-card" id="qzWeak">
              <span class="chip amber">Точечная работа</span>
              <h3>Слабые и новые темы</h3>
              <p>Автоматически выбирает вопросы по билетам, где ещё нет уверенного уровня (≥75%).</p>
              <span class="text-sm text-muted">Слабых/средних сейчас: ${weakCount}</span>
            </div>
            <div class="quiz-mode-card" id="qzMistakes">
              <span class="chip red">Работа над ошибками</span>
              <h3>Мои ошибки</h3>
              <p>Повторный проход всех вопросов, на которые вы ранее ответили неверно. Верный ответ удаляет вопрос из списка.</p>
              <span class="text-sm text-muted">Сейчас в списке: ${mistakes.length}</span>
            </div>
            <div class="quiz-mode-card" id="qzM1">
              <span class="chip">Модуль 1</span>
              <h3>Основы, протоколы и адресация</h3>
              <p>Q1–Q6, Q8–Q10, Q20–Q21: топологии, OSI/TCP-IP, HTTP/DNS/DHCP, почта, FTP/TFTP, кабели, IP/MAC/ARP, классы и VLSM.</p>
              <span class="text-sm text-muted">${QUIZ_DATA.filter(q => THEORY_DATA.find(t => t.id === q.topicId).module === 1).length} вопросов</span>
            </div>
            <div class="quiz-mode-card" id="qzM2">
              <span class="chip">Модуль 2</span>
              <h3>Коммутация и маршрутизация</h3>
              <p>Q7, Q11–Q17: Telnet/SSH, VLAN/802.1Q, отказоустойчивость, STP, EtherChannel, статика, динамика, EIGRP vs OSPF.</p>
              <span class="text-sm text-muted">${QUIZ_DATA.filter(q => THEORY_DATA.find(t => t.id === q.topicId).module === 2).length} вопросов</span>
            </div>
            <div class="quiz-mode-card" id="qzM3">
              <span class="chip">Модуль 3</span>
              <h3>NAT, ACL и Wi-Fi</h3>
              <p>Q18–Q19, Q23: NAT/PAT, списки доступа ACL, wildcard-маски и стандарты Wi-Fi.</p>
              <span class="text-sm text-muted">${QUIZ_DATA.filter(q => THEORY_DATA.find(t => t.id === q.topicId).module === 3).length} вопросов</span>
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">Тест по конкретному билету (Q1–Q21, Q23) или весь банк</h3>
                <p class="card-subtitle">В каждом билете ровно 4 проверочных вопроса</p>
              </div>
              <button class="btn btn-primary btn-sm" id="qzAll">Весь банк (88 вопросов)</button>
            </div>
            <div class="row-wrap">
              <select class="select" id="qzTopicSelect" style="max-width:520px">
                ${THEORY_DATA.map(t => `<option value="${t.id}">Q${t.id}. ${esc(t.title)}</option>`).join('')}
              </select>
              <button class="btn" id="qzTopicStart">Начать тест по теме</button>
            </div>
          </div>
        </div>
      `;

      $('#qzExpress').onclick = startExpressDiagnostic;
      $('#qzWeak').onclick = startWeakQuiz;
      $('#qzMistakes').onclick = () => {
        const list = QUIZ_DATA.filter(q => Store.get().mistakes.includes(q.id));
        if (!list.length) { toast('Список ошибок пуст — отличная работа!'); return; }
        startQuizSession('Работа над ошибками', list);
      };
      $('#qzM1').onclick = () => startQuizSession('Модуль 1: Основы и адресация', QUIZ_DATA.filter(q => THEORY_DATA.find(t => t.id === q.topicId).module === 1));
      $('#qzM2').onclick = () => startQuizSession('Модуль 2: Коммутация и маршрутизация', QUIZ_DATA.filter(q => THEORY_DATA.find(t => t.id === q.topicId).module === 2));
      $('#qzM3').onclick = () => startQuizSession('Модуль 3: NAT, ACL и Wi-Fi', QUIZ_DATA.filter(q => THEORY_DATA.find(t => t.id === q.topicId).module === 3));
      $('#qzAll').onclick = () => startQuizSession('Полный банк (88 вопросов)', QUIZ_DATA);
      $('#qzTopicStart').onclick = () => {
        const tid = Number($('#qzTopicSelect').value);
        startQuizSession(`Проверка билета Q${tid}`, QUIZ_DATA.filter(q => q.topicId === tid));
      };
      return;
    }

    const s = ui.quizSession;
    // Finished screen
    if (s.index >= s.questions.length) {
      const correctCount = s.results.filter(r => r.ok).length;
      const total = s.questions.length;
      const pct = Math.round((correctCount / total) * 100);
      const wrongQs = s.results.filter(r => !r.ok).map(r => r.q);
      root.innerHTML = `
        <div class="card quiz-question-card">
          <div class="card-header">
            <div>
              <span class="chip ${pct >= 75 ? 'green' : pct >= 50 ? 'amber' : 'red'}">${pct >= 75 ? 'Отлично' : pct >= 50 ? 'Средне' : 'Нужно повторить'}</span>
              <h2 class="mt-8" style="margin-bottom:4px">Итог: ${correctCount} из ${total} (${pct}%)</h2>
              <p class="card-subtitle">${esc(s.title)}</p>
            </div>
            <button class="btn" id="qzBackHub">К выбору режима</button>
          </div>
          <div class="progress-track mb-16"><div class="progress-fill ${pct >= 75 ? 'good' : pct >= 50 ? 'mid' : 'low'}" style="width:${pct}%"></div></div>
          ${wrongQs.length ? `
            <h3 class="card-title mb-8">Вопросы с ошибками (${wrongQs.length}):</h3>
            <div class="stack-12 mb-16">
              ${wrongQs.map(q => `
                <div class="result-box err">
                  <div class="row-wrap" style="justify-content:space-between">
                    <strong>Q${q.topicId}: ${esc(q.prompt)}</strong>
                    <button class="btn btn-sm" data-goto-topic="${q.topicId}">Конспект Q${q.topicId}</button>
                  </div>
                  <div class="text-sm mt-8"><b>Верно:</b> ${q.answer.map(i => esc(q.options[i])).join('; ')}</div>
                  <div class="text-sm text-muted mt-8">${esc(q.explanation)}</div>
                </div>
              `).join('')}
            </div>
          ` : '<div class="result-box ok mb-16"><b>Безупречно!</b> Ни одной ошибки в этой сессии.</div>'}
          <div class="row-wrap">
            ${wrongQs.length ? `<button class="btn btn-primary" id="qzRetryWrong">Повторить ошибочные (${wrongQs.length})</button>` : ''}
            <button class="btn" id="qzDashboard">Открыть карту знаний</button>
          </div>
        </div>
      `;
      $('#qzBackHub').onclick = () => { ui.quizSession = null; render(); };
      $('#qzDashboard').onclick = () => { ui.quizSession = null; navigate('dashboard'); };
      if ($('#qzRetryWrong')) $('#qzRetryWrong').onclick = () => startQuizSession('Разбор ошибок сессии', wrongQs);
      $$('[data-goto-topic]', root).forEach(b => {
        b.onclick = () => { ui.quizSession = null; openTheoryTopic(Number(b.dataset.gotoTopic)); };
      });
      return;
    }

    const q = s.questions[s.index];
    const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
    const progressPct = Math.round(((s.index) / s.questions.length) * 100);
    const isOk = s.answered && s.results[s.results.length - 1].ok;

    root.innerHTML = `
      <div class="card quiz-question-card">
        <div class="row-wrap" style="justify-content:space-between; margin-bottom:10px">
          <div class="row-wrap">
            <span class="chip blue">Вопрос ${s.index + 1} / ${s.questions.length}</span>
            <span class="chip">Билет Q${q.topicId}</span>
            <span class="chip">${esc(q.source)}</span>
            ${q.multi ? '<span class="chip purple">Несколько ответов</span>' : ''}
          </div>
          <button class="btn btn-sm btn-ghost" id="qzQuit">Завершить</button>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${progressPct}%"></div></div>
        <div class="quiz-prompt">${esc(q.prompt)}</div>
        <div class="quiz-options">
          ${q.options.map((opt, i) => {
            let cls = '';
            if (s.answered) {
              const sel = s.selected.includes(i);
              const cor = q.answer.includes(i);
              if (sel && cor) cls = 'correct';
              else if (sel && !cor) cls = 'wrong';
              else if (!sel && cor) cls = 'missed';
            } else if (s.selected.includes(i)) {
              cls = 'selected';
            }
            return `
              <button class="option-btn ${cls}" data-opt="${i}" ${s.answered ? 'disabled' : ''}>
                <span class="opt-key">${letters[i]}</span>
                <span>${esc(opt)}</span>
              </button>
            `;
          }).join('')}
        </div>

        ${s.answered ? `
          <div class="explanation-box ${isOk ? 'correct' : 'wrong'}">
            <strong>${isOk ? '✓ Верно!' : '✗ Не совсем верно'}</strong>
            <div>${esc(q.explanation)}</div>
          </div>
          <div class="row-wrap mt-16" style="justify-content:space-between">
            <button class="btn btn-sm" id="qzOpenTopic">Открыть конспект Q${q.topicId}</button>
            <button class="btn btn-primary" id="qzNext">${s.index + 1 < s.questions.length ? 'Следующий вопрос →' : 'Показать итоги'}</button>
          </div>
        ` : (q.multi ? `
          <div class="row-wrap mt-16" style="justify-content:flex-end">
            <button class="btn btn-primary" id="qzCheckMulti" ${s.selected.length ? '' : 'disabled'}>Проверить выбранные (${s.selected.length})</button>
          </div>
        ` : '')}
      </div>
    `;

    $('#qzQuit').onclick = () => { ui.quizSession = null; render(); };
    if ($('#qzOpenTopic')) $('#qzOpenTopic').onclick = () => openTheoryTopic(q.topicId);
    if ($('#qzNext')) $('#qzNext').onclick = () => {
      s.index++;
      s.selected = [];
      s.answered = false;
      render();
    };
    if ($('#qzCheckMulti')) $('#qzCheckMulti').onclick = () => gradeCurrentQuizQuestion();

    $$('[data-opt]', root).forEach(btn => {
      btn.onclick = () => {
        if (s.answered) return;
        const idx = Number(btn.dataset.opt);
        if (q.multi) {
          if (s.selected.includes(idx)) s.selected = s.selected.filter(x => x !== idx);
          else s.selected.push(idx);
          render();
        } else {
          s.selected = [idx];
          gradeCurrentQuizQuestion();
        }
      };
    });
  }

  function gradeCurrentQuizQuestion() {
    const s = ui.quizSession;
    const q = s.questions[s.index];
    const sel = s.selected.slice().sort((a, b) => a - b);
    const ans = q.answer.slice().sort((a, b) => a - b);
    const ok = sel.length === ans.length && sel.every((v, i) => v === ans[i]);
    s.answered = true;
    s.results.push({ q, ok });
    Store.recordQuizAnswer(q, ok);
    render();
  }

  // =========================================================
  // 3. THEORY TICKETS (22)
  // =========================================================
  function openWeakTheoryReview() {
    const scored = THEORY_DATA.map(t => ({ id: t.id, s: Store.getTopicScore(t.id) }));
    const weakMid = scored.filter(x => x.s.status === 'weak' || x.s.status === 'mid')
      .sort((a, b) => (a.s.pct ?? 50) - (b.s.pct ?? 50));
    const untested = scored.filter(x => x.s.status === 'none');
    const targets = weakMid.length ? weakMid : untested;
    if (!targets.length) {
      toast('Слабых мест нет — все 22 билета на уровне «Уверенно» (≥75%)!');
      ui.theoryOnlyWeak = false;
      navigate('theory');
      return;
    }
    ui.theoryModule = 'all';
    ui.theoryStatus = 'all';
    ui.theorySearch = '';
    ui.theoryOnlyWeak = true;
    ui.theoryExpanded = new Set(targets.slice(0, 4).map(x => x.id));
    ui.theoryRevealed = new Set();
    toast(weakMid.length
      ? `Отфильтровано слабых/средних тем: ${weakMid.length}`
      : `Слабых нет — показаны непроверенные темы: ${untested.length}`);
    navigate('theory');
  }

  function openTheoryTopic(topicId) {
    ui.theoryModule = 'all';
    ui.theoryStatus = 'all';
    ui.theoryOnlyWeak = false;
    ui.theorySearch = '';
    ui.theoryExpanded.add(topicId);
    ui.theoryRevealed.add(topicId);
    navigate('theory');
    setTimeout(() => {
      const el = document.getElementById(`ticket-${topicId}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }

  function renderTheory(root) {
    const state = Store.get();
    const q = ui.theorySearch.trim().toLowerCase();
    const hasWeakOrMid = THEORY_DATA.some(t => {
      const st = Store.getTopicScore(t.id).status;
      return st === 'weak' || st === 'mid';
    });
    const filtered = THEORY_DATA.filter(t => {
      if (ui.theoryModule !== 'all' && String(t.module) !== ui.theoryModule) return false;
      const st = Store.getTopicScore(t.id).status;
      if (ui.theoryOnlyWeak) {
        if (hasWeakOrMid ? !(st === 'weak' || st === 'mid') : st !== 'none') return false;
      }
      if (ui.theoryStatus !== 'all' && st !== ui.theoryStatus) return false;
      if (q) {
        const hay = `${t.id} ${t.title} ${t.tags.join(' ')} ${t.summary} ${t.source}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    root.innerHTML = `
      <div class="stack-16">
        ${ui.theoryOnlyWeak ? `
          <div class="theory-weak-banner">
            <span><b>Режим «Повторить слабые места»</b> — ${hasWeakOrMid ? 'показаны только слабые (<45%) и средние (45–74%) билеты' : 'слабых тем нет, показаны непроверенные билеты'} (${filtered.length} шт.).</span>
            <button type="button" class="btn btn-sm" id="clearWeakFilterBtn">Показать все 22</button>
          </div>
        ` : ''}
        <div class="card">
          <div class="row-wrap" style="justify-content:space-between">
            <div class="tabs">
              <button class="tab-btn ${ui.theoryModule === 'all' ? 'active' : ''}" data-mod="all">Все (22)</button>
              <button class="tab-btn ${ui.theoryModule === '1' ? 'active' : ''}" data-mod="1">Модуль 1</button>
              <button class="tab-btn ${ui.theoryModule === '2' ? 'active' : ''}" data-mod="2">Модуль 2</button>
              <button class="tab-btn ${ui.theoryModule === '3' ? 'active' : ''}" data-mod="3">Модуль 3</button>
            </div>
            <label class="row-wrap text-sm" style="cursor:pointer; user-select:none">
              <input type="checkbox" id="oralToggle" ${ui.theoryOralMode ? 'checked' : ''} />
              <span><b>Режим устного экзамена</b> (скрывать ответ до нажатия)</span>
            </label>
          </div>
          <div class="row-wrap mt-12">
            <input type="search" class="input" id="theorySearch" placeholder="Поиск по вопросу, протоколу, термину (например, STP, VLAN, NAT, OSPF)..." value="${esc(ui.theorySearch)}" style="flex:1; min-width:220px" />
            <select class="select" id="theoryStatus" style="width:190px">
              <option value="all" ${ui.theoryStatus === 'all' ? 'selected' : ''}>Любой статус</option>
              <option value="none" ${ui.theoryStatus === 'none' ? 'selected' : ''}>Не начато</option>
              <option value="weak" ${ui.theoryStatus === 'weak' ? 'selected' : ''}>Слабо (&lt;45%)</option>
              <option value="mid" ${ui.theoryStatus === 'mid' ? 'selected' : ''}>Средне (45–74%)</option>
              <option value="good" ${ui.theoryStatus === 'good' ? 'selected' : ''}>Уверенно (≥75%)</option>
            </select>
            <button class="btn btn-sm" id="expandAllBtn">Раскрыть все</button>
            <button class="btn btn-sm" id="collapseAllBtn">Свернуть</button>
          </div>
        </div>

        <div class="stack-12">
          ${filtered.length ? filtered.map(t => {
            const s = Store.getTopicScore(t.id);
            const expanded = ui.theoryExpanded.has(t.id);
            const revealed = !ui.theoryOralMode || ui.theoryRevealed.has(t.id);
            const noteVal = state.notes[t.id] || '';
            const statusChip = s.status === 'good' ? '<span class="chip green">Уверенно</span>'
              : s.status === 'mid' ? '<span class="chip amber">Плаваю</span>'
              : s.status === 'weak' ? '<span class="chip red">Слабо</span>' : '';
            const isExtra = t.source.includes('нет в 15 PDF') || t.source.includes('Дополнение к курсу');

            return `
              <article class="ticket-card ${expanded ? 'expanded' : ''}" id="ticket-${t.id}">
                <button class="ticket-head" type="button" data-toggle-ticket="${t.id}">
                  <span class="ticket-id ${s.status}">${t.id}</span>
                  <div class="ticket-title-wrap">
                    <strong>${esc(t.title)}</strong>
                    <div class="ticket-meta">
                      <span class="chip ${isExtra ? 'purple' : ''}">${esc(t.source)}</span>
                      ${statusChip}
                      ${s.openPct !== null ? `<span class="chip blue">Суть: ${s.openPct}%</span>` : ''}
                      ${s.attempts > 0 ? `<span class="chip">Разминка: ${s.correct}/${s.attempts}</span>` : ''}
                    </div>
                  </div>
                  <svg class="ticket-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>
                </button>
                ${expanded ? `
                  <div class="ticket-body">
                    ${ui.theoryOralMode ? `
                      <div class="oral-box">
                        <div class="exam-q-head">
                          <span class="text-sm text-muted"><b>Напишите полноценный ответ своими словами</b> (главное — правильно передать суть):</span>
                          <span class="word-counter" data-wc="${t.id}">Слов: ${countWords(noteVal)}</span>
                        </div>
                        <textarea class="textarea answer-textarea-lg" data-note="${t.id}" placeholder="Опишите главную суть своими словами или нажмите «Надиктовать»...">${esc(noteVal)}</textarea>
                        ${voiceInterimHtml(`theory-${t.id}`)}
                        <div class="row-wrap mt-8" style="justify-content:space-between">
                          <div class="row-wrap">
                            ${micBtnHtml(`theory-${t.id}`)}
                            <button class="btn btn-sm btn-primary" data-check-essence="${t.id}">Проверить суть ответа</button>
                            <button class="btn btn-sm" data-reveal="${t.id}">
                              ${revealed ? 'Скрыть эталон' : 'Показать эталонный ответ'}
                            </button>
                          </div>
                          <button class="btn btn-sm btn-ghost" data-quiz-topic="${t.id}">Разминка (4 вопр.)</button>
                        </div>
                        ${ui.theoryEssence[t.id] ? renderEssencePanelHtml(ui.theoryEssence[t.id]) : ''}
                      </div>
                    ` : ''}

                    ${revealed ? `
                      <div class="answer-content">
                        <div class="answer-summary"><b>Короткий ответ:</b> ${esc(t.summary)}</div>
                        ${t.sections.map(sec => `
                          <div class="answer-section">
                            <h4>${esc(sec.heading)}</h4>
                            <ul>${sec.items.map(it => `<li>${esc(it)}</li>`).join('')}</ul>
                          </div>
                        `).join('')}
                        ${t.table ? `
                          <div class="table-wrap">
                            <table class="data-table">
                              <thead><tr>${t.table.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>
                              <tbody>${t.table.rows.map(row => `<tr>${row.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
                            </table>
                          </div>
                        ` : ''}
                        ${t.cli ? `
                          <div>
                            <div class="row-wrap mb-8" style="justify-content:space-between">
                              <span class="text-sm text-soft"><b>Команды Cisco IOS / пример настройки</b></span>
                              <button class="btn btn-sm" data-copy-cli="${t.id}">Копировать</button>
                            </div>
                            <pre class="cli-block">${highlightCli(t.cli)}</pre>
                          </div>
                        ` : ''}
                        ${t.traps ? `<div class="trap-box"><strong>⚠ На что обратить внимание / ловушка на экзамене</strong>${esc(t.traps)}</div>` : ''}
                      </div>
                    ` : ''}

                    <div class="rating-bar">
                      <span class="text-sm text-soft">Как вы знаете этот билет?</span>
                      <button class="rate-btn weak ${s.rating === 'weak' ? 'active' : ''}" data-rate="${t.id}" data-val="weak">🔴 Не знаю</button>
                      <button class="rate-btn mid ${s.rating === 'mid' ? 'active' : ''}" data-rate="${t.id}" data-val="mid">🟡 Плаваю</button>
                      <button class="rate-btn good ${s.rating === 'good' ? 'active' : ''}" data-rate="${t.id}" data-val="good">🟢 Уверенно</button>
                      ${!ui.theoryOralMode ? `<button class="btn btn-sm" style="margin-left:auto" data-quiz-topic="${t.id}">4 вопроса по Q${t.id}</button>` : ''}
                    </div>
                  </div>
                ` : ''}
              </article>
            `;
          }).join('') : '<div class="card empty-state">Ничего не найдено. Попробуйте сбросить фильтр или запрос.</div>'}
        </div>
      </div>
    `;

    if ($('#clearWeakFilterBtn')) {
      $('#clearWeakFilterBtn').onclick = () => { ui.theoryOnlyWeak = false; render(); };
    }
    $$('[data-mod]', root).forEach(b => b.onclick = () => { ui.theoryModule = b.dataset.mod; ui.theoryOnlyWeak = false; render(); });
    $('#oralToggle').onchange = e => { ui.theoryOralMode = e.target.checked; render(); };
    $('#theoryStatus').onchange = e => { ui.theoryStatus = e.target.value; render(); };
    $('#theorySearch').oninput = e => {
      ui.theorySearch = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const inp = $('#theorySearch');
      if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
    };
    $('#expandAllBtn').onclick = () => { filtered.forEach(t => { ui.theoryExpanded.add(t.id); ui.theoryRevealed.add(t.id); }); render(); };
    $('#collapseAllBtn').onclick = () => { ui.theoryExpanded.clear(); render(); };

    $$('[data-toggle-ticket]', root).forEach(b => b.onclick = () => {
      const id = Number(b.dataset.toggleTicket);
      if (ui.theoryExpanded.has(id)) {
        if (window.VoiceDictation && VoiceDictation.getActiveKey() === `theory-${id}`) VoiceDictation.stop();
        ui.theoryExpanded.delete(id);
      } else {
        ui.theoryExpanded.add(id);
      }
      render();
    });
    $$('[data-reveal]', root).forEach(b => b.onclick = () => {
      const id = Number(b.dataset.reveal);
      if (ui.theoryRevealed.has(id)) ui.theoryRevealed.delete(id);
      else ui.theoryRevealed.add(id);
      render();
    });
    $$('[data-rate]', root).forEach(b => b.onclick = () => {
      Store.setSelfRating(Number(b.dataset.rate), b.dataset.val);
      render();
    });
    $$('[data-note]', root).forEach(ta => ta.oninput = () => {
      const tid = Number(ta.dataset.note);
      Store.setNote(tid, ta.value);
      const wc = $(`[data-wc="${tid}"]`, root);
      if (wc) wc.textContent = `Слов: ${countWords(ta.value)}`;
    });
    bindMicButtons(root, (key, spoken) => {
      const tid = Number(key.replace('theory-', ''));
      const ta = $(`[data-note="${tid}"]`, root);
      const next = VoiceDictation.appendSpoken(Store.get().notes[tid] || '', spoken);
      Store.setNote(tid, next);
      if (ta) {
        ta.value = next;
        ta.scrollTop = ta.scrollHeight;
      }
      const wc = $(`[data-wc="${tid}"]`, root);
      if (wc) wc.textContent = `Слов: ${countWords(next)}`;
    });
    $$('[data-check-essence]', root).forEach(b => b.onclick = () => {
      const tid = Number(b.dataset.checkEssence);
      const text = Store.get().notes[tid] || '';
      const grade = AnswerGrader.gradeOpenAnswer(tid, text);
      ui.theoryEssence[tid] = grade;
      if (text.trim()) {
        Store.recordOpenAnswer(tid, grade.pct);
        toast(`Суть раскрыта на ${grade.pct}% (${grade.points}/2)`);
      }
      render();
    });
    $$('[data-quiz-topic]', root).forEach(b => b.onclick = () => {
      const tid = Number(b.dataset.quizTopic);
      startQuizSession(`Проверка билета Q${tid}`, QUIZ_DATA.filter(q => q.topicId === tid));
    });
    $$('[data-copy-cli]', root).forEach(b => b.onclick = () => {
      const t = THEORY_DATA.find(x => x.id === Number(b.dataset.copyCli));
      if (t && t.cli && navigator.clipboard) {
        navigator.clipboard.writeText(t.cli).then(() => toast('Команды скопированы'));
      }
    });
  }

  // =========================================================
  // 4. PRACTICAL: SUBNETTING & VLSM
  // =========================================================
  function resetPracticeFormState() {
    ui.classfulState = { cls: '', impossible: false, mask: '', sBits: '', hBits: '', result: null, showHint: false, showSolution: false };
    ui.vlsmState = { rows: [{},{},{}], result: null, showHint: false, showSolution: false };
  }

  function allPracticeProblems() {
    return [...(PRACTICAL_DATA.problems || []), ...(PRACTICAL_DATA.customProblems || [])];
  }

  function resetBlitzForm(newProblem) {
    ui.blitzProblem = newProblem || SubnetEngine.generateBlitzProblem(ui.blitzHard);
    ui.blitzAns = { mask: '', net: '', first: '', last: '', broadcast: '', hosts: '', result: null, showSolution: false };
  }

  function getActiveProblem() {
    if (ui.randomProblem) return ui.randomProblem;
    return allPracticeProblems().find(p => p.id === ui.practiceId) || PRACTICAL_DATA.problems[0];
  }

  function renderBitsBarHtml(cls, maskStr) {
    const def = cls === 'A' ? 8 : cls === 'B' ? 16 : cls === 'C' ? 24 : 0;
    const pfx = SubnetEngine.maskStrToPrefix(maskStr);
    const cells = [];
    for (let i = 0; i < 32; i++) {
      let c = 'unknown';
      let label = '?';
      if (def > 0) {
        if (i < def) { c = 'net'; label = 'N'; }
        else if (pfx !== null && pfx >= def) {
          if (i < pfx) { c = 'sub'; label = 'S'; }
          else { c = 'host'; label = 'H'; }
        } else {
          c = 'host'; label = 'H';
        }
      }
      const octEnd = (i === 7 || i === 15 || i === 23) ? ' oct-end' : '';
      cells.push(`<div class="bit-cell ${c}${octEnd}">${label}</div>`);
    }
    return `
      <div class="bits-bar">${cells.join('')}</div>
      <div class="bits-legend">
        <span><span class="bits-swatch" style="background:#2563eb"></span>Сеть класса (N${def ? ' = ' + def : ''})</span>
        <span><span class="bits-swatch" style="background:#f59e0b"></span>Подсети (S${def && pfx !== null && pfx >= def ? ' = ' + (pfx - def) : ''})</span>
        <span><span class="bits-swatch" style="background:#10b981"></span>Хосты (H${def ? ' = ' + (pfx !== null && pfx >= def ? 32 - pfx : 32 - def) : ''})</span>
      </div>
    `;
  }

  function renderVlsmBarHtml(problem, rows) {
    const blocks = SubnetEngine.computePreviewBlocks(problem, rows);
    const used = blocks.reduce((acc, b) => acc + b.size, 0);
    return `
      <div class="vlsm-bar-wrap">
        <div class="row-wrap mb-8" style="justify-content:space-between">
          <span class="text-sm"><b>Визуальная шкала /24 (${esc(problem.parentIp)} — 256 адресов)</b></span>
          <span class="text-sm mono text-soft">Занято: ${used} / 256 · Свободно: ${Math.max(0, 256 - used)}</span>
        </div>
        <div class="vlsm-bar">
          ${blocks.map(b => `
            <div class="vlsm-seg ${b.overlap ? 'overlap' : 'c' + b.idx}" style="left:${b.pctLeft}%;width:${b.pctWidth}%" title="${esc(b.label)}: .${b.start}–.${b.end} (/${b.prefix}, ${b.size} адр.)">
              ${b.pctWidth >= 11 ? `${esc(b.label)} /${b.prefix}` : (b.pctWidth >= 5 ? esc(b.label) : '')}
            </div>
          `).join('')}
        </div>
        <div class="vlsm-ruler"><span>.0</span><span>.64</span><span>.128</span><span>.192</span><span>.255</span></div>
      </div>
    `;
  }

  function renderPractice(root) {
    const state = Store.get();
    const prob = getActiveProblem();
    const customList = PRACTICAL_DATA.customProblems || [];
    const customSolvedCnt = customList.filter(p => state.practicalSolved[p.id] && state.practicalSolved[p.id].solved).length;

    const tabsHtml = PRACTICAL_DATA.problems.map(p => {
      const active = !ui.blitzActive && !ui.randomProblem && ui.practiceId === p.id;
      const solved = state.practicalSolved[p.id] && state.practicalSolved[p.id].solved;
      return `<button class="tab-btn ${active ? 'active' : ''} ${solved ? 'solved' : ''}" data-prob="${p.id}">П${p.num} · ${p.type === 'classful' ? 'Класс' : 'VLSM'}</button>`;
    }).join('');

    const customTabsHtml = customList.map(p => {
      const active = !ui.blitzActive && !ui.randomProblem && ui.practiceId === p.id;
      const solved = state.practicalSolved[p.id] && state.practicalSolved[p.id].solved;
      return `<button class="tab-btn custom-task ${active ? 'active' : ''} ${solved ? 'solved' : ''}" data-prob="${p.id}">П${p.num} · ${p.type === 'classful' ? 'Класс' : 'VLSM'}</button>`;
    }).join('');

    let bodyHtml = '';
    if (ui.blitzActive) {
      if (!ui.blitzProblem) resetBlitzForm();
      const bp = ui.blitzProblem;
      const ba = ui.blitzAns;
      const fs = ba.result ? ba.result.fieldStatus : {};
      bodyHtml = `
        <div class="stack-16">
          <div class="row-wrap" style="justify-content:space-between">
            <div class="row-wrap" style="gap:6px">
              <span class="chip amber">⚡ Блиц IP/CIDR</span>
              <span class="chip">Решено блиц-задач: ${state.blitzSubnetCount || 0}</span>
            </div>
            <div class="row-wrap" style="gap:6px">
              <button class="btn btn-sm ${!ui.blitzHard ? 'btn-primary' : ''}" id="blitzEasyBtn">Базовый (/24–/30)</button>
              <button class="btn btn-sm ${ui.blitzHard ? 'btn-primary' : ''}" id="blitzHardBtn">Сложный (/17–/30)</button>
            </div>
          </div>

          <div class="blitz-target">
            <div>
              <div class="text-sm text-soft mb-4">Определите все параметры подсети для узла:</div>
              <div class="blitz-target-ip">${esc(bp.ip)}/${bp.prefix}</div>
            </div>
            <button class="btn btn-sm" id="blitzNewBtn">🎲 Новый адрес</button>
          </div>

          <div class="grid-3">
            <div class="field">
              <label for="bzMask">Маска (напр. 255.255.255.192)</label>
              <input id="bzMask" class="input mono ${fs.mask || ''}" placeholder="255.255..." value="${esc(ba.mask)}" />
            </div>
            <div class="field">
              <label for="bzNet">Адрес сети</label>
              <input id="bzNet" class="input mono ${fs.net || ''}" placeholder="x.x.x.x" value="${esc(ba.net)}" />
            </div>
            <div class="field">
              <label for="bzHosts">Доступных хостов (2^H − 2)</label>
              <input id="bzHosts" type="number" class="input mono ${fs.hosts || ''}" placeholder="напр. 62" value="${esc(ba.hosts)}" />
            </div>
            <div class="field">
              <label for="bzFirst">Первый хост</label>
              <input id="bzFirst" class="input mono ${fs.first || ''}" placeholder="x.x.x.x" value="${esc(ba.first)}" />
            </div>
            <div class="field">
              <label for="bzLast">Последний хост</label>
              <input id="bzLast" class="input mono ${fs.last || ''}" placeholder="x.x.x.x" value="${esc(ba.last)}" />
            </div>
            <div class="field">
              <label for="bzBcast">Broadcast</label>
              <input id="bzBcast" class="input mono ${fs.broadcast || ''}" placeholder="x.x.x.x" value="${esc(ba.broadcast)}" />
            </div>
          </div>

          <div class="row-wrap">
            <button class="btn btn-primary" id="blitzCheckBtn">Проверить</button>
            <button class="btn" id="blitzSolBtn">${ba.showSolution ? 'Скрыть разбор' : 'Пошаговый разбор'}</button>
            <button class="btn btn-ghost" id="blitzNextBtn">Следующий пример →</button>
          </div>

          ${ba.result ? `
            <div class="result-box ${ba.result.ok ? 'ok' : 'err'}">
              <strong>${ba.result.ok ? '✓ Идеально! Все 6 параметров подсети найдены верно.' : '✗ Проверьте подсвеченные поля:'}</strong>
              ${ba.result.msgs.length ? `<ul>${ba.result.msgs.map(m => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}
            </div>
          ` : ''}

          ${ba.showSolution ? `
            <div class="result-box warn">
              <strong>Разбор ${esc(bp.ip)}/${bp.prefix} через «магический шаг»:</strong>
              <ul>
                <li>1. Префикс <code>/${bp.prefix}</code> → маска <code>${bp.mask}</code> (под хосты <code>H = 32 − ${bp.prefix} = ${32 - bp.prefix}</code> бит).</li>
                <li>2. Интересный октет — <b>#${bp.interestingOctet}</b> (значение маски <code>${bp.maskOctet}</code>) → шаг <code>256 − ${bp.maskOctet} = ${bp.step}</code>.</li>
                <li>3. Адрес сети (кратно шагу ${bp.step}): <code>${bp.net}</code>.</li>
                <li>4. Broadcast (следующая сеть − 1): <code>${bp.broadcast}</code>.</li>
                <li>5. Хосты: от <code>${bp.first}</code> до <code>${bp.last}</code> (всего <code>2^${32 - bp.prefix} − 2 = ${bp.usableHosts}</code> хостов).</li>
              </ul>
            </div>
          ` : ''}
        </div>
      `;
    } else if (prob.type === 'classful') {
      const cs = ui.classfulState;
      const analysis = SubnetEngine.analyzeClassful(prob.network, prob.reqSubnets, prob.reqHosts);
      bodyHtml = `
        <div class="stack-16">
          <div class="row-wrap" style="justify-content:space-between">
            <div>
              <span class="chip blue">${prob.isRandom ? 'Случайная тренировка' : (prob.isCustom ? `Авторская задача №${prob.num} (доп.)` : `Официальная задача №${prob.num}`)}</span>
              <span class="chip">Классовая адресация (N + S + H = 32)</span>
            </div>
            <button class="btn btn-sm" id="btnHint">${cs.showHint ? 'Скрыть подсказку' : 'Подсказка'}</button>
          </div>
          <div class="result-box info" style="font-size:15.5px"><b>Условие:</b> ${esc(prob.prompt)}</div>
          ${cs.showHint ? `<div class="trap-box"><strong>Подсказка</strong>${esc(prob.hint)}</div>` : ''}

          <div>
            <div class="text-sm text-muted mb-8"><b>1. Выберите класс сети ${esc(prob.network)}:</b></div>
            <div class="tabs">
              ${['A', 'B', 'C'].map(c => `<button class="tab-btn ${cs.cls === c ? 'active' : ''}" data-cls="${c}">Класс ${c} (/${c === 'A' ? 8 : c === 'B' ? 16 : 24})</button>`).join('')}
            </div>
          </div>

          <label class="row-wrap" style="cursor:pointer; padding:10px 12px; border:1px solid var(--border); border-radius:var(--radius-sm); background:var(--surface-2)">
            <input type="checkbox" id="chkImpossible" ${cs.impossible ? 'checked' : ''} />
            <span><b>В рамках классовой адресации решить невозможно</b> (не хватает бит в хостовой части)</span>
          </label>

          <div class="grid-3" style="${cs.impossible ? 'opacity:0.45; pointer-events:none' : ''}">
            <div class="field">
              <label for="inpMask">Итоговая маска или префикс</label>
              <input id="inpMask" class="input mono" placeholder="255.255.255.0 или /24" value="${esc(cs.mask)}" />
            </div>
            <div class="field">
              <label for="inpS">Заимствовано бит S (необяз.)</label>
              <input id="inpS" type="number" min="0" max="24" class="input mono" placeholder="напр. 8" value="${esc(cs.sBits)}" />
            </div>
            <div class="field">
              <label for="inpH">Осталось бит хостов H (необяз.)</label>
              <input id="inpH" type="number" min="0" max="24" class="input mono" placeholder="напр. 8" value="${esc(cs.hBits)}" />
            </div>
          </div>

          <div id="bitsLive">${renderBitsBarHtml(cs.cls, cs.mask)}</div>

          <div class="row-wrap">
            <button class="btn btn-primary" id="btnCheckClassful">Проверить решение</button>
            <button class="btn" id="btnToggleSolution">${cs.showSolution ? 'Скрыть разбор' : 'Пошаговое решение'}</button>
            ${prob.isRandom ? `<button class="btn" id="btnNewRandC">Другая задача</button>` : ''}
          </div>

          ${cs.result ? `
            <div class="result-box ${cs.result.ok ? 'ok' : 'err'}">
              <strong>${cs.result.ok ? '✓ Верно! Задача решена правильно.' : '✗ Есть ошибки — проверьте:'}</strong>
              ${cs.result.details.length ? `<ul>${cs.result.details.map(d => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}
              ${cs.result.errors.length ? `<ul>${cs.result.errors.map(e => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
            </div>
          ` : ''}

          ${cs.showSolution ? `
            <div class="result-box warn">
              <strong>Пошаговое решение для ${esc(prob.network)} (${prob.reqSubnets} подсетей, ${prob.reqHosts} хостов):</strong>
              <ul>
                <li>1. Первый октет <b>${prob.network.split('.')[0]}</b> → <b>Класс ${analysis.cls}</b>, маска по умолчанию <code>/${analysis.defaultPrefix}</code> (<code>${analysis.defaultMask}</code>), <code>N = ${analysis.defaultPrefix}</code>, свободно <b>${analysis.availableBits} бит</b>.</li>
                <li>2. Для ${prob.reqSubnets} подсетей нужно <code>2^S ≥ ${prob.reqSubnets}</code> → минимум <code>S = ${analysis.minS}</code> (<code>2^${analysis.minS} = ${Math.pow(2, analysis.minS)}</code>).</li>
                <li>3. Для ${prob.reqHosts} хостов нужно <code>2^H − 2 ≥ ${prob.reqHosts}</code> → минимум <code>H = ${analysis.minH}</code> (<code>2^${analysis.minH} − 2 = ${Math.pow(2, analysis.minH) - 2}</code>).</li>
                <li>4. Сумма минимальных бит: <code>${analysis.minS} + ${analysis.minH} = ${analysis.minS + analysis.minH}</code> ${analysis.possible ? `≤ ${analysis.availableBits} → <b>решение есть!</b>` : `> ${analysis.availableBits} → <b>В КЛАССОВОЙ АДРЕСАЦИИ НЕВОЗМОЖНО!</b>`}</li>
                ${analysis.possible ? `<li>5. Подходящие маски (${analysis.validPrefixes.length}): ${analysis.validPrefixes.map(v => `<code>/${v.prefix}</code> (${v.mask}: ${v.subnets} подсетей, ${v.hosts} хостов)`).join('; ')}.</li>` : ''}
                ${!analysis.possible && analysis.isPrivate192 ? `<li><b>Ловушка RFC 1918:</b> Не путайте! Как <i>частный бесклассовый</i> диапазон <code>192.168.0.0/16</code> (255.255.0.0) адрес вмещает 16 бит и решается маской <code>/24</code>, но строго в <i>классовой</i> адресации 192.168.0.0 — это класс C (<code>/24</code>), и отбирать биты у <code>N</code> запрещено!</li>` : ''}
              </ul>
            </div>
          ` : ''}
        </div>
      `;
    } else {
      // VLSM
      const vs = ui.vlsmState;
      const canon = SubnetEngine.solveVlsmCanonical(prob.parentIp, prob.parentPrefix, prob.subnets);
      bodyHtml = `
        <div class="stack-16">
          <div class="row-wrap" style="justify-content:space-between">
            <div>
              <span class="chip blue">${prob.isRandom ? 'Случайная тренировка' : (prob.isCustom ? `Авторская задача №${prob.num} (доп.)` : `Официальная задача №${prob.num}`)}</span>
              <span class="chip">Бесклассовая адресация (VLSM)</span>
            </div>
            <button class="btn btn-sm" id="btnHint">${vs.showHint ? 'Скрыть подсказку' : 'Подсказка'}</button>
          </div>
          <div class="result-box info">
            <b>Условие:</b> ${esc(prob.prompt)}
            <div class="mt-8 row-wrap">${prob.subnets.map(s => `<span class="chip">${esc(s.name)}</span>`).join('')}</div>
          </div>
          <div class="text-sm text-soft">Правило лекции 1.5: слово «адресов» в условии трактуется как <b>доступных хостов</b> (+2 на адрес сети и broadcast). Проверяется <b>любая</b> корректная непересекающаяся расстановка блоков внутри <code>${esc(prob.parentIp)}/24</code>!</div>
          ${vs.showHint ? `<div class="trap-box"><strong>Подсказка</strong>Начинайте распределение с <b>САМОЙ БОЛЬШОЙ</b> подсети! Для каждой выберите степень двойки <code>2^H − 2 ≥ нужно</code> (например, 110 → 128 (/25), 55–62 → 64 (/26), 20–25 → 32 (/27), 13 → 16 (/28), 5 → 8 (/29)).</div>` : ''}

          <div id="vlsmBarLive">${renderVlsmBarHtml(prob, vs.rows)}</div>

          <div class="table-wrap">
            <table class="data-table vlsm-table">
              <thead>
                <tr>
                  <th>Подсеть</th>
                  <th>Адрес сети</th>
                  <th>Префикс или маска</th>
                  <th>Первый хост</th>
                  <th>Последний хост</th>
                  <th>Broadcast</th>
                </tr>
              </thead>
              <tbody>
                ${prob.subnets.map((sub, i) => {
                  const row = vs.rows[i] || {};
                  const fs = vs.result ? vs.result.rowResults[i].fieldStatus : {};
                  return `
                    <tr>
                      <td><b>${esc(sub.name)}</b></td>
                      <td><input class="input ${fs.net || ''}" data-vr="${i}" data-vf="net" placeholder="${esc(prob.parentIp)}" value="${esc(row.net || '')}" /></td>
                      <td><input class="input pfx ${fs.mask || ''}" data-vr="${i}" data-vf="mask" placeholder="/25 или 255..." value="${esc(row.mask || '')}" /></td>
                      <td><input class="input ${fs.first || ''}" data-vr="${i}" data-vf="first" placeholder="Первый IP" value="${esc(row.first || '')}" /></td>
                      <td><input class="input ${fs.last || ''}" data-vr="${i}" data-vf="last" placeholder="Последний IP" value="${esc(row.last || '')}" /></td>
                      <td><input class="input ${fs.broadcast || ''}" data-vr="${i}" data-vf="broadcast" placeholder="Broadcast" value="${esc(row.broadcast || '')}" /></td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>

          <div class="row-wrap">
            <button class="btn btn-primary" id="btnCheckVlsm">Проверить решение</button>
            <button class="btn" id="btnToggleSolution">${vs.showSolution ? 'Скрыть решение' : 'Пошаговое решение'}</button>
            <button class="btn btn-ghost" id="btnClearVlsm">Очистить поля</button>
            ${prob.isRandom ? `<button class="btn" id="btnNewRandV">Другая задача</button>` : ''}
          </div>

          ${vs.result ? `
            <div class="result-box ${vs.result.ok ? 'ok' : 'err'}">
              <strong>${vs.result.ok ? `✓ Отлично! Все ${prob.subnets.length} подсети рассчитаны верно и без перекрытий.` : '✗ Проверьте подсвеченные поля:'}</strong>
              ${vs.result.globalErrors.length ? `<ul>${vs.result.globalErrors.map(e => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
              ${vs.result.rowResults.filter(r => r.msgs.length).map(r => `
                <div class="mt-8"><b>Подсеть ${esc(r.label)} (${r.needed} адр.):</b><ul>${r.msgs.map(m => `<li>${esc(m)}</li>`).join('')}</ul></div>
              `).join('')}
            </div>
          ` : ''}

          ${vs.showSolution ? `
            <div class="result-box warn">
              <strong>Каноническое решение (сортировка от большей к меньшей):</strong>
              <div class="table-wrap mt-8">
                <table class="data-table">
                  <thead><tr><th>Подсеть</th><th>Блок (2^H)</th><th>Сеть / префикс</th><th>Маска</th><th>Диапазон хостов</th><th>Broadcast</th></tr></thead>
                  <tbody>
                    ${canon.allocated.map(a => `
                      <tr>
                        <td><b>${esc(a.name)}</b></td>
                        <td class="mono">${a.size} (${a.usableHosts} хостов)</td>
                        <td class="mono">${a.net}/${a.prefix}</td>
                        <td class="mono">${a.mask}</td>
                        <td class="mono">${a.firstHost} – ${a.lastHost}</td>
                        <td class="mono">${a.broadcast}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
              <div class="text-sm mt-8">
                Использовано адресов: <b>${canon.totalUsed} / 256</b>.
                ${canon.freeCount > 0 ? `Свободный остаток: <b>${canon.freeCount}</b> адр. (<code>${canon.freeRange}</code>).` : '<b>Сеть заполнена полностью (100%)!</b>'}
              </div>
            </div>
          ` : ''}
        </div>
      `;
    }

    root.innerHTML = `
      <div class="stack-16">
        <div class="card">
          <div class="stack-12">
            <div>
              <div class="practice-group-label">Официальные задачи из PDF (идут в % готовности)</div>
              <div class="row-wrap" style="justify-content:space-between">
                <div class="tabs">${tabsHtml}</div>
                <div class="row-wrap">
                  <button class="btn btn-sm" id="genRandClassful">🎲 Случ. классовая</button>
                  <button class="btn btn-sm" id="genRandVlsm">🎲 Случ. VLSM (3–4)</button>
                  <button class="tab-btn blitz-btn ${ui.blitzActive ? 'active' : ''}" id="openBlitzBtn">⚡ Блиц IP/CIDR (${state.blitzSubnetCount || 0})</button>
                </div>
              </div>
            </div>
            <div>
              <div class="practice-group-label">Авторские тренажёры (дополнительная практика · ${customSolvedCnt}/${customList.length})</div>
              <div class="tabs">${customTabsHtml}</div>
            </div>
          </div>
        </div>
        <div class="card">${bodyHtml}</div>
      </div>
    `;

    $$('[data-prob]', root).forEach(b => b.onclick = () => {
      ui.blitzActive = false;
      ui.practiceId = b.dataset.prob;
      ui.randomProblem = null;
      resetPracticeFormState();
      render();
    });
    $('#genRandClassful').onclick = () => { ui.blitzActive = false; ui.randomProblem = SubnetEngine.generateRandomClassful(); resetPracticeFormState(); render(); };
    $('#genRandVlsm').onclick = () => {
      ui.blitzActive = false;
      const p = SubnetEngine.generateRandomVlsm();
      ui.randomProblem = p;
      ui.vlsmState = { rows: p.subnets.map(() => ({})), result: null, showHint: false, showSolution: false };
      ui.classfulState = { cls: '', impossible: false, mask: '', sBits: '', hBits: '', result: null, showHint: false, showSolution: false };
      render();
    };
    $('#openBlitzBtn').onclick = () => {
      ui.blitzActive = true;
      if (!ui.blitzProblem) resetBlitzForm();
      render();
    };

    if (ui.blitzActive) {
      const ba = ui.blitzAns;
      const bindField = (id, key) => {
        const el = $(id, root);
        if (el) el.oninput = e => { ba[key] = e.target.value; };
      };
      bindField('#bzMask', 'mask');
      bindField('#bzNet', 'net');
      bindField('#bzFirst', 'first');
      bindField('#bzLast', 'last');
      bindField('#bzBcast', 'broadcast');
      bindField('#bzHosts', 'hosts');
      $('#blitzEasyBtn').onclick = () => { ui.blitzHard = false; resetBlitzForm(); render(); };
      $('#blitzHardBtn').onclick = () => { ui.blitzHard = true; resetBlitzForm(); render(); };
      $('#blitzNewBtn').onclick = () => { resetBlitzForm(); render(); };
      $('#blitzNextBtn').onclick = () => { resetBlitzForm(); render(); };
      $('#blitzSolBtn').onclick = () => { ba.showSolution = !ba.showSolution; render(); };
      $('#blitzCheckBtn').onclick = () => {
        ba.result = SubnetEngine.checkBlitzAnswer(ui.blitzProblem, ba);
        if (ba.result.ok) {
          Store.incBlitzSubnet();
          toast('Блиц решён верно! +1');
        }
        render();
      };
    } else if (prob.type === 'classful') {
      const cs = ui.classfulState;
      $('#btnHint').onclick = () => { cs.showHint = !cs.showHint; render(); };
      $('#btnToggleSolution').onclick = () => { cs.showSolution = !cs.showSolution; render(); };
      if ($('#btnNewRandC')) $('#btnNewRandC').onclick = () => { ui.randomProblem = SubnetEngine.generateRandomClassful(); resetPracticeFormState(); render(); };
      $$('[data-cls]', root).forEach(b => b.onclick = () => { cs.cls = b.dataset.cls; render(); });
      $('#chkImpossible').onchange = e => { cs.impossible = e.target.checked; render(); };
      $('#inpMask').oninput = e => { cs.mask = e.target.value; $('#bitsLive').innerHTML = renderBitsBarHtml(cs.cls, cs.mask); };
      $('#inpS').oninput = e => { cs.sBits = e.target.value; };
      $('#inpH').oninput = e => { cs.hBits = e.target.value; };
      $('#btnCheckClassful').onclick = () => {
        cs.result = SubnetEngine.checkClassfulAnswer(prob, cs);
        if (!prob.isRandom) Store.markPracticalSolved(prob.id, cs.result.ok);
        else if (cs.result.ok) Store.incRandomPractical();
        if (cs.result.ok) toast('Верно! Отличное решение');
        render();
      };
    } else {
      const vs = ui.vlsmState;
      $('#btnHint').onclick = () => { vs.showHint = !vs.showHint; render(); };
      $('#btnToggleSolution').onclick = () => { vs.showSolution = !vs.showSolution; render(); };
      $('#btnClearVlsm').onclick = () => { vs.rows = prob.subnets.map(() => ({})); vs.result = null; render(); };
      if ($('#btnNewRandV')) $('#btnNewRandV').onclick = () => {
        const p = SubnetEngine.generateRandomVlsm();
        ui.randomProblem = p;
        ui.vlsmState = { rows: p.subnets.map(() => ({})), result: null, showHint: false, showSolution: false };
        render();
      };
      $$('[data-vr]', root).forEach(inp => inp.oninput = () => {
        const i = Number(inp.dataset.vr);
        const f = inp.dataset.vf;
        if (!vs.rows[i]) vs.rows[i] = {};
        vs.rows[i][f] = inp.value;
        $('#vlsmBarLive').innerHTML = renderVlsmBarHtml(prob, vs.rows);
      });
      $('#btnCheckVlsm').onclick = () => {
        vs.result = SubnetEngine.checkVlsmAnswer(prob, vs.rows);
        if (!prob.isRandom) Store.markPracticalSolved(prob.id, vs.result.ok);
        else if (vs.result.ok) Store.incRandomPractical();
        if (vs.result.ok) toast(`Все ${prob.subnets.length} подсети рассчитаны верно!`);
        render();
      };
    }
  }

  // =========================================================
  // 5. CLI TRAINER
  // =========================================================
  function initCliLab(labId) {
    ui.cliLabId = labId;
    const lab = CLI_LABS.find(l => l.id === labId) || CLI_LABS[0];
    ui.cliStep = 0;
    ui.cliChips = shuffle(lab.steps.map((s, idx) => ({ idx, cmd: s.cmd, used: false })));
    ui.cliLog = [{ cls: 'prompt-meta', text: `! Задача: ${lab.goal}` }];
    ui.cliWrongFlash = null;
  }

  function normCmd(s) {
    return String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function renderCli(root) {
    if (!ui.cliChips.length) initCliLab(ui.cliLabId);
    const state = Store.get();
    const bugs = window.CONFIG_BUGS || [];
    const cliDoneCount = CLI_LABS.filter(l => state.cliCompleted[l.id] && state.cliCompleted[l.id].completed).length;
    const bugsDoneCount = bugs.filter(b => state.configBugsSolved && state.configBugsSolved[b.id] && state.configBugsSolved[b.id].solved).length;

    const topSwitchHtml = `
      <div class="card">
        <div class="tabs">
          <button type="button" class="tab-btn ${ui.cliViewMode === 'labs' ? 'active' : ''}" data-cli-view="labs">💻 CLI-лабораторные (${cliDoneCount}/${CLI_LABS.length})</button>
          <button type="button" class="tab-btn ${ui.cliViewMode === 'bugs' ? 'active' : ''}" data-cli-view="bugs">🕵️ Найди ошибку в конфиге (${bugsDoneCount}/${bugs.length})</button>
        </div>
      </div>
    `;

    if (ui.cliViewMode === 'bugs' && bugs.length) {
      const idx = Math.max(0, Math.min(bugs.length - 1, ui.bugIdx || 0));
      const bug = bugs[idx];
      const solvedMap = state.configBugsSolved || {};
      const sel = ui.bugSelected instanceof Set ? ui.bugSelected : new Set();
      const bugSet = new Set(bug.bugLines);
      const exactMatch = ui.bugChecked && sel.size === bugSet.size && Array.from(sel).every(i => bugSet.has(i));

      root.innerHTML = `
        <div class="stack-16">
          ${topSwitchHtml}
          <div class="card">
            <div class="tabs mb-12">
              ${bugs.map((b, i) => {
                const isDone = solvedMap[b.id] && solvedMap[b.id].solved;
                return `<button type="button" class="tab-btn ${i === idx ? 'active' : ''} ${isDone ? 'solved' : ''}" data-bug-idx="${i}">#${b.num} (Q${b.topicId})</button>`;
              }).join('')}
            </div>
            <div class="row-wrap" style="justify-content:space-between">
              <div>
                <h3 class="card-title">Задача #${bug.num}: ${esc(bug.title)}</h3>
                <p class="card-subtitle">${esc(bug.prompt)} <b>Нужно отметить строк: ${bug.bugLines.length}.</b></p>
              </div>
              <span class="chip ${solvedMap[bug.id] && solvedMap[bug.id].solved ? 'green' : 'blue'}">${solvedMap[bug.id] && solvedMap[bug.id].solved ? 'Решено' : `Q${bug.topicId}`}</span>
            </div>
          </div>

          <div class="terminal-shell">
            <div class="terminal-top">
              <span class="t-dot r"></span><span class="t-dot y"></span><span class="t-dot g"></span>
              <span style="margin-left:6px">cisco-bug-hunt-${bug.num}.cfg — нажмите на ошибочные строки</span>
            </div>
            <div class="bug-terminal-lines">
              ${bug.lines.map((line, i) => {
                const isSel = sel.has(i);
                const isBug = bugSet.has(i);
                let cls = '';
                let tag = '';
                if (ui.bugChecked) {
                  if (isSel && isBug) { cls = 'hit'; tag = '<span class="bug-line-tag" style="background:rgba(16,185,129,.35)">✓ Ошибка найдена</span>'; }
                  else if (isSel && !isBug) { cls = 'miss'; tag = '<span class="bug-line-tag" style="background:rgba(239,68,68,.35)">✗ Тут верно</span>'; }
                  else if (!isSel && isBug && ui.bugShowFix) { cls = 'reveal'; tag = '<span class="bug-line-tag" style="background:rgba(245,158,11,.35)">! Пропущено</span>'; }
                } else if (isSel) {
                  cls = 'selected';
                  tag = '<span class="bug-line-tag" style="background:rgba(59,130,246,.35)">Выбрано</span>';
                }
                return `<button type="button" class="bug-line ${cls}" data-bug-line="${i}"><span class="bug-line-num">${i + 1}</span><span>${esc(line)}</span>${tag}</button>`;
              }).join('')}
            </div>
          </div>

          <div class="row-wrap">
            <button type="button" class="btn btn-primary" id="bugCheckBtn" ${sel.size === 0 ? 'disabled' : ''}>Проверить (${sel.size}/${bug.bugLines.length})</button>
            <button type="button" class="btn btn-sm" id="bugRevealBtn">${ui.bugShowFix ? 'Скрыть исправление' : 'Показать исправление'}</button>
            <button type="button" class="btn btn-sm" id="bugResetBtn">Сбросить выбор</button>
            <button type="button" class="btn btn-sm" id="bugNextBtn">Следующая →</button>
            <button type="button" class="btn btn-sm btn-ghost" id="bugOpenTheoryBtn">Конспект Q${bug.topicId}</button>
          </div>

          ${ui.bugChecked ? `
            <div class="result-box ${exactMatch ? 'ok' : 'bad'}">
              <strong>${exactMatch ? 'Отлично! Все ошибочные строки найдены точно.' : 'Не совсем точно — посмотрите подсветку строк или откройте исправление.'}</strong>
              ${(exactMatch || ui.bugShowFix) ? `<div class="mt-8">${esc(bug.explanation)}</div>` : ''}
            </div>
          ` : ''}

          ${ui.bugShowFix ? `
            <div class="card">
              <strong style="display:block; margin-bottom:6px">Как исправить:</strong>
              <pre class="code-block" style="margin:0">${esc(bug.fix)}</pre>
              ${!ui.bugChecked ? `<div class="text-sm text-muted mt-8">${esc(bug.explanation)}</div>` : ''}
            </div>
          ` : ''}
        </div>
      `;

      $$('[data-cli-view]', root).forEach(b => b.onclick = () => { ui.cliViewMode = b.dataset.cliView; render(); });
      $$('[data-bug-idx]', root).forEach(b => b.onclick = () => {
        ui.bugIdx = Number(b.dataset.bugIdx);
        ui.bugSelected = new Set();
        ui.bugChecked = false;
        ui.bugShowFix = false;
        render();
      });
      $$('[data-bug-line]', root).forEach(b => b.onclick = () => {
        const li = Number(b.dataset.bugLine);
        if (ui.bugSelected.has(li)) ui.bugSelected.delete(li);
        else ui.bugSelected.add(li);
        ui.bugChecked = false;
        render();
      });
      $('#bugCheckBtn').onclick = () => {
        ui.bugChecked = true;
        const ok = ui.bugSelected.size === bugSet.size && Array.from(ui.bugSelected).every(i => bugSet.has(i));
        if (Store.markConfigBugSolved) Store.markConfigBugSolved(bug.id, ok);
        if (ok) {
          ui.bugShowFix = true;
          toast(`Задача #${bug.num} решена верно!`);
        } else {
          toast('Проверьте выделенные строки — попробуйте ещё раз');
        }
        render();
      };
      $('#bugRevealBtn').onclick = () => { ui.bugShowFix = !ui.bugShowFix; render(); };
      $('#bugResetBtn').onclick = () => { ui.bugSelected = new Set(); ui.bugChecked = false; ui.bugShowFix = false; render(); };
      $('#bugNextBtn').onclick = () => {
        ui.bugIdx = (idx + 1) % bugs.length;
        ui.bugSelected = new Set();
        ui.bugChecked = false;
        ui.bugShowFix = false;
        render();
      };
      $('#bugOpenTheoryBtn').onclick = () => openTheoryTopic(bug.topicId);
      return;
    }

    const lab = CLI_LABS.find(l => l.id === ui.cliLabId) || CLI_LABS[0];
    const done = ui.cliStep >= lab.steps.length;
    const cur = done ? null : lab.steps[ui.cliStep];

    root.innerHTML = `
      <div class="stack-16">
        ${topSwitchHtml}
        <div class="card">
          <div class="tabs mb-12">
            ${CLI_LABS.map(l => {
              const completed = state.cliCompleted[l.id] && state.cliCompleted[l.id].completed;
              return `<button class="tab-btn ${l.id === lab.id ? 'active' : ''} ${completed ? 'solved' : ''}" data-lab="${l.id}">Q${l.topicId}</button>`;
            }).join('')}
          </div>
          <div class="row-wrap" style="justify-content:space-between">
            <div>
              <h3 class="card-title">${esc(lab.title)}</h3>
              <p class="card-subtitle">${esc(lab.goal)} <span class="chip">${esc(lab.source)}</span></p>
            </div>
            <div class="tabs">
              <button class="tab-btn ${ui.cliMode === 'build' ? 'active' : ''}" data-cmode="build">Сборка из команд</button>
              <button class="tab-btn ${ui.cliMode === 'type' ? 'active' : ''}" data-cmode="type">Ручной ввод</button>
            </div>
          </div>
        </div>

        <div class="terminal-shell">
          <div class="terminal-top">
            <span class="t-dot r"></span><span class="t-dot y"></span><span class="t-dot g"></span>
            <span style="margin-left:6px">${esc(lab.id)} — Cisco IOS Simulator (${ui.cliStep}/${lab.steps.length})</span>
          </div>
          <div class="terminal-body" id="termBody">
            ${ui.cliLog.map(l => `<div class="t-line ${l.cls}">${esc(l.text)}</div>`).join('')}
            ${!done ? `<div class="t-line hint" style="margin-top:8px">▶ Шаг ${ui.cliStep + 1}: ${esc(cur.desc)}</div>` : `<div class="t-line done" style="margin-top:8px">✓ Лабораторная полностью выполнена! Все команды введены в правильном порядке.</div>`}
          </div>
          ${ui.cliMode === 'type' && !done ? `
            <div class="terminal-input-row">
              <span class="terminal-prompt">${esc(cur.prompt)}</span>
              <input class="terminal-input" id="cliInput" placeholder="Введите команду Cisco IOS и нажмите Enter..." autocomplete="off" spellcheck="false" />
            </div>
          ` : ''}
        </div>

        ${ui.cliMode === 'build' && !done ? `
          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">Выберите следующую команду для шага ${ui.cliStep + 1}</h3>
                <p class="card-subtitle">Промпт: <code>${esc(cur.prompt)}</code> — ${esc(cur.desc)}</p>
              </div>
              <button class="btn btn-sm" id="cliHintBtn">Подсказать</button>
            </div>
            <div class="cmd-bank">
              ${ui.cliChips.map(ch => `
                <button class="cmd-chip ${ch.used ? 'used' : ''} ${ui.cliWrongFlash === ch.idx ? 'wrong-flash' : ''}" data-chip="${ch.idx}" ${ch.used ? 'disabled' : ''}>${esc(ch.cmd)}</button>
              `).join('')}
            </div>
          </div>
        ` : `
          <div class="row-wrap">
            ${!done ? `<button class="btn btn-sm" id="cliHintBtn">Подсказать команду</button>` : ''}
            <button class="btn btn-sm" id="cliRestartBtn">Начать заново</button>
            <button class="btn btn-sm" id="cliOpenTheory">Конспект Q${lab.topicId}</button>
          </div>
        `}
        ${ui.cliMode === 'build' && !done ? `
          <div class="row-wrap">
            <button class="btn btn-sm" id="cliRestartBtn">Сбросить лабу</button>
            <button class="btn btn-sm" id="cliOpenTheory">Конспект Q${lab.topicId}</button>
          </div>
        ` : ''}
      </div>
    `;

    const tb = $('#termBody');
    if (tb) tb.scrollTop = tb.scrollHeight;

    $$('[data-cli-view]', root).forEach(b => b.onclick = () => { ui.cliViewMode = b.dataset.cliView; render(); });
    $$('[data-lab]', root).forEach(b => b.onclick = () => { initCliLab(b.dataset.lab); render(); });
    $$('[data-cmode]', root).forEach(b => b.onclick = () => { ui.cliMode = b.dataset.cmode; render(); });
    $('#cliRestartBtn').onclick = () => { initCliLab(lab.id); render(); };
    $('#cliOpenTheory').onclick = () => openTheoryTopic(lab.topicId);
    if ($('#cliHintBtn')) $('#cliHintBtn').onclick = () => {
      if (!cur) return;
      ui.cliLog.push({ cls: 'hint', text: `! Подсказка: ${cur.cmd}` });
      render();
    };

    function acceptStep(typedText) {
      ui.cliLog.push({ cls: 'done', text: `${cur.prompt} ${typedText}` });
      const chip = ui.cliChips.find(c => c.idx === ui.cliStep);
      if (chip) chip.used = true;
      ui.cliWrongFlash = null;
      ui.cliStep++;
      if (ui.cliStep >= lab.steps.length) {
        Store.markCliCompleted(lab.id, ui.cliMode);
        toast(`CLI-лаба Q${lab.topicId} пройдена!`);
      }
      render();
    }

    $$('[data-chip]', root).forEach(b => b.onclick = () => {
      const idx = Number(b.dataset.chip);
      if (idx === ui.cliStep) acceptStep(lab.steps[idx].cmd);
      else {
        ui.cliWrongFlash = idx;
        ui.cliLog.push({ cls: 'err', text: `% Неверный порядок для шага ${ui.cliStep + 1} («${cur.desc}»). Попробуйте другую команду.` });
        render();
      }
    });

    const inp = $('#cliInput');
    if (inp) {
      inp.focus();
      inp.onkeydown = e => {
        if (e.key !== 'Enter') return;
        const val = inp.value;
        const n = normCmd(val);
        if (!n) return;
        const accepted = [cur.cmd, ...(cur.alt || [])].map(normCmd);
        if (accepted.includes(n)) {
          acceptStep(val.trim());
        } else {
          ui.cliLog.push({ cls: 'err', text: `${cur.prompt} ${val.trim()}  -> % Команда не совпала. Нажмите «Подсказать команду», если нужно.` });
          render();
        }
      };
    }
  }

  // =========================================================
  // 6. FLASHCARDS
  // =========================================================
  function rebuildFcList(doShuffle) {
    const state = Store.get();
    let list = FLASHCARDS_DATA.filter(c => {
      if (ui.fcCat !== 'all' && c.cat !== ui.fcCat) return false;
      if (ui.fcOnlyWeak && state.flashcards[c.id] === 'good') return false;
      return true;
    });
    ui.fcList = doShuffle ? shuffle(list) : list;
    ui.fcIndex = 0;
    ui.fcFlipped = false;
  }

  function renderFlashcards(root) {
    if (!ui.fcList.length) rebuildFcList(false);
    const cats = ['all', ...Array.from(new Set(FLASHCARDS_DATA.map(c => c.cat)))];
    const card = ui.fcList[ui.fcIndex] || null;
    const state = Store.get();
    const knownCount = FLASHCARDS_DATA.filter(c => state.flashcards[c.id] === 'good').length;

    root.innerHTML = `
      <div class="stack-16">
        <div class="card">
          <div class="row-wrap" style="justify-content:space-between">
            <div class="tabs">
              ${cats.map(cat => `<button class="tab-btn ${ui.fcCat === cat ? 'active' : ''}" data-cat="${esc(cat)}">${cat === 'all' ? 'Все (' + FLASHCARDS_DATA.length + ')' : esc(cat)}</button>`).join('')}
            </div>
            <div class="row-wrap">
              <label class="row-wrap text-sm" style="cursor:pointer">
                <input type="checkbox" id="fcWeakChk" ${ui.fcOnlyWeak ? 'checked' : ''} />
                <span>Скрыть «Знаю»</span>
              </label>
              <button class="btn btn-sm" id="fcShuffle">Перемешать</button>
            </div>
          </div>
          <div class="text-sm text-soft mt-8">Выучено карточек: <b>${knownCount} / ${FLASHCARDS_DATA.length}</b> · Клавиши: <code>Space</code> перевернуть, <code>←/→</code> листать, <code>1/2/3</code> оценить.</div>
        </div>

        ${card ? `
          <div class="fc-stage">
            <div class="fc-card ${ui.fcFlipped ? 'flipped' : ''}" id="fcFlip">
              <div class="fc-face">
                <div class="row-wrap" style="justify-content:space-between">
                  <span class="chip blue">${esc(card.cat)}</span>
                  <span class="mono text-sm text-soft">${ui.fcIndex + 1} / ${ui.fcList.length}</span>
                </div>
                <div class="fc-front-text">${esc(card.front)}</div>
                <div class="fc-foot"><span>Нажмите на карточку или Space</span><span>Вопрос</span></div>
              </div>
              <div class="fc-face fc-back">
                <div class="row-wrap" style="justify-content:space-between">
                  <span class="chip green">Ответ</span>
                  <span class="mono text-sm text-soft">${ui.fcIndex + 1} / ${ui.fcList.length}</span>
                </div>
                <div class="fc-back-text mono">${esc(card.back)}</div>
                <div class="fc-foot"><span>Оцените, насколько уверенно вспомнили</span><span>Space — обратно</span></div>
              </div>
            </div>
            <div class="row-wrap mt-16" style="justify-content:center">
              <button class="btn btn-sm" id="fcPrev">← Назад</button>
              <button class="rate-btn weak ${state.flashcards[card.id] === 'weak' ? 'active' : ''}" data-fcr="weak">1 · Не помню</button>
              <button class="rate-btn mid ${state.flashcards[card.id] === 'mid' ? 'active' : ''}" data-fcr="mid">2 · С трудом</button>
              <button class="rate-btn good ${state.flashcards[card.id] === 'good' ? 'active' : ''}" data-fcr="good">3 · Знаю</button>
              <button class="btn btn-sm" id="fcNext">Вперёд →</button>
            </div>
          </div>
        ` : '<div class="card empty-state">Все карточки в этой категории уже отмечены как «Знаю»! Снимите галочку «Скрыть Знаю», чтобы повторить.</div>'}
      </div>
    `;

    $$('[data-cat]', root).forEach(b => b.onclick = () => { ui.fcCat = b.dataset.cat; rebuildFcList(false); render(); });
    $('#fcWeakChk').onchange = e => { ui.fcOnlyWeak = e.target.checked; rebuildFcList(false); render(); };
    $('#fcShuffle').onclick = () => { rebuildFcList(true); render(); toast('Карточки перемешаны'); };
    if (card) {
      $('#fcFlip').onclick = () => { ui.fcFlipped = !ui.fcFlipped; $('#fcFlip').classList.toggle('flipped', ui.fcFlipped); };
      $('#fcPrev').onclick = () => { ui.fcIndex = (ui.fcIndex - 1 + ui.fcList.length) % ui.fcList.length; ui.fcFlipped = false; render(); };
      $('#fcNext').onclick = () => { ui.fcIndex = (ui.fcIndex + 1) % ui.fcList.length; ui.fcFlipped = false; render(); };
      $$('[data-fcr]', root).forEach(b => b.onclick = () => {
        Store.rateFlashcard(card.id, b.dataset.fcr);
        if (ui.fcIndex + 1 < ui.fcList.length) ui.fcIndex++;
        ui.fcFlipped = false;
        render();
      });
    }
  }

  // =========================================================
  // 7. CHEAT SHEET
  // =========================================================
  function parseSubnetCalcInput(raw) {
    const clean = String(raw || '').trim().replace(/\s+/g, ' ');
    let ipPart = '';
    let maskPart = '';
    if (clean.includes('/')) {
      const [a, b] = clean.split('/');
      ipPart = a.trim();
      maskPart = '/' + (b || '').trim();
    } else if (clean.includes(' ')) {
      const parts = clean.split(' ');
      ipPart = parts[0].trim();
      maskPart = parts[1].trim();
    } else {
      return { error: 'Введите в формате IP/префикс (например, 192.168.10.42/26) или IP маска (10.5.0.1 255.255.252.0).' };
    }
    const ipInt = SubnetEngine.parseIp(ipPart);
    if (ipInt === null) return { error: `Некорректный IPv4-адрес: «${ipPart}».` };
    const pfx = SubnetEngine.maskStrToPrefix(maskPart);
    if (pfx === null) return { error: `Некорректная маска или префикс: «${maskPart}».` };

    const maskInt = pfx === 0 ? 0 : (0xffffffff << (32 - pfx)) >>> 0;
    const wildInt = (~maskInt) >>> 0;
    const netInt = (ipInt & maskInt) >>> 0;
    const size = Math.pow(2, 32 - pfx);
    const bcastInt = (netInt + size - 1) >>> 0;
    const firstInt = pfx >= 31 ? netInt : (netInt + 1) >>> 0;
    const lastInt = pfx >= 31 ? bcastInt : (bcastInt - 1) >>> 0;
    const usable = pfx === 32 ? 1 : (pfx === 31 ? 2 : size - 2);
    const maskBin = maskInt.toString(2).padStart(32, '0').match(/.{8}/g).join('.');
    const cls = SubnetEngine.getIpClass(SubnetEngine.ipToStr(ipInt));
    return {
      ip: SubnetEngine.ipToStr(ipInt),
      prefix: pfx,
      cls: cls ? cls.cls : '—',
      mask: SubnetEngine.ipToStr(maskInt),
      wildcard: SubnetEngine.ipToStr(wildInt),
      net: SubnetEngine.ipToStr(netInt),
      first: SubnetEngine.ipToStr(firstInt),
      last: SubnetEngine.ipToStr(lastInt),
      broadcast: SubnetEngine.ipToStr(bcastInt),
      size,
      usable,
      maskBin
    };
  }

  function renderSubnetCalcResultHtml(raw) {
    const r = parseSubnetCalcInput(raw);
    if (r.error) return `<div class="result-box bad mt-12">${esc(r.error)}</div>`;
    return `
      <div class="calc-grid mt-12">
        <div class="calc-stat"><span>Адрес сети</span><strong>${esc(r.net)}/${r.prefix}</strong></div>
        <div class="calc-stat"><span>Маска подсети</span><strong>${esc(r.mask)}</strong></div>
        <div class="calc-stat"><span>Wildcard (ACL / OSPF)</span><strong>${esc(r.wildcard)}</strong></div>
        <div class="calc-stat"><span>Первый хост</span><strong>${esc(r.first)}</strong></div>
        <div class="calc-stat"><span>Последний хост</span><strong>${esc(r.last)}</strong></div>
        <div class="calc-stat"><span>Broadcast</span><strong>${esc(r.broadcast)}</strong></div>
        <div class="calc-stat"><span>Всего адресов / хостов</span><strong>${r.size.toLocaleString('ru-RU')} / ${r.usable.toLocaleString('ru-RU')}</strong></div>
        <div class="calc-stat"><span>Класс IPv4</span><strong>${esc(r.cls)}</strong></div>
      </div>
      <div class="calc-stat mt-8"><span>Двоичная маска</span><strong>${esc(r.maskBin)}</strong></div>
    `;
  }

  function renderCheatsheet(root) {
    const cs = PRACTICAL_DATA.cheatSheet;
    root.innerHTML = `
      <div class="stack-16">
        <div class="print-only-header">
          <strong style="font-size:14px">Сетевой Экзамен — Шпаргалка (22 вопроса)</strong>
          <span>${esc(new Date().toLocaleDateString('ru-RU'))}</span>
        </div>

        <div class="card no-print">
          <div class="row-wrap" style="justify-content:space-between">
            <div>
              <h3 class="card-title">Сводная шпаргалка по всем 22 вопросам</h3>
              <p class="card-subtitle">Самое важное на одном экране: порты, уровни, маски, AD, формулы, STP, EtherChannel и ACL</p>
            </div>
            <button class="btn btn-primary btn-sm" id="printCheatBtn">🖨️ Печать / PDF (2 стр. A4)</button>
          </div>
        </div>

        <div class="card no-print">
          <div class="card-header">
            <div>
              <h3 class="card-title">Калькулятор подсетей (только для проверки)</h3>
              <p class="card-subtitle">Недоступен в режиме экзаменационного билета (2+1) — используйте для самопроверки дома</p>
            </div>
            <div class="row-wrap" style="gap:5px">
              <button type="button" class="btn btn-sm" data-calc-ex="192.168.10.42/26">/26</button>
              <button type="button" class="btn btn-sm" data-calc-ex="172.16.5.200/22">/22</button>
              <button type="button" class="btn btn-sm" data-calc-ex="10.0.0.14 255.255.255.252">/30</button>
            </div>
          </div>
          <div class="field">
            <label for="subnetCalcInput">IP/префикс или IP маска</label>
            <input id="subnetCalcInput" class="input mono" type="text" value="${esc(ui.calcInput)}" placeholder="Например: 192.168.10.42/26 или 10.1.2.3 255.255.252.0" />
          </div>
          <div id="subnetCalcOut">${renderSubnetCalcResultHtml(ui.calcInput)}</div>
        </div>

        <div class="cheat-grid">
          <div class="card cheat-card">
            <h3 class="card-title mb-12">Порты TCP / UDP</h3>
            <div class="table-wrap"><table class="data-table"><thead><tr><th>Протокол</th><th>Транспорт</th><th>Порт</th></tr></thead><tbody>
              ${cs.ports.map(r => `<tr><td>${esc(r[0])}</td><td class="mono">${esc(r[1])}</td><td class="mono"><b>${esc(r[2])}</b></td></tr>`).join('')}
            </tbody></table></div>
          </div>

          <div class="card cheat-card">
            <h3 class="card-title mb-12">Маски /24–/32 и Wildcard</h3>
            <div class="table-wrap"><table class="data-table"><thead><tr><th>CIDR</th><th>Маска</th><th>Всего</th><th>Хостов</th><th>Wildcard</th></tr></thead><tbody>
              ${cs.masks.map(r => `<tr><td class="mono"><b>${r[0]}</b></td><td class="mono">${r[1]}</td><td class="mono">${r[2]}</td><td class="mono">${r[3]}</td><td class="mono">${r[4]}</td></tr>`).join('')}
            </tbody></table></div>
            <h4 class="card-title mt-16 mb-8">Степени двойки</h4>
            <div class="table-wrap"><table class="data-table"><tbody>
              ${cs.powers.map(r => `<tr>${r.map(c => `<td class="mono">${c}</td>`).join('')}</tr>`).join('')}
            </tbody></table></div>
            <div class="result-box info mt-12 text-sm">
              <b>Формулы (Тема 1.5):</b> <code>N + S + H = 32</code> · Подсети = <code>2^S</code> · Адреса = <code>2^H</code> · Хосты = <code>2^H − 2</code> · Октет VLSM = <code>256 − блок</code>.
            </div>
          </div>

          <div class="card cheat-card full print-page-break">
            <h3 class="card-title mb-12">Модели OSI ↔ TCP/IP ↔ PDU ↔ Протоколы</h3>
            <div class="table-wrap"><table class="data-table"><thead><tr><th>№</th><th>OSI</th><th>TCP/IP</th><th>PDU</th><th>Примеры / устройства</th></tr></thead><tbody>
              ${cs.osi.map(r => `<tr><td class="mono"><b>${r[0]}</b></td><td>${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td><td>${r[4]}</td></tr>`).join('')}
            </tbody></table></div>
          </div>

          <div class="card cheat-card">
            <h3 class="card-title mb-12">Классы IPv4 и спец. диапазоны</h3>
            <div class="table-wrap"><table class="data-table"><thead><tr><th>Блок / класс</th><th>Диапазон / маска</th><th>Примечание</th></tr></thead><tbody>
              <tr><td><b>Класс A</b></td><td class="mono">0–127 (/8, 255.0.0.0)</td><td>N=8, S+H=24</td></tr>
              <tr><td><b>Класс B</b></td><td class="mono">128–191 (/16, 255.255.0.0)</td><td>N=16, S+H=16</td></tr>
              <tr><td><b>Класс C</b></td><td class="mono">192–223 (/24, 255.255.255.0)</td><td>N=24, S+H=8</td></tr>
              <tr><td><b>Частный A</b></td><td class="mono">10.0.0.0/8</td><td>RFC 1918</td></tr>
              <tr><td><b>Частный B</b></td><td class="mono">172.16.0.0/12</td><td>172.16–172.31</td></tr>
              <tr><td><b>Частный C</b></td><td class="mono">192.168.0.0/16</td><td>Не путать с классом C!</td></tr>
              <tr><td><b>Loopback / APIPA</b></td><td class="mono">127.0.0.0/8 · 169.254.0.0/16</td><td>localhost / нет DHCP</td></tr>
            </tbody></table></div>
          </div>

          <div class="card cheat-card">
            <h3 class="card-title mb-12">Административная дистанция (AD)</h3>
            <div class="table-wrap"><table class="data-table"><thead><tr><th>Источник маршрута</th><th>AD</th></tr></thead><tbody>
              ${cs.ad.map(r => `<tr><td>${esc(r[0])}</td><td class="mono"><b>${esc(r[1])}</b></td></tr>`).join('')}
            </tbody></table></div>
          </div>

          <div class="card cheat-card full">
            <h3 class="card-title mb-12">STP · EtherChannel · ACL</h3>
            <div class="table-wrap"><table class="data-table"><thead><tr><th>Тема</th><th>Ключевые цифры / правила</th></tr></thead><tbody>
              <tr><td><b>STP Cost</b></td><td>10G=2 · 1G=4 · 100M=19 · 10M=100 · Prio=32768 (шаг 4096)</td></tr>
              <tr><td><b>STP Timers</b></td><td>Hello=2с · Forward Delay=15с (L→F=30с) · Max Age=20с</td></tr>
              <tr><td><b>EtherChannel</b></td><td>LACP (active/passive) · PAgP (desirable/auto) · on+on · 2/4/8 портов</td></tr>
              <tr><td><b>ACL номера</b></td><td>Standard: 1–99, 1300–1999 · Extended: 100–199, 2000–2699</td></tr>
            </tbody></table></div>
          </div>
        </div>
      </div>
    `;
    $('#printCheatBtn').onclick = () => window.print();
    const calcInp = $('#subnetCalcInput');
    const calcOut = $('#subnetCalcOut');
    if (calcInp && calcOut) {
      calcInp.oninput = () => {
        ui.calcInput = calcInp.value;
        calcOut.innerHTML = renderSubnetCalcResultHtml(ui.calcInput);
      };
      $$('[data-calc-ex]', root).forEach(b => b.onclick = () => {
        ui.calcInput = b.dataset.calcEx;
        calcInp.value = ui.calcInput;
        calcOut.innerHTML = renderSubnetCalcResultHtml(ui.calcInput);
      });
    }
  }

  // =========================================================
  // 8. EXAM SIMULATOR (2 открытых вопроса + 1 практическая часть)
  // =========================================================
  function pickExamPractical(mode) {
    const official = PRACTICAL_DATA.problems;
    if (mode === 'official') return official[Math.floor(Math.random() * official.length)];
    if (mode === 'classful') {
      const pool = official.filter(p => p.type === 'classful');
      return Math.random() < 0.65 ? pool[Math.floor(Math.random() * pool.length)] : SubnetEngine.generateRandomClassful();
    }
    if (mode === 'vlsm') {
      const pool = official.filter(p => p.type === 'vlsm');
      return Math.random() < 0.65 ? pool[Math.floor(Math.random() * pool.length)] : SubnetEngine.generateRandomVlsm();
    }
    // 'any'
    if (Math.random() < 0.65) return official[Math.floor(Math.random() * official.length)];
    return Math.random() < 0.5 ? SubnetEngine.generateRandomClassful() : SubnetEngine.generateRandomVlsm();
  }

  function startMockExam(useTimer) {
    stopExamTimer();
    const theoryQs = shuffle(THEORY_DATA).slice(0, 2);
    const practicalProb = pickExamPractical(ui.examPracticeMode);

    ui.exam = {
      phase: 'running', // 'running' | 'review'
      useTimer,
      secsLeft: 30 * 60,
      theoryQs,
      theoryNotes: {},
      theoryGrades: {},    // { [tid]: AnswerGrader result }
      theoryOverride: {},  // { [tid]: 0 | 1 | 2 } (manual override optional)
      theoryShowFull: {},  // { [tid]: bool }
      practicalProb,
      classfulAns: { cls: '', impossible: false, mask: '', sBits: '', hBits: '' },
      vlsmRows: [{},{},{}],
      report: null
    };

    if (useTimer) {
      ui.examTimerId = setInterval(() => {
        if (!ui.exam || ui.exam.phase !== 'running') { stopExamTimer(); return; }
        ui.exam.secsLeft--;
        const tEl = $('#examTimerDisplay');
        if (tEl) {
          const m = String(Math.floor(Math.max(0, ui.exam.secsLeft) / 60)).padStart(2, '0');
          const s = String(Math.max(0, ui.exam.secsLeft) % 60).padStart(2, '0');
          tEl.textContent = `${m}:${s}`;
          tEl.classList.toggle('urgent', ui.exam.secsLeft <= 180);
        }
        if (ui.exam.secsLeft <= 0) {
          stopExamTimer();
          finishMockExam();
        }
      }, 1000);
    }
    render();
  }

  function finishMockExam() {
    stopExamTimer();
    if (window.VoiceDictation) VoiceDictation.stop();
    const ex = ui.exam;

    ex.theoryQs.forEach(t => {
      const txt = ex.theoryNotes[t.id] || '';
      const g = AnswerGrader.gradeOpenAnswer(t.id, txt);
      ex.theoryGrades[t.id] = g;
      if (txt.trim()) Store.recordOpenAnswer(t.id, g.pct);
    });

    const practicalRes = ex.practicalProb.type === 'classful'
      ? SubnetEngine.checkClassfulAnswer(ex.practicalProb, ex.classfulAns)
      : SubnetEngine.checkVlsmAnswer(ex.practicalProb, ex.vlsmRows);
    const practicalScore = practicalRes.ok ? 2 : 0;
    if (!ex.practicalProb.isRandom) Store.markPracticalSolved(ex.practicalProb.id, practicalRes.ok);
    else if (practicalRes.ok) Store.incRandomPractical();

    ex.phase = 'review';
    ex.report = { practicalRes, practicalScore, saved: false };
    render();
  }

  function renderExam(root) {
    if (!ui.exam) {
      root.innerHTML = `
        <div class="card" style="max-width:780px; margin:0 auto">
          <span class="chip purple">Точный формат вашего экзамена</span>
          <h2 class="mt-12" style="margin-bottom:6px">Экзаменационный билет: 2 вопроса + 1 практика</h2>
          <p class="text-muted">Никаких тестов с выбором варианта — отвечаете полноценно своими словами, а сайт проверяет, насколько точно передана <b>главная суть</b>, плюс математически проверяет практическую задачу:</p>
          <ul class="text-muted" style="line-height:1.9">
            <li><b>Вопрос 1 (до 2 баллов):</b> случайный теоретический вопрос из 22 (полный ответ своими словами + разбор смысловых блоков).</li>
            <li><b>Вопрос 2 (до 2 баллов):</b> второй теоретический вопрос из 22 (полный ответ своими словами + советы, что дописать).</li>
            <li><b>Практическая часть (2 балла):</b> 1 задача — классовая адресация или VLSM (полная автоматическая проверка).</li>
          </ul>
          <div class="mt-16">
            <div class="text-sm text-muted mb-8"><b>Какую практическую задачу класть в билет?</b></div>
            <div class="tabs">
              <button class="tab-btn ${ui.examPracticeMode === 'any' ? 'active' : ''}" data-epm="any">Любая (П1–П6 + трен.)</button>
              <button class="tab-btn ${ui.examPracticeMode === 'official' ? 'active' : ''}" data-epm="official">Только из PDF (П1–П6)</button>
              <button class="tab-btn ${ui.examPracticeMode === 'classful' ? 'active' : ''}" data-epm="classful">Только классовая</button>
              <button class="tab-btn ${ui.examPracticeMode === 'vlsm' ? 'active' : ''}" data-epm="vlsm">Только VLSM</button>
            </div>
          </div>
          <p class="text-sm text-soft mt-12">Максимум: <b>6 баллов</b> (2 + 2 + 2). Если ответ сформулирован нестандартно — после проверки можно скорректировать балл вручную.</p>
          <div class="row-wrap mt-16">
            <button class="btn btn-primary btn-lg" id="exStartTimed">Вытянуть билет (таймер 30 мин)</button>
            <button class="btn btn-lg" id="exStartFree">Без таймера</button>
          </div>
        </div>
      `;
      $$('[data-epm]', root).forEach(b => b.onclick = () => { ui.examPracticeMode = b.dataset.epm; render(); });
      $('#exStartTimed').onclick = () => startMockExam(true);
      $('#exStartFree').onclick = () => startMockExam(false);
      return;
    }

    const ex = ui.exam;
    if (ex.phase === 'review') {
      const rp = ex.report;
      const tPoints = tid => ex.theoryOverride[tid] !== undefined ? ex.theoryOverride[tid] : ex.theoryGrades[tid].points;
      const q1Pts = tPoints(ex.theoryQs[0].id);
      const q2Pts = tPoints(ex.theoryQs[1].id);
      const total = q1Pts + q2Pts + rp.practicalScore;
      const max = 6;
      const pct = Math.round((total / max) * 100);
      const label = total === 6 ? '5 (Отлично)' : total === 5 ? '5− / 4+ (Очень хорошо)' : total === 4 ? '4 (Хорошо)' : total === 3 ? '3 (Удовл.)' : '2 (Нужно доучить)';
      const p = ex.practicalProb;

      root.innerHTML = `
        <div class="stack-16">
          <div class="card">
            <div class="row-wrap" style="justify-content:space-between">
              <div>
                <span class="chip ${total >= 4 ? 'green' : total === 3 ? 'amber' : 'red'}">${esc(label)}</span>
                <h2 class="mt-8" style="margin-bottom:4px">Итог по билету: ${total} / ${max} баллов (${pct}%)</h2>
                <p class="card-subtitle">Вопросы Q${ex.theoryQs[0].id}, Q${ex.theoryQs[1].id} · Практика: ${esc(p.title)}</p>
              </div>
              <div class="row-wrap">
                <button class="btn" id="exEditRetry">Дополнить ответы</button>
                ${!rp.saved ? `<button class="btn btn-primary" id="exSaveBtn">Сохранить в историю</button>` : '<span class="chip green">Сохранено ✓</span>'}
                <button class="btn" id="exNewBtn">Новый билет</button>
              </div>
            </div>
            <div class="grid-3 mt-12">
              <div class="card stat-card"><span class="stat-label">Вопрос 1 (Q${ex.theoryQs[0].id})</span><span class="stat-value">${q1Pts}/2</span><span class="stat-sub">Суть: ${ex.theoryGrades[ex.theoryQs[0].id].pct}%</span></div>
              <div class="card stat-card"><span class="stat-label">Вопрос 2 (Q${ex.theoryQs[1].id})</span><span class="stat-value">${q2Pts}/2</span><span class="stat-sub">Суть: ${ex.theoryGrades[ex.theoryQs[1].id].pct}%</span></div>
              <div class="card stat-card"><span class="stat-label">Практика</span><span class="stat-value">${rp.practicalScore}/2</span><span class="stat-sub">${rp.practicalRes.ok ? 'Решено верно' : 'Есть ошибки'}</span></div>
            </div>
          </div>

          ${ex.theoryQs.map((t, idx) => {
            const g = ex.theoryGrades[t.id];
            const pts = tPoints(t.id);
            const showFull = !!ex.theoryShowFull[t.id];
            return `
              <div class="card">
                <div class="row-wrap" style="justify-content:space-between">
                  <span class="chip blue">Вопрос ${idx + 1} · Q${t.id} · ${esc(t.source)}</span>
                  <span class="chip ${pts === 2 ? 'green' : pts === 1 ? 'amber' : 'red'}">Итоговый балл: ${pts}/2</span>
                </div>
                <h3 class="card-title mt-8">${esc(t.title)}</h3>
                <div class="oral-box">
                  <div class="text-sm text-soft mb-8"><b>Ваш ответ (${countWords(ex.theoryNotes[t.id])} слов):</b></div>
                  <div style="white-space:pre-wrap; font-size:13.5px">${ex.theoryNotes[t.id] ? esc(ex.theoryNotes[t.id]) : '<i class="text-soft">(ответ не введён)</i>'}</div>
                </div>
                ${renderEssencePanelHtml(g)}
                <div class="rating-bar">
                  <span class="text-sm text-soft">Скорректировать вручную (если суть верна своими словами):</span>
                  <button class="rate-btn weak ${pts === 0 ? 'active' : ''}" data-exovr="${t.id}" data-val="0">0 — Не раскрыто</button>
                  <button class="rate-btn mid ${pts === 1 ? 'active' : ''}" data-exovr="${t.id}" data-val="1">1 — Частично</button>
                  <button class="rate-btn good ${pts === 2 ? 'active' : ''}" data-exovr="${t.id}" data-val="2">2 — Суть верна</button>
                  <button class="btn btn-sm" style="margin-left:auto" data-exfull="${t.id}">${showFull ? 'Скрыть эталон' : 'Полный эталонный ответ'}</button>
                </div>
                ${showFull ? `
                  <div class="answer-content">
                    <div class="answer-summary"><b>Суть коротко:</b> ${esc(t.summary)}</div>
                    ${t.sections.map(sec => `<div class="answer-section"><h4>${esc(sec.heading)}</h4><ul>${sec.items.map(it => `<li>${esc(it)}</li>`).join('')}</ul></div>`).join('')}
                    ${t.cli ? `<pre class="cli-block">${highlightCli(t.cli)}</pre>` : ''}
                    ${t.traps ? `<div class="trap-box"><strong>Ловушка / важное примечание</strong>${esc(t.traps)}</div>` : ''}
                  </div>
                ` : ''}
              </div>
            `;
          }).join('')}

          <div class="card">
            <h3 class="card-title mb-8">Практическая часть (${rp.practicalScore}/2): ${esc(p.title)}</h3>
            <div class="result-box ${rp.practicalRes.ok ? 'ok' : 'err'} text-sm">
              <b>Условие:</b> ${esc(p.prompt)}
              ${p.type === 'vlsm' ? `<div class="mt-8 row-wrap">${p.subnets.map(s => `<span class="chip">${esc(s.name)}</span>`).join('')}</div>` : ''}
              ${rp.practicalRes.ok ? '<div class="mt-8"><b>✓ Решено абсолютно верно!</b></div>' : (p.type === 'classful'
                ? `<ul>${rp.practicalRes.errors.map(e => `<li>${esc(e)}</li>`).join('')}</ul>`
                : `<div class="mt-8"><b>Каноническое решение (от большей подсети к меньшей):</b></div><ul>${SubnetEngine.solveVlsmCanonical(p.parentIp, p.parentPrefix, p.subnets).allocated.map(a => `<li class="mono">${a.label}: ${a.net}/${a.prefix} (${a.mask}) · ${a.firstHost}–${a.lastHost} · bc ${a.broadcast}</li>`).join('')}</ul>`
              )}
            </div>
            ${p.type === 'classful' && !rp.practicalRes.ok ? (() => {
              const an = SubnetEngine.analyzeClassful(p.network, p.reqSubnets, p.reqHosts);
              return `<div class="result-box warn text-sm mt-12"><b>Разбор:</b> ${esc(p.network)} — класс <b>${an.cls}</b> (/${an.defaultPrefix}, свободно ${an.availableBits} бит). Нужно S≥${an.minS} + H≥${an.minH} = ${an.minS + an.minH} бит. ${an.possible ? `Подходящие маски: ${an.validPrefixes.map(v => `<code>/${v.prefix}</code>`).join(', ')}.` : '<b>В классовой адресации невозможно!</b>'}</div>`;
            })() : ''}
          </div>
        </div>
      `;

      $$('[data-exovr]', root).forEach(b => b.onclick = () => {
        const tid = Number(b.dataset.exovr);
        const val = Number(b.dataset.val);
        ex.theoryOverride[tid] = val;
        Store.setSelfRating(tid, val === 2 ? 'good' : val === 1 ? 'mid' : 'weak');
        render();
      });
      $$('[data-exfull]', root).forEach(b => b.onclick = () => {
        const tid = Number(b.dataset.exfull);
        ex.theoryShowFull[tid] = !ex.theoryShowFull[tid];
        render();
      });
      $('#exEditRetry').onclick = () => { ex.phase = 'running'; render(); };
      if ($('#exSaveBtn')) $('#exSaveBtn').onclick = () => {
        const now = new Date();
        Store.pushExamResult({
          date: now.toLocaleString('ru-RU', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' }),
          score: total,
          max,
          pct,
          label: `${label} (Q${ex.theoryQs[0].id}, Q${ex.theoryQs[1].id})`
        });
        rp.saved = true;
        toast('Билет сохранён в историю!');
        render();
      };
      $('#exNewBtn').onclick = () => { ui.exam = null; render(); };
      return;
    }

    // Running exam (2 open questions + 1 practical problem)
    const m = String(Math.floor(Math.max(0, ex.secsLeft) / 60)).padStart(2, '0');
    const sec = String(Math.max(0, ex.secsLeft) % 60).padStart(2, '0');
    const p = ex.practicalProb;

    root.innerHTML = `
      <div class="stack-16">
        <div class="card">
          <div class="row-wrap" style="justify-content:space-between">
            <div>
              <h3 class="card-title">Билет в процессе (2 вопроса + 1 практика)</h3>
              <p class="card-subtitle">Пишите своими словами, главное — передать основную суть, определения, сравнения и ключевые детали</p>
            </div>
            <div class="row-wrap">
              ${ex.useTimer ? `<span class="exam-timer ${ex.secsLeft <= 180 ? 'urgent' : ''}" id="examTimerDisplay">${m}:${sec}</span>` : ''}
              <button class="btn btn-primary" id="exSubmitBtn">Проверить билет</button>
              <button class="btn btn-ghost btn-sm" id="exCancelBtn">Выйти</button>
            </div>
          </div>
        </div>

        ${ex.theoryQs.map((t, i) => `
          <div class="card">
            <div class="exam-q-head">
              <div class="row-wrap">
                <span class="chip blue">Теория · Вопрос ${i + 1} из 2 (Q${t.id})</span>
                ${micBtnHtml(`exam-${t.id}`)}
              </div>
              <span class="word-counter" data-exwc="${t.id}">Слов: ${countWords(ex.theoryNotes[t.id] || '')}</span>
            </div>
            <h3 class="card-title mb-12">${esc(t.title)}</h3>
            <textarea class="textarea answer-textarea-lg" data-exnote="${t.id}" placeholder="Дайте полноценный ответ своими словами или нажмите «Надиктовать»...">${esc(ex.theoryNotes[t.id] || '')}</textarea>
            ${voiceInterimHtml(`exam-${t.id}`)}
          </div>
        `).join('')}

        <div class="card">
          <div class="exam-q-head">
            <span class="chip purple">Практическая часть · ${p.type === 'classful' ? 'Классовая адресация' : 'Бесклассовая адресация (VLSM)'}</span>
          </div>
          <h3 class="card-title mb-8">${esc(p.title)}</h3>
          <div class="result-box info mb-12">
            ${esc(p.prompt)}
            ${p.type === 'vlsm' ? `<div class="row-wrap mt-8">${p.subnets.map(s => `<span class="chip">${esc(s.name)}</span>`).join('')}</div>` : ''}
          </div>
          ${p.type === 'classful' ? `
            <div class="row-wrap mb-12">
              ${['A', 'B', 'C'].map(c => `<button class="tab-btn ${ex.classfulAns.cls === c ? 'active' : ''}" data-excls="${c}">Класс ${c} (/${c === 'A' ? 8 : c === 'B' ? 16 : 24})</button>`).join('')}
              <label class="row-wrap text-sm" style="margin-left:10px; cursor:pointer">
                <input type="checkbox" id="exImp" ${ex.classfulAns.impossible ? 'checked' : ''} />
                <span><b>Невозможно в классовой адресации</b></span>
              </label>
            </div>
            <div class="field mb-12" style="max-width:320px; ${ex.classfulAns.impossible ? 'opacity:0.45;pointer-events:none' : ''}">
              <label>Итоговая маска или префикс</label>
              <input class="input mono" id="exMask" placeholder="255.255.255.0 или /24" value="${esc(ex.classfulAns.mask)}" />
            </div>
            <div id="exBitsLive">${renderBitsBarHtml(ex.classfulAns.cls, ex.classfulAns.mask)}</div>
          ` : `
            <div class="mb-12" id="exVlsmBar">${renderVlsmBarHtml(p, ex.vlsmRows)}</div>
            <div class="table-wrap">
              <table class="data-table vlsm-table">
                <thead><tr><th>Подсеть</th><th>Адрес сети</th><th>Префикс/маска</th><th>Первый хост</th><th>Последний хост</th><th>Broadcast</th></tr></thead>
                <tbody>
                  ${p.subnets.map((sub, i) => `
                    <tr>
                      <td><b>${esc(sub.name)}</b></td>
                      <td><input class="input" data-exvr="${i}" data-exvf="net" placeholder="${esc(p.parentIp)}" value="${esc((ex.vlsmRows[i]||{}).net || '')}" /></td>
                      <td><input class="input pfx" data-exvr="${i}" data-exvf="mask" placeholder="/25" value="${esc((ex.vlsmRows[i]||{}).mask || '')}" /></td>
                      <td><input class="input" data-exvr="${i}" data-exvf="first" value="${esc((ex.vlsmRows[i]||{}).first || '')}" /></td>
                      <td><input class="input" data-exvr="${i}" data-exvf="last" value="${esc((ex.vlsmRows[i]||{}).last || '')}" /></td>
                      <td><input class="input" data-exvr="${i}" data-exvf="broadcast" value="${esc((ex.vlsmRows[i]||{}).broadcast || '')}" /></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `}
          <div class="row-wrap mt-16" style="justify-content:flex-end">
            <button class="btn btn-primary btn-lg" id="exSubmitBtnBottom">Сдать билет и проверить суть</button>
          </div>
        </div>
      </div>
    `;

    $$('[data-exnote]', root).forEach(ta => ta.oninput = () => {
      const tid = Number(ta.dataset.exnote);
      ex.theoryNotes[tid] = ta.value;
      const wc = $(`[data-exwc="${tid}"]`, root);
      if (wc) wc.textContent = `Слов: ${countWords(ta.value)}`;
    });
    bindMicButtons(root, (key, spoken) => {
      const tid = Number(key.replace('exam-', ''));
      const ta = $(`[data-exnote="${tid}"]`, root);
      const next = VoiceDictation.appendSpoken(ex.theoryNotes[tid] || '', spoken);
      ex.theoryNotes[tid] = next;
      if (ta) {
        ta.value = next;
        ta.scrollTop = ta.scrollHeight;
      }
      const wc = $(`[data-exwc="${tid}"]`, root);
      if (wc) wc.textContent = `Слов: ${countWords(next)}`;
    });

    if (p.type === 'classful') {
      $$('[data-excls]', root).forEach(b => b.onclick = () => { ex.classfulAns.cls = b.dataset.excls; render(); });
      $('#exImp').onchange = e => { ex.classfulAns.impossible = e.target.checked; render(); };
      $('#exMask').oninput = e => {
        ex.classfulAns.mask = e.target.value;
        $('#exBitsLive').innerHTML = renderBitsBarHtml(ex.classfulAns.cls, ex.classfulAns.mask);
      };
    } else {
      $$('[data-exvr]', root).forEach(inp => inp.oninput = () => {
        const i = Number(inp.dataset.exvr);
        if (!ex.vlsmRows[i]) ex.vlsmRows[i] = {};
        ex.vlsmRows[i][inp.dataset.exvf] = inp.value;
        $('#exVlsmBar').innerHTML = renderVlsmBarHtml(p, ex.vlsmRows);
      });
    }

    $('#exSubmitBtn').onclick = finishMockExam;
    $('#exSubmitBtnBottom').onclick = finishMockExam;
    $('#exCancelBtn').onclick = () => {
      stopExamTimer();
      if (window.VoiceDictation) VoiceDictation.stop();
      ui.exam = null;
      render();
    };
  }

  // =========================================================
  // 9. PROFILE
  // =========================================================
  function renderProfile(root) {
    const u = Store.getUser();
    const r = Store.getOverallReadiness();
    const data = Store.get();

    const modStats = [1, 2, 3].map(m => {
      const topics = THEORY_DATA.filter(t => t.module === m);
      const names = {
        1: 'Модуль 1: Основы, протоколы и адресация',
        2: 'Модуль 2: Коммутация и маршрутизация',
        3: 'Модуль 3: NAT, ACL и Wi-Fi'
      };
      let sum = 0, cov = 0;
      topics.forEach(t => {
        const s = Store.getTopicScore(t.id);
        if (s.pct !== null) { sum += s.pct; cov++; }
      });
      const avg = topics.length ? Math.round(sum / topics.length) : 0;
      return { m, name: names[m], avg, cov, total: topics.length };
    });

    const history = data.examHistory || [];
    const shownName = safeDisplayName(u.displayName);
    root.innerHTML = `
      <div class="stack-16">
        <div class="card">
          <div class="profile-hero">
            <div class="profile-id">
              ${renderAvatarHtml(shownName, u.avatarUrl, `lg ${u.role === 'admin' ? 'admin' : ''}`)}
              <div>
                <div class="row-wrap">
                  <h2>${esc(shownName)}</h2>
                  <span class="chip ${u.role === 'admin' ? 'amber' : 'blue'}">${u.role === 'admin' ? 'Администратор' : 'Ученик'}</span>
                </div>
                <div class="text-sm text-soft">Создан: ${esc(fmtDate(u.createdAt))} · Последний вход: ${esc(fmtDate(u.lastLoginAt))}</div>
              </div>
            </div>
            <div class="row-wrap">
              ${u.role === 'admin' ? `<button class="btn btn-sm" id="profGoAdmin">Открыть админ-панель</button>` : ''}
              <button class="btn btn-sm btn-danger" id="profLogoutBtn">Выйти из аккаунта</button>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Аватарка профиля</h3>
              <p class="card-subtitle">Видна в таблице лидеров, в меню и администратору. Фото автоматически сжимается до 112×112</p>
            </div>
            <div class="row-wrap">
              <button type="button" class="btn btn-primary btn-sm" id="avatarUploadBtn">Загрузить фото</button>
              ${u.avatarUrl ? `<button type="button" class="btn btn-sm" id="avatarClearBtn">Убрать</button>` : ''}
            </div>
          </div>
          <input type="file" id="avatarFileInput" accept="image/png,image/jpeg,image/webp,image/gif" hidden />
          <div class="avatar-picker-row">
            ${renderAvatarHtml(shownName, u.avatarUrl, `lg ${u.role === 'admin' ? 'admin' : ''}`)}
            <div>
              <div class="text-sm text-soft mb-8">Или выберите готовую иконку:</div>
              <div class="avatar-presets">
                ${(Store.AVATAR_PRESETS || []).map(p => `
                  <button type="button" class="avatar-preset-btn ${u.avatarUrl === p.id ? 'active' : ''}" data-avatar-preset="${esc(p.id)}" style="background:${p.bg}" title="${esc(p.label)}" aria-label="${esc(p.label)}">${p.emoji}</button>
                `).join('')}
              </div>
            </div>
          </div>
        </div>

        <div class="grid-4">
          <div class="card stat-card">
            <span class="stat-label">Общая готовность</span>
            <span class="stat-value">${r.overall}%</span>
            <span class="stat-sub">Темы: ${r.covered}/${r.totalTheory} · Уверенно: ${r.goodCount}</span>
          </div>
          <div class="card stat-card">
            <span class="stat-label">Экзаменационных билетов</span>
            <span class="stat-value">${r.examsCount}</span>
            <span class="stat-sub">${r.bestExamPct !== null ? `Лучший: ${r.bestExamPct}% · Средний: ${r.avgExamPct}%` : 'Ещё не сдавали'}</span>
          </div>
          <div class="card stat-card">
            <span class="stat-label">Практика и CLI</span>
            <span class="stat-value">${r.practicalSolved}/${r.totalPractical} · ${r.cliSolved}/${r.totalCli}</span>
            <span class="stat-sub">Случайных задач решено: ${data.randomPracticalCount || 0}</span>
          </div>
          <div class="card stat-card">
            <span class="stat-label">Карточки</span>
            <span class="stat-value">${r.fcKnown}/${r.totalFc}</span>
            <span class="stat-sub">Отмечены как «Знаю»</span>
          </div>
        </div>

        ${(() => {
          const dOv = Store.getDuelsOverview ? Store.getDuelsOverview() : null;
          const ds = dOv && dOv.myStats;
          if (!ds || !Store.getDuelRankTier) return '';
          const tier = Store.getDuelRankTier(ds.rating);
          const total = ds.wins + ds.losses + ds.draws;
          return `
            <div class="card">
              <div class="row-wrap" style="justify-content:space-between">
                <div class="duel-elo-badge">
                  <div class="duel-elo-icon">${tier.icon}</div>
                  <div>
                    <div class="text-sm text-soft">Рейтинг дуэлей (Elo)</div>
                    <div class="duel-elo-num" style="color:${tier.color}">${ds.rating} Elo <span class="chip blue" style="vertical-align:middle;font-family:var(--font-sans)">${esc(tier.label)}</span></div>
                    <div class="text-sm text-soft">Побед: ${ds.wins} · Поражений: ${ds.losses} · Ничьих: ${ds.draws}${total ? ` · Пик: ${ds.peakRating}` : ''}</div>
                  </div>
                </div>
                <button type="button" class="btn btn-primary btn-sm" id="profGoDuelsBtn">⚔️ Открыть дуэли</button>
              </div>
            </div>
          `;
        })()}

        <div class="card">
          <h3 class="card-title mb-12">Успеваемость по модулям</h3>
          <div class="stack-12">
            ${modStats.map(ms => `
              <div class="module-bar-row">
                <div class="module-bar-head">
                  <span><b>${esc(ms.name)}</b></span>
                  <span class="mono">${ms.avg}% (${ms.cov}/${ms.total})</span>
                </div>
                <div class="progress-track">
                  <div class="progress-fill ${ms.avg >= 75 ? 'good' : ms.avg >= 45 ? 'mid' : ms.avg > 0 ? 'low' : ''}" style="width:${ms.avg}%"></div>
                </div>
              </div>
            `).join('')}
          </div>
        </div>

        ${(() => {
          const lbRows = Store.getLeaderboard ? Store.getLeaderboard() : [];
          const myLb = lbRows.find(x => x.isMe);
          const ach = Store.computeAchievementsFor ? Store.computeAchievementsFor(data, myLb ? myLb.rank : 0) : [];
          if (!ach.length) return '';
          const unlockedCnt = ach.filter(a => a.unlocked).length;
          return `
            <div class="card">
              <div class="card-header">
                <div>
                  <h3 class="card-title">Достижения и значки</h3>
                  <p class="card-subtitle">Открываются автоматически за теорию, практику, блиц, поиск багов Cisco и место в рейтинге</p>
                </div>
                <span class="chip ${unlockedCnt === ach.length ? 'green' : 'blue'}">${unlockedCnt} / ${ach.length}</span>
              </div>
              <div class="ach-grid">
                ${ach.map(a => `
                  <div class="ach-badge ${a.unlocked ? 'unlocked' : ''}" title="${esc(a.desc)}">
                    <span class="ach-icon">${a.icon}</span>
                    <div class="ach-info">
                      <strong>${esc(a.title)}</strong>
                      <span>${esc(a.desc)}</span>
                    </div>
                  </div>
                `).join('')}
              </div>
            </div>
          `;
        })()}

        <div class="grid-2">
          <div class="card">
            <h3 class="card-title mb-12">Смена никнейма</h3>
            <form id="changeNickForm" class="stack-12">
              <div class="field">
                <label for="cnNewName">Новый никнейм</label>
                <input id="cnNewName" type="text" class="input" maxlength="32" value="${esc(u.displayName)}" placeholder="От 2 до 32 символов, без мата" required />
              </div>
              <div class="text-sm text-soft">После смены ника вход в аккаунт будет по <b>новому</b> имени с тем же паролем. Рейтинг и статистика сохранятся.</div>
              <div class="row-wrap">
                <button type="submit" id="cnSubmitBtn" class="btn btn-primary btn-sm">Сохранить ник</button>
              </div>
            </form>
          </div>

          <div class="card">
            <h3 class="card-title mb-12">Смена пароля</h3>
            <form id="changePassForm" class="stack-12">
              <div class="field">
                <label for="cpOld">Текущий пароль</label>
                <input id="cpOld" type="password" class="input" required />
              </div>
              <div class="grid-2">
                <div class="field">
                  <label for="cpNew">Новый пароль</label>
                  <input id="cpNew" type="password" class="input" placeholder="Мин. 6 символов" required />
                </div>
                <div class="field">
                  <label for="cpNew2">Повторите новый</label>
                  <input id="cpNew2" type="password" class="input" required />
                </div>
              </div>
              <div class="row-wrap">
                <button type="submit" class="btn btn-primary btn-sm">Обновить пароль</button>
              </div>
            </form>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">История экзаменационных билетов (2 + 1)</h3>
              <p class="card-subtitle">Все сохранённые попытки для профиля «${esc(shownName)}»</p>
            </div>
            <div class="row-wrap">
              <button class="btn btn-sm" id="profExportBtn">Экспорт JSON</button>
              <button class="btn btn-sm" id="profImportBtn">Импорт JSON</button>
              <button class="btn btn-sm btn-danger" id="profResetBtn">Сбросить мою статистику</button>
            </div>
          </div>
          ${history.length ? `
            <div class="table-wrap"><table class="data-table"><thead><tr><th>Дата</th><th>Балл</th><th>Процент</th><th>Оценка / билет</th></tr></thead><tbody>
              ${history.map(h => `
                <tr>
                  <td class="mono text-sm">${esc(h.date)}</td>
                  <td class="mono">${h.score} / ${h.max}</td>
                  <td><span class="chip ${h.pct >= 68 ? 'green' : h.pct >= 50 ? 'amber' : 'red'}">${h.pct}%</span></td>
                  <td>${esc(h.label)}</td>
                </tr>
              `).join('')}
            </tbody></table></div>
          ` : '<div class="empty-state">У вас пока нет сохранённых экзаменационных билетов.</div>'}
        </div>
      </div>
    `;

    if ($('#profGoAdmin')) $('#profGoAdmin').onclick = () => navigate('admin');
    if ($('#profGoDuelsBtn')) $('#profGoDuelsBtn').onclick = () => navigate('duels');
    $('#profLogoutBtn').onclick = handleLogout;
    if ($('#avatarUploadBtn')) {
      $('#avatarUploadBtn').onclick = () => $('#avatarFileInput').click();
    }
    if ($('#avatarFileInput')) {
      $('#avatarFileInput').onchange = async e => {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!file) return;
        const btn = $('#avatarUploadBtn');
        if (btn) { btn.disabled = true; btn.textContent = 'Сжимаем…'; }
        try {
          const dataUrl = await processAvatarFile(file);
          if (btn) btn.textContent = 'Сохраняем…';
          const res = await Store.updateAvatar(dataUrl);
          if (!res.ok) toast(res.error, 4500);
          else {
            syncSidebarUser();
            toast('Аватарка обновлена!');
            render();
          }
        } catch (err) {
          toast(err && err.message ? err.message : 'Ошибка загрузки фото', 4500);
        } finally {
          const b2 = $('#avatarUploadBtn');
          if (b2) { b2.disabled = false; b2.textContent = 'Загрузить фото'; }
        }
      };
    }
    if ($('#avatarClearBtn')) {
      $('#avatarClearBtn').onclick = async () => {
        const b = $('#avatarClearBtn');
        if (b) { b.disabled = true; b.textContent = 'Убираем…'; }
        const res = await Store.updateAvatar(null);
        if (!res.ok) toast(res.error, 4500);
        else {
          syncSidebarUser();
          toast('Аватарка убрана');
          render();
        }
      };
    }
    $$('[data-avatar-preset]', root).forEach(btn => btn.onclick = async () => {
      const presetId = btn.dataset.avatarPreset;
      btn.disabled = true;
      const res = await Store.updateAvatar(presetId);
      btn.disabled = false;
      if (!res.ok) toast(res.error, 4500);
      else {
        syncSidebarUser();
        toast('Аватарка обновлена!');
        render();
      }
    });
    if ($('#changeNickForm')) {
      $('#changeNickForm').onsubmit = async e => {
        e.preventDefault();
        const btn = $('#cnSubmitBtn');
        const nextName = $('#cnNewName').value;
        if (btn) { btn.disabled = true; btn.textContent = 'Сохраняем…'; }
        const res = await Store.changeNickname(nextName);
        if (btn) { btn.disabled = false; btn.textContent = 'Сохранить ник'; }
        if (!res.ok) { toast(res.error, 4500); return; }
        syncSidebarUser();
        toast(`Никнейм обновлён: ${safeDisplayName(res.user.displayName)}`);
        render();
      };
    }
    $('#changePassForm').onsubmit = async e => {
      e.preventDefault();
      const submitBtn = e.target.querySelector('button[type="submit"]');
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Обновляем…'; }
      const res = await Store.changePassword($('#cpOld').value, $('#cpNew').value, $('#cpNew2').value);
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Обновить пароль'; }
      if (!res.ok) { toast(res.error, 4500); return; }
      toast('Пароль успешно изменён!');
      e.target.reset();
    };
    $('#profExportBtn').onclick = () => {
      const blob = new Blob([Store.exportJson()], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `network-exam-${u.key}-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      toast('Прогресс экспортирован');
    };
    $('#profImportBtn').onclick = () => $('#importProgressInput').click();
    $('#profResetBtn').onclick = () => {
      if (confirm(`Сбросить всю статистику профиля «${u.displayName}»?`)) {
        Store.reset();
        resetEphemeralUserState();
        render();
        toast('Статистика профиля сброшена');
      }
    };
  }

  // =========================================================
  // 9b. LEADERBOARD
  // =========================================================
  function renderLeaderboard(root) {
    const rows = Store.getLeaderboard ? Store.getLeaderboard() : [];
    const loading = Store.isLeaderboardLoading ? Store.isLeaderboardLoading() : false;
    const err = Store.getLeaderboardError ? Store.getLeaderboardError() : '';
    const me = rows.find(r => r.isMe) || null;
    const leader = rows[0] || null;
    const hasActiveLeader = !!(leader && leader.overall > 0);
    const totalTheory = (THEORY_DATA || []).length || 22;
    const totalPractical = (PRACTICAL_DATA && PRACTICAL_DATA.problems ? PRACTICAL_DATA.problems.length : 6);
    const totalCli = (CLI_LABS || []).length || 7;
    const totalFc = (FLASHCARDS_DATA || []).length || 49;

    const podiumRows = hasActiveLeader ? rows.filter(r => r.rank <= 3) : [];
    const gapToFirst = (me && leader && !me.isMe) ? Math.max(0, leader.overall - me.overall) : 0;

    let heroSub = 'Загружаем рейтинг участников…';
    if (rows.length && me) {
      if (me.rank === 1 && hasActiveLeader) {
        heroSub = `Вы на 1-м месте с результатом ${me.overall}% — корона ваша!`;
      } else if (hasActiveLeader) {
        heroSub = `Ваше место: #${me.rank} из ${rows.length} · ${me.overall}% (до 1-го места: +${gapToFirst}%)`;
      } else {
        heroSub = 'Пока никто не набрал баллов — пройдите первую тему или билет, чтобы забрать корону!';
      }
    } else if (rows.length) {
      heroSub = `Участников в рейтинге: ${rows.length}`;
    } else if (err) {
      heroSub = 'Не удалось загрузить таблицу лидеров.';
    }

    root.innerHTML = `
      <div class="stack-16">
        <div class="card">
          <div class="lb-hero">
            <div class="lb-hero-main">
              ${crownIconSvg('lg')}
              <div>
                <h2 style="margin:0 0 4px">Рейтинг студентов</h2>
                <div class="text-sm text-soft">${esc(heroSub)}</div>
              </div>
            </div>
            <div class="row-wrap">
              <button class="btn btn-sm" id="lbRefreshBtn" ${loading ? 'disabled' : ''}>${loading ? 'Обновляем…' : 'Обновить'}</button>
            </div>
          </div>
        </div>

        ${err && rows.length ? `<div class="result-box bad">${esc(err)}</div>` : ''}

        ${podiumRows.length ? `
          <div class="lb-podium">
            ${podiumRows.map(p => {
              const name = safeDisplayName(p.displayName);
              const avCls = p.rank === 1 ? 'gold' : p.rank === 2 ? 'silver' : 'bronze';
              return `
                <div class="lb-podium-card place-${p.rank} ${p.isMe ? 'is-me' : ''}">
                  ${p.rank === 1 ? `<div class="lb-podium-crown">${crownIconSvg('lg')}</div>` : ''}
                  <div class="lb-avatar-wrap">
                    <button type="button" class="user-link-btn" ${userLinkAttr(p.userId)} title="Открыть профиль">
                      ${renderAvatarHtml(name, p.avatarUrl, `lg ${avCls}`)}
                    </button>
                  </div>
                  <span class="lb-rank-cell rank-${p.rank}">${p.rank === 1 ? '1 место' : p.rank === 2 ? '2 место' : '3 место'}</span>
                  <div class="lb-podium-name" title="${esc(name)}"><button type="button" class="user-link-btn" ${userLinkAttr(p.userId)}><strong>${esc(name)}</strong></button>${p.isMe ? ' <span class="chip blue">Вы</span>' : ''}</div>
                  <div class="lb-podium-score">${p.overall}%</div>
                  <div class="lb-podium-meta">Темы ${p.covered}/${totalTheory} · Подсети ${p.practicalSolved}/${totalPractical} · CLI ${p.cliSolved}/${totalCli}</div>
                </div>
              `;
            }).join('')}
          </div>
        ` : ''}

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Общая таблица (${rows.length})</h3>
              <p class="card-subtitle">Сортировка по общей готовности (теория 65% + подсети 25% + CLI 10%), далее — по билетам и практике</p>
            </div>
          </div>

          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Место</th>
                  <th>Участник</th>
                  <th>Готовность</th>
                  <th>Темы</th>
                  <th>Подсети</th>
                  <th>CLI</th>
                  <th>Карточки</th>
                  <th>Билеты</th>
                </tr>
              </thead>
              <tbody>
                ${rows.length ? rows.map(r => {
                  const name = safeDisplayName(r.displayName);
                  const isFirst = r.rank === 1 && hasActiveLeader;
                  const rankCls = isFirst ? 'rank-1' : r.rank === 2 && r.overall > 0 ? 'rank-2' : r.rank === 3 && r.overall > 0 ? 'rank-3' : '';
                  const avCls = isFirst ? 'gold' : r.rank === 2 && r.overall > 0 ? 'silver' : r.rank === 3 && r.overall > 0 ? 'bronze' : r.isAdmin ? 'admin' : '';
                  const barCls = r.overall >= 75 ? 'good' : r.overall >= 45 ? 'mid' : r.overall > 0 ? 'low' : '';
                  return `
                    <tr class="${isFirst ? 'lb-row-first' : ''} ${r.isMe ? 'lb-row-me' : ''}">
                      <td>
                        <span class="lb-rank-cell ${rankCls}">
                          ${isFirst ? crownIconSvg('sm') : ''}
                          <span>#${r.rank}</span>
                        </span>
                      </td>
                      <td>
                        <div class="lb-user-cell">
                          <button type="button" class="user-link-btn" ${userLinkAttr(r.userId)} title="Открыть профиль">
                            ${renderAvatarHtml(name, r.avatarUrl, avCls)}
                            <b>${esc(name)}</b>
                          </button>
                          ${(() => {
                            const b = [];
                            if (r.overall >= 100) b.push('<span title="Абсолют 100%">💯</span>');
                            if (r.covered >= totalTheory) b.push('<span title="Все 22 билета пройдены">📚</span>');
                            if (r.practicalSolved >= totalPractical) b.push('<span title="Все 6 задач PDF решены">🧮</span>');
                            if (r.cliSolved >= totalCli) b.push('<span title="Все 7 CLI-лаб пройдены">💻</span>');
                            return b.length ? `<span class="lb-mini-badges">${b.join('')}</span>` : '';
                          })()}
                          ${r.isMe ? '<span class="chip blue">Вы</span>' : ''}
                          ${r.isAdmin ? '<span class="chip amber">Админ</span>' : ''}
                        </div>
                      </td>
                      <td>
                        <div class="lb-progress-cell">
                          <div class="progress-track"><div class="progress-fill ${barCls}" style="width:${r.overall}%"></div></div>
                          <span class="mono" style="min-width:36px; text-align:right"><b>${r.overall}%</b></span>
                        </div>
                      </td>
                      <td class="mono">${r.covered}/${totalTheory}</td>
                      <td class="mono">${r.practicalSolved}/${totalPractical}</td>
                      <td class="mono">${r.cliSolved}/${totalCli}</td>
                      <td class="mono">${r.fcKnown}/${totalFc}</td>
                      <td class="mono">${r.examsCount}${r.bestExamPct !== null ? ` (${r.bestExamPct}%)` : ''}</td>
                    </tr>
                  `;
                }).join('') : `<tr><td colspan="8" class="text-soft" style="text-align:center; padding:18px">${
                  loading
                    ? 'Загрузка таблицы лидеров…'
                    : err
                      ? `Не удалось загрузить: ${esc(err)}. Нажмите «Обновить» или проверьте соединение.`
                      : 'Загрузка таблицы лидеров…'
                }</td></tr>`}
              </tbody>
            </table>
          </div>
          <div class="text-sm text-soft mt-12">Личные конспекты и ответы скрыты — в рейтинге отображается только итоговый прогресс. Нецензурные никнеймы запрещены при регистрации и скрываются звёздочками.</div>
        </div>
      </div>
    `;

    $('#lbRefreshBtn').onclick = async () => {
      try {
        await Store.refreshLeaderboard();
        toast('Таблица лидеров обновлена');
      } catch (e) {
        toast(e && e.message ? e.message : 'Ошибка обновления', 4500);
      }
      if (currentView === 'leaderboard') render();
    };
  }

  // =========================================================
  // 9b-2. DUELS ARENA & ELO RATING
  // =========================================================
  const DUEL_MODE_META = {
    mix: { icon: '🎲', label: 'Случайный', short: 'Микс всех режимов' },
    subnet: { icon: '🌐', label: 'Подсети IP/CIDR', short: 'Маска, сеть, хосты, bcast' },
    cli: { icon: '💻', label: 'Cisco IOS CLI', short: 'Настройка роутера / свитча' },
    bug: { icon: '🕵️', label: 'Ошибка в конфиге', short: 'Поиск багов в Cisco IOS' },
    theory: { icon: '📝', label: 'Вопрос билета', short: 'Ответ по сути (есть диктовка)' }
  };

  function fmtDuelTime(ms) {
    if (ms === null || ms === undefined || isNaN(ms)) return '—';
    const totalSec = Math.max(0, ms) / 1000;
    const mins = Math.floor(totalSec / 60);
    const secs = Math.floor(totalSec % 60);
    const tenths = Math.floor((totalSec - Math.floor(totalSec)) * 10);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
  }

  function startDuelLiveClock() {
    if (ui.duelTimerId) { clearInterval(ui.duelTimerId); ui.duelTimerId = null; }
    ui.duelTimerId = setInterval(() => {
      if (currentView !== 'duels' || !ui.duelPlaying || !ui.activeDuel) {
        if (ui.duelTimerId) { clearInterval(ui.duelTimerId); ui.duelTimerId = null; }
        return;
      }
      const my = ui.activeDuel.mySide === 'challenger' ? ui.activeDuel.challenger : ui.activeDuel.opponent;
      const startMs = my && my.startedAt ? (Date.parse(my.startedAt) || Date.now()) : Date.now();
      const el = $('#duelLiveTimer');
      if (el) el.textContent = fmtDuelTime(Date.now() - startMs);
    }, 200);
  }

  function startDuelsPolling() {
    if (ui.duelPollId) { clearInterval(ui.duelPollId); ui.duelPollId = null; }
    ui.duelPollId = setInterval(() => {
      if (currentView !== 'duels' || document.visibilityState !== 'visible' || !Store.isAuthenticated()) return;
      if (ui.activeDuel && ui.activeDuel.status !== 'finished' && ui.activeDuel.status !== 'cancelled') {
        if (ui.duelPlaying) return; // не сбрасываем фокус во время решения
        Store.getDuelDetail(ui.activeDuel.id).then(res => {
          if (!res.ok || !res.duel || currentView !== 'duels' || !ui.activeDuel || ui.activeDuel.id !== res.duel.id) return;
          const prevStatus = ui.activeDuel.status;
          const prevOpp = !!ui.activeDuel.opponent;
          const prevOppSub = !!(ui.activeDuel.opponent && ui.activeDuel.opponent.submitted);
          ui.activeDuel = res.duel;
          if (res.duel.status !== prevStatus || !!res.duel.opponent !== prevOpp || !!(res.duel.opponent && res.duel.opponent.submitted) !== prevOppSub) {
            if (res.duel.status === 'finished') {
              Store.refreshDuelsOverview(true).catch(() => {});
              toast('Дуэль завершена! Итоги готовы.');
            }
            render();
          }
        }).catch(() => {});
      } else if (!ui.activeDuel) {
        Store.refreshDuelsOverview(true).catch(() => {});
      }
    }, 4500);
  }

  function initDuelArenaFor(duel) {
    resetDuelArenaState();
    ui.duelPlaying = true;
    if (duel.mode === 'subnet') {
      ui.duelSubnetProb = Store.buildDuelSubnetProblem(duel.seed);
      ui.duelSubnetAns = { mask: '', net: '', first: '', last: '', broadcast: '', hosts: '' };
    } else if (duel.mode === 'cli') {
      const lab = CLI_LABS.find(l => l.id === duel.challengeKey) || CLI_LABS[0];
      ui.duelCliLab = lab;
      ui.duelCliMode = 'build';
      ui.duelCliStep = 0;
      ui.duelCliChips = shuffle(lab.steps.map((s, idx) => ({ idx, cmd: s.cmd, used: false })));
      ui.duelCliLog = [{ cls: 'hint', text: `! Дуэль: соберите ${lab.steps.length} команд быстрее соперника (без подсказок).` }];
      ui.duelCliWrong = null;
    } else if (duel.mode === 'bug') {
      const bugs = window.CONFIG_BUGS || [];
      ui.duelBug = bugs.find(b => b.id === duel.challengeKey) || bugs[0];
      ui.duelBugSelected = new Set();
    } else if (duel.mode === 'theory') {
      ui.duelTheoryTopic = THEORY_DATA.find(t => String(t.id) === String(duel.challengeKey)) || THEORY_DATA[0];
      ui.duelTheoryText = '';
    }
    startDuelLiveClock();
  }

  function duelNextLeagueInfo(rating) {
    const thresholds = [
      { min: 900, label: 'Серебро' },
      { min: 1050, label: 'Золото' },
      { min: 1200, label: 'Платина' },
      { min: 1350, label: 'Алмаз' },
      { min: 1500, label: 'Легенда' }
    ];
    for (const t of thresholds) {
      if (rating < t.min) {
        const prev = t.min === 900 ? 700 : t.min - 150;
        const pct = Math.max(0, Math.min(100, Math.round(((rating - prev) / (t.min - prev)) * 100)));
        return { label: t.label, left: t.min - rating, pct };
      }
    }
    return { label: 'Макс. лига', left: 0, pct: 100 };
  }

  async function submitDuelScore(duel, score, solved, summary) {
    if (window.VoiceDictation) VoiceDictation.stop();
    if (ui.duelTimerId) { clearInterval(ui.duelTimerId); ui.duelTimerId = null; }
    const res = await Store.submitDuelAttempt(duel.id, score, solved, summary);
    if (!res.ok) {
      toast(res.error, 4500);
      startDuelLiveClock();
      return false;
    }
    ui.activeDuel = res.duel;
    ui.duelPlaying = false;
    if (res.duel && res.duel.status === 'finished') toast('Дуэль завершена! Смотрите результаты и Elo.');
    else toast('Ваш результат отправлен! Ждём соперника.');
    render();
    return true;
  }

  function renderDuelSideHtml(side, label, isWinner, reveal) {
    if (!side) {
      return `
        <div class="duel-player-box right">
          <div class="user-avatar">?</div>
          <div class="duel-player-info">
            <strong>Ожидаем соперника…</strong>
            <div class="text-sm text-soft">${esc(label)}</div>
          </div>
        </div>
      `;
    }
    const tier = Store.getDuelRankTier(side.rating);
    const stText = side.submitted
      ? (reveal ? `Балл: ${side.score}% · ${fmtDuelTime(side.timeMs)}` : (side.isMe ? `Сдано: ${side.score}% · ${fmtDuelTime(side.timeMs)}` : 'Готово (скрыто до финала)'))
      : (side.started ? 'Решает прямо сейчас…' : 'Ещё не начал(а)');
    const deltaHtml = (reveal && side.eloDelta !== null)
      ? (side.eloDelta > 0 ? `<span class="elo-delta-pos">+${side.eloDelta} Elo</span>`
        : side.eloDelta < 0 ? `<span class="elo-delta-neg">${side.eloDelta} Elo</span>`
        : `<span class="elo-delta-zero">±0 Elo</span>`)
      : '';
    return `
      <div class="duel-player-box ${label === 'Соперник' ? 'right' : ''} ${isWinner ? 'winner' : ''}">
        ${renderAvatarHtml(safeDisplayName(side.name), side.avatarUrl, isWinner ? 'gold' : '')}
        <div class="duel-player-info">
          <button type="button" class="user-link-btn" ${userLinkAttr(side.userId)}><strong>${isWinner ? '👑 ' : ''}${esc(safeDisplayName(side.name))}</strong></button>${side.isMe ? ' <span class="chip blue">Вы</span>' : ''}
          <div class="text-sm text-soft">${tier.icon} ${side.rating} Elo ${deltaHtml ? '· ' + deltaHtml : ''}</div>
          <div class="text-sm" style="margin-top:2px"><b>${esc(stText)}</b></div>
          ${(reveal && side.summary) ? `<div class="text-sm text-soft">${esc(side.summary)}</div>` : ''}
        </div>
      </div>
    `;
  }

  function renderDuelArenaBody(d) {
    if (d.mode === 'subnet') {
      const p = ui.duelSubnetProb || Store.buildDuelSubnetProblem(d.seed);
      const a = ui.duelSubnetAns;
      return `
        <div class="card stack-12">
          <div class="blitz-target">
            <div>
              <div class="text-sm text-soft">Вычислите параметры подсети:</div>
              <div class="blitz-target-ip">${esc(p.ip)}/${p.prefix}</div>
            </div>
            <span class="duel-timer-pill" id="duelLiveTimer">00:00.0</span>
          </div>
          <div class="grid-3">
            <div class="field"><label>Маска подсети</label><input class="input mono" id="dsMask" placeholder="255.255.255.192" value="${esc(a.mask)}" /></div>
            <div class="field"><label>Адрес сети</label><input class="input mono" id="dsNet" placeholder="192.168.1.0" value="${esc(a.net)}" /></div>
            <div class="field"><label>Первый хост</label><input class="input mono" id="dsFirst" placeholder="192.168.1.1" value="${esc(a.first)}" /></div>
            <div class="field"><label>Последний хост</label><input class="input mono" id="dsLast" placeholder="192.168.1.62" value="${esc(a.last)}" /></div>
            <div class="field"><label>Broadcast</label><input class="input mono" id="dsBcast" placeholder="192.168.1.63" value="${esc(a.broadcast)}" /></div>
            <div class="field"><label>Доступно хостов</label><input class="input mono" id="dsHosts" placeholder="62" value="${esc(a.hosts)}" /></div>
          </div>
          <div class="row-wrap">
            <button type="button" class="btn btn-primary" id="duelSubmitSubnetBtn">Сдать решение</button>
          </div>
        </div>
      `;
    }
    if (d.mode === 'cli') {
      const lab = ui.duelCliLab || CLI_LABS[0];
      const step = ui.duelCliStep;
      const cur = lab.steps[step] || null;
      const pct = Math.round((step / lab.steps.length) * 100);
      return `
        <div class="stack-12">
          <div class="card">
            <div class="row-wrap" style="justify-content:space-between">
              <div>
                <h3 class="card-title">${esc(lab.title)}</h3>
                <p class="card-subtitle">${esc(lab.goal)} · Прогресс: <b>${step}/${lab.steps.length}</b> (${pct}%)</p>
              </div>
              <div class="row-wrap" style="gap:8px">
                <div class="tabs">
                  <button type="button" class="tab-btn ${ui.duelCliMode === 'build' ? 'active' : ''}" data-dclimode="build">Сборка</button>
                  <button type="button" class="tab-btn ${ui.duelCliMode === 'type' ? 'active' : ''}" data-dclimode="type">Ввод</button>
                </div>
                <span class="duel-timer-pill" id="duelLiveTimer">00:00.0</span>
              </div>
            </div>
          </div>
          <div class="terminal-shell">
            <div class="terminal-top">
              <span class="t-dot r"></span><span class="t-dot y"></span><span class="t-dot g"></span>
              <span style="margin-left:6px">${esc(lab.id)} — Дуэль (${step}/${lab.steps.length})</span>
            </div>
            <div class="terminal-body" id="duelTermBody">
              ${ui.duelCliLog.map(l => `<div class="t-line ${l.cls}">${esc(l.text)}</div>`).join('')}
              ${cur ? `<div class="t-line hint" style="margin-top:8px">▶ Шаг ${step + 1}: ${esc(cur.desc)}</div>` : ''}
            </div>
            ${ui.duelCliMode === 'type' && cur ? `
              <div class="terminal-input-row">
                <span class="terminal-prompt">${esc(cur.prompt)}</span>
                <input class="terminal-input" id="duelCliInput" placeholder="Команда Cisco IOS + Enter…" autocomplete="off" spellcheck="false" />
              </div>
            ` : ''}
          </div>
          ${ui.duelCliMode === 'build' && cur ? `
            <div class="card">
              <div class="cmd-bank">
                ${ui.duelCliChips.map(ch => `
                  <button type="button" class="cmd-chip ${ch.used ? 'used' : ''} ${ui.duelCliWrong === ch.idx ? 'wrong-flash' : ''}" data-dchip="${ch.idx}" ${ch.used ? 'disabled' : ''}>${esc(ch.cmd)}</button>
                `).join('')}
              </div>
            </div>
          ` : ''}
          <div class="row-wrap">
            <button type="button" class="btn btn-sm" id="duelEarlyCliSubmit">Сдать текущий прогресс (${pct}%)</button>
          </div>
        </div>
      `;
    }
    if (d.mode === 'bug') {
      const bug = ui.duelBug || (window.CONFIG_BUGS && window.CONFIG_BUGS[0]);
      const sel = ui.duelBugSelected instanceof Set ? ui.duelBugSelected : new Set();
      return `
        <div class="stack-12">
          <div class="card">
            <div class="row-wrap" style="justify-content:space-between">
              <div>
                <h3 class="card-title">Найдите ошибку: ${esc(bug.title)}</h3>
                <p class="card-subtitle">${esc(bug.prompt)} <b>Нужно отметить строк: ${bug.bugLines.length}.</b></p>
              </div>
              <span class="duel-timer-pill" id="duelLiveTimer">00:00.0</span>
            </div>
          </div>
          <div class="terminal-shell">
            <div class="terminal-top">
              <span class="t-dot r"></span><span class="t-dot y"></span><span class="t-dot g"></span>
              <span style="margin-left:6px">duel-bug-${bug.num}.cfg</span>
            </div>
            <div class="bug-terminal-lines">
              ${bug.lines.map((line, i) => `
                <button type="button" class="bug-line ${sel.has(i) ? 'selected' : ''}" data-dbug-line="${i}">
                  <span class="bug-line-num">${i + 1}</span>
                  <span>${esc(line)}</span>
                  ${sel.has(i) ? '<span class="bug-line-tag" style="background:rgba(59,130,246,.35)">Выбрано</span>' : ''}
                </button>
              `).join('')}
            </div>
          </div>
          <div class="row-wrap">
            <button type="button" class="btn btn-primary" id="duelSubmitBugBtn" ${sel.size === 0 ? 'disabled' : ''}>Отправить выбор (${sel.size}/${bug.bugLines.length})</button>
          </div>
        </div>
      `;
    }
    const t = ui.duelTheoryTopic || THEORY_DATA[0];
    return `
      <div class="card stack-12">
        <div class="row-wrap" style="justify-content:space-between">
          <div>
            <span class="chip blue">Билет Q${t.id}</span>
            <h3 class="card-title mt-8">${esc(t.title)}</h3>
          </div>
          <span class="duel-timer-pill" id="duelLiveTimer">00:00.0</span>
        </div>
        <div class="exam-q-head">
          <span class="text-sm text-soft">Раскройте главную суть своими словами (проверит автооценка по смыслу):</span>
          <span class="word-counter" id="duelTheoryWc">Слов: ${countWords(ui.duelTheoryText)}</span>
        </div>
        <textarea id="duelTheoryTa" class="textarea answer-textarea-lg" placeholder="Напишите или надиктуйте ответ…">${esc(ui.duelTheoryText)}</textarea>
        ${voiceInterimHtml('duel-q')}
        <div class="row-wrap">
          ${micBtnHtml('duel-q')}
          <button type="button" class="btn btn-primary" id="duelSubmitTheoryBtn">Отправить ответ</button>
        </div>
      </div>
    `;
  }

  function renderDuelRoom(root) {
    const d = ui.activeDuel;
    const meta = DUEL_MODE_META[d.mode] || DUEL_MODE_META.mix;
    const my = d.mySide === 'challenger' ? d.challenger : d.opponent;
    const reveal = d.status === 'finished';
    const won = reveal && d.winnerSide === d.mySide;
    const lost = reveal && d.winnerSide && d.winnerSide !== 'draw' && d.winnerSide !== d.mySide;
    const draw = reveal && d.winnerSide === 'draw';
    const myDelta = (reveal && my && my.eloDelta !== null) ? my.eloDelta : 0;

    root.innerHTML = `
      <div class="stack-16">
        <div class="card">
          <div class="row-wrap mb-12" style="justify-content:space-between">
            <button type="button" class="btn btn-sm" id="duelBackBtn">← К дуэлям</button>
            <div class="row-wrap" style="gap:8px">
              <span class="chip blue">${meta.icon} ${esc(meta.label)}</span>
              ${d.roomCode && d.status !== 'finished' ? `
                <button type="button" class="duel-code-box" id="duelCopyCodeBtn" title="Нажмите, чтобы скопировать код">
                  <span>${esc(d.roomCode)}</span>
                  <span style="font-size:12px;letter-spacing:0">📋</span>
                </button>
              ` : ''}
            </div>
          </div>
          <div class="duel-vs-header">
            ${renderDuelSideHtml(d.challenger, 'Создатель', reveal && d.winnerSide === 'challenger', reveal)}
            <div class="duel-vs-badge">VS</div>
            ${renderDuelSideHtml(d.opponent, 'Соперник', reveal && d.winnerSide === 'opponent', reveal)}
          </div>
        </div>

        ${reveal ? `
          <div class="duel-result-banner ${won ? 'win' : lost ? 'loss' : 'draw'}">
            <h2>${won ? '🏆 Победа!' : lost ? '😔 Поражение' : '🤝 Ничья'} ${myDelta !== 0 ? `(${myDelta > 0 ? '+' : ''}${myDelta} Elo)` : '(±0 Elo)'}</h2>
            <p class="text-muted" style="margin:0 0 12px">
              ${won ? 'Вы оказались точнее или быстрее соперника по серверному таймеру!'
                : lost ? 'В этот раз соперник был сильнее — берите реванш!'
                : 'Абсолютное равенство по точности и времени.'}
            </p>
            <div class="row-wrap" style="justify-content:center">
              <button type="button" class="btn btn-primary" id="duelRematchBtn">⚔️ Новая дуэль (${esc(meta.label)})</button>
              <button type="button" class="btn" id="duelFinishBackBtn">← К списку и рейтингу</button>
            </div>
          </div>
        ` : my && my.submitted ? `
          <div class="card" style="text-align:center">
            <h3 style="margin:0 0 6px">Ваш ход сдан: ${my.score}% за ${fmtDuelTime(my.timeMs)}</h3>
            <p class="text-muted" style="margin:0 0 12px">
              ${d.opponent ? 'Ждём, пока соперник завершит свою попытку (обновляется автоматически каждые 4 сек)…' : 'Вызов активен в лобби! Поделитесь кодом комнаты с другом или подождите, пока кто-то примет дуэль.'}
            </p>
            <div class="row-wrap" style="justify-content:center">
              <button type="button" class="btn btn-sm" id="duelCheckNowBtn">Проверить статус</button>
              <button type="button" class="btn btn-sm" id="duelWaitBackBtn">Вернуться в лобби</button>
            </div>
          </div>
        ` : ui.duelPlaying ? renderDuelArenaBody(d) : `
          <div class="card" style="text-align:center">
            <h3 style="margin:0 0 8px">Готовы начать свой ход?</h3>
            <p class="text-muted" style="max-width:520px; margin:0 auto 14px">
              Оба участника получают <b>одинаковое задание</b>. Побеждает тот, у кого выше точность (%), а при равном % — кто быстрее по серверному таймеру.
            </p>
            <div class="row-wrap" style="justify-content:center">
              <button type="button" class="btn btn-primary btn-lg" id="duelStartPlayBtn">🚀 Начать мой ход (запустить таймер)</button>
              ${d.status === 'waiting' && d.mySide === 'challenger' ? `<button type="button" class="btn btn-danger btn-sm" id="duelCancelRoomBtn">Отменить вызов</button>` : ''}
            </div>
          </div>
        `}
      </div>
    `;

    $('#duelBackBtn').onclick = () => {
      if (ui.duelPlaying && !confirm('Таймер уже запущен на сервере. Выйти из экрана задания? Вы сможете вернуться.')) return;
      if (window.VoiceDictation) VoiceDictation.stop();
      resetDuelArenaState();
      ui.activeDuel = null;
      render();
    };
    if ($('#duelFinishBackBtn')) $('#duelFinishBackBtn').onclick = () => { resetDuelArenaState(); ui.activeDuel = null; render(); };
    if ($('#duelWaitBackBtn')) $('#duelWaitBackBtn').onclick = () => { resetDuelArenaState(); ui.activeDuel = null; render(); };
    if ($('#duelCopyCodeBtn')) $('#duelCopyCodeBtn').onclick = () => {
      if (navigator.clipboard) navigator.clipboard.writeText(d.roomCode).then(() => toast(`Код ${d.roomCode} скопирован!`));
      else toast(`Код комнаты: ${d.roomCode}`);
    };
    if ($('#duelCheckNowBtn')) $('#duelCheckNowBtn').onclick = async () => {
      const res = await Store.getDuelDetail(d.id);
      if (res.ok && res.duel) { ui.activeDuel = res.duel; render(); }
      else if (res.error) toast(res.error, 4000);
    };
    if ($('#duelCancelRoomBtn')) $('#duelCancelRoomBtn').onclick = async () => {
      if (!confirm('Отменить этот вызов?')) return;
      const res = await Store.cancelDuel(d.id);
      if (!res.ok) { toast(res.error, 4500); return; }
      toast('Вызов отменён');
      resetDuelArenaState();
      ui.activeDuel = null;
      render();
    };
    if ($('#duelRematchBtn')) $('#duelRematchBtn').onclick = async () => {
      const res = await Store.createDuel(d.mode, d.isPrivate);
      if (!res.ok) { toast(res.error, 4500); return; }
      ui.activeDuel = res.duel;
      resetDuelArenaState();
      toast(`Создан новый вызов (код ${res.duel.roomCode})`);
      render();
    };
    if ($('#duelStartPlayBtn')) $('#duelStartPlayBtn').onclick = async () => {
      const b = $('#duelStartPlayBtn');
      b.disabled = true;
      b.textContent = 'Запускаем таймер…';
      const res = await Store.startDuelAttempt(d.id);
      if (!res.ok) {
        b.disabled = false;
        b.textContent = '🚀 Начать мой ход (запустить таймер)';
        toast(res.error, 4500);
        return;
      }
      ui.activeDuel = res.duel;
      initDuelArenaFor(res.duel);
      render();
    };

    // Bind active arena handlers
    if (ui.duelPlaying && d.mode === 'subnet') {
      const syncS = () => {
        if ($('#dsMask')) ui.duelSubnetAns.mask = $('#dsMask').value;
        if ($('#dsNet')) ui.duelSubnetAns.net = $('#dsNet').value;
        if ($('#dsFirst')) ui.duelSubnetAns.first = $('#dsFirst').value;
        if ($('#dsLast')) ui.duelSubnetAns.last = $('#dsLast').value;
        if ($('#dsBcast')) ui.duelSubnetAns.broadcast = $('#dsBcast').value;
        if ($('#dsHosts')) ui.duelSubnetAns.hosts = $('#dsHosts').value;
      };
      ['#dsMask', '#dsNet', '#dsFirst', '#dsLast', '#dsBcast', '#dsHosts'].forEach(s => { const el = $(s); if (el) el.oninput = syncS; });
      $('#duelSubmitSubnetBtn').onclick = async () => {
        syncS();
        const b = $('#duelSubmitSubnetBtn');
        b.disabled = true; b.textContent = 'Проверяем…';
        const p = ui.duelSubnetProb || Store.buildDuelSubnetProblem(d.seed);
        const chk = SubnetEngine.checkBlitzAnswer(p, ui.duelSubnetAns);
        const okCount = Object.values(chk.fieldStatus).filter(v => v === 'ok').length;
        const score = Math.round((okCount / 6) * 100);
        await submitDuelScore(d, score, chk.ok, `${okCount}/6 полей (${p.ip}/${p.prefix})`);
      };
    } else if (ui.duelPlaying && d.mode === 'cli') {
      const lab = ui.duelCliLab || CLI_LABS[0];
      const cur = lab.steps[ui.duelCliStep];
      const tb = $('#duelTermBody');
      if (tb) tb.scrollTop = tb.scrollHeight;
      $$('[data-dclimode]', root).forEach(b => b.onclick = () => { ui.duelCliMode = b.dataset.dclimode; render(); });
      const acceptStep = async typedText => {
        ui.duelCliLog.push({ cls: 'done', text: `${cur.prompt} ${typedText}` });
        const chip = ui.duelCliChips.find(c => c.idx === ui.duelCliStep);
        if (chip) chip.used = true;
        ui.duelCliWrong = null;
        ui.duelCliStep++;
        if (ui.duelCliStep >= lab.steps.length) {
          await submitDuelScore(d, 100, true, `${lab.steps.length}/${lab.steps.length} команд`);
        } else {
          render();
        }
      };
      $$('[data-dchip]', root).forEach(b => b.onclick = () => {
        const idx = Number(b.dataset.dchip);
        if (idx === ui.duelCliStep) acceptStep(lab.steps[idx].cmd);
        else {
          ui.duelCliWrong = idx;
          ui.duelCliLog.push({ cls: 'err', text: `% Неверный шаг — теряете время! (${cur.desc})` });
          render();
        }
      });
      const inp = $('#duelCliInput');
      if (inp) {
        inp.focus();
        inp.onkeydown = e => {
          if (e.key !== 'Enter') return;
          const val = inp.value;
          const n = normCmd(val);
          if (!n) return;
          const accepted = [cur.cmd, ...(cur.alt || [])].map(normCmd);
          if (accepted.includes(n)) acceptStep(val.trim());
          else {
            ui.duelCliLog.push({ cls: 'err', text: `${cur.prompt} ${val.trim()} -> % Неверно` });
            render();
          }
        };
      }
      $('#duelEarlyCliSubmit').onclick = async () => {
        if (!confirm('Сдать текущий прогресс и завершить ход?')) return;
        const score = Math.round((ui.duelCliStep / lab.steps.length) * 100);
        await submitDuelScore(d, score, ui.duelCliStep >= lab.steps.length, `${ui.duelCliStep}/${lab.steps.length} команд`);
      };
    } else if (ui.duelPlaying && d.mode === 'bug') {
      const bug = ui.duelBug || (window.CONFIG_BUGS && window.CONFIG_BUGS[0]);
      $$('[data-dbug-line]', root).forEach(b => b.onclick = () => {
        const i = Number(b.dataset.dbugLine);
        if (ui.duelBugSelected.has(i)) ui.duelBugSelected.delete(i);
        else ui.duelBugSelected.add(i);
        render();
      });
      $('#duelSubmitBugBtn').onclick = async () => {
        const b = $('#duelSubmitBugBtn');
        b.disabled = true; b.textContent = 'Отправляем…';
        const bugSet = new Set(bug.bugLines);
        let hits = 0, wrongs = 0;
        ui.duelBugSelected.forEach(i => { if (bugSet.has(i)) hits++; else wrongs++; });
        const exact = hits === bugSet.size && wrongs === 0;
        const score = exact ? 100 : Math.max(0, Math.round(((hits - wrongs * 0.5) / bugSet.size) * 100));
        await submitDuelScore(d, score, exact, `Найдено ${hits}/${bugSet.size}, ошибок: ${wrongs}`);
      };
    } else if (ui.duelPlaying && d.mode === 'theory') {
      const t = ui.duelTheoryTopic || THEORY_DATA[0];
      const ta = $('#duelTheoryTa');
      if (ta) ta.oninput = () => {
        ui.duelTheoryText = ta.value;
        const wc = $('#duelTheoryWc');
        if (wc) wc.textContent = `Слов: ${countWords(ui.duelTheoryText)}`;
      };
      bindMicButtons(root, (_k, spoken) => {
        const next = window.VoiceDictation && VoiceDictation.appendSpoken
          ? VoiceDictation.appendSpoken(ui.duelTheoryText || '', spoken)
          : ((ui.duelTheoryText.trim() ? ui.duelTheoryText.trim() + ' ' : '') + String(spoken || '').trim());
        ui.duelTheoryText = next;
        if (ta) ta.value = next;
        const wc = $('#duelTheoryWc');
        if (wc) wc.textContent = `Слов: ${countWords(ui.duelTheoryText)}`;
      });
      $('#duelSubmitTheoryBtn').onclick = async () => {
        const b = $('#duelSubmitTheoryBtn');
        b.disabled = true; b.textContent = 'Оцениваем…';
        const g = AnswerGrader.gradeOpenAnswer(t.id, ui.duelTheoryText || '');
        if ((ui.duelTheoryText || '').trim()) Store.recordOpenAnswer(t.id, g.pct);
        await submitDuelScore(d, g.pct, g.pct >= 75, `Q${t.id}: суть ${g.pct}% (${g.points}/2)`);
      };
    }
  }

  function renderDuels(root) {
    if (ui.activeDuel) {
      renderDuelRoom(root);
      return;
    }
    const ov = Store.getDuelsOverview ? Store.getDuelsOverview() : { myStats: { rating: 1000, peakRating: 1000, wins: 0, losses: 0, draws: 0, streak: 0, bestStreak: 0 }, openDuels: [], myDuels: [], leaderboard: [] };
    const loading = Store.isDuelsLoading ? Store.isDuelsLoading() : false;
    const err = Store.getDuelsError ? Store.getDuelsError() : '';
    const ms = ov.myStats || { rating: 1000, peakRating: 1000, wins: 0, losses: 0, draws: 0, streak: 0, bestStreak: 0 };
    const tier = Store.getDuelRankTier(ms.rating);
    const nextL = duelNextLeagueInfo(ms.rating);
    const totalGames = ms.wins + ms.losses + ms.draws;
    const winrate = totalGames ? Math.round((ms.wins / totalGames) * 100) : 0;

    root.innerHTML = `
      <div class="stack-16">
        <div class="card">
          <div class="duel-hero">
            <div class="duel-elo-badge">
              <div class="duel-elo-icon">${tier.icon}</div>
              <div>
                <div class="text-sm text-soft">Мой рейтинг дуэлей</div>
                <div class="duel-elo-num" style="color:${tier.color}">${ms.rating} Elo</div>
                <div class="row-wrap" style="gap:6px; margin-top:4px">
                  <span class="chip blue">${esc(tier.label)}</span>
                  ${nextL.left > 0 ? `<span class="text-sm text-soft">До «${esc(nextL.label)}»: +${nextL.left} Elo</span>` : '<span class="text-sm text-soft">Высшая лига!</span>'}
                </div>
                <div class="progress-track mt-4" style="width:200px"><div class="progress-fill good" style="width:${nextL.pct}%"></div></div>
              </div>
            </div>
            <div class="duel-stat-strip">
              <div class="duel-stat-pill"><strong>${ms.wins}</strong><span>Победы</span></div>
              <div class="duel-stat-pill"><strong>${ms.losses}</strong><span>Пораж.</span></div>
              <div class="duel-stat-pill"><strong>${ms.draws}</strong><span>Ничьи</span></div>
              <div class="duel-stat-pill"><strong>${winrate}%</strong><span>Винрейт</span></div>
              <div class="duel-stat-pill"><strong>${ms.streak}🔥</strong><span>Серия</span></div>
              <div class="duel-stat-pill"><strong>${ms.peakRating}</strong><span>Пик Elo</span></div>
            </div>
          </div>
        </div>

        <div class="card stack-12">
          <div class="row-wrap" style="justify-content:space-between">
            <div>
              <h3 class="card-title">Бросить вызов (рейтинговая дуэль Elo)</h3>
              <p class="card-subtitle">Можно сразу пройти свой ход — вызов появится в лобби, и соперник сразится с вашим результатом</p>
            </div>
            <form id="duelJoinCodeForm" class="row-wrap" style="gap:6px">
              <input id="duelJoinCodeInp" class="input mono" maxlength="6" placeholder="Код (ABC123)" value="${esc(ui.duelJoinCode)}" style="width:130px; text-transform:uppercase" />
              <button type="submit" class="btn btn-sm">Войти по коду</button>
            </form>
          </div>
          <div class="duel-mode-grid">
            ${Object.entries(DUEL_MODE_META).map(([key, m]) => `
              <button type="button" class="duel-mode-btn ${ui.duelCreateMode === key ? 'active' : ''}" data-dmode="${key}">
                <strong>${m.icon} ${esc(m.label)}</strong>
                <span>${esc(m.short)}</span>
              </button>
            `).join('')}
          </div>
          <div class="row-wrap" style="justify-content:space-between">
            <label class="row-wrap text-sm" style="cursor:pointer; user-select:none">
              <input type="checkbox" id="duelPrivChk" ${ui.duelCreatePrivate ? 'checked' : ''} />
              <span>Приватная дуэль (только по 6-значному коду)</span>
            </label>
            <button type="button" class="btn btn-primary" id="duelCreateBtn">⚔️ Создать дуэль</button>
          </div>
        </div>

        ${err ? `<div class="result-box bad">${esc(err)}</div>` : ''}

        <div class="card">
          <div class="row-wrap mb-12" style="justify-content:space-between">
            <div class="tabs">
              <button type="button" class="tab-btn ${ui.duelsTab === 'lobby' ? 'active' : ''}" data-dtab="lobby">Открытые вызовы (${ov.openDuels.length})</button>
              <button type="button" class="tab-btn ${ui.duelsTab === 'mine' ? 'active' : ''}" data-dtab="mine">Мои дуэли (${ov.myDuels.length})</button>
              <button type="button" class="tab-btn ${ui.duelsTab === 'rating' ? 'active' : ''}" data-dtab="rating">🏆 Рейтинг Elo (${ov.leaderboard.length})</button>
            </div>
            <button type="button" class="btn btn-sm" id="duelsRefreshBtn" ${loading ? 'disabled' : ''}>${loading ? 'Обновляем…' : 'Обновить'}</button>
          </div>

          ${ui.duelsTab === 'lobby' ? (
            ov.openDuels.length ? `<div class="stack-12">
              ${ov.openDuels.map(d => {
                const m = DUEL_MODE_META[d.mode] || DUEL_MODE_META.mix;
                const ct = Store.getDuelRankTier(d.challenger.rating);
                return `
                  <div class="duel-lobby-card">
                    <div class="row-wrap" style="gap:10px">
                      <button type="button" class="user-link-btn" ${userLinkAttr(d.challenger.userId)} title="Открыть профиль">
                        ${renderAvatarHtml(safeDisplayName(d.challenger.name), d.challenger.avatarUrl, '')}
                      </button>
                      <div>
                        <div class="row-wrap" style="gap:6px">
                          <button type="button" class="user-link-btn" ${userLinkAttr(d.challenger.userId)}><b>${esc(safeDisplayName(d.challenger.name))}</b></button>
                          <span class="text-sm text-soft">${ct.icon} ${d.challenger.rating} Elo</span>
                          <span class="chip blue">${m.icon} ${esc(m.label)}</span>
                        </div>
                        <div class="text-sm text-soft">${d.challenger.submitted ? 'Соперник уже сдал свой ход — побей его время/балл!' : 'Ждёт соперника'} · ${esc(fmtDate(d.createdAt))}</div>
                      </div>
                    </div>
                    <button type="button" class="btn btn-primary btn-sm" data-daccept="${esc(d.id)}">Принять вызов</button>
                  </div>
                `;
              }).join('')}
            </div>` : '<div class="empty-state">Сейчас нет открытых вызовов от других участников — создайте первую дуэль выше!</div>'
          ) : ui.duelsTab === 'mine' ? (
            ov.myDuels.length ? `<div class="stack-12">
              ${ov.myDuels.map(d => {
                const m = DUEL_MODE_META[d.mode] || DUEL_MODE_META.mix;
                const my = d.mySide === 'challenger' ? d.challenger : d.opponent;
                const opp = d.mySide === 'challenger' ? d.opponent : d.challenger;
                const won = d.status === 'finished' && d.winnerSide === d.mySide;
                const lost = d.status === 'finished' && d.winnerSide && d.winnerSide !== 'draw' && d.winnerSide !== d.mySide;
                const statusChip = d.status === 'finished'
                  ? (won ? `<span class="chip green">Победа +${my.eloDelta}</span>` : lost ? `<span class="chip red">Поражение ${my.eloDelta}</span>` : '<span class="chip amber">Ничья ±0</span>')
                  : (my && my.submitted ? '<span class="chip blue">Ждём соперника</span>' : '<span class="chip amber">Нужно пройти ход</span>');
                return `
                  <div class="duel-lobby-card ${d.status === 'finished' ? `is-finished ${won ? 'win' : lost ? 'loss' : ''}` : ''}">
                    <div>
                      <div class="row-wrap" style="gap:6px">
                        <span class="chip">${m.icon} ${esc(m.label)}</span>
                        ${statusChip}
                        ${d.roomCode && d.status !== 'finished' ? `<span class="mono text-sm"><b>Код: ${esc(d.roomCode)}</b></span>` : ''}
                      </div>
                      <div class="text-sm text-soft mt-4">
                        Соперник: <b>${opp ? esc(safeDisplayName(opp.name)) : 'ожидание…'}</b>
                        ${d.status === 'finished' ? ` · ${my.score}% (${fmtDuelTime(my.timeMs)}) vs ${opp.score}% (${fmtDuelTime(opp.timeMs)})` : ''}
                      </div>
                    </div>
                    <div class="row-wrap" style="gap:6px">
                      <button type="button" class="btn btn-sm ${d.status !== 'finished' && !(my && my.submitted) ? 'btn-primary' : ''}" data-dopen="${esc(d.id)}">${d.status === 'finished' ? 'Результат' : (my && my.submitted ? 'Статус' : 'Играть')}</button>
                      ${d.status === 'waiting' && d.mySide === 'challenger' ? `<button type="button" class="btn btn-sm btn-danger" data-dcancel="${esc(d.id)}">Отменить</button>` : ''}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>` : '<div class="empty-state">У вас пока нет дуэлей — бросьте вызов выше!</div>'
          ) : `
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr><th>Место</th><th>Игрок</th><th>Лига</th><th>Elo</th><th>В / П / Н</th><th>Винрейт</th><th>Серия</th></tr>
                </thead>
                <tbody>
                  ${ov.leaderboard.length ? ov.leaderboard.map(r => {
                    const rt = Store.getDuelRankTier(r.rating);
                    const games = r.wins + r.losses + r.draws;
                    const wr = games ? Math.round((r.wins / games) * 100) : 0;
                    const isFirst = r.rank === 1 && games > 0;
                    return `
                      <tr class="${isFirst ? 'lb-row-first' : ''} ${r.isMe ? 'lb-row-me' : ''}">
                        <td><span class="lb-rank-cell ${isFirst ? 'rank-1' : ''}">${isFirst ? crownIconSvg('sm') : ''}<span>#${r.rank}</span></span></td>
                        <td><div class="lb-user-cell"><button type="button" class="user-link-btn" ${userLinkAttr(r.userId)}>${renderAvatarHtml(safeDisplayName(r.displayName), r.avatarUrl, isFirst ? 'gold' : '')}<b>${esc(safeDisplayName(r.displayName))}</b></button>${r.isMe ? '<span class="chip blue">Вы</span>' : ''}</div></td>
                        <td><span class="chip" style="color:${rt.color}">${rt.icon} ${esc(rt.label)}</span></td>
                        <td class="mono"><b>${r.rating}</b></td>
                        <td class="mono">${r.wins} / ${r.losses} / ${r.draws}</td>
                        <td class="mono">${games ? wr + '%' : '—'}</td>
                        <td class="mono">${r.streak > 0 ? `${r.streak}🔥` : '0'}</td>
                      </tr>
                    `;
                  }).join('') : '<tr><td colspan="7" class="text-soft" style="text-align:center;padding:18px">Сыграйте первую дуэль, чтобы попасть в рейтинг!</td></tr>'}
                </tbody>
              </table>
            </div>
            <div class="text-sm text-soft mt-12">Система рейтинга Elo (K=32, старт 1000 Elo). За победу над более сильным соперником даётся больше очков, при равном счёте побеждает более быстрое серверное время.</div>
          `}
        </div>
      </div>
    `;

    $$('[data-dmode]', root).forEach(b => b.onclick = () => { ui.duelCreateMode = b.dataset.dmode; render(); });
    $$('[data-dtab]', root).forEach(b => b.onclick = () => { ui.duelsTab = b.dataset.dtab; render(); });
    if ($('#duelPrivChk')) $('#duelPrivChk').onchange = e => { ui.duelCreatePrivate = e.target.checked; };
    if ($('#duelJoinCodeInp')) $('#duelJoinCodeInp').oninput = e => { ui.duelJoinCode = e.target.value.toUpperCase(); };
    $('#duelsRefreshBtn').onclick = () => Store.refreshDuelsOverview(false).then(() => render()).catch(e => toast(e.message || 'Ошибка', 4000));

    $('#duelCreateBtn').onclick = async () => {
      const b = $('#duelCreateBtn');
      b.disabled = true; b.textContent = 'Создаём…';
      const res = await Store.createDuel(ui.duelCreateMode, ui.duelCreatePrivate);
      if (!res.ok) { b.disabled = false; b.textContent = '⚔️ Создать дуэль'; toast(res.error, 4500); return; }
      ui.activeDuel = res.duel;
      resetDuelArenaState();
      toast(`Дуэль создана! Код комнаты: ${res.duel.roomCode}`);
      render();
    };

    $('#duelJoinCodeForm').onsubmit = async e => {
      e.preventDefault();
      const code = ui.duelJoinCode.trim().toUpperCase();
      if (code.length !== 6) { toast('Введите 6-значный код комнаты'); return; }
      const res = await Store.joinDuelByCode(code);
      if (!res.ok) { toast(res.error, 4500); return; }
      ui.duelJoinCode = '';
      ui.activeDuel = res.duel;
      resetDuelArenaState();
      toast('Вы присоединились к дуэли!');
      render();
    };

    $$('[data-daccept]', root).forEach(b => b.onclick = async () => {
      b.disabled = true; b.textContent = '…';
      const res = await Store.acceptDuel(b.dataset.daccept);
      if (!res.ok) { toast(res.error, 4500); render(); return; }
      ui.activeDuel = res.duel;
      resetDuelArenaState();
      toast('Вызов принят! Нажмите «Начать мой ход».');
      render();
    });
    $$('[data-dopen]', root).forEach(b => b.onclick = async () => {
      const res = await Store.getDuelDetail(b.dataset.dopen);
      if (!res.ok) { toast(res.error, 4500); return; }
      ui.activeDuel = res.duel;
      resetDuelArenaState();
      render();
    });
    $$('[data-dcancel]', root).forEach(b => b.onclick = async () => {
      if (!confirm('Отменить этот вызов?')) return;
      const res = await Store.cancelDuel(b.dataset.dcancel);
      if (!res.ok) toast(res.error, 4500);
      else { toast('Вызов отменён'); render(); }
    });
  }

  // =========================================================
  // 9c. COMMUNITY CHAT
  // =========================================================
  function renderChatPinBannerHtml() {
    const pinned = Store.getChatPinned ? Store.getChatPinned() : null;
    if (!pinned) return '';
    return `
      <div class="chat-pin-banner">
        <div class="chat-pin-text" title="${esc(pinned.message)}">
          <span>📌 <b>${esc(safeDisplayName(pinned.authorName))}:</b> ${esc(pinned.message)}</span>
        </div>
        ${Store.isAdmin() ? `<button type="button" class="btn btn-sm" id="chatUnpinBannerBtn" style="padding:2px 8px;font-size:11.5px">Открепить</button>` : ''}
      </div>
    `;
  }

  function updateChatHeaderMetaDom() {
    const onlineEl = $('#chatOnlinePill');
    if (onlineEl) {
      const cnt = Store.getChatOnlineCount ? Store.getChatOnlineCount() : 0;
      onlineEl.innerHTML = `<span class="online-dot"></span><span>Онлайн: ${cnt}</span>`;
    }
    const pinWrap = $('#chatPinBannerWrap');
    if (pinWrap) {
      pinWrap.innerHTML = renderChatPinBannerHtml();
      const ub = $('#chatUnpinBannerBtn');
      if (ub) ub.onclick = async () => {
        const pinned = Store.getChatPinned ? Store.getChatPinned() : null;
        if (!pinned) return;
        const res = await Store.adminTogglePinChat(pinned.id, false);
        if (!res.ok) toast(res.error, 4500);
        else { toast('Закреп снят'); updateChatHeaderMetaDom(); updateChatListDom(false); }
      };
    }
  }

  function renderChatMessagesHtml() {
    const msgs = Store.getChatMessages ? Store.getChatMessages() : [];
    const loading = Store.isChatLoading ? Store.isChatLoading() : false;
    const err = Store.getChatError ? Store.getChatError() : '';
    const isAdminFlag = Store.isAdmin();
    const emojis = Store.CHAT_EMOJIS || ['👍', '🔥', '❤️', '😂', '👏'];

    if (!msgs.length) {
      if (loading) return '<div class="empty-state">Загрузка сообщений…</div>';
      if (err) return `<div class="result-box bad">${esc(err)}</div>`;
      return '<div class="empty-state">В чате пока тихо — напишите первое сообщение!</div>';
    }
    return msgs.map(m => {
      const name = safeDisplayName(m.authorName);
      const canDel = m.isMine || isAdminFlag;
      const reacts = Array.isArray(m.reactions) ? m.reactions : [];
      return `
        <div class="chat-msg ${m.isMine ? 'mine' : ''} ${m.isPinned ? 'pinned' : ''}">
          ${renderAvatarHtml(name, m.authorAvatar, m.authorIsAdmin ? 'admin' : '')}
          <div class="chat-bubble">
            <div class="chat-bubble-meta">
              <button type="button" class="user-link-btn" ${userLinkAttr(m.authorId)} title="Открыть профиль"><strong>${esc(name)}</strong></button>
              ${m.authorIsAdmin ? '<span class="chip amber" style="padding:1px 6px;font-size:10px">Админ</span>' : ''}
              ${m.isPinned ? '<span title="Закреплено">📌</span>' : ''}
              <span>${esc(fmtDate(m.createdAt))}</span>
              ${isAdminFlag ? `<button type="button" class="chat-pin-btn" data-chat-pin="${esc(m.id)}" data-chat-pin-val="${m.isPinned ? '0' : '1'}" title="${m.isPinned ? 'Открепить' : 'Закрепить сообщение'}" aria-label="Закрепить">📌</button>` : ''}
              ${canDel ? `<button type="button" class="chat-del-btn" data-chat-del="${esc(m.id)}" title="Удалить сообщение" aria-label="Удалить">✕</button>` : ''}
            </div>
            <div class="chat-bubble-text">${esc(m.message)}</div>
            <div class="chat-reactions">
              ${reacts.map(rc => `<button type="button" class="chat-react-btn ${rc.mine ? 'active' : ''}" data-chat-react="${esc(m.id)}" data-chat-emoji="${esc(rc.emoji)}">${rc.emoji} <span>${rc.count}</span></button>`).join('')}
              <span class="chat-react-add" aria-label="Добавить реакцию">
                ${emojis.filter(em => !reacts.some(rc => rc.emoji === em)).map(em => `<button type="button" class="chat-react-quick" data-chat-react="${esc(m.id)}" data-chat-emoji="${em}" title="Поставить ${em}">${em}</button>`).join('')}
              </span>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  function updateChatListDom(forceScrollBottom = false) {
    const box = $('#chatMessagesBox');
    if (!box) return;
    const wasNearBottom = (box.scrollHeight - box.scrollTop - box.clientHeight) < 80;
    box.innerHTML = renderChatMessagesHtml();
    $$('[data-chat-del]', box).forEach(btn => btn.onclick = async () => {
      const id = btn.dataset.chatDel;
      if (!confirm('Удалить это сообщение?')) return;
      const res = await Store.deleteChatMessage(id);
      if (!res.ok) toast(res.error, 4500);
      else { updateChatHeaderMetaDom(); updateChatListDom(false); }
    });
    $$('[data-chat-pin]', box).forEach(btn => btn.onclick = async () => {
      const id = btn.dataset.chatPin;
      const pin = btn.dataset.chatPinVal === '1';
      const res = await Store.adminTogglePinChat(id, pin);
      if (!res.ok) toast(res.error, 4500);
      else {
        toast(pin ? 'Сообщение закреплено' : 'Закреп снят');
        updateChatHeaderMetaDom();
        updateChatListDom(false);
      }
    });
    $$('[data-chat-react]', box).forEach(btn => btn.onclick = async () => {
      const id = btn.dataset.chatReact;
      const em = btn.dataset.chatEmoji;
      btn.disabled = true;
      const res = await Store.toggleChatReaction(id, em);
      if (!res.ok) toast(res.error, 4000);
      updateChatListDom(false);
    });
    const cnt = $('#chatCountLabel');
    if (cnt) cnt.textContent = `Сообщений: ${(Store.getChatMessages ? Store.getChatMessages().length : 0)}`;
    if (forceScrollBottom || wasNearBottom) box.scrollTop = box.scrollHeight;
  }

  function renderChat(root) {
    const msgs = Store.getChatMessages ? Store.getChatMessages() : [];
    const onlineCnt = Store.getChatOnlineCount ? Store.getChatOnlineCount() : 0;
    root.innerHTML = `
      <div class="card chat-shell">
        <div class="chat-head">
          <div>
            <div class="row-wrap" style="gap:8px">
              <strong style="font-size:15px">Общий чат участников</strong>
              <span class="online-pill" id="chatOnlinePill"><span class="online-dot"></span><span>Онлайн: ${onlineCnt}</span></span>
            </div>
            <div class="text-sm text-soft" id="chatCountLabel">Сообщений: ${msgs.length}</div>
          </div>
          <div class="row-wrap" style="gap:6px">
            <span class="text-sm text-soft">Автообновление: 12 сек</span>
            <button type="button" class="btn btn-sm" id="chatRefreshBtn">Обновить</button>
          </div>
        </div>
        <div id="chatPinBannerWrap">${renderChatPinBannerHtml()}</div>
        <div class="chat-messages" id="chatMessagesBox">${renderChatMessagesHtml()}</div>
        <form class="chat-composer" id="chatForm">
          <div class="chat-composer-row">
            <textarea id="chatInput" class="textarea" maxlength="600" placeholder="Напишите сообщение… (Enter — отправить, Shift+Enter — новая строка)">${esc(ui.chatDraft)}</textarea>
            <button type="submit" class="btn btn-primary" id="chatSendBtn">Отправить</button>
          </div>
          <div class="row-wrap" style="justify-content:space-between">
            <span class="text-sm text-soft">Писать и ставить реакции могут все участники${Store.isAdmin() ? ' · вы можете закреплять и удалять сообщения' : ''}</span>
            <span class="text-sm text-soft mono" id="chatCharCount">${ui.chatDraft.length}/600</span>
          </div>
        </form>
      </div>
    `;

    updateChatHeaderMetaDom();
    updateChatListDom(true);
    $('#chatRefreshBtn').onclick = async () => {
      const b = $('#chatRefreshBtn');
      b.disabled = true;
      b.textContent = 'Обновляем…';
      try {
        await Promise.all([Store.refreshChat(false), Store.refreshChatMeta ? Store.refreshChatMeta() : Promise.resolve()]);
        if (Store.markChatSeen) Store.markChatSeen();
      } catch (e) {
        toast(e && e.message ? e.message : 'Ошибка обновления чата', 4500);
      }
      if (currentView === 'chat') {
        updateChatHeaderMetaDom();
        updateChatListDom(true);
        updateChatUnreadBadge();
        const b2 = $('#chatRefreshBtn');
        if (b2) { b2.disabled = false; b2.textContent = 'Обновить'; }
      }
    };

    const inp = $('#chatInput');
    inp.oninput = () => {
      ui.chatDraft = inp.value;
      const cc = $('#chatCharCount');
      if (cc) cc.textContent = `${ui.chatDraft.length}/600`;
    };
    inp.onkeydown = e => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        $('#chatForm').requestSubmit();
      }
    };
    $('#chatForm').onsubmit = async e => {
      e.preventDefault();
      const text = inp.value.trim();
      if (!text) return;
      const btn = $('#chatSendBtn');
      if (btn) { btn.disabled = true; btn.textContent = '…'; }
      const res = await Store.sendChatMessage(text);
      if (btn) { btn.disabled = false; btn.textContent = 'Отправить'; }
      if (!res.ok) { toast(res.error, 4500); return; }
      ui.chatDraft = '';
      inp.value = '';
      const cc = $('#chatCharCount');
      if (cc) cc.textContent = '0/600';
      updateChatListDom(true);
    };
  }

  // =========================================================
  // 9c-2. DIRECT MESSAGES & PUBLIC PROFILE MODAL
  // =========================================================
  function computeProfileBadgesFromPublic(p) {
    return [
      { icon: '🎯', title: 'Первый ответ', unlocked: p.openAttempts >= 1 },
      { icon: '📚', title: 'Знаток теории', unlocked: p.covered >= 22 },
      { icon: '🧮', title: 'Мастер подсетей', unlocked: p.practicalSolved >= 6 },
      { icon: '🧩', title: 'Вне программы', unlocked: p.customSolved >= 8 },
      { icon: '⚡', title: 'Блиц-молния', unlocked: p.blitzCount >= 5 },
      { icon: '💻', title: 'Админ Cisco IOS', unlocked: p.cliSolved >= 7 },
      { icon: '🕵️', title: 'Охотник на баги', unlocked: p.bugsSolved >= 5 },
      { icon: '💯', title: 'Абсолют 100%', unlocked: p.overall >= 100 },
      { icon: '👑', title: 'Корона лидера', unlocked: p.lbRank === 1 && p.overall > 0 }
    ].filter(b => b.unlocked);
  }

  function renderTopicAnswerViewerHtml(cfg) {
    const tObj = THEORY_DATA.find(x => x.id === Number(cfg.topicId));
    if (!tObj) return '';
    const ratingLabels = { weak: 'Слабо', mid: 'Средне', good: 'Уверенно' };
    const statusChip = cfg.status === 'good' ? '<span class="chip green">Уверенно</span>'
      : cfg.status === 'mid' ? '<span class="chip amber">Средне</span>'
      : cfg.status === 'weak' ? '<span class="chip red">Слабо</span>'
      : '<span class="chip">Не начато</span>';
    const rawAns = typeof cfg.answer === 'string' ? cfg.answer : '';
    const hasText = rawAns.trim().length > 0;
    const essenceHtml = (cfg.showEssence && cfg.canViewAnswers && hasText && window.AnswerGrader)
      ? renderEssencePanelHtml(AnswerGrader.gradeOpenAnswer(tObj.id, rawAns), { showNote: false })
      : '';

    return `
      <div class="topic-answer-card">
        <div class="topic-answer-head">
          <div style="min-width:0; flex:1">
            <div class="row-wrap" style="gap:6px">
              <strong style="font-size:14.5px">Q${tObj.id}: ${esc(tObj.title)}</strong>
              ${statusChip}
              ${cfg.pct !== null && cfg.pct !== undefined ? `<span class="chip blue">${cfg.pct}%</span>` : ''}
            </div>
            <div class="row-wrap text-sm text-soft mt-4" style="gap:8px">
              ${cfg.openAttempts > 0 ? `<span>Суть: <b>${cfg.openPct ?? '—'}%</b> (лучш. ${cfg.openBest ?? '—'}%, попыток: ${cfg.openAttempts})</span>` : '<span>Письменных проверок: 0</span>'}
              ${cfg.selfRating ? `<span>· Самооценка: <b>${ratingLabels[cfg.selfRating] || cfg.selfRating}</b></span>` : ''}
              ${cfg.quizTotal > 0 ? `<span>· Разминка: <b>${cfg.quizCorrect}/${cfg.quizTotal}</b></span>` : ''}
            </div>
          </div>
          <div class="row-wrap" style="gap:5px">
            <button type="button" class="btn btn-sm" data-tav-prev="${esc(cfg.scope)}" title="Предыдущий вопрос">←</button>
            <button type="button" class="btn btn-sm" data-tav-next="${esc(cfg.scope)}" title="Следующий вопрос">→</button>
            <button type="button" class="btn btn-sm" data-tav-close="${esc(cfg.scope)}" aria-label="Закрыть">✕</button>
          </div>
        </div>

        ${cfg.canViewAnswers ? (
          hasText ? `
            <div>
              <div class="row-wrap mb-8" style="justify-content:space-between">
                <span class="text-sm text-soft"><b>Данный ответ</b> (слов: ${countWords(rawAns)}):</span>
                <div class="row-wrap" style="gap:6px">
                  <button type="button" class="btn btn-sm" data-tav-essence="${esc(cfg.scope)}">${cfg.showEssence ? 'Скрыть разбор сути' : 'Разобрать суть'}</button>
                  ${cfg.isMe ? `<button type="button" class="btn btn-sm btn-primary" data-tav-open-own="${tObj.id}">Открыть в билетах</button>` : ''}
                </div>
              </div>
              <div class="topic-answer-text">${esc(rawAns)}</div>
              ${essenceHtml}
            </div>
          ` : `
            <div class="empty-state" style="padding:14px">
              ${cfg.openAttempts > 0 ? 'Оценка сохранена, но текстовый ответ пуст (возможно, пользователь очистил поле).' : 'Пользователь ещё не записывал ответ на этот вопрос.'}
              ${cfg.isMe ? `<div class="mt-8"><button type="button" class="btn btn-sm btn-primary" data-tav-open-own="${tObj.id}">Ответить на Q${tObj.id}</button></div>` : ''}
            </div>
          `
        ) : `
          <div class="result-box info text-sm">
            ${cfg.hasAnswer ? '🔒 Пользователь написал ответ на этот вопрос. Текст ответа виден владельцу профиля и администратору.' : 'Пользователь ещё не записывал текстовый ответ на этот вопрос.'}
          </div>
        `}
      </div>
    `;
  }

  function stepTopicId(curId, dir) {
    const idx = THEORY_DATA.findIndex(t => t.id === Number(curId));
    if (idx === -1) return THEORY_DATA[0].id;
    return THEORY_DATA[(idx + dir + THEORY_DATA.length) % THEORY_DATA.length].id;
  }

  async function openPublicProfileModal(userId) {
    if (!userId || !Store.fetchPublicProfile) return;
    const modal = $('#publicProfileModal');
    if (!modal) return;
    ui.pubProfileOpen = true;
    modal.hidden = false;
    modal.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="Профиль участника">
        <div class="modal-head">
          <strong>Профиль участника</strong>
          <button type="button" class="icon-btn" id="pubProfCloseBtn" aria-label="Закрыть">✕</button>
        </div>
        <div class="modal-body" id="pubProfBody">
          <div class="empty-state">Загрузка профиля…</div>
        </div>
      </div>
    `;
    modal.onclick = e => { if (e.target === modal) closePublicProfileModal(); };
    $('#pubProfCloseBtn').onclick = closePublicProfileModal;

    const res = await Store.fetchPublicProfile(userId);
    if (!ui.pubProfileOpen) return;
    const body = $('#pubProfBody');
    if (!body) return;
    if (!res.ok || !res.profile) {
      body.innerHTML = `<div class="result-box bad">${esc(res.error || 'Не удалось загрузить профиль.')}</div>`;
      return;
    }

    const p = res.profile;
    const name = safeDisplayName(p.displayName);
    const tier = Store.getDuelRankTier ? Store.getDuelRankTier(p.duels.rating) : { icon: '🥈', label: 'Серебро', color: '#64748b' };
    const badges = computeProfileBadgesFromPublic(p);
    const dTotal = p.duels.wins + p.duels.losses + p.duels.draws;
    let selectedTopicId = null;
    let showEssence = false;

    const renderModalContent = () => {
      const selTopic = selectedTopicId !== null ? (p.topics || []).find(t => t.id === selectedTopicId) : null;
      body.innerHTML = `
        <div class="stack-16">
          <div class="pub-profile-hero">
            <div class="pub-profile-id">
              <div class="dm-avatar-wrap">
                ${renderAvatarHtml(name, p.avatarUrl, `lg ${p.isAdmin ? 'admin' : ''}`)}
                ${p.isOnline ? '<span class="dm-online-dot" title="Онлайн"></span>' : ''}
              </div>
              <div>
                <div class="row-wrap" style="gap:6px">
                  <h3>${esc(name)}</h3>
                  ${p.isAdmin ? '<span class="chip amber">Админ</span>' : ''}
                  ${p.isMe ? '<span class="chip blue">Вы</span>' : ''}
                  ${p.isOnline ? '<span class="chip green">Онлайн</span>' : ''}
                </div>
                <div class="text-sm text-soft">
                  На сайте с ${esc(fmtDate(p.createdAt))}${p.lbRank ? ` · #${p.lbRank} в общем рейтинге` : ''}
                </div>
              </div>
            </div>
            <div class="row-wrap" style="gap:8px">
              ${p.isMe ? `
                <button type="button" class="btn btn-primary btn-sm" id="pubProfOpenMine">Мой профиль</button>
              ` : `
                <button type="button" class="btn btn-primary btn-sm" id="pubProfSendDm">✉️ Написать в ЛС</button>
                <button type="button" class="btn btn-sm" id="pubProfChallenge">⚔️ Вызов в дуэль</button>
              `}
            </div>
          </div>

          <div class="pub-stat-grid">
            <div class="pub-stat-box"><strong>${p.overall}%</strong><span>Готовность</span></div>
            <div class="pub-stat-box"><strong>${p.covered}/22</strong><span>Билеты</span></div>
            <div class="pub-stat-box"><strong>${p.practicalSolved}/6</strong><span>Задачи PDF</span></div>
            <div class="pub-stat-box"><strong>${p.cliSolved}/7</strong><span>CLI-лабы</span></div>
            <div class="pub-stat-box"><strong>${p.bugsSolved}/10</strong><span>Баги Cisco</span></div>
            <div class="pub-stat-box"><strong>${p.fcKnown}/49</strong><span>Карточки</span></div>
            <div class="pub-stat-box"><strong>${p.examsCount}${p.bestExamPct !== null ? ` (${p.bestExamPct}%)` : ''}</strong><span>Билеты 2+1</span></div>
            <div class="pub-stat-box"><strong>${p.blitzCount}</strong><span>Блиц IP/CIDR</span></div>
          </div>

          <div class="card" style="padding:12px 14px; background:var(--surface-2)">
            <div class="row-wrap" style="justify-content:space-between">
              <div>
                <strong>${tier.icon} Дуэльный рейтинг: <span class="mono" style="color:${tier.color}">${p.duels.rating} Elo</span></strong>
                <div class="text-sm text-soft">${esc(tier.label)} · Побед: ${p.duels.wins} · Пораж.: ${p.duels.losses} · Ничьих: ${p.duels.draws}${dTotal ? ` · Серия: ${p.duels.streak} · Пик: ${p.duels.peakRating}` : ''}</div>
              </div>
              <span class="chip">Отзывов: ${p.reviewsCount}</span>
            </div>
          </div>

          ${badges.length ? `
            <div>
              <div class="text-sm text-soft mb-8"><b>Полученные значки (${badges.length}/9):</b></div>
              <div class="pub-ach-row">
                ${badges.map(b => `<span class="pub-ach-chip">${b.icon} ${esc(b.title)}</span>`).join('')}
              </div>
            </div>
          ` : ''}

          <div>
            <div class="text-sm text-soft mb-8"><b>Карта знаний Q1–Q21, Q23</b> — нажмите на любой вопрос, чтобы посмотреть ${p.canViewAnswers ? 'данный ответ и оценку' : 'статистику'}:</div>
            <div class="heatmap compact">
              ${(p.topics || []).map(t => `
                <button type="button" class="heat-tile clickable state-${esc(t.status || 'none')} ${selectedTopicId === t.id ? 'selected' : ''}" data-pub-topic="${t.id}" title="Q${t.id}: ${t.pct !== null && t.pct !== undefined ? t.pct + '%' : 'не начато'}">
                  ${t.hasAnswer ? '<span class="ht-ans-dot" title="Есть записанный ответ"></span>' : ''}
                  <span class="ht-id">Q${t.id}</span>
                  <span class="ht-val">${t.pct !== null && t.pct !== undefined ? t.pct + '%' : '—'}</span>
                </button>
              `).join('')}
            </div>
            ${selTopic ? renderTopicAnswerViewerHtml({
              scope: 'pub',
              topicId: selTopic.id,
              status: selTopic.status,
              pct: selTopic.pct,
              openPct: selTopic.openPct,
              openBest: selTopic.openBest,
              openAttempts: selTopic.openAttempts,
              quizCorrect: selTopic.quizCorrect,
              quizTotal: selTopic.quizTotal,
              selfRating: selTopic.selfRating,
              hasAnswer: selTopic.hasAnswer,
              answer: selTopic.answer,
              canViewAnswers: p.canViewAnswers,
              isMe: p.isMe,
              showEssence
            }) : ''}
          </div>
        </div>
      `;

      if ($('#pubProfOpenMine')) $('#pubProfOpenMine').onclick = () => { closePublicProfileModal(); navigate('profile'); };
      if ($('#pubProfSendDm')) $('#pubProfSendDm').onclick = () => openDmWithUser(p.userId);
      if ($('#pubProfChallenge')) $('#pubProfChallenge').onclick = async () => {
        const b = $('#pubProfChallenge');
        b.disabled = true; b.textContent = 'Создаём…';
        const dr = await Store.createDuel('mix', true);
        if (!dr.ok) { b.disabled = false; b.textContent = '⚔️ Вызов в дуэль'; toast(dr.error, 4500); return; }
        const code = dr.duel.roomCode;
        await Store.sendDm(p.userId, `⚔️ Вызываю тебя на дуэль! Код приватной комнаты: ${code} (раздел «Дуэли» → «Войти по коду»).`);
        ui.activeDuel = dr.duel;
        resetDuelArenaState();
        closePublicProfileModal();
        toast(`Приглашение отправлено в ЛС! Код: ${code}`);
        navigate('duels');
      };
      $$('[data-pub-topic]', body).forEach(btn => btn.onclick = () => {
        const tid = Number(btn.dataset.pubTopic);
        selectedTopicId = selectedTopicId === tid ? null : tid;
        showEssence = false;
        renderModalContent();
      });
      const prevBtn = $('[data-tav-prev="pub"]', body);
      if (prevBtn) prevBtn.onclick = () => { selectedTopicId = stepTopicId(selectedTopicId, -1); showEssence = false; renderModalContent(); };
      const nextBtn = $('[data-tav-next="pub"]', body);
      if (nextBtn) nextBtn.onclick = () => { selectedTopicId = stepTopicId(selectedTopicId, 1); showEssence = false; renderModalContent(); };
      const clsBtn = $('[data-tav-close="pub"]', body);
      if (clsBtn) clsBtn.onclick = () => { selectedTopicId = null; showEssence = false; renderModalContent(); };
      const essBtn = $('[data-tav-essence="pub"]', body);
      if (essBtn) essBtn.onclick = () => { showEssence = !showEssence; renderModalContent(); };
      const ownBtn = $('[data-tav-open-own]', body);
      if (ownBtn) ownBtn.onclick = () => { closePublicProfileModal(); openTheoryTopic(Number(ownBtn.dataset.tavOpenOwn)); };
    };

    renderModalContent();
  }

  function renderDmMessagesInnerHtml(peerId) {
    const msgs = Store.getDmMessages ? Store.getDmMessages(peerId) : [];
    const loading = Store.isDmLoading ? Store.isDmLoading() : false;
    const isAdminFlag = Store.isAdmin();
    if (!msgs.length) {
      if (loading) return '<div class="dm-empty">Загрузка сообщений…</div>';
      return '<div class="dm-empty">Пока нет сообщений — напишите первым!</div>';
    }
    return msgs.map(m => {
      const canDel = m.isMine || isAdminFlag;
      return `
        <div class="chat-msg ${m.isMine ? 'mine' : ''}">
          <button type="button" class="user-link-btn" ${userLinkAttr(m.senderId)} title="Открыть профиль" style="align-self:flex-start">
            ${renderAvatarHtml(safeDisplayName(m.senderName), m.senderAvatar, m.senderIsAdmin ? 'admin' : '')}
          </button>
          <div class="chat-bubble">
            <div class="chat-bubble-meta">
              <strong>${esc(safeDisplayName(m.senderName))}</strong>
              <span>${esc(fmtDate(m.createdAt))}${m.isMine ? `<span class="dm-read-mark" title="${m.readAt ? 'Прочитано' : 'Отправлено'}">${m.readAt ? '✓✓' : '✓'}</span>` : ''}</span>
              ${canDel ? `<button type="button" class="chat-del-btn" data-dm-del="${esc(m.id)}" title="Удалить сообщение" aria-label="Удалить">✕</button>` : ''}
            </div>
            <div class="chat-bubble-text">${esc(m.message)}</div>
          </div>
        </div>
      `;
    }).join('');
  }

  function updateDmMessagesDom(forceScrollBottom = false) {
    const box = $('#dmMessagesBox');
    if (!box || !ui.dmPeerId) return;
    const wasNearBottom = (box.scrollHeight - box.scrollTop - box.clientHeight) < 80;
    box.innerHTML = renderDmMessagesInnerHtml(ui.dmPeerId);
    $$('[data-dm-del]', box).forEach(btn => btn.onclick = async () => {
      const id = btn.dataset.dmDel;
      if (!confirm('Удалить это сообщение?')) return;
      const res = await Store.deleteDm(id, ui.dmPeerId);
      if (!res.ok) toast(res.error, 4500);
      else updateDmMessagesDom(false);
    });
    if (forceScrollBottom || wasNearBottom) box.scrollTop = box.scrollHeight;
  }

  function renderDm(root) {
    const threads = Store.getDmThreads ? Store.getDmThreads() : [];
    const dirUsers = (Store.getDirectoryUsers ? Store.getDirectoryUsers() : []).filter(u => !u.isMe);
    const q = ui.dmSearch.trim().toLowerCase();
    const err = Store.getDmError ? Store.getDmError() : '';

    const threadPeerIds = new Set(threads.map(t => t.peerId));
    const filteredThreads = threads.filter(t => !q || t.peerName.toLowerCase().includes(q));
    const otherUsers = dirUsers.filter(u => !threadPeerIds.has(u.userId) && (!q || u.displayName.toLowerCase().includes(q)));

    const activeThread = ui.dmPeerId ? threads.find(t => t.peerId === ui.dmPeerId) : null;
    const activeDir = ui.dmPeerId ? dirUsers.find(u => u.userId === ui.dmPeerId) : null;
    const peerName = activeThread ? activeThread.peerName : (activeDir ? activeDir.displayName : 'Участник');
    const peerAvatar = activeThread ? activeThread.peerAvatar : (activeDir ? activeDir.avatarUrl : null);
    const peerOnline = activeThread ? activeThread.peerOnline : (activeDir ? activeDir.isOnline : false);
    const peerIsAdmin = activeThread ? activeThread.peerIsAdmin : (activeDir ? activeDir.isAdmin : false);

    root.innerHTML = `
      <div class="card dm-layout ${ui.dmPeerId ? 'has-active-peer' : ''}">
        <div class="dm-sidebar">
          <div class="dm-sidebar-head">
            <div class="row-wrap" style="justify-content:space-between">
              <strong>Диалоги (${threads.length})</strong>
              <button type="button" class="btn btn-sm" id="dmRefreshAllBtn" style="padding:4px 8px">↻</button>
            </div>
            <input type="search" id="dmSearchInp" class="input" placeholder="Найти участника…" value="${esc(ui.dmSearch)}" style="padding:7px 10px" />
          </div>
          <div class="dm-thread-list">
            ${filteredThreads.map(t => `
              <button type="button" class="dm-thread-item ${ui.dmPeerId === t.peerId ? 'active' : ''}" data-dm-peer="${esc(t.peerId)}">
                <div class="dm-avatar-wrap">
                  ${renderAvatarHtml(safeDisplayName(t.peerName), t.peerAvatar, t.peerIsAdmin ? 'admin' : '')}
                  ${t.peerOnline ? '<span class="dm-online-dot"></span>' : ''}
                </div>
                <div class="dm-thread-body">
                  <div class="dm-thread-top">
                    <strong>${esc(safeDisplayName(t.peerName))}</strong>
                    <span class="text-sm text-soft">${t.lastAt ? new Date(t.lastAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : ''}</span>
                  </div>
                  <div class="dm-thread-preview">${t.lastFromMe ? 'Вы: ' : ''}${esc(t.lastMessage)}</div>
                </div>
                ${t.unreadCount > 0 ? `<span class="dm-thread-unread">${t.unreadCount}</span>` : ''}
              </button>
            `).join('')}
            ${otherUsers.length ? `
              <div class="text-sm text-soft" style="padding:8px 8px 2px; font-weight:700">Все участники (${otherUsers.length})</div>
              ${otherUsers.map(u => `
                <button type="button" class="dm-thread-item ${ui.dmPeerId === u.userId ? 'active' : ''}" data-dm-peer="${esc(u.userId)}">
                  <div class="dm-avatar-wrap">
                    ${renderAvatarHtml(safeDisplayName(u.displayName), u.avatarUrl, u.isAdmin ? 'admin' : '')}
                    ${u.isOnline ? '<span class="dm-online-dot"></span>' : ''}
                  </div>
                  <div class="dm-thread-body">
                    <div class="dm-thread-top"><strong>${esc(safeDisplayName(u.displayName))}</strong>${u.isAdmin ? '<span class="chip amber" style="font-size:10px;padding:1px 5px">Админ</span>' : ''}</div>
                    <div class="dm-thread-preview">${u.isOnline ? 'Онлайн — написать' : 'Начать диалог'}</div>
                  </div>
                </button>
              `).join('')}
            ` : ''}
            ${!filteredThreads.length && !otherUsers.length ? '<div class="empty-state" style="padding:18px">Никого не найдено.</div>' : ''}
          </div>
        </div>

        <div class="dm-main">
          ${ui.dmPeerId ? `
            <div class="dm-head">
              <div class="row-wrap" style="gap:8px; min-width:0">
                <button type="button" class="btn btn-sm dm-back-btn" id="dmBackBtn">←</button>
                <button type="button" class="user-link-btn" ${userLinkAttr(ui.dmPeerId)} title="Открыть профиль">
                  <div class="dm-avatar-wrap">
                    ${renderAvatarHtml(safeDisplayName(peerName), peerAvatar, peerIsAdmin ? 'admin' : '')}
                    ${peerOnline ? '<span class="dm-online-dot"></span>' : ''}
                  </div>
                  <div style="min-width:0">
                    <strong style="display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap">${esc(safeDisplayName(peerName))}</strong>
                    <span class="text-sm text-soft">${peerOnline ? 'Онлайн' : 'Открыть профиль'}</span>
                  </div>
                </button>
              </div>
              <button type="button" class="btn btn-sm" id="dmOpenProfileBtn">Профиль</button>
            </div>
            <div class="dm-policy-note">ℹ️ Личная переписка может просматриваться администратором для модерации.</div>
            ${err ? `<div class="result-box bad" style="margin:8px 12px 0">${esc(err)}</div>` : ''}
            <div class="dm-messages" id="dmMessagesBox">${renderDmMessagesInnerHtml(ui.dmPeerId)}</div>
            <form class="chat-composer" id="dmForm">
              <div class="chat-composer-row">
                <textarea id="dmInput" class="textarea" maxlength="1000" placeholder="Напишите личное сообщение…">${esc(ui.dmDraft)}</textarea>
                <button type="submit" class="btn btn-primary" id="dmSendBtn">Отправить</button>
              </div>
            </form>
          ` : `
            <div class="dm-empty">
              <div style="font-size:34px; margin-bottom:8px">✉️</div>
              <strong>Выберите диалог или участника слева</strong>
              <div class="text-sm mt-8">Можно писать любому ученику, а также просматривать профили и вызывать на дуэль.</div>
            </div>
          `}
        </div>
      </div>
    `;

    $('#dmRefreshAllBtn').onclick = () => {
      Promise.all([
        Store.refreshDmThreads(false).catch(() => {}),
        Store.refreshDirectoryUsers ? Store.refreshDirectoryUsers().catch(() => {}) : Promise.resolve(),
        ui.dmPeerId ? Store.refreshDmMessages(ui.dmPeerId, false).catch(() => {}) : Promise.resolve()
      ]).then(() => { if (currentView === 'dm') render(); });
    };
    $('#dmSearchInp').oninput = e => {
      ui.dmSearch = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const inp = $('#dmSearchInp');
      if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
    };
    $$('[data-dm-peer]', root).forEach(btn => btn.onclick = async () => {
      ui.dmPeerId = btn.dataset.dmPeer;
      ui.dmDraft = '';
      render();
      try {
        await Store.refreshDmMessages(ui.dmPeerId, false);
        updateDmBadge();
      } catch (e) {
        toast(e && e.message ? e.message : 'Ошибка загрузки переписки', 4000);
      }
      if (currentView === 'dm') updateDmMessagesDom(true);
    });

    if (ui.dmPeerId) {
      updateDmMessagesDom(true);
      if ($('#dmBackBtn')) $('#dmBackBtn').onclick = () => { ui.dmPeerId = null; render(); };
      if ($('#dmOpenProfileBtn')) $('#dmOpenProfileBtn').onclick = () => openPublicProfileModal(ui.dmPeerId);
      const inp = $('#dmInput');
      if (inp) {
        inp.oninput = () => { ui.dmDraft = inp.value; };
        inp.onkeydown = e => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            $('#dmForm').requestSubmit();
          }
        };
      }
      $('#dmForm').onsubmit = async e => {
        e.preventDefault();
        const text = inp.value.trim();
        if (!text) return;
        const b = $('#dmSendBtn');
        if (b) { b.disabled = true; b.textContent = '…'; }
        const res = await Store.sendDm(ui.dmPeerId, text);
        if (b) { b.disabled = false; b.textContent = 'Отправить'; }
        if (!res.ok) { toast(res.error, 4500); return; }
        ui.dmDraft = '';
        inp.value = '';
        updateDmMessagesDom(true);
      };
    }
  }

  // =========================================================
  // 9d. PUBLIC REVIEWS
  // =========================================================
  function starsText(n) {
    const v = Math.max(0, Math.min(5, Math.round(n || 0)));
    return '★'.repeat(v) + '☆'.repeat(5 - v);
  }

  function renderReviewsListHtml() {
    const items = Store.getReviews ? Store.getReviews() : [];
    const loading = Store.isReviewsLoading ? Store.isReviewsLoading() : false;
    const err = Store.getReviewsError ? Store.getReviewsError() : '';
    const isAdminFlag = Store.isAdmin();

    if (!items.length) {
      if (loading) return '<div class="empty-state">Загрузка отзывов…</div>';
      if (err) return `<div class="result-box bad">${esc(err)}</div>`;
      return '<div class="empty-state">Отзывов пока нет — станьте первым!</div>';
    }
    return `
      <div class="stack-12">
        ${items.map(r => {
          const name = safeDisplayName(r.authorName);
          const canDel = r.isMine || isAdminFlag;
          const isEditing = ui.revEditingId === r.id;
          const isEdited = r.updatedAt && r.createdAt && ((Date.parse(r.updatedAt) - Date.parse(r.createdAt)) > 5000);
          return `
            <div class="review-card">
              <div class="review-head">
                <div class="review-author">
                  <button type="button" class="user-link-btn" ${userLinkAttr(r.authorId)} title="Открыть профиль">
                    ${renderAvatarHtml(name, r.authorAvatar, r.authorIsAdmin ? 'admin' : '')}
                  </button>
                  <div>
                    <div class="row-wrap" style="gap:6px">
                      <button type="button" class="user-link-btn" ${userLinkAttr(r.authorId)}><b>${esc(name)}</b></button>
                      ${r.isMine ? '<span class="chip blue">Вы</span>' : ''}
                      ${r.authorIsAdmin ? '<span class="chip amber">Админ</span>' : ''}
                    </div>
                    <div class="text-sm text-soft">${esc(fmtDate(r.createdAt))}${isEdited ? ' · (изм.)' : ''}</div>
                  </div>
                </div>
                <div class="row-wrap" style="gap:8px">
                  <span class="reviews-stars" title="${r.rating} из 5">${starsText(r.rating)}</span>
                  ${r.isMine && !isEditing ? `<button type="button" class="btn btn-sm" data-rev-edit="${esc(r.id)}">Изменить</button>` : ''}
                  ${canDel ? `<button type="button" class="btn btn-sm btn-danger" data-rev-del="${esc(r.id)}">Удалить</button>` : ''}
                </div>
              </div>
              ${isEditing ? `
                <form class="review-edit-form" data-rev-edit-form="${esc(r.id)}">
                  <div class="star-picker">
                    ${[1, 2, 3, 4, 5].map(n => `
                      <button type="button" class="star-pick-btn ${n <= ui.revEditRating ? 'active' : ''}" data-rev-edit-star="${n}" aria-label="${n} из 5">★</button>
                    `).join('')}
                  </div>
                  <textarea class="textarea" data-rev-edit-ta maxlength="1000" required>${esc(ui.revEditText)}</textarea>
                  <div class="row-wrap" style="gap:6px">
                    <button type="submit" class="btn btn-primary btn-sm">Сохранить</button>
                    <button type="button" class="btn btn-sm" data-rev-edit-cancel>Отмена</button>
                  </div>
                </form>
              ` : `<div class="review-text">${esc(r.text)}</div>`}
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderReviewsSummaryHtml() {
    const items = Store.getReviews ? Store.getReviews() : [];
    const total = items.length;
    const avg = total ? (items.reduce((s, r) => s + r.rating, 0) / total) : 0;
    const ratingLabels = { 5: '5', 4: '4', 3: '3', 2: '2', 1: '1' };
    return `
      <div class="reviews-summary">
        <div class="reviews-avg-box">
          <div class="reviews-avg-num">${total ? avg.toFixed(1) : '—'}</div>
          <div class="reviews-stars lg">${starsText(Math.round(avg))}</div>
          <div class="text-sm text-soft mt-4">${total ? `Всего отзывов: ${total}` : 'Пока без оценок'}</div>
        </div>
        <div class="reviews-bars">
          ${[5, 4, 3, 2, 1].map(star => {
            const cnt = items.filter(r => r.rating === star).length;
            const pct = total ? Math.round((cnt / total) * 100) : 0;
            return `
              <div class="reviews-bar-row">
                <span class="mono" style="width:26px">${ratingLabels[star]}★</span>
                <div class="progress-track"><div class="progress-fill good" style="width:${pct}%"></div></div>
                <span class="mono text-soft" style="width:26px; text-align:right">${cnt}</span>
              </div>
            `;
          }).join('')}
        </div>
        <button type="button" class="btn btn-sm" id="revRefreshBtn">Обновить</button>
      </div>
    `;
  }

  function bindReviewDeletes(container) {
    const items = Store.getReviews ? Store.getReviews() : [];
    $$('[data-rev-del]', container).forEach(btn => btn.onclick = async () => {
      const id = btn.dataset.revDel;
      if (!confirm('Удалить этот отзыв?')) return;
      const res = await Store.deleteReview(id);
      if (!res.ok) toast(res.error, 4500);
      else {
        if (ui.revEditingId === id) ui.revEditingId = null;
        toast('Отзыв удалён');
        updateReviewsDom();
      }
    });
    $$('[data-rev-edit]', container).forEach(btn => btn.onclick = () => {
      const target = items.find(r => r.id === btn.dataset.revEdit);
      if (!target) return;
      ui.revEditingId = target.id;
      ui.revEditRating = target.rating;
      ui.revEditText = target.text;
      updateReviewsDom();
    });
    $$('[data-rev-edit-cancel]', container).forEach(btn => btn.onclick = () => {
      ui.revEditingId = null;
      updateReviewsDom();
    });
    $$('[data-rev-edit-star]', container).forEach(btn => btn.onclick = () => {
      ui.revEditRating = Number(btn.dataset.revEditStar);
      $$('[data-rev-edit-star]', container).forEach(b => b.classList.toggle('active', Number(b.dataset.revEditStar) <= ui.revEditRating));
    });
    $$('[data-rev-edit-ta]', container).forEach(ta => ta.oninput = () => { ui.revEditText = ta.value; });
    $$('[data-rev-edit-form]', container).forEach(form => form.onsubmit = async e => {
      e.preventDefault();
      const id = form.dataset.revEditForm;
      const subBtn = form.querySelector('button[type="submit"]');
      if (subBtn) { subBtn.disabled = true; subBtn.textContent = 'Сохраняем…'; }
      const res = await Store.updateReview(id, ui.revEditRating, ui.revEditText);
      if (subBtn) { subBtn.disabled = false; subBtn.textContent = 'Сохранить'; }
      if (!res.ok) { toast(res.error, 4500); return; }
      ui.revEditingId = null;
      toast('Отзыв обновлён');
      updateReviewsDom();
    });
  }

  function updateReviewsDom() {
    const sum = $('#revSummaryWrap');
    if (sum) {
      sum.innerHTML = renderReviewsSummaryHtml();
      const rb = $('#revRefreshBtn');
      if (rb) rb.onclick = handleRefreshReviews;
    }
    const list = $('#revListWrap');
    if (list) {
      list.innerHTML = renderReviewsListHtml();
      bindReviewDeletes(list);
    }
  }

  async function handleRefreshReviews() {
    const b = $('#revRefreshBtn');
    if (b) { b.disabled = true; b.textContent = 'Обновляем…'; }
    try {
      await Store.refreshReviews();
      toast('Отзывы обновлены');
    } catch (e) {
      toast(e && e.message ? e.message : 'Ошибка загрузки отзывов', 4500);
    }
    if (currentView === 'reviews') updateReviewsDom();
  }

  function renderReviews(root) {
    const starNames = { 1: 'Плохо', 2: 'Так себе', 3: 'Нормально', 4: 'Хорошо', 5: 'Отлично' };
    root.innerHTML = `
      <div class="stack-16">
        <div class="card" id="revSummaryWrap">${renderReviewsSummaryHtml()}</div>

        <div class="card">
          <h3 class="card-title mb-12">Оставить отзыв</h3>
          <form id="revForm" class="stack-12">
            <div class="row-wrap" style="justify-content:space-between">
              <div class="star-picker" id="revStars">
                ${[1, 2, 3, 4, 5].map(n => `
                  <button type="button" class="star-pick-btn ${n <= ui.revDraftRating ? 'active' : ''}" data-rev-star="${n}" aria-label="${n} из 5">★</button>
                `).join('')}
              </div>
              <span class="chip amber" id="revStarLabel">${ui.revDraftRating}/5 — ${starNames[ui.revDraftRating]}</span>
            </div>
            <div class="field">
              <div class="row-wrap" style="justify-content:space-between">
                <label for="revText">Ваш отзыв</label>
                <span class="text-sm text-soft mono" id="revCharCount">${ui.revDraftText.length}/1000</span>
              </div>
              <textarea id="revText" class="textarea" maxlength="1000" placeholder="Поделитесь впечатлениями: что помогло подготовиться, что стоит улучшить?" required>${esc(ui.revDraftText)}</textarea>
            </div>
            <div class="row-wrap" style="justify-content:space-between">
              <span class="text-sm text-soft">Отзывы видны всем участникам${Store.isAdmin() ? ' · вы можете удалять любые отзывы' : ''}</span>
              <button type="submit" class="btn btn-primary btn-sm" id="revSubmitBtn">Опубликовать отзыв</button>
            </div>
          </form>
        </div>

        <div id="revListWrap">${renderReviewsListHtml()}</div>
      </div>
    `;

    if ($('#revRefreshBtn')) $('#revRefreshBtn').onclick = handleRefreshReviews;
    bindReviewDeletes($('#revListWrap'));

    $$('[data-rev-star]', root).forEach(btn => btn.onclick = () => {
      ui.revDraftRating = Number(btn.dataset.revStar);
      $$('[data-rev-star]', root).forEach(b => b.classList.toggle('active', Number(b.dataset.revStar) <= ui.revDraftRating));
      const lbl = $('#revStarLabel');
      if (lbl) lbl.textContent = `${ui.revDraftRating}/5 — ${starNames[ui.revDraftRating]}`;
    });

    const ta = $('#revText');
    ta.oninput = () => {
      ui.revDraftText = ta.value;
      const cc = $('#revCharCount');
      if (cc) cc.textContent = `${ui.revDraftText.length}/1000`;
    };

    $('#revForm').onsubmit = async e => {
      e.preventDefault();
      const btn = $('#revSubmitBtn');
      if (btn) { btn.disabled = true; btn.textContent = 'Публикуем…'; }
      const res = await Store.addReview(ui.revDraftRating, ta.value);
      if (btn) { btn.disabled = false; btn.textContent = 'Опубликовать отзыв'; }
      if (!res.ok) { toast(res.error, 4500); return; }
      ui.revDraftText = '';
      ta.value = '';
      $('#revCharCount').textContent = '0/1000';
      toast('Спасибо за отзыв!');
      updateReviewsDom();
    };
  }

  // =========================================================
  // 10. ADMIN PANEL
  // =========================================================
  function renderAdmin(root) {
    const allUsers = Store.adminListUsers();
    const q = ui.adminSearch.trim().toLowerCase();
    const filtered = allUsers
      .filter(u => !q || u.displayName.toLowerCase().includes(q) || u.key.includes(q))
      .sort((a, b) => (a.role === 'admin' ? -1 : b.role === 'admin' ? 1 : b.readiness.overall - a.readiness.overall));

    const avgReady = allUsers.length
      ? Math.round(allUsers.reduce((s, u) => s + u.readiness.overall, 0) / allUsers.length)
      : 0;
    const totalExams = allUsers.reduce((s, u) => s + u.readiness.examsCount, 0);
    const bestReady = allUsers.length ? Math.max(...allUsers.map(u => u.readiness.overall)) : 0;

    const expanded = ui.adminExpandedKey ? allUsers.find(u => u.key === ui.adminExpandedKey) : null;
    const fbAll = Store.adminGetFeedback ? Store.adminGetFeedback() : [];
    const fbOpenCount = fbAll.filter(m => m.status === 'open').length;
    const fbLoading = Store.isAdminFeedbackLoading ? Store.isAdminFeedbackLoading() : false;
    const fbErr = Store.getAdminFeedbackError ? Store.getAdminFeedbackError() : '';
    const fbFiltered = ui.fbFilter === 'all' ? fbAll : fbAll.filter(m => m.status === ui.fbFilter);

    root.innerHTML = `
      <div class="stack-16">
        <div class="result-box ok">
          <strong>Облачная синхронизация активна (Supabase)</strong>
          Здесь в реальном времени отображаются все пользователи с любых компьютеров и телефонов. Доступ защищён серверным Supabase Auth и правилами RLS.
        </div>

        <div class="grid-4">
          <div class="card stat-card"><span class="stat-label">Всего пользователей</span><span class="stat-value">${allUsers.length}</span></div>
          <div class="card stat-card"><span class="stat-label">Средняя готовность</span><span class="stat-value">${avgReady}%</span></div>
          <div class="card stat-card"><span class="stat-label">Всего сдано билетов</span><span class="stat-value">${totalExams}</span></div>
          <div class="card stat-card"><span class="stat-label">Лучшая готовность</span><span class="stat-value">${bestReady}%</span></div>
        </div>

        ${allUsers.length ? (() => {
          const students = allUsers.filter(u => u.role !== 'admin');
          const pool = students.length ? students : allUsers;
          const stats = THEORY_DATA.map(t => {
            let sum = 0, cov = 0;
            pool.forEach(u => {
              const s = Store.computeTopicScoreFor(u.data, t.id);
              if (s.pct !== null) { sum += s.pct; cov++; }
            });
            const avg = cov > 0 ? Math.round(sum / cov) : null;
            const st = avg === null ? 'none' : (avg >= 75 ? 'good' : avg >= 45 ? 'mid' : 'weak');
            return { t, avg, cov, total: pool.length, st };
          });
          const withData = stats.filter(x => x.cov > 0).sort((a, b) => a.avg - b.avg || a.cov - b.cov);
          const top3 = (withData.length ? withData : stats.slice()).slice(0, 3);
          return `
            <div class="card">
              <div class="card-header">
                <div>
                  <h3 class="card-title">Слабые места группы (средний % по Q1–Q21, Q23)</h3>
                  <p class="card-subtitle">Аналитика по ${pool.length} ${students.length ? 'ученикам' : 'аккаунтам'} — сразу видно, какие билеты даются группе тяжелее всего</p>
                </div>
              </div>
              <div class="group-top3 mb-12">
                ${top3.map((x, idx) => `
                  <div class="group-top3-item">
                    <strong>#${idx + 1} · Q${x.t.id}: ${esc(x.t.title)}</strong>
                    <span>${x.avg !== null ? `Средний балл: ${x.avg}% (прошли ${x.cov}/${x.total})` : `Ещё никто не проверил (0/${x.total})`}</span>
                  </div>
                `).join('')}
              </div>
              <div class="heatmap compact">
                ${stats.map(x => `
                  <div class="heat-tile state-${x.st}" title="Q${x.t.id}: ${esc(x.t.title)} — ${x.avg !== null ? `средний ${x.avg}%, прошли ${x.cov}/${x.total}` : 'нет ответов'}">
                    <span class="ht-id">Q${x.t.id}</span>
                    <span class="ht-val">${x.avg !== null ? x.avg + '%' : '—'}</span>
                    <span class="text-sm" style="font-size:10px; opacity:.75">${x.cov}/${x.total}</span>
                  </div>
                `).join('')}
              </div>
            </div>
          `;
        })() : ''}

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Пользователи и успеваемость</h3>
              <p class="card-subtitle">Нажмите «Подробнее», чтобы посмотреть карту знаний Q1–Q23 и историю конкретного пользователя</p>
            </div>
            <div class="row-wrap">
              <button class="btn btn-sm" id="admRefreshBtn">Обновить список</button>
              <button class="btn btn-sm" id="admExportAll">Экспорт всех (JSON)</button>
            </div>
          </div>

          <div class="row-wrap mb-12">
            <input id="admSearch" class="input" type="search" placeholder="Поиск по имени..." value="${esc(ui.adminSearch)}" style="max-width:300px" />
          </div>

          ${allUsers.length && Store.getAdminError && Store.getAdminError() ? `<div class="result-box bad mb-12">${esc(Store.getAdminError())}</div>` : ''}

          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Пользователь</th>
                  <th>Роль</th>
                  <th>Готовность</th>
                  <th>Темы</th>
                  <th>Подсети</th>
                  <th>CLI</th>
                  <th>Билеты</th>
                  <th>Последний вход</th>
                  <th>Действия</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.length ? filtered.map(u => `
                  <tr>
                    <td>
                      <div class="lb-user-cell">
                        ${renderAvatarHtml(safeDisplayName(u.displayName), u.avatarUrl, u.role === 'admin' ? 'admin' : '')}
                        <b>${esc(safeDisplayName(u.displayName))}</b>
                      </div>
                    </td>
                    <td><span class="chip ${u.role === 'admin' ? 'amber' : ''}">${u.role === 'admin' ? 'Админ' : 'Ученик'}</span></td>
                    <td><span class="chip ${u.readiness.overall >= 75 ? 'green' : u.readiness.overall >= 45 ? 'amber' : 'red'}">${u.readiness.overall}%</span></td>
                    <td class="mono">${u.readiness.covered}/${u.readiness.totalTheory}</td>
                    <td class="mono">${u.readiness.practicalSolved}/${u.readiness.totalPractical}</td>
                    <td class="mono">${u.readiness.cliSolved}/${u.readiness.totalCli}</td>
                    <td class="mono">${u.readiness.examsCount}${u.readiness.bestExamPct !== null ? ` (${u.readiness.bestExamPct}%)` : ''}</td>
                    <td class="text-sm text-soft">${esc(fmtDate(u.lastLoginAt))}</td>
                    <td>
                      <div class="row-wrap" style="gap:5px">
                        <button class="btn btn-sm" data-adm-view="${esc(u.key)}">${ui.adminExpandedKey === u.key ? 'Скрыть' : 'Подробнее'}</button>
                        <button class="btn btn-sm" data-adm-pass="${esc(u.key)}">Пароль</button>
                        ${u.avatarUrl ? `<button class="btn btn-sm" data-adm-clr-av="${esc(u.key)}" title="Удалить аватарку">Сброс фото</button>` : ''}
                        ${u.role !== 'admin' ? `<button class="btn btn-sm btn-danger" data-adm-del="${esc(u.key)}">Удалить</button>` : ''}
                      </div>
                    </td>
                  </tr>
                `).join('') : `<tr><td colspan="9" class="text-soft" style="text-align:center; padding:18px">${
                  allUsers.length
                    ? 'Никого не найдено по запросу.'
                    : (Store.isAdminLoading && Store.isAdminLoading())
                      ? 'Загрузка списка пользователей…'
                      : (Store.getAdminError && Store.getAdminError())
                        ? `Не удалось загрузить: ${esc(Store.getAdminError())}. Нажмите «Обновить список» или включите VPN (провайдеры в РФ замедляют HTTP/2 к Supabase).`
                        : 'Загрузка списка пользователей…'
                }</td></tr>`}
              </tbody>
            </table>
          </div>

          ${expanded ? `
            <div class="admin-user-detail">
              <div class="row-wrap mb-12" style="justify-content:space-between">
                <strong>Профиль: ${esc(expanded.displayName)} (${expanded.readiness.overall}%)</strong>
                <span class="text-sm text-soft">Создан: ${esc(fmtDate(expanded.createdAt))} · Карточки: ${expanded.readiness.fcKnown}/${expanded.readiness.totalFc} · Случайных задач: ${expanded.data.randomPracticalCount || 0}</span>
              </div>
              <div class="text-sm text-soft mb-8">Карта знаний Q1–Q21, Q23 — нажмите на любой вопрос, чтобы посмотреть ответ пользователя:</div>
              <div class="heatmap compact mb-12">
                ${THEORY_DATA.map(t => {
                  const s = Store.computeTopicScoreFor(expanded.data, t.id);
                  const hasNote = !!(expanded.data.notes && typeof expanded.data.notes[t.id] === 'string' && expanded.data.notes[t.id].trim().length > 0);
                  return `<button type="button" class="heat-tile clickable state-${s.status} ${ui.adminSelectedTopicId === t.id ? 'selected' : ''}" data-adm-topic="${t.id}" title="Q${t.id}: ${esc(t.title)}">${hasNote ? '<span class="ht-ans-dot" title="Есть записанный ответ"></span>' : ''}<span class="ht-id">Q${t.id}</span><span class="ht-val">${s.pct !== null ? s.pct + '%' : '—'}</span></button>`;
                }).join('')}
              </div>
              ${ui.adminSelectedTopicId !== null ? (() => {
                const tid = Number(ui.adminSelectedTopicId);
                const s = Store.computeTopicScoreFor(expanded.data, tid);
                const os = (expanded.data.openStats && expanded.data.openStats[tid]) || {};
                const qs = (expanded.data.quizStats && expanded.data.quizStats[tid]) || {};
                const noteText = (expanded.data.notes && typeof expanded.data.notes[tid] === 'string') ? expanded.data.notes[tid] : '';
                return renderTopicAnswerViewerHtml({
                  scope: 'adm',
                  topicId: tid,
                  status: s.status,
                  pct: s.pct,
                  openPct: os.attempts > 0 ? os.lastPct : null,
                  openBest: os.attempts > 0 ? os.bestPct : null,
                  openAttempts: os.attempts || 0,
                  quizCorrect: qs.correct || 0,
                  quizTotal: qs.total || 0,
                  selfRating: (expanded.data.selfRatings && expanded.data.selfRatings[tid]) || null,
                  hasAnswer: noteText.trim().length > 0,
                  answer: noteText,
                  canViewAnswers: true,
                  isMe: false,
                  showEssence: ui.adminTopicShowEssence
                });
              })() : ''}
              <div class="text-sm text-soft mb-8">Практические задачи:</div>
              <div class="heatmap compact mb-12">
                ${PRACTICAL_DATA.problems.map(p => {
                  const done = expanded.data.practicalSolved && expanded.data.practicalSolved[p.id] && expanded.data.practicalSolved[p.id].solved;
                  const att = expanded.data.practicalSolved && expanded.data.practicalSolved[p.id] ? expanded.data.practicalSolved[p.id].attempts : 0;
                  return `<div class="heat-tile state-${done ? 'good' : att > 0 ? 'weak' : 'none'}"><span class="ht-id">П${p.num}</span><span class="ht-val">${done ? '✓' : att > 0 ? '!' : '—'}</span></div>`;
                }).join('')}
              </div>
              ${expanded.data.examHistory && expanded.data.examHistory.length ? `
                <div class="text-sm text-soft mb-8">Последние билеты:</div>
                <div class="table-wrap"><table class="data-table"><thead><tr><th>Дата</th><th>Балл</th><th>%</th><th>Оценка / вопросы</th></tr></thead><tbody>
                  ${expanded.data.examHistory.slice(0, 6).map(h => `<tr><td class="mono text-sm">${esc(h.date)}</td><td class="mono">${h.score}/${h.max}</td><td class="mono">${h.pct}%</td><td>${esc(h.label)}</td></tr>`).join('')}
                </tbody></table></div>
              ` : '<div class="text-sm text-soft">Пользователь ещё не сохранял экзаменационные билеты.</div>'}
            </div>
          ` : ''}
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Обратная связь от пользователей (${fbAll.length}${fbOpenCount ? ` · новых: ${fbOpenCount}` : ''})</h3>
              <p class="card-subtitle">Вопросы, баги и предложения, отправленные через кнопку «Обратная связь»</p>
            </div>
            <div class="row-wrap">
              <button class="btn btn-sm" id="admFbRefreshBtn" ${fbLoading ? 'disabled' : ''}>${fbLoading ? 'Обновляем…' : 'Обновить обращения'}</button>
            </div>
          </div>

          <div class="chip-row mb-12" style="display:flex; flex-wrap:wrap; gap:6px">
            <button type="button" class="btn btn-sm ${ui.fbFilter === 'all' ? 'btn-primary' : ''}" data-fb-filter="all">Все (${fbAll.length})</button>
            <button type="button" class="btn btn-sm ${ui.fbFilter === 'open' ? 'btn-primary' : ''}" data-fb-filter="open">Новые (${fbOpenCount})</button>
            <button type="button" class="btn btn-sm ${ui.fbFilter === 'answered' ? 'btn-primary' : ''}" data-fb-filter="answered">Отвечено (${fbAll.filter(m => m.status === 'answered').length})</button>
            <button type="button" class="btn btn-sm ${ui.fbFilter === 'closed' ? 'btn-primary' : ''}" data-fb-filter="closed">Закрыто (${fbAll.filter(m => m.status === 'closed').length})</button>
          </div>

          ${fbErr ? `<div class="result-box bad mb-12">${esc(fbErr)}</div>` : ''}

          ${fbFiltered.length ? `
            <div class="fb-list">
              ${fbFiltered.map(m => {
                const st = FB_STATUS_LABELS[m.status] || FB_STATUS_LABELS.open;
                return `
                  <div class="fb-item status-${esc(m.status)}">
                    <div class="fb-item-head">
                      <div class="row-wrap" style="gap:6px">
                        <b>${esc(m.senderName)}</b>
                        <span class="chip blue">${esc(FB_CAT_LABELS[m.category] || 'Другое')}</span>
                        <span class="chip ${st.cls}">${esc(st.label)}</span>
                      </div>
                      <span class="text-sm text-soft">${esc(fmtDate(m.createdAt))}</span>
                    </div>
                    <div class="fb-msg-text">${esc(m.message)}</div>
                    ${m.adminReply ? `
                      <div class="fb-reply-box">
                        <strong>Ваш ответ · ${esc(fmtDate(m.repliedAt))}</strong>
                        <div>${esc(m.adminReply)}</div>
                      </div>
                    ` : ''}
                    <form class="fb-admin-reply-form" data-fb-reply-form="${esc(m.id)}">
                      <textarea class="textarea" style="min-height:60px" maxlength="2000" placeholder="${m.adminReply ? 'Изменить ответ…' : 'Написать ответ пользователю…'}" data-fb-reply-input="${esc(m.id)}">${esc(m.adminReply)}</textarea>
                      <div class="row-wrap" style="justify-content:space-between">
                        <div class="row-wrap" style="gap:6px">
                          <button type="submit" class="btn btn-primary btn-sm">Ответить</button>
                          <button type="button" class="btn btn-sm" data-fb-toggle="${esc(m.id)}" data-fb-next="${m.status === 'closed' ? 'open' : 'closed'}">${m.status === 'closed' ? 'Открыть снова' : 'Закрыть'}</button>
                        </div>
                        <button type="button" class="btn btn-sm btn-danger" data-fb-del="${esc(m.id)}">Удалить</button>
                      </div>
                    </form>
                  </div>
                `;
              }).join('')}
            </div>
          ` : `<div class="empty-state">${fbLoading ? 'Загрузка обращений…' : (fbAll.length ? 'В этой вкладке пока нет обращений.' : 'Обращений пока нет.')}</div>`}
        </div>

        ${(() => {
          const admDmThreads = Store.adminGetDmThreads ? Store.adminGetDmThreads() : [];
          const admDmErr = Store.getAdminDmError ? Store.getAdminDmError() : '';
          const admDmLoading = Store.isAdminDmLoading ? Store.isAdminDmLoading() : false;
          const dq = (ui.adminDmSearch || '').trim().toLowerCase();
          const filteredDm = admDmThreads.filter(t => !dq || t.userAName.toLowerCase().includes(dq) || t.userBName.toLowerCase().includes(dq) || t.lastMessage.toLowerCase().includes(dq));
          const sel = ui.adminDmPair;
          const selMsgs = sel && Store.adminGetDmMessages ? Store.adminGetDmMessages(sel.userAId, sel.userBId) : [];
          return `
            <div class="card">
              <div class="card-header">
                <div>
                  <h3 class="card-title">Личные переписки пользователей (${admDmThreads.length})</h3>
                  <p class="card-subtitle">Режим модерации только для чтения — чужой статус «прочитано» не сбрасывается</p>
                </div>
                <button type="button" class="btn btn-sm" id="admDmRefreshBtn" ${admDmLoading ? 'disabled' : ''}>${admDmLoading ? 'Обновляем…' : 'Обновить переписки'}</button>
              </div>
              <div class="row-wrap mb-12">
                <input id="admDmSearchInp" class="input" type="search" placeholder="Поиск по участнику или тексту…" value="${esc(ui.adminDmSearch || '')}" style="max-width:320px" />
              </div>
              ${admDmErr ? `<div class="result-box bad mb-12">${esc(admDmErr)}</div>` : ''}
              <div class="admin-dm-grid">
                <div class="admin-dm-threads">
                  ${filteredDm.length ? filteredDm.map(t => {
                    const isAct = sel && Store.dmPairKey(sel.userAId, sel.userBId) === Store.dmPairKey(t.userAId, t.userBId);
                    return `
                      <button type="button" class="admin-dm-pair ${isAct ? 'active' : ''}" data-adm-dm-pair="${esc(t.userAId)}|${esc(t.userBId)}" data-adm-dm-names="${esc(t.userAName)}|${esc(t.userBName)}">
                        <div class="row-wrap" style="justify-content:space-between; gap:6px">
                          <strong style="font-size:13px">${esc(t.userAName)} ↔ ${esc(t.userBName)}</strong>
                          <span class="chip blue" style="font-size:10.5px; padding:1px 6px">${t.msgCount}</span>
                        </div>
                        <div class="text-sm text-soft" style="margin-top:3px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap">${esc(t.lastMessage)}</div>
                      </button>
                    `;
                  }).join('') : `<div class="empty-state" style="padding:18px">${admDmLoading ? 'Загрузка…' : 'Личных переписок пока нет.'}</div>`}
                </div>
                <div class="admin-dm-viewer">
                  ${sel ? `
                    <div class="admin-dm-viewer-head">
                      <strong>${esc(sel.userAName)} ↔ ${esc(sel.userBName)} (${selMsgs.length})</strong>
                      <button type="button" class="btn btn-sm" id="admDmReloadPairBtn" style="padding:3px 8px">↻</button>
                    </div>
                    <div class="admin-dm-viewer-msgs">
                      ${selMsgs.length ? selMsgs.map(m => `
                        <div class="admin-dm-msg">
                          <div class="admin-dm-msg-meta">
                            <span><b>${esc(m.senderName)}</b> → ${esc(m.recipientName)}</span>
                            <span>${esc(fmtDate(m.createdAt))}</span>
                          </div>
                          <div>${esc(m.message)}</div>
                        </div>
                      `).join('') : '<div class="empty-state" style="padding:16px">Загрузка сообщений…</div>'}
                    </div>
                  ` : '<div class="empty-state" style="margin:auto; padding:24px">Выберите диалог слева, чтобы прочитать переписку.</div>'}
                </div>
              </div>
            </div>
          `;
        })()}

        <div class="card">
          <h3 class="card-title mb-12">Создать нового пользователя</h3>
          <form id="admCreateForm" class="row-wrap" style="align-items:flex-end">
            <div class="field" style="flex:1; min-width:180px">
              <label for="admNewName">Имя</label>
              <input id="admNewName" class="input" placeholder="Например: Мария" required />
            </div>
            <div class="field" style="flex:1; min-width:180px">
              <label for="admNewPass">Пароль</label>
              <input id="admNewPass" class="input" type="password" placeholder="Мин. 6 символов" required />
            </div>
            <button type="submit" id="admCreateBtn" class="btn btn-primary">Создать</button>
          </form>
        </div>
      </div>
    `;

    $('#admRefreshBtn').onclick = async () => {
      const b = $('#admRefreshBtn');
      b.disabled = true;
      b.textContent = 'Обновляем…';
      try {
        await Store.adminRefreshUsers();
        toast('Список пользователей обновлён');
      } catch (err) {
        toast(err.message || 'Ошибка обновления', 4500);
      }
      render();
    };

    $('#admSearch').oninput = e => {
      ui.adminSearch = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const inp = $('#admSearch');
      if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
    };
    $('#admExportAll').onclick = () => {
      const blob = new Blob([Store.adminExportAll()], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `network-exam-all-users-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      toast('База пользователей экспортирована');
    };
    $$('[data-adm-view]', root).forEach(b => b.onclick = () => {
      const k = b.dataset.admView;
      ui.adminExpandedKey = ui.adminExpandedKey === k ? null : k;
      ui.adminSelectedTopicId = null;
      ui.adminTopicShowEssence = false;
      render();
    });
    $$('[data-adm-topic]', root).forEach(b => b.onclick = () => {
      const tid = Number(b.dataset.admTopic);
      ui.adminSelectedTopicId = ui.adminSelectedTopicId === tid ? null : tid;
      ui.adminTopicShowEssence = false;
      render();
    });
    const admPrev = $('[data-tav-prev="adm"]', root);
    if (admPrev) admPrev.onclick = () => { ui.adminSelectedTopicId = stepTopicId(ui.adminSelectedTopicId, -1); ui.adminTopicShowEssence = false; render(); };
    const admNext = $('[data-tav-next="adm"]', root);
    if (admNext) admNext.onclick = () => { ui.adminSelectedTopicId = stepTopicId(ui.adminSelectedTopicId, 1); ui.adminTopicShowEssence = false; render(); };
    const admCls = $('[data-tav-close="adm"]', root);
    if (admCls) admCls.onclick = () => { ui.adminSelectedTopicId = null; ui.adminTopicShowEssence = false; render(); };
    const admEss = $('[data-tav-essence="adm"]', root);
    if (admEss) admEss.onclick = () => { ui.adminTopicShowEssence = !ui.adminTopicShowEssence; render(); };
    $$('[data-adm-pass]', root).forEach(b => b.onclick = async () => {
      const k = b.dataset.admPass;
      const target = allUsers.find(x => x.key === k);
      if (!target) return;
      const np = prompt(`Введите новый пароль для «${target.displayName}» (мин. 6 символов):`);
      if (np === null) return;
      const res = await Store.adminResetPassword(target.id, np);
      if (!res.ok) toast(res.error, 4500);
      else toast('Пароль обновлён');
    });
    $$('[data-adm-clr-av]', root).forEach(b => b.onclick = async () => {
      const k = b.dataset.admClrAv;
      const target = allUsers.find(x => x.key === k);
      if (!target) return;
      if (!confirm(`Сбросить аватарку пользователя «${safeDisplayName(target.displayName)}»?`)) return;
      const res = await Store.adminClearAvatar(target.id);
      if (!res.ok) toast(res.error, 4500);
      else {
        if (currentUserIsTarget(target.id)) syncSidebarUser();
        toast('Аватарка сброшена');
        render();
      }
    });
    function currentUserIsTarget(id) {
      const cu = Store.getUser();
      return !!(cu && cu.id === id);
    }
    $$('[data-adm-del]', root).forEach(b => b.onclick = async () => {
      const k = b.dataset.admDel;
      const target = allUsers.find(x => x.key === k);
      if (!target) return;
      if (!confirm(`Удалить профиль «${target.displayName}» и всю его статистику?`)) return;
      const res = await Store.adminDeleteUser(target.id);
      if (!res.ok) toast(res.error, 4500);
      else {
        if (ui.adminExpandedKey === k) ui.adminExpandedKey = null;
        toast('Пользователь удалён');
        render();
      }
    });
    $('#admCreateForm').onsubmit = async e => {
      e.preventDefault();
      const btn = $('#admCreateBtn');
      if (btn) { btn.disabled = true; btn.textContent = 'Создаём…'; }
      const res = await Store.adminCreateUser($('#admNewName').value, $('#admNewPass').value);
      if (btn) { btn.disabled = false; btn.textContent = 'Создать'; }
      if (!res.ok) { toast(res.error, 4500); return; }
      toast(`Пользователь «${res.user.displayName}» создан`);
      e.target.reset();
      render();
    };

    if ($('#admFbRefreshBtn')) {
      $('#admFbRefreshBtn').onclick = async () => {
        try {
          await Store.adminRefreshFeedback();
          toast('Обращения обновлены');
        } catch (err) {
          toast(err && err.message ? err.message : 'Ошибка обновления', 4500);
        }
        if (currentView === 'admin') render();
      };
    }
    if ($('#admDmRefreshBtn')) {
      $('#admDmRefreshBtn').onclick = async () => {
        try {
          await Store.adminRefreshDmThreads();
          toast('Переписки обновлены');
        } catch (err) {
          toast(err && err.message ? err.message : 'Ошибка обновления', 4500);
        }
        if (currentView === 'admin') render();
      };
    }
    if ($('#admDmSearchInp')) {
      $('#admDmSearchInp').oninput = e => {
        ui.adminDmSearch = e.target.value;
        const pos = e.target.selectionStart;
        render();
        const inp = $('#admDmSearchInp');
        if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
      };
    }
    $$('[data-adm-dm-pair]', root).forEach(b => b.onclick = async () => {
      const [userAId, userBId] = b.dataset.admDmPair.split('|');
      const [userAName, userBName] = (b.dataset.admDmNames || '|').split('|');
      ui.adminDmPair = { userAId, userBId, userAName, userBName };
      render();
      try {
        await Store.adminRefreshDmMessages(userAId, userBId);
      } catch (e) {
        toast(e && e.message ? e.message : 'Ошибка загрузки', 4000);
      }
      if (currentView === 'admin') render();
    });
    if ($('#admDmReloadPairBtn') && ui.adminDmPair) {
      $('#admDmReloadPairBtn').onclick = () => {
        Store.adminRefreshDmMessages(ui.adminDmPair.userAId, ui.adminDmPair.userBId)
          .then(() => { if (currentView === 'admin') render(); })
          .catch(e => toast(e.message || 'Ошибка', 4000));
      };
    }
    $$('[data-fb-filter]', root).forEach(b => b.onclick = () => {
      ui.fbFilter = b.dataset.fbFilter;
      render();
    });
    $$('[data-fb-reply-form]', root).forEach(form => form.onsubmit = async e => {
      e.preventDefault();
      const id = form.dataset.fbReplyForm;
      const inp = form.querySelector(`[data-fb-reply-input="${id}"]`);
      const text = inp ? inp.value.trim() : '';
      if (!text) { toast('Введите текст ответа'); return; }
      const btn = form.querySelector('button[type="submit"]');
      if (btn) { btn.disabled = true; btn.textContent = 'Сохраняем…'; }
      const res = await Store.adminUpdateFeedback(id, { adminReply: text, status: 'answered' });
      if (btn) { btn.disabled = false; btn.textContent = 'Ответить'; }
      if (!res.ok) { toast(res.error, 4500); return; }
      toast('Ответ отправлен пользователю!');
      render();
    });
    $$('[data-fb-toggle]', root).forEach(b => b.onclick = async () => {
      const id = b.dataset.fbToggle;
      const next = b.dataset.fbNext;
      const res = await Store.adminUpdateFeedback(id, { status: next });
      if (!res.ok) toast(res.error, 4500);
      else {
        toast(next === 'closed' ? 'Обращение закрыто' : 'Обращение открыто снова');
        render();
      }
    });
    $$('[data-fb-del]', root).forEach(b => b.onclick = async () => {
      const id = b.dataset.fbDel;
      if (!confirm('Удалить это обращение?')) return;
      const res = await Store.adminDeleteFeedback(id);
      if (!res.ok) toast(res.error, 4500);
      else {
        toast('Обращение удалено');
        render();
      }
    });
  }

  async function handleLogout() {
    resetEphemeralUserState();
    await Store.logout();
    ui.authTab = 'login';
    ui.authError = '';
    render();
    toast('Вы вышли из профиля');
  }

  // ===== Global Listeners & Init =====
  async function init() {
    applyTheme(Store.getTheme());

    Store.onSyncChange((status, err) => {
      if (status === 'error' && err) toast(`Ошибка синхронизации с облаком: ${err}`, 5000);
    });
    if (Store.onAdminChange) {
      Store.onAdminChange(() => {
        if (currentView === 'admin' && Store.isAdmin()) render();
      });
    }
    if (Store.onLeaderboardChange) {
      Store.onLeaderboardChange(() => {
        if (currentView === 'leaderboard') render();
      });
    }
    if (Store.onReviewsChange) {
      Store.onReviewsChange(() => {
        if (currentView === 'reviews') updateReviewsDom();
      });
    }
    if (Store.onChatChange) {
      Store.onChatChange(() => {
        if (currentView === 'chat') {
          updateChatListDom(false);
          if (Store.markChatSeen) Store.markChatSeen();
        }
        updateChatUnreadBadge();
      });
    }
    if (Store.onChatMetaChange) {
      Store.onChatMetaChange(() => {
        if (currentView === 'chat') updateChatHeaderMetaDom();
        updateChatUnreadBadge();
      });
    }
    if (Store.onDailyChange) {
      Store.onDailyChange(() => {
        if (currentView === 'dashboard') render();
      });
    }
    if (Store.onDuelsChange) {
      Store.onDuelsChange(() => {
        updateDuelsBadge();
        if (currentView === 'duels' && !ui.duelPlaying) render();
      });
    }
    if (Store.onDmChange) {
      Store.onDmChange(() => {
        updateDmBadge();
      });
    }
    if (Store.onAdminDmChange) {
      Store.onAdminDmChange(() => {
        if (currentView === 'admin' && Store.isAdmin()) render();
      });
    }
    if (Store.onFeedbackChange) {
      Store.onFeedbackChange(() => {
        updateFeedbackBadges();
        if (ui.fbModalOpen) {
          const wrap = $('#fbMineWrap');
          if (wrap) wrap.innerHTML = renderMyFeedbackListHtml();
        }
      });
    }
    if (Store.onHydrate) {
      Store.onHydrate(() => {
        if (!Store.isAuthenticated()) return;
        syncSidebarUser();
        render();
        toast('Статистика синхронизирована с облаком');
        if (currentView === 'admin' && Store.isAdmin() && Store.adminRefreshUsers) {
          Store.adminRefreshUsers().then(() => { if (currentView === 'admin') render(); }).catch(() => {});
        }
      });
    }

    const gate = $('#authGate');
    const shell = $('#appShell');
    gate.hidden = false;
    shell.hidden = true;
    gate.innerHTML = `<div class="auth-card" style="text-align:center"><img src="icons/icon-192.png?v=14" alt="" class="brand-logo-img" style="width:52px;height:52px;margin:0 auto 12px" /><h2 style="margin:0 0 8px">Сетевой Экзамен</h2><p class="text-soft" style="margin:0">Подключение к облачной базе Supabase…</p></div>`;

    try {
      const initRes = await Store.init();
      if (initRes && !initRes.ok && initRes.error) {
        ui.authError = initRes.error;
      }
    } catch (err) {
      ui.authError = err && err.message ? err.message : 'Ошибка инициализации.';
    }

    $$('.nav-item').forEach(btn => btn.onclick = () => navigate(btn.dataset.view));
    if ($('#feedbackOpenBtn')) $('#feedbackOpenBtn').onclick = openFeedbackModal;
    $('#quickDiagnosticBtn').onclick = () => navigate('exam');
    $('#suOpenProfile').onclick = () => navigate('profile');
    $('#logoutBtn').onclick = handleLogout;

    $('#themeToggle').onclick = () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      Store.setTheme(next);
    };

    $('#mobileMenuOpen').onclick = () => {
      $('#sidebar').classList.add('open');
      $('#sidebarBackdrop').classList.add('open');
    };
    $('#mobileMenuClose').onclick = closeMobileMenu;
    $('#sidebarBackdrop').onclick = closeMobileMenu;

    $('#importProgressInput').onchange = e => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          Store.importJson(String(reader.result));
          applyTheme(Store.getTheme());
          render();
          toast('Прогресс импортирован!');
        } catch (err) {
          toast('Ошибка чтения JSON файла');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    };

    // Global delegated click for any public profile trigger across the app
    document.addEventListener('click', e => {
      const btn = e.target && e.target.closest ? e.target.closest('[data-open-profile]') : null;
      if (!btn || !Store.isAuthenticated()) return;
      const uid = btn.dataset.openProfile;
      if (uid) openPublicProfileModal(uid);
    });

    // Keyboard shortcuts for modal, flashcards & quiz
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && ui.pubProfileOpen) {
        closePublicProfileModal();
        return;
      }
      if (e.key === 'Escape' && ui.fbModalOpen) {
        closeFeedbackModal();
        return;
      }
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
      if (currentView === 'flashcards' && ui.fcList.length) {
        const card = ui.fcList[ui.fcIndex];
        if (e.code === 'Space') {
          e.preventDefault();
          ui.fcFlipped = !ui.fcFlipped;
          const el = $('#fcFlip');
          if (el) el.classList.toggle('flipped', ui.fcFlipped);
        } else if (e.key === 'ArrowRight') {
          ui.fcIndex = (ui.fcIndex + 1) % ui.fcList.length;
          ui.fcFlipped = false;
          render();
        } else if (e.key === 'ArrowLeft') {
          ui.fcIndex = (ui.fcIndex - 1 + ui.fcList.length) % ui.fcList.length;
          ui.fcFlipped = false;
          render();
        } else if (['1', '2', '3'].includes(e.key) && card) {
          const map = { '1': 'weak', '2': 'mid', '3': 'good' };
          Store.rateFlashcard(card.id, map[e.key]);
          if (ui.fcIndex + 1 < ui.fcList.length) ui.fcIndex++;
          ui.fcFlipped = false;
          render();
        }
      } else if (currentView === 'quiz' && ui.quizSession && ui.quizSession.answered && e.key === 'Enter') {
        const s = ui.quizSession;
        if (s.index < s.questions.length) {
          s.index++;
          s.selected = [];
          s.answered = false;
          render();
        }
      }
    });

    initCliLab('cli-ssh');
    rebuildFcList(false);
    if (Store.isAuthenticated()) {
      startOnlineHeartbeat();
      if (Store.refreshDailyChallenge) Store.refreshDailyChallenge().catch(() => {});
      if (Store.refreshDuelsOverview) Store.refreshDuelsOverview(true).catch(() => {});
      if (Store.refreshDmUnreadCount) Store.refreshDmUnreadCount().catch(() => {});
    }
    render();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
