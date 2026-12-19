// Persistent state & readiness scoring (localStorage)
(function () {
  const STORAGE_KEY = 'net_exam_prep_v1';

  const DEFAULT_STATE = {
    theme: 'light',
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

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return clone(DEFAULT_STATE);
      const parsed = JSON.parse(raw);
      return Object.assign(clone(DEFAULT_STATE), parsed);
    } catch (e) {
      return clone(DEFAULT_STATE);
    }
  }

  let state = loadState();

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      // Ignore quota errors
    }
  }

  function getTopicScore(topicId) {
    // Приоритет — развёрнутые ответы по сути (openStats) и самооценка; опциональный тест учитывается дополнительно.
    const os = state.openStats && state.openStats[topicId];
    const qs = state.quizStats[topicId];
    const rating = state.selfRatings[topicId] || null;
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

  function getOverallReadiness() {
    const theoryList = window.THEORY_DATA || [];
    const practicalList = window.PRACTICAL_DATA ? window.PRACTICAL_DATA.problems : [];
    const cliList = window.CLI_LABS || [];

    let theorySum = 0;
    let covered = 0;
    let weakCount = 0;
    let midCount = 0;
    let goodCount = 0;

    theoryList.forEach(t => {
      const s = getTopicScore(t.id);
      if (s.pct !== null) {
        covered++;
        theorySum += s.pct;
      }
      if (s.status === 'good') goodCount++;
      else if (s.status === 'mid') midCount++;
      else if (s.status === 'weak') weakCount++;
    });

    const theoryAvg = theoryList.length ? theorySum / theoryList.length : 0;

    const pSolved = practicalList.filter(p => state.practicalSolved[p.id] && state.practicalSolved[p.id].solved).length;
    const pPct = practicalList.length ? (pSolved / practicalList.length) * 100 : 0;

    const cSolved = cliList.filter(l => state.cliCompleted[l.id] && state.cliCompleted[l.id].completed).length;
    const cPct = cliList.length ? (cSolved / cliList.length) * 100 : 0;

    // Weights: 65% open-answer theory essence, 25% practical subnetting, 10% CLI labs
    const overall = Math.round(theoryAvg * 0.65 + pPct * 0.25 + cPct * 0.10);

    const activeQuizIds = new Set((window.QUIZ_DATA || []).map(q => q.id));
    const mistakesCount = state.mistakes.filter(id => activeQuizIds.has(id)).length;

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
      mistakesCount
    };
  }

  window.Store = {
    get: () => state,
    save: saveState,
    reset() {
      const theme = state.theme;
      state = clone(DEFAULT_STATE);
      state.theme = theme;
      saveState();
    },
    exportJson() {
      return JSON.stringify(state, null, 2);
    },
    importJson(raw) {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') throw new Error('Invalid format');
      state = Object.assign(clone(DEFAULT_STATE), parsed);
      saveState();
    },
    setTheme(theme) {
      state.theme = theme;
      saveState();
    },
    setSelfRating(topicId, rating) {
      if (state.selfRatings[topicId] === rating) {
        delete state.selfRatings[topicId];
      } else {
        state.selfRatings[topicId] = rating;
      }
      saveState();
    },
    setNote(topicId, text) {
      state.notes[topicId] = text;
      saveState();
    },
    recordOpenAnswer(topicId, pct) {
      if (!state.openStats) state.openStats = {};
      const prev = state.openStats[topicId] || { lastPct: 0, bestPct: 0, attempts: 0 };
      state.openStats[topicId] = {
        lastPct: pct,
        bestPct: Math.max(prev.bestPct, pct),
        attempts: prev.attempts + 1
      };
      saveState();
    },
    recordQuizAnswer(question, isCorrect) {
      const tid = question.topicId;
      if (!state.quizStats[tid]) state.quizStats[tid] = { correct: 0, total: 0 };
      state.quizStats[tid].total += 1;
      if (isCorrect) state.quizStats[tid].correct += 1;

      if (!state.questionHistory[question.id]) {
        state.questionHistory[question.id] = { lastCorrect: isCorrect, attempts: 0, wrongCount: 0 };
      }
      const qh = state.questionHistory[question.id];
      qh.attempts += 1;
      qh.lastCorrect = isCorrect;
      if (!isCorrect) {
        qh.wrongCount += 1;
        if (!state.mistakes.includes(question.id)) state.mistakes.push(question.id);
      } else {
        state.mistakes = state.mistakes.filter(id => id !== question.id);
      }
      saveState();
    },
    markPracticalSolved(problemId, solved) {
      const prev = state.practicalSolved[problemId] || { solved: false, attempts: 0 };
      state.practicalSolved[problemId] = {
        solved: prev.solved || solved,
        attempts: prev.attempts + 1,
        lastAt: Date.now()
      };
      saveState();
    },
    incRandomPractical() {
      state.randomPracticalCount = (state.randomPracticalCount || 0) + 1;
      saveState();
    },
    markCliCompleted(labId, mode) {
      state.cliCompleted[labId] = { completed: true, mode: mode || 'build', at: Date.now() };
      saveState();
    },
    rateFlashcard(cardId, rating) {
      state.flashcards[cardId] = rating;
      saveState();
    },
    pushExamResult(entry) {
      state.examHistory.unshift(entry);
      if (state.examHistory.length > 20) state.examHistory = state.examHistory.slice(0, 20);
      saveState();
    },
    getTopicScore,
    getOverallReadiness
  };
})();
