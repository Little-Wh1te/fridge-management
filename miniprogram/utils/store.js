// 数据、分类、排序、本地演示引擎
const C = require('./constants');

const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const pad2 = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const todayISO = () => isoDate(new Date());
const daysAgoISO = (n) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - n);
  return isoDate(d);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const uid = () => 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

function daysSince(dateStr) {
  if (!dateStr) return 0;
  const a = new Date(dateStr + 'T00:00:00');
  if (Number.isNaN(a.getTime())) return 0;
  const b = new Date(todayISO() + 'T00:00:00');
  return Math.max(0, Math.round((b - a) / 86400000));
}

function hexToRgba(hex, alpha) {
  const h = String(hex || '').replace('#', '');
  if (h.length !== 6) return `rgba(123,123,128,${alpha})`;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

// ---------- 分类 ----------
function normalizeCategories(raw) {
  const base = {
    food: C.DEFAULT_CATS.food.map((c) => ({ ...c })),
    ready: C.DEFAULT_CATS.ready.map((c) => ({ ...c })),
  };
  if (!raw || typeof raw !== 'object') return base;
  for (const key of ['food', 'ready']) {
    const arr = Array.isArray(raw[key]) ? raw[key] : [];
    const seen = new Set();
    const cleaned = [];
    for (const item of arr) {
      const name = typeof item === 'string' ? item : item && item.name;
      const emoji = typeof item === 'string' ? C.CAT_EMOJI[item] : (item && item.emoji) || C.CAT_EMOJI[name];
      if (!name || seen.has(name)) continue;
      seen.add(name);
      cleaned.push({ name: String(name), emoji: String(emoji || '🍽️') });
    }
    if (cleaned.length) base[key] = cleaned;
  }
  return base;
}

function catList(state, type) {
  if (type === 'condiment') return [];
  const list = state.categories && state.categories[type];
  return Array.isArray(list) && list.length ? list : C.DEFAULT_CATS[type];
}
function catNames(state, type) { return catList(state, type).map((c) => c.name); }
function catInfo(state, name) {
  for (const key of ['food', 'ready']) {
    const hit = catList(state, key).find((c) => c.name === name);
    if (hit) return hit;
  }
  return { name, emoji: C.CAT_EMOJI[name] || '🍽️' };
}
function catEmoji(state, name) { return catInfo(state, name).emoji; }
function catColor(state, name) {
  if (C.CAT_COLORS[name]) return C.CAT_COLORS[name];
  const palette = ['#2FA84F', '#D8433B', '#0E8FA8', '#B98600', '#8C6B45', '#C9761B', '#7B7B80', '#D6336C', '#6A5ACD', '#00897B'];
  let sum = 0;
  for (const ch of String(name)) sum += ch.codePointAt(0) || 0;
  return palette[sum % palette.length];
}
function catOrder(state, tab, name) {
  const index = catList(state, tab).findIndex((c) => c.name === name);
  return index < 0 ? 999 : index;
}
function categoryItemCount(state, type, name) {
  return (state.items[type] || []).filter((i) => i.category === name).length;
}
function addCategory(state, type, name, emoji) {
  if (type !== 'food' && type !== 'ready') return false;
  const trimmed = String(name || '').trim();
  if (!trimmed || trimmed.length > 8) return false;
  if (catList(state, type).some((c) => c.name === trimmed)) return false;
  state.categories[type] = [...catList(state, type), { name: trimmed, emoji: emoji || '🍽️' }];
  return true;
}
function deleteCategory(state, type, name) {
  if (type !== 'food' && type !== 'ready') return null;
  const current = catList(state, type);
  if (current.length <= 1 || !current.some((c) => c.name === name)) return null;
  const remaining = current.filter((c) => c.name !== name);
  let fallback;
  if (type === 'food') {
    fallback = remaining.find((c) => c.name === '其他')?.name || remaining[0]?.name;
  } else {
    fallback = remaining.find((c) => c.name === '零食')?.name || remaining[0]?.name;
  }
  if (!fallback) return null;
  state.categories[type] = remaining;
  (state.items[type] || []).forEach((item) => {
    if (item.category === name) {
      item.category = fallback;
      delete item.priority;
    }
  });
  return fallback;
}

// ---------- 状态 ----------
function mkItem(name, category, qty, unit, days, location) {
  return {
    id: uid(), name, category, qty, unit,
    boughtAt: daysAgoISO(days), location,
    createdAt: Date.now() - days * 86400000,
  };
}
const mkCond = (name) => ({ id: uid(), name, createdAt: Date.now() + Math.random() });

function seedState() {
  return {
    v: 2,
    categories: {
      food: C.DEFAULT_CATS.food.map((c) => ({ ...c })),
      ready: C.DEFAULT_CATS.ready.map((c) => ({ ...c })),
    },
    items: {
      food: [
        mkItem('西兰花', '蔬菜', 1, '份', 2, '冷藏'),
        mkItem('五花肉', '肉类', 1, '份', 12, '冷冻'),
        mkItem('鸡蛋', '蛋奶', 8, '个', 5, '冷藏'),
        mkItem('剩米饭', '剩菜', 1, '份', 2, '冷藏'),
        mkItem('牛奶', '蛋奶', 1, '盒', 6, '冷藏'),
        mkItem('番茄', '蔬菜', 3, '个', 1, '常温'),
        mkItem('鸡胸肉', '肉类', 1, '块', 20, '冷冻'),
        mkItem('土豆', '蔬菜', 4, '个', 9, '常温'),
        mkItem('生菜', '蔬菜', 1, '把', 1, '冷藏'),
        mkItem('香菇', '蔬菜', 1, '盒', 3, '冷藏'),
      ],
      ready: [
        mkItem('酸奶', '零食', 2, '盒', 3, '冷藏'),
        mkItem('薯片', '零食', 1, '袋', 8, '常温'),
        mkItem('巧克力', '零食', 1, '块', 30, '常温'),
        mkItem('苹果', '水果', 3, '个', 6, '冷藏'),
        mkItem('蓝莓', '水果', 1, '盒', 2, '冷藏'),
      ],
      condiment: ['生抽', '老抽', '食盐', '白糖', '食用油', '蚝油', '料酒', '陈醋', '黑胡椒', '蒜蓉辣酱', '豆瓣酱'].map(mkCond),
    },
    settings: { ...C.DEFAULT_SETTINGS },
    sort: {
      food: { ...C.DEFAULT_SORTS.food },
      ready: { ...C.DEFAULT_SORTS.ready },
      condiment: { ...C.DEFAULT_SORTS.condiment },
    },
    prefs: { hintDismissed: false },
  };
}

function loadState() {
  try {
    const raw = wx.getStorageSync(C.STORAGE_KEY);
    if (!raw || !raw.items || !Array.isArray(raw.items.food)) return seedState();
    const base = seedState();
    return {
      ...base,
      ...raw,
      v: 2,
      categories: normalizeCategories(raw.categories),
      items: {
        food: Array.isArray(raw.items.food) ? raw.items.food : [],
        ready: Array.isArray(raw.items.ready) ? raw.items.ready : [],
        condiment: Array.isArray(raw.items.condiment) ? raw.items.condiment : [],
      },
      settings: { ...base.settings, ...(raw.settings || {}) },
      sort: { ...base.sort, ...(raw.sort || {}) },
      prefs: { ...base.prefs, ...(raw.prefs || {}) },
    };
  } catch (e) {
    return seedState();
  }
}
function saveState(state) {
  try { wx.setStorageSync(C.STORAGE_KEY, state); } catch (e) { /* ignore */ }
}

// ---------- 派生 ----------
function shelfLife(item) {
  const table = C.SHELF_LIFE[item.category] || C.SHELF_LIFE['其他'];
  return table[item.location] || table['冷藏'];
}
function freshness(item) {
  const d = daysSince(item.boughtAt);
  const limit = shelfLife(item);
  const ratio = limit > 0 ? d / limit : 0;
  if (ratio >= 0.7) return 'urgent';
  if (ratio >= 0.5) return 'soon';
  if (ratio >= 0.3) return 'watch';
  if (ratio >= 0.12) return 'normal';
  return 'calm';
}
function levelFromScore(score) {
  return score >= 85 ? '紧急' : score >= 65 ? '尽快' : score >= 45 ? '留意' : score >= 25 ? '正常' : '可缓';
}
function levelClass(level) {
  if (level === '紧急') return 'urgent';
  if (level === '尽快') return 'soon';
  if (level === '留意') return 'watch';
  if (level === '正常') return 'normal';
  return 'calm';
}
function daysText(item) {
  const d = daysSince(item.boughtAt);
  return d === 0 ? '今天放入' : `已放 ${d} 天`;
}

function sortedItems(state, tab) {
  const list = [...(state.items[tab] || [])];
  const config = state.sort[tab] || { key: 'days', dir: 'asc' };
  const sign = config.dir === 'desc' ? -1 : 1;
  list.sort((a, b) => {
    let r = 0;
    if (config.key === 'priority') {
      const pa = a.priority && Number.isFinite(a.priority.score) ? a.priority.score : null;
      const pb = b.priority && Number.isFinite(b.priority.score) ? b.priority.score : null;
      if (pa === null && pb === null) r = 0;
      else if (pa === null) r = 1;
      else if (pb === null) r = -1;
      else r = pb - pa;
      return (r || String(a.name).localeCompare(String(b.name), 'zh')) * sign;
    }
    if (config.key === 'location') r = (C.LOCS.indexOf(a.location) < 0 ? 9 : C.LOCS.indexOf(a.location)) - (C.LOCS.indexOf(b.location) < 0 ? 9 : C.LOCS.indexOf(b.location));
    else if (config.key === 'category') r = catOrder(state, tab, a.category) - catOrder(state, tab, b.category);
    else if (config.key === 'days') r = daysSince(a.boughtAt) - daysSince(b.boughtAt);
    else if (config.key === 'name') r = String(a.name).localeCompare(String(b.name), 'zh');
    else if (config.key === 'order') r = (a.createdAt || 0) - (b.createdAt || 0);
    if (r === 0) r = String(a.name).localeCompare(String(b.name), 'zh');
    return r * sign;
  });
  return list;
}
function sortSummary(state, tab) {
  const cur = state.sort[tab] || C.DEFAULT_SORTS[tab];
  const opt = (C.SORT_OPTIONS[tab] || []).find((o) => o.key === cur.key);
  return `${opt ? opt.label : '按名称'} · ${cur.dir === 'desc' ? '倒序' : '顺序'}`;
}
function groupItems(list, key) {
  const groups = [];
  for (const item of list) {
    const k = key === 'location' ? item.location : item.category;
    let group = groups.find((g) => g.key === k);
    if (!group) {
      group = { key: k, items: [] };
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}
function findItem(state, id) {
  for (const tab of C.TAB_KEYS) {
    const item = (state.items[tab] || []).find((x) => x.id === id);
    if (item) return { item, tab, index: state.items[tab].indexOf(item) };
  }
  return null;
}
function removeItem(state, id) {
  const found = findItem(state, id);
  if (!found) return null;
  const { tab } = found;
  const [item] = state.items[tab].splice(found.index, 1);
  return { item, tab, index: found.index };
}
function restoreItem(state, tab, index, item) {
  const list = state.items[tab];
  if (!list || !item) return;
  list.splice(Math.min(index, list.length), 0, item);
}
function syncPriorities(state, results, source) {
  let n = 0;
  for (const p of results) {
    const found = findItem(state, p.id);
    if (!found || found.tab === 'condiment') continue;
    found.item.priority = {
      level: p.level, score: p.score, reason: p.reason, action: p.action, source, at: Date.now(),
    };
    n += 1;
  }
  return n;
}

// ---------- 本地存储建议 ----------
function mockStorage(name) {
  const rules = [
    { re: /冰淇淋|雪糕|速冻|汤圆|饺子|冰棒|冻/, loc: '冷冻', reason: '冷冻才能抑制变质' },
    { re: /鱼|虾|蟹|贝|牛肉|羊肉|猪肉|鸡肉|鸭肉|排骨|五花|鸡翅|鸡腿|培根|香肠|肉/, loc: '冷冻', reason: '生鲜肉类冷冻更耐久' },
    { re: /牛奶|酸奶|芝士|黄油|奶油|豆腐|豆干|鸡蛋|鸭蛋|剩|沙拉|生菜|菠菜|西兰花|菜|蘑菇|菇|草莓|蓝莓|葡萄|樱桃|蛋糕|火腿|米饭/, loc: '冷藏', reason: '易腐食材适合冷藏' },
    { re: /土豆|洋葱|大蒜|姜|南瓜|红薯|山药|番茄|西红柿|黄瓜|茄子|青椒|苹果|橙|柠檬|香蕉|牛油果|面包|蜂蜜|酱油|醋|油|盐|糖|零食|薯片|饼干|巧克力|坚果/, loc: '常温', reason: '阴凉干燥处常温即可' },
  ];
  for (const rule of rules) {
    if (rule.re.test(name)) return { location: rule.loc, reason: rule.reason };
  }
  return { location: '冷藏', reason: '把握不大，冷藏并尽快吃掉' };
}
function localInferCategory(state, name, type) {
  const names = catNames(state, type);
  const pick = (candidates, fallback) => {
    for (const c of candidates) {
      if (names.includes(c)) return c;
    }
    if (names.includes(fallback)) return fallback;
    return names[0] || fallback;
  };
  if (type === 'ready') {
    if (/果|莓|橙|梨|桃|蕉|葡萄|西瓜|苹果|柠檬|芒果/.test(name)) return pick(['水果'], '零食');
    return pick(['零食'], '水果');
  }
  if (/蛋|奶|芝士|黄油|酸奶/.test(name)) return pick(['蛋奶'], '其他');
  if (/鱼|虾|蟹|贝|鱿鱼|海鲜/.test(name)) return pick(['海鲜'], '其他');
  if (/肉|排骨|鸡|鸭|牛|羊|猪|培根|香肠/.test(name)) return pick(['肉类'], '其他');
  if (/豆腐|豆干|豆浆|腐竹|豆皮/.test(name)) return pick(['豆制品'], '其他');
  if (/剩/.test(name)) return pick(['剩菜'], '其他');
  if (/饭|面|馒头|饼|粥|面包|米/.test(name)) return pick(['主食'], '其他');
  if (/菜|瓜|茄|椒|菇|笋|豆芽|土豆|洋葱|萝卜|玉米|西兰花|菠菜|生菜|蘑菇|香菇|番茄|黄瓜/.test(name)) return pick(['蔬菜'], '其他');
  return pick(['其他'], '其他');
}
function localUnitFor(name) {
  return /蛋|苹果|橙|梨|桃|蕉|柠檬|芒果/.test(name) ? '个' : '份';
}
function localStorageOptions(name, recommended) {
  let pairs;
  if (/鱼|虾|蟹|贝|鱿鱼|海鲜/.test(name)) {
    pairs = [['冷藏', '1-2 天内吃掉'], ['冷冻', '长期保存 1-3 个月']];
  } else if (/肉|排骨|鸡|鸭|牛|羊|猪|培根|香肠/.test(name)) {
    pairs = [['冷藏', '1-3 天内吃掉'], ['冷冻', '长期保存 1-3 个月']];
  } else if (/蛋|奶|芝士|黄油|酸奶|豆腐/.test(name)) {
    pairs = [['冷藏', '冷藏，开封后 3-7 天内吃完']];
  } else if (/菜|瓜|茄|椒|菇|笋|土豆|洋葱|萝卜|玉米|西兰花|菠菜|生菜|蘑菇|香菇/.test(name)) {
    pairs = [['冷藏', '3-7 天内吃完'], ['常温', '1-2 天内吃掉']];
  } else if (/果|莓|橙|梨|桃|蕉|葡萄|西瓜|苹果|柠檬|芒果/.test(name)) {
    pairs = [['冷藏', '5-10 天内吃完'], ['常温', '2-5 天内吃掉']];
  } else if (/零食|薯片|饼干|巧克力|坚果/.test(name)) {
    pairs = [['常温', '阴凉干燥处保存'], ['冷藏', '夏天冷藏更耐放']];
  } else if (/饭|面|馒头|饼|粥|面包|米/.test(name)) {
    pairs = [['冷藏', '2-3 天内吃完'], ['冷冻', '长期保存']];
  } else {
    pairs = [['冷藏', '3-7 天内吃完'], ['常温', '1-2 天内吃掉']];
  }
  const options = [];
  const seen = new Set();
  for (const [loc, scenario] of pairs) {
    if (seen.has(loc)) continue;
    seen.add(loc);
    options.push({ location: loc, scenario, recommended: loc === recommended });
  }
  if (!options.some((o) => o.location === recommended)) {
    options.unshift({ location: recommended, scenario: '按需选择，适合尽快食用', recommended: true });
  }
  if (!options.some((o) => o.recommended)) options[0].recommended = true;
  return options;
}
function localDraft(state, name, type) {
  const category = localInferCategory(state, name, type);
  const suggested = mockStorage(name).location;
  const options = localStorageOptions(name, suggested);
  const location = (options.find((o) => o.recommended) || options[0] || { location: suggested }).location;
  return { name, category, qty: 1, unit: localUnitFor(name), location, storageOptions: options, source: 'mock' };
}

// ---------- 本地优先级 ----------
function mockPriority(items) {
  return items.map((it) => {
    const limit = shelfLife(it);
    const d = daysSince(it.boughtAt);
    const remaining = limit > 0 ? clamp((limit - d) / limit, 0, 1) : 0;
    let score = Math.round(100 * (1 - Math.pow(remaining, 1.15)));
    if (/海鲜|鱼|虾|蟹|贝/.test(it.name)) score = Math.min(100, score + 10);
    if (it.category === '剩菜') score = Math.min(100, score + 8);
    if (it.category === '肉类' && it.location === '冷藏') score = Math.min(100, score + 6);
    const level = levelFromScore(score);
    const left = Math.max(0, limit - d);
    return {
      id: it.id, name: it.name, category: it.category, location: it.location, days: d,
      score, level,
      reason: `${it.location}的${it.category}通常可放约 ${limit} 天，已放 ${d} 天`,
      action: level === '紧急' ? '今天吃掉，或立刻分装冷冻' : level === '尽快' ? '这一两天安排掉' : `还能放约 ${left} 天`,
    };
  }).sort((a, b) => b.score - a.score);
}

// ---------- 本地菜谱 ----------
const RECIPES = [
  {
    name: '番茄炒蛋', needs: [['番茄', '西红柿'], ['蛋']], summary: '酸甜软嫩，厨房新手也能一次成功',
    time: '10 分钟', difficulty: '简单', extras: ['小葱'],
    steps: ['番茄切块，鸡蛋加少许盐打散。', '热锅倒油，倒入蛋液炒到刚凝固就盛出。', '下番茄中火炒出汁水，加半勺糖提鲜。', '倒回鸡蛋翻炒均匀，撒葱花出锅。'],
    tip: '蛋液里加一勺清水，炒出来更蓬松。',
  },
  {
    name: '青椒肉丝', needs: [['青椒', '尖椒', '彩椒'], ['肉']], summary: '大火快炒，脆嫩又不柴',
    time: '15 分钟', difficulty: '简单', extras: ['淀粉'],
    steps: ['肉切丝，加生抽、淀粉抓匀腌 5 分钟。', '青椒去籽切丝，蒜切末。', '热锅宽油，下肉丝滑散至变色盛出。', '爆香蒜末，下青椒大火炒 1 分钟，倒回肉丝。', '加盐和少许生抽翻匀，立刻出锅。'],
    tip: '肉丝腌一下再炒，口感嫩很多。',
  },
  {
    name: '土豆炖牛肉', needs: [['土豆'], ['牛肉']], summary: '一锅炖到软烂，汤汁拌饭',
    time: '60 分钟', difficulty: '中等', extras: ['胡萝卜', '洋葱'],
    steps: ['牛肉切块冷水下锅焯去血沫。', '热锅炒香葱姜，下牛肉翻炒，加生抽和老抽上色。', '加热水没过牛肉，小火炖 40 分钟。', '下土豆块再炖 15 分钟，加盐收汁。'],
    tip: '一定要加热水，冷水会让肉变紧。',
  },
  {
    name: '蒜蓉西兰花', needs: [['西兰花', '花菜']], summary: '清爽解腻，五分钟上桌',
    time: '10 分钟', difficulty: '简单', extras: ['蒜'],
    steps: ['西兰花掰小朵，盐水泡 5 分钟后冲净。', '水开加几滴油，焯 40 秒捞出。', '热锅下蒜末爆香，倒入西兰花大火炒。', '加盐和少许蚝油翻匀出锅。'],
    tip: '焯水时加油，颜色会更翠绿。',
  },
  {
    name: '香菇滑鸡', needs: [['香菇', '蘑菇', '菇'], ['鸡']], summary: '菌菇的鲜全渗进鸡肉里',
    time: '25 分钟', difficulty: '简单', extras: ['姜'],
    steps: ['鸡腿肉切块，加生抽、料酒、淀粉腌 10 分钟。', '香菇切片，姜蒜切末。', '热锅爆香姜蒜，下鸡块煎至微黄。', '加香菇翻炒，淋少许水焖 8 分钟，收汁。'],
    tip: '用鸡腿肉比鸡胸更嫩。',
  },
  {
    name: '可乐鸡翅', needs: [['鸡翅']], summary: '甜咸油亮，小朋友最爱',
    time: '30 分钟', difficulty: '简单', extras: ['可乐', '姜片'],
    steps: ['鸡翅两面划刀，冷水下锅焯水后擦干。', '少油煎至两面金黄。', '加姜片、生抽、老抽，倒入可乐没过鸡翅。', '中小火焖 15 分钟，大火收汁到浓稠。'],
    tip: '收汁时勤翻面，糖分容易糊。',
  },
  {
    name: '香煎鸡胸肉', needs: [['鸡胸']], summary: '低脂高蛋白，配沙拉刚好',
    time: '20 分钟', difficulty: '简单', extras: ['黑胡椒'],
    steps: ['鸡胸横切成两片，用刀背拍松。', '加盐、黑胡椒、少许油腌 15 分钟。', '平底锅烧热，中火每面煎 3 分钟。', '关火盖盖焖 2 分钟，静置后切片。'],
    tip: '煎完静置两分钟再切，肉汁不会流失。',
  },
  {
    name: '鸡蛋羹', needs: [['蛋']], summary: '嫩滑像布丁，一勺一个好入口',
    time: '15 分钟', difficulty: '简单', extras: ['小葱'],
    steps: ['2 个鸡蛋打散，加 1.5 倍温水和少许盐。', '过筛倒入碗中，撇去表面浮沫。', '盖上保鲜膜扎几个小孔，水开后中小火蒸 10 分钟。', '淋一勺生抽和香油，撒葱花。'],
    tip: '水和蛋液比例 1.5:1，蒸出来最嫩。',
  },
  {
    name: '酸奶水果杯', needs: [['酸奶'], ['果', '莓']], summary: '零油烟早餐，五分钟搞定',
    time: '5 分钟', difficulty: '简单', extras: [],
    steps: ['水果洗净切成小块。', '杯底铺一层酸奶，再铺水果。', '重复两层，最上面放几颗完整的果子。'],
    tip: '冷藏半小时后口感更好。',
  },
  {
    name: '蛋炒饭', needs: [['饭'], ['蛋']], summary: '剩饭的最佳归宿，粒粒分明',
    time: '12 分钟', difficulty: '简单', extras: ['小葱'],
    steps: ['隔夜饭用手抓散，鸡蛋打散。', '热锅倒油，蛋液下锅快速划散。', '倒入米饭大火翻炒到粒粒分开。', '加盐、少许生抽，撒葱花出锅。'],
    tip: '用隔夜冷饭，水分少才炒得香。',
  },
  {
    name: '火腿三明治', needs: [['面包', '吐司'], ['火腿', '蛋']], summary: '带去公司当午饭刚好',
    time: '10 分钟', difficulty: '简单', extras: ['生菜', '芝士'],
    steps: ['面包片烤到微脆。', '煎一个鸡蛋，火腿片两面煎香。', '按面包、生菜、火腿、鸡蛋的顺序叠好。', '对角切开即可。'],
    tip: '中间抹一点沙拉酱，口感更润。',
  },
  {
    name: '冬瓜排骨汤', needs: [['冬瓜'], ['排骨']], summary: '清淡鲜甜，一锅喝两顿',
    time: '70 分钟', difficulty: '中等', extras: ['姜'],
    steps: ['排骨冷水下锅焯水，冲净浮沫。', '砂锅加水和姜片，下排骨小火炖 45 分钟。', '冬瓜去皮切块，下锅再炖 20 分钟。', '加盐调味，撒葱花。'],
    tip: '盐最后放，排骨更容易炖烂。',
  },
  {
    name: '清炒时蔬', needs: [['菜', '瓜', '茄', '椒', '菇', '豆', '笋']], summary: '大火快炒，留住脆嫩和颜色',
    time: '10 分钟', difficulty: '简单', extras: ['蒜'],
    steps: ['蔬菜洗净切好，蒜切片。', '热锅冷油爆香蒜片。', '下蔬菜大火快炒 2 分钟。', '加盐调味，断生立刻出锅。'],
    tip: '全程大火，蔬菜才不会出水变软。',
  },
];

function buildMockDish(recipe, used, items, condiments, opts) {
  const extras = opts.allowExtra
    ? recipe.extras.filter((extra) => !used.some((u) => u.name.includes(extra)) && !items.some((i) => i.name.includes(extra)))
    : [];
  const usedCondiments = opts.useCondiments ? condiments.slice(0, 3).map((c) => c.name) : [];
  return {
    name: recipe.name,
    summary: recipe.summary,
    time: recipe.time,
    difficulty: recipe.difficulty,
    uses: used.map((i) => i.name),
    extras,
    condiments: usedCondiments,
    steps: recipe.steps,
    tip: recipe.tip,
  };
}
function genericDish(item, items, condiments, opts) {
  const name = item.name;
  const usedCondiments = opts.useCondiments ? condiments.slice(0, 2).map((c) => c.name) : [];
  if (item.category === '水果' || /果|莓|橙|梨|桃|蕉/.test(name)) {
    const hasYogurt = items.some((i) => i.name.includes('酸奶'));
    return {
      name: hasYogurt ? `${name}酸奶杯` : `${name}果盘`,
      summary: '把水果切一切就能上桌',
      time: '5 分钟', difficulty: '简单', uses: [name], extras: [], condiments: [],
      steps: ['水果冲洗干净，沥干水分。', '去皮去核，切成入口大小。', '装盘，喜欢的话淋酸奶或蜂蜜。'],
      tip: '切好后尽快吃，放久会氧化变色。',
    };
  }
  if (/饭|面|馒头|饼|粥/.test(name) || item.category === '主食') {
    return {
      name: /饭/.test(name) ? '家常炒饭' : `热汤${name}`,
      summary: '把主食重新变好吃',
      time: '12 分钟', difficulty: '简单', uses: [name], extras: [], condiments: usedCondiments,
      steps: ['把主食打散或切好备用。', '热锅下油，先炒香配料。', '倒入主食翻炒均匀，加盐调味。', '出锅前撒点葱花。'],
      tip: '剩饭先抓散，炒出来才不结块。',
    };
  }
  if (item.category === '肉类' || item.category === '海鲜') {
    return {
      name: `嫩煎${name}`,
      summary: '简单调味，吃食材本味',
      time: '18 分钟', difficulty: '简单', uses: [name], extras: [], condiments: usedCondiments,
      steps: [`${name}解冻后擦干表面水分。`, '加盐和黑胡椒腌 10 分钟。', '平底锅烧热，中火煎到两面金黄。', '关火静置 2 分钟后切片。'],
      tip: '下锅前一定擦干，才煎得出焦香。',
    };
  }
  return {
    name: `蒜蓉${name}`,
    summary: '家常做法，十分钟上桌',
    time: '10 分钟', difficulty: '简单', uses: [name], extras: [], condiments: usedCondiments,
    steps: [`${name}洗净切好。`, '蒜切末，热锅冷油爆香。', `下${name}大火快炒 2 分钟。`, '加盐调味，断生出锅。'],
    tip: '大火快炒，口感最脆。',
  };
}
function mockDishes(opts) {
  const items = opts.items || [];
  const condiments = opts.condiments || [];
  if (!items.length) return [];
  const output = [];
  for (const recipe of RECIPES) {
    if (output.length >= 3) break;
    const used = [];
    let ok = true;
    for (const group of recipe.needs) {
      const hit = items.find((i) => group.some((k) => i.name.includes(k)));
      if (!hit) { ok = false; break; }
      if (!used.some((u) => u.id === hit.id)) used.push(hit);
    }
    if (!ok || !used.length) continue;
    if (output.some((d) => d.name === recipe.name)) continue;
    output.push(buildMockDish(recipe, used, items, condiments, opts));
  }
  while (output.length < 3) {
    const usedNames = new Set(output.flatMap((d) => d.uses));
    const candidate = items.find((i) => !usedNames.has(i.name));
    if (!candidate) break;
    output.push(genericDish(candidate, items, condiments, opts));
  }
  if (!output.length) output.push(genericDish(items[0], items, condiments, opts));
  return output.slice(0, 3);
}

module.exports = {
  clamp, pad2, isoDate, todayISO, daysAgoISO, daysSince, sleep, uid, hexToRgba,
  normalizeCategories, catList, catNames, catInfo, catEmoji, catColor, catOrder,
  categoryItemCount, addCategory, deleteCategory,
  seedState, loadState, saveState, mkItem, mkCond,
  shelfLife, freshness, levelFromScore, levelClass, daysText,
  sortedItems, sortSummary, groupItems, findItem, removeItem, restoreItem, syncPriorities,
  mockStorage, localInferCategory, localUnitFor, localStorageOptions, localDraft,
  mockPriority, mockDishes,
};
