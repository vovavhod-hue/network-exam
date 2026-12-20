// Pure mathematical engine for IPv4 classful addressing & VLSM
(function () {
  function parseIp(str) {
    if (typeof str !== 'string') return null;
    const clean = str.trim();
    const m = clean.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (!m) return null;
    const octs = m.slice(1).map(Number);
    if (octs.some(o => o < 0 || o > 255)) return null;
    // Reject leading zeros like 01 unless single '0'
    for (let i = 1; i <= 4; i++) {
      if (m[i].length > 1 && m[i].startsWith('0')) return null;
    }
    return ((octs[0] << 24) | (octs[1] << 16) | (octs[2] << 8) | octs[3]) >>> 0;
  }

  function ipToStr(intVal) {
    const v = intVal >>> 0;
    return [
      (v >>> 24) & 255,
      (v >>> 16) & 255,
      (v >>> 8) & 255,
      v & 255
    ].join('.');
  }

  function prefixToMaskInt(prefix) {
    if (prefix === 0) return 0;
    return (0xffffffff << (32 - prefix)) >>> 0;
  }

  function prefixToMaskStr(prefix) {
    return ipToStr(prefixToMaskInt(prefix));
  }

  function maskStrToPrefix(str) {
    if (str === null || str === undefined) return null;
    let s = String(str).trim();
    if (!s) return null;
    if (s.startsWith('/')) s = s.slice(1).trim();
    if (/^\d{1,2}$/.test(s)) {
      const p = Number(s);
      return p >= 0 && p <= 32 ? p : null;
    }
    const maskInt = parseIp(s);
    if (maskInt === null) return null;
    // Check contiguous ones followed by zeros
    const bin = maskInt.toString(2).padStart(32, '0');
    if (!/^1*0*$/.test(bin)) return null;
    return bin.indexOf('0') === -1 ? 32 : bin.indexOf('0');
  }

  function getIpClass(ipStr) {
    const ipInt = parseIp(ipStr);
    if (ipInt === null) return null;
    const first = (ipInt >>> 24) & 255;
    if (first <= 127) return { cls: 'A', defaultPrefix: 8, defaultMask: '255.0.0.0', range: '0–127' };
    if (first <= 191) return { cls: 'B', defaultPrefix: 16, defaultMask: '255.255.0.0', range: '128–191' };
    if (first <= 223) return { cls: 'C', defaultPrefix: 24, defaultMask: '255.255.255.0', range: '192–223' };
    if (first <= 239) return { cls: 'D', defaultPrefix: null, defaultMask: null, range: '224–239 (Multicast)' };
    return { cls: 'E', defaultPrefix: null, defaultMask: null, range: '240–255 (Reserved)' };
  }

  function minBitsForSubnets(count) {
    let s = 0;
    while (Math.pow(2, s) < count) s++;
    return s;
  }

  function minBitsForHosts(count) {
    let h = 1;
    while (Math.pow(2, h) - 2 < count) h++;
    return h;
  }

  function analyzeClassful(networkIp, reqSubnets, reqHosts) {
    const info = getIpClass(networkIp);
    const n = info.defaultPrefix;
    const minS = minBitsForSubnets(reqSubnets);
    const minH = minBitsForHosts(reqHosts);
    const available = 32 - n;
    const possible = (minS + minH) <= available;

    const validPrefixes = [];
    if (possible) {
      for (let s = minS; s <= available - minH; s++) {
        const p = n + s;
        const h = 32 - p;
        validPrefixes.push({
          prefix: p,
          mask: prefixToMaskStr(p),
          s,
          h,
          subnets: Math.pow(2, s),
          hosts: Math.pow(2, h) - 2
        });
      }
    }

    const isPrivate192 = networkIp.startsWith('192.168.');
    const isPrivate172 = /^172\.(1[6-9]|2\d|3[0-1])\./.test(networkIp);
    const isPrivate10 = networkIp.startsWith('10.');

    return {
      networkIp,
      cls: info.cls,
      defaultPrefix: n,
      defaultMask: info.defaultMask,
      availableBits: available,
      reqSubnets,
      reqHosts,
      minS,
      minH,
      possible,
      validPrefixes,
      isPrivate192,
      isPrivate172,
      isPrivate10
    };
  }

  function checkClassfulAnswer(problem, ans) {
    const analysis = analyzeClassful(problem.network, problem.reqSubnets, problem.reqHosts);
    const errors = [];
    const details = [];

    if (ans.cls && ans.cls !== analysis.cls) {
      errors.push(`Класс сети указан как ${ans.cls}, но ${problem.network} относится к классу ${analysis.cls} (первый октет ${problem.network.split('.')[0]}).`);
    } else if (!ans.cls) {
      errors.push('Выберите класс IP-адреса (A, B или C).');
    } else {
      details.push(`Класс ${analysis.cls} (маска по умолчанию /${analysis.defaultPrefix} = ${analysis.defaultMask}) — верно!`);
    }

    if (ans.impossible) {
      if (!analysis.possible) {
        if (errors.length === 0) {
          return { ok: true, analysis, errors: [], details: [...details, 'Вы абсолютно верно определили, что в рамках классовой адресации эта задача НЕ имеет решения!'] };
        }
        return { ok: false, analysis, errors, details: [...details, 'Вы верно заметили невозможность решения в классовой адресации, но проверьте класс сети.'] };
      } else {
        errors.push(`Эта задача РЕШАЕМА в классовой адресации! Доступно ${analysis.availableBits} бит, нужно минимум S=${analysis.minS} + H=${analysis.minH} = ${analysis.minS + analysis.minH} бит.`);
        return { ok: false, analysis, errors, details };
      }
    }

    // User attempted to give a mask
    if (!analysis.possible) {
      errors.push(`Ловушка! В классовой адресации решить невозможно: для ${problem.network} (класс ${analysis.cls}) свободно только ${analysis.availableBits} бит, а нужно S(${analysis.minS}) + H(${analysis.minH}) = ${analysis.minS + analysis.minH} бит. Отметьте «В классовой адресации невозможно».`);
      return { ok: false, analysis, errors, details };
    }

    const userPrefix = maskStrToPrefix(ans.mask);
    if (userPrefix === null) {
      errors.push('Введите корректную маску подсети (например, 255.255.255.0 или /24).');
    } else {
      const match = analysis.validPrefixes.find(v => v.prefix === userPrefix);
      if (!match) {
        const s = userPrefix - analysis.defaultPrefix;
        const h = 32 - userPrefix;
        if (s < 0) {
          errors.push(`Маска /${userPrefix} (${prefixToMaskStr(userPrefix)}) короче маски класса ${analysis.cls} (/${analysis.defaultPrefix}) — «откусывать» биты от сетевой части в классовой адресации запрещено.`);
        } else if (Math.pow(2, s) < analysis.reqSubnets) {
          errors.push(`С маской /${userPrefix} (${prefixToMaskStr(userPrefix)}) получается S=${s} бит → 2^${s} = ${Math.pow(2, s)} подсетей, этого меньше нужных ${analysis.reqSubnets}.`);
        } else if (Math.pow(2, h) - 2 < analysis.reqHosts) {
          errors.push(`С маской /${userPrefix} (${prefixToMaskStr(userPrefix)}) остаётся H=${h} бит → 2^${h} − 2 = ${Math.pow(2, h) - 2} хостов, этого меньше нужных ${analysis.reqHosts}.`);
        }
      } else {
        details.push(`Маска /${match.prefix} (${match.mask}) подходит: S=${match.s} (2^${match.s} = ${match.subnets} ≥ ${analysis.reqSubnets} подсетей), H=${match.h} (2^${match.h} − 2 = ${match.hosts} ≥ ${analysis.reqHosts} хостов).`);
      }
    }

    // Optional S/H checks if user filled them
    if (ans.sBits !== '' && ans.sBits !== null && ans.sBits !== undefined) {
      const sVal = Number(ans.sBits);
      if (userPrefix !== null) {
        const expectedS = userPrefix - analysis.defaultPrefix;
        if (sVal !== expectedS) {
          errors.push(`Для маски /${userPrefix} в классе ${analysis.cls} заимствовано S = ${expectedS} бит (у вас указано ${sVal}).`);
        }
      }
    }
    if (ans.hBits !== '' && ans.hBits !== null && ans.hBits !== undefined) {
      const hVal = Number(ans.hBits);
      if (userPrefix !== null) {
        const expectedH = 32 - userPrefix;
        if (hVal !== expectedH) {
          errors.push(`Для маски /${userPrefix} под хосты остаётся H = ${expectedH} бит (у вас указано ${hVal}).`);
        }
      }
    }

    return { ok: errors.length === 0, analysis, errors, details };
  }

  function solveVlsmCanonical(parentIp, parentPrefix, subnets) {
    const baseInt = parseIp(parentIp) & prefixToMaskInt(parentPrefix);
    const parentSize = Math.pow(2, 32 - parentPrefix);
    // Sort largest to smallest, preserving original label order for ties
    const sorted = subnets
      .map((s, idx) => {
        const h = minBitsForHosts(s.needed);
        const pfx = 32 - h;
        const size = Math.pow(2, h);
        return { ...s, origIdx: idx, h, prefix: pfx, mask: prefixToMaskStr(pfx), size };
      })
      .sort((a, b) => b.size - a.size || b.needed - a.needed || a.origIdx - b.origIdx);

    let cursor = baseInt >>> 0;
    const allocated = sorted.map(item => {
      const net = cursor >>> 0;
      const bcast = (net + item.size - 1) >>> 0;
      const first = (net + 1) >>> 0;
      const last = (bcast - 1) >>> 0;
      cursor = (bcast + 1) >>> 0;
      return {
        ...item,
        netInt: net,
        bcastInt: bcast,
        net: ipToStr(net),
        firstHost: ipToStr(first),
        lastHost: ipToStr(last),
        broadcast: ipToStr(bcast),
        usableHosts: item.size - 2
      };
    });

    const totalUsed = sorted.reduce((acc, s) => acc + s.size, 0);
    const freeStart = cursor >>> 0;
    const freeEnd = (baseInt + parentSize - 1) >>> 0;
    const freeCount = parentSize - totalUsed;

    return {
      parentIp: ipToStr(baseInt),
      parentPrefix,
      parentSize,
      allocated,
      totalUsed,
      freeCount,
      freeRange: freeCount > 0 ? `${ipToStr(freeStart)} – ${ipToStr(freeEnd)}` : null
    };
  }

  function checkVlsmAnswer(problem, rows) {
    // rows: [{ net, maskOrPrefix, first, last, broadcast }] matching problem.subnets order
    const parentBase = (parseIp(problem.parentIp) & prefixToMaskInt(problem.parentPrefix)) >>> 0;
    const parentSize = Math.pow(2, 32 - problem.parentPrefix);
    const parentEnd = (parentBase + parentSize - 1) >>> 0;

    const rowResults = [];
    const globalErrors = [];
    const intervals = [];

    problem.subnets.forEach((sub, idx) => {
      const r = rows[idx] || {};
      const expH = minBitsForHosts(sub.needed);
      const expPrefix = 32 - expH;
      const expSize = Math.pow(2, expH);
      const expMask = prefixToMaskStr(expPrefix);

      const fieldStatus = { net: null, mask: null, first: null, last: null, broadcast: null };
      const msgs = [];

      const userPrefix = maskStrToPrefix(r.mask);
      if (userPrefix === null) {
        fieldStatus.mask = 'err';
        msgs.push(`Маска/префикс не распознаны (ожидается /${expPrefix} или ${expMask}).`);
      } else if (userPrefix !== expPrefix) {
        fieldStatus.mask = 'err';
        const cap = Math.pow(2, 32 - userPrefix) - 2;
        if (cap < sub.needed) {
          msgs.push(`Префикс /${userPrefix} вмещает только ${Math.max(0, cap)} хостов, а нужно ${sub.needed} (оптимально /${expPrefix} = ${expMask}).`);
        } else {
          msgs.push(`Префикс /${userPrefix} слишком велик (расточительно): для ${sub.needed} хостов оптимальная маска /${expPrefix} (${expMask}, ${expSize - 2} хостов).`);
        }
      } else {
        fieldStatus.mask = 'ok';
      }

      const netInt = parseIp(r.net);
      let start = null, end = null;
      if (netInt === null) {
        fieldStatus.net = 'err';
        msgs.push('Введите корректный IPv4-адрес сети.');
      } else if (userPrefix === expPrefix) {
        const aligned = (netInt & prefixToMaskInt(expPrefix)) >>> 0;
        if (netInt !== aligned) {
          fieldStatus.net = 'err';
          msgs.push(`Адрес ${ipToStr(netInt)} не выровнен по границе блока /${expPrefix} (размер ${expSize}, ближайший адрес сети: ${ipToStr(aligned)}).`);
        } else if (netInt < parentBase || ((netInt + expSize - 1) >>> 0) > parentEnd) {
          fieldStatus.net = 'err';
          msgs.push(`Подсеть ${ipToStr(netInt)}/${expPrefix} выходит за пределы родительской сети ${ipToStr(parentBase)}/${problem.parentPrefix}.`);
        } else {
          fieldStatus.net = 'ok';
          start = netInt;
          end = (netInt + expSize - 1) >>> 0;
          intervals.push({ idx, label: sub.label, start, end });
        }
      } else {
        fieldStatus.net = 'err';
      }

      if (start !== null && end !== null) {
        const expFirst = (start + 1) >>> 0;
        const expLast = (end - 1) >>> 0;
        const firstInt = parseIp(r.first);
        const lastInt = parseIp(r.last);
        const bcastInt = parseIp(r.broadcast);

        if (firstInt === expFirst) {
          fieldStatus.first = 'ok';
        } else {
          fieldStatus.first = 'err';
          msgs.push(`Первый хост должен быть ${ipToStr(expFirst)} (адрес сети + 1).`);
        }
        if (lastInt === expLast) {
          fieldStatus.last = 'ok';
        } else {
          fieldStatus.last = 'err';
          msgs.push(`Последний хост должен быть ${ipToStr(expLast)} (broadcast − 1).`);
        }
        if (bcastInt === end) {
          fieldStatus.broadcast = 'ok';
        } else {
          fieldStatus.broadcast = 'err';
          msgs.push(`Broadcast должен быть ${ipToStr(end)}.`);
        }
      } else {
        if (!r.first) fieldStatus.first = 'err';
        if (!r.last) fieldStatus.last = 'err';
        if (!r.broadcast) fieldStatus.broadcast = 'err';
      }

      rowResults.push({ idx, label: sub.label, needed: sub.needed, expPrefix, expMask, expSize, fieldStatus, msgs, start, end });
    });

    // Overlap check
    for (let i = 0; i < intervals.length; i++) {
      for (let j = i + 1; j < intervals.length; j++) {
        const a = intervals[i], b = intervals[j];
        if (a.start <= b.end && b.start <= a.end) {
          globalErrors.push(`Перекрытие диапазонов! Подсеть «${a.label}» (${ipToStr(a.start)}–${ipToStr(a.end)}) пересекается с подсетью «${b.label}» (${ipToStr(b.start)}–${ipToStr(b.end)}).`);
          rowResults[a.idx].fieldStatus.net = 'err';
          rowResults[b.idx].fieldStatus.net = 'err';
        }
      }
    }

    const allOk = globalErrors.length === 0 && rowResults.every(rr =>
      Object.values(rr.fieldStatus).every(s => s === 'ok')
    );

    return { ok: allOk, rowResults, globalErrors };
  }

  function computePreviewBlocks(problem, rows) {
    const parentBase = (parseIp(problem.parentIp) & prefixToMaskInt(problem.parentPrefix)) >>> 0;
    const parentSize = Math.pow(2, 32 - problem.parentPrefix);
    const blocks = [];

    problem.subnets.forEach((sub, idx) => {
      const r = rows[idx] || {};
      const netInt = parseIp(r.net);
      const pfx = maskStrToPrefix(r.mask);
      if (netInt === null || pfx === null || pfx < 24 || pfx > 30) return;
      const size = Math.pow(2, 32 - pfx);
      const offset = netInt - parentBase;
      if (offset < 0 || offset + size > parentSize) return;
      blocks.push({
        idx,
        label: sub.label,
        prefix: pfx,
        start: offset,
        end: offset + size - 1,
        size,
        pctLeft: (offset / parentSize) * 100,
        pctWidth: (size / parentSize) * 100,
        overlap: false
      });
    });

    for (let i = 0; i < blocks.length; i++) {
      for (let j = i + 1; j < blocks.length; j++) {
        if (blocks[i].start <= blocks[j].end && blocks[j].start <= blocks[i].end) {
          blocks[i].overlap = true;
          blocks[j].overlap = true;
        }
      }
    }
    return blocks;
  }

  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function generateRandomClassful() {
    const pick = Math.random();
    let network, reqSubnets, reqHosts;
    if (pick < 0.2) {
      // Classic Class C impossible trick
      network = `192.168.${randInt(0, 10)}.0`;
      reqSubnets = [10, 20, 50, 120, 200][randInt(0, 4)];
      reqHosts = [30, 50, 100, 180][randInt(0, 3)];
    } else if (pick < 0.45) {
      // Solvable Class C
      network = `192.168.${randInt(1, 200)}.0`;
      const sBits = randInt(1, 3); // 2, 4, 8 subnets
      const hBits = 8 - sBits;
      reqSubnets = randInt(Math.max(2, Math.pow(2, sBits - 1) + 1), Math.pow(2, sBits));
      reqHosts = randInt(Math.max(2, Math.pow(2, hBits - 1) - 1), Math.pow(2, hBits) - 2);
    } else if (pick < 0.75) {
      // Class B
      network = `${randInt(128, 191)}.${randInt(1, 250)}.0.0`;
      const sBits = randInt(3, 9);
      const hBits = randInt(4, 16 - sBits);
      reqSubnets = randInt(Math.pow(2, sBits - 1) + 1, Math.pow(2, sBits));
      reqHosts = randInt(Math.pow(2, hBits - 1), Math.pow(2, hBits) - 2);
    } else {
      // Class A
      network = `${randInt(10, 126)}.0.0.0`;
      const sBits = randInt(4, 12);
      const hBits = randInt(5, Math.min(12, 24 - sBits));
      reqSubnets = randInt(Math.pow(2, sBits - 1) + 1, Math.pow(2, sBits));
      reqHosts = randInt(Math.pow(2, hBits - 1), Math.pow(2, hBits) - 2);
    }
    return {
      id: `rand-c-${Date.now()}`,
      type: 'classful',
      isRandom: true,
      title: `Тренировка (классовая): ${network}`,
      prompt: `Записать маску для проекта в классовой адресации: сеть ${network}. ${reqSubnets} подсетей и ${reqHosts} хостов.`,
      network,
      reqSubnets,
      reqHosts,
      hint: 'Определите класс по первому октету (A: 0–127, B: 128–191, C: 192–223) и используйте N + S + H = 32.'
    };
  }

  function generateRandomVlsm() {
    const oct3 = randInt(1, 250);
    const parentIp = `192.168.${oct3}.0`;
    // Pick 3 valid sizes that sum <= 256
    const templates = [
      [128, 64, 32],
      [128, 64, 16],
      [128, 32, 32],
      [128, 64, 64],
      [64, 64, 32],
      [64, 32, 16],
      [64, 32, 8],
      [32, 32, 16],
      [32, 16, 8],
      [128, 64, 32, 4],
      [128, 32, 16, 4],
      [64, 64, 32, 16],
      [64, 32, 16, 8],
      [64, 32, 16, 4]
    ];
    const sizes = templates[randInt(0, templates.length - 1)].slice();
    // Shuffle order in prompt so student MUST sort largest-to-smallest!
    sizes.sort(() => Math.random() - 0.5);
    const labels = ['a', 'b', 'c', 'd'];
    const subnets = sizes.map((sz, i) => {
      if (sz === 4) {
        return { label: `${labels[i]}`, name: `Линк ${labels[i]} (2 хоста)`, needed: 2 };
      }
      const minNeed = Math.floor(sz / 2) - 1;
      const maxNeed = sz - 2;
      const needed = randInt(Math.max(2, minNeed), maxNeed);
      return { label: `${labels[i]}`, name: `Подсеть ${labels[i]} (${needed} адр.)`, needed };
    });
    return {
      id: `rand-v-${Date.now()}`,
      type: 'vlsm',
      isRandom: true,
      title: `Тренировка (VLSM): ${parentIp}/24`,
      prompt: `Разделите сеть ${parentIp}/24 на ${subnets.length} разные подсети в бесклассовой адресации.`,
      parentIp,
      parentPrefix: 24,
      subnets
    };
  }

  // ===== Blitz IP/CIDR Parameter Trainer =====
  function generateBlitzProblem(hard = false) {
    const prefix = hard ? randInt(17, 30) : randInt(24, 30);
    let ipInt;
    if (prefix >= 24) {
      const bases = [
        [192, 168, randInt(1, 250)],
        [172, randInt(16, 31), randInt(1, 250)],
        [10, randInt(0, 100), randInt(1, 250)]
      ];
      const b = bases[randInt(0, bases.length - 1)];
      const host = randInt(1, 254);
      ipInt = ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | host) >>> 0;
    } else {
      const bases = [
        [172, randInt(16, 31)],
        [10, randInt(0, 200)]
      ];
      const b = bases[randInt(0, bases.length - 1)];
      ipInt = ((b[0] << 24) | (b[1] << 16) | (randInt(0, 255) << 8) | randInt(1, 254)) >>> 0;
    }
    const maskInt = prefixToMaskInt(prefix);
    const netInt = (ipInt & maskInt) >>> 0;
    const size = Math.pow(2, 32 - prefix);
    const bcastInt = (netInt + size - 1) >>> 0;
    const firstInt = prefix === 32 ? netInt : (netInt + 1) >>> 0;
    const lastInt = prefix === 32 ? netInt : (bcastInt - 1) >>> 0;
    const usableHosts = prefix >= 31 ? (prefix === 32 ? 1 : 2) : size - 2;

    const interestingOctetIdx = prefix >= 24 ? 3 : (prefix >= 16 ? 2 : 1);
    const maskOctet = (maskInt >>> ((3 - interestingOctetIdx) * 8)) & 255;
    const step = 256 - maskOctet;

    return {
      id: `blitz-${Date.now()}-${randInt(100, 999)}`,
      ip: ipToStr(ipInt),
      prefix,
      hard,
      mask: ipToStr(maskInt),
      net: ipToStr(netInt),
      first: ipToStr(firstInt),
      last: ipToStr(lastInt),
      broadcast: ipToStr(bcastInt),
      size,
      usableHosts,
      interestingOctet: interestingOctetIdx + 1,
      maskOctet,
      step
    };
  }

  function checkBlitzAnswer(prob, ans) {
    const fieldStatus = { mask: null, net: null, first: null, last: null, broadcast: null, hosts: null };
    const msgs = [];

    const userPfx = maskStrToPrefix(ans.mask);
    if (userPfx === prob.prefix) fieldStatus.mask = 'ok';
    else {
      fieldStatus.mask = 'err';
      msgs.push(`Маска для /${prob.prefix} — ${prob.mask}.`);
    }

    const checks = [
      ['net', 'Адрес сети', prob.net],
      ['first', 'Первый хост', prob.first],
      ['last', 'Последний хост', prob.last],
      ['broadcast', 'Broadcast', prob.broadcast]
    ];
    for (const [k, label, exp] of checks) {
      const parsed = parseIp(String(ans[k] || ''));
      if (parsed !== null && ipToStr(parsed) === exp) fieldStatus[k] = 'ok';
      else {
        fieldStatus[k] = 'err';
        msgs.push(`${label} — ${exp}.`);
      }
    }

    const hClean = String(ans.hosts || '').replace(/\s+/g, '');
    if (/^\d+$/.test(hClean) && Number(hClean) === prob.usableHosts) {
      fieldStatus.hosts = 'ok';
    } else {
      fieldStatus.hosts = 'err';
      msgs.push(`Доступных хостов — ${prob.usableHosts} (2^${32 - prob.prefix} − 2 = ${prob.size} − 2).`);
    }

    const ok = Object.values(fieldStatus).every(s => s === 'ok');
    return { ok, fieldStatus, msgs };
  }

  window.SubnetEngine = {
    parseIp,
    ipToStr,
    prefixToMaskStr,
    maskStrToPrefix,
    getIpClass,
    minBitsForSubnets,
    minBitsForHosts,
    analyzeClassful,
    checkClassfulAnswer,
    solveVlsmCanonical,
    checkVlsmAnswer,
    computePreviewBlocks,
    generateRandomClassful,
    generateRandomVlsm,
    generateBlitzProblem,
    checkBlitzAnswer
  };
})();
