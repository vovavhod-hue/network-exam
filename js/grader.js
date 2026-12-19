// Офлайн-проверка сути развёрнутого ответа на русском языке
(function () {
  function normalize(text) {
    let s = String(text || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[\u2010-\u2015]/g, '-')
      .replace(/[^\p{L}\p{N}\s./:-]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    // Частые русскоязычные транслитерации/синонимы в устных ответах
    // В JS \b работает только для ASCII, поэтому для кириллицы используем Unicode-границы.
    const rawAliases = [
      ['тср', 'tcp'],
      ['тсп', 'tcp'],
      ['юдп', 'udp'],
      ['упд', 'udp'],
      ['хттп', 'http'],
      ['хттпс', 'https'],
      ['днс', 'dns'],
      ['дхцп', 'dhcp'],
      ['смтп', 'smtp'],
      ['поп3', 'pop3'],
      ['имап', 'imap'],
      ['телнет', 'telnet'],
      ['сш', 'ssh'],
      ['фтп', 'ftp'],
      ['тфтп', 'tftp'],
      ['влан', 'vlan'],
      ['нат', 'nat'],
      ['пат', 'pat'],
      ['акл', 'acl'],
      ['асл', 'acl'],
      ['айпи', 'ip'],
      ['мак', 'mac'],
      ['арп', 'arp'],
      ['вайфай', 'wifi'],
      ['вай-фай', 'wifi'],
      ['стп', 'stp'],
      ['рстп', 'rstp'],
      ['оспф', 'ospf'],
      ['ейгрп', 'eigrp'],
      ['рип', 'rip'],
      ['бгп', 'bgp'],
      ['лан', 'lan'],
      ['ман', 'man'],
      ['ван', 'wan'],
      ['пан', 'pan'],
      ['влсм', 'vlsm'],
      ['сидр', 'cidr'],
      ['не равно', 'не равн']
    ];
    for (const [pat, rep] of rawAliases) {
      const re = new RegExp(`(^|[^а-яa-z0-9])${pat}(?=$|[^а-яa-z0-9])`, 'g');
      s = s.replace(re, `$1${rep}`);
    }
    s = s.replace(/≠/g, 'не равн');
    return s;
  }

  function matchesToken(normText, rawToken) {
    const t = rawToken.toLowerCase().replace(/ё/g, 'е').trim();
    if (!t) return false;
    // Короткие токены проверяем по границам слова, чтобы «а»/«с» не совпадали внутри обычных русских слов, а «ap» — внутри «imap».
    if (!t.includes(' ')) {
      const isShortWord = t.length <= 2 || (/^[a-z0-9/.-]+$/.test(t) && t.length <= 3) || rawToken.endsWith(' ');
      if (isShortWord) {
        const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`(?:^|[^a-zа-я0-9])${escaped}(?:$|[^a-zа-я0-9])`);
        return re.test(normText);
      }
      return normText.includes(t);
    }
    // Многословные фразы: допускаем любые окончания между словами («пут данн» → «путь данных», «сред передач» → «среда передачи»).
    const parts = t.split(/\s+/).map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const pattern = parts.map((p, i) => (i < parts.length - 1 ? `${p}[a-zа-я0-9-]*` : p)).join('\\s+');
    return new RegExp(pattern).test(normText);
  }

  function gradeOpenAnswer(topicId, rawAnswer) {
    const rubric = (window.ESSENCE_RUBRICS || {})[topicId];
    const clean = String(rawAnswer || '').trim();
    const norm = normalize(clean);
    const words = clean ? clean.split(/\s+/).filter(Boolean).length : 0;

    if (!rubric) {
      return { pct: 0, points: 0, status: 'empty', hit: [], missed: [], words, tooShort: true, verdict: 'Нет критериев для этого билета.' };
    }

    if (!clean) {
      return {
        pct: 0,
        points: 0,
        status: 'empty',
        hit: [],
        missed: rubric.concepts.slice(),
        words: 0,
        tooShort: true,
        verdict: 'Вы ещё не ввели ответ. Напишите суть своими словами — полными фразами или тезисами.'
      };
    }

    let gotWeight = 0;
    let totalWeight = 0;
    const hit = [];
    const missed = [];

    for (const c of rubric.concepts) {
      totalWeight += c.weight;
      const ok = c.groups.every(orGroup => orGroup.some(tok => matchesToken(norm, tok)));
      if (ok) {
        gotWeight += c.weight;
        hit.push(c);
      } else {
        missed.push(c);
      }
    }

    let pct = totalWeight > 0 ? Math.round((gotWeight / totalWeight) * 100) : 0;
    const tooShort = words < 6 && pct > 55;
    // Не завышаем оценку, если пользователь просто вбил пару слов вместо связного ответа
    let verdict = '';
    if (pct >= 80 && !tooShort) {
      verdict = 'Отлично! Главная суть билета раскрыта полно и по делу.';
    } else if (pct >= 55) {
      verdict = tooShort
        ? 'Мысли верные, но ответ слишком короткий — на экзамене добавьте 2–3 поясняющих предложения.'
        : 'Хорошая основа, но не хватает нескольких важных пунктов (см. пропуски ниже).';
    } else if (pct > 0) {
      verdict = 'Часть сути затронута, но ответ неполный — преподаватель почти наверняка задаст наводящие вопросы.';
    } else {
      verdict = 'Ключевые мысли билета не обнаружены. Перечитайте эталонный ответ и попробуйте пересказать суть своими словами.';
    }

    const status = pct >= 75 && !tooShort ? 'good' : pct >= 45 ? 'mid' : 'weak';
    // Шкала 0..2 балла для билета (как на устном экзамене)
    const points = pct >= 75 && !tooShort ? 2 : pct >= 40 ? 1 : 0;

    return { pct, points, status, hit, missed, words, tooShort, verdict };
  }

  window.AnswerGrader = { normalize, gradeOpenAnswer };
})();
