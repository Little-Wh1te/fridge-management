// 大模型请求与「帮我填 / 拍照识别 / 优先级 / 做菜」
const C = require('./constants');
const S = require('./store');

function hasKey(settings) {
  return Boolean(settings && settings.apiKey && String(settings.apiKey).trim());
}

function humanError(err) {
  const msg = String(err && err.message ? err.message : err);
  if (msg === 'NO_KEY') return '还没有填写 API Key';
  if (/url not in domain list|not in domain/i.test(msg)) {
    return '请求域名未配置：开发者工具可勾选「不校验合法域名」，正式版需在微信后台配置 request 合法域名';
  }
  if (/Failed to fetch|Load failed|NetworkError|Network request failed|request:fail|network/i.test(msg)) {
    return '网络请求失败，请检查网络、接口地址或小程序域名白名单';
  }
  if (/^HTTP 401/.test(msg)) return 'API Key 无效（401）';
  if (/^HTTP 403/.test(msg)) return '没有访问权限（403）';
  if (/^HTTP 404/.test(msg)) return '接口地址或模型名称不对（404）';
  if (/^HTTP 429/.test(msg)) return '请求太频繁（429），稍后再试';
  if (/模型返回/.test(msg)) return msg;
  return msg.slice(0, 160);
}

function parseJSON(text) {
  if (!text) return null;
  let t = String(text).trim();
  t = t.replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start >= 0 && end > start) t = t.slice(start, end + 1);
  try { return JSON.parse(t); } catch (e) { return null; }
}

function normalizeBase(baseUrl) {
  return String(baseUrl || '').trim().replace(/\/+$/, '');
}
function endpointOf(settings) {
  const base = normalizeBase(settings && settings.baseUrl);
  if (!base) throw new Error('未填写接口地址');
  return /\/chat\/completions$/.test(base) ? base : base + '/chat/completions';
}

function requestOnce(settings, payload) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: endpointOf(settings),
      method: 'POST',
      timeout: 60000,
      header: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + String(settings.apiKey || '').trim(),
      },
      data: payload,
      success(res) {
        let data = res.data;
        if (typeof data === 'string') {
          try { data = JSON.parse(data); } catch (e) { /* keep string */ }
        }
        resolve({ statusCode: res.statusCode, data });
      },
      fail(err) {
        reject(new Error((err && err.errMsg) || 'request:fail'));
      },
    });
  });
}

function errorDetail(data) {
  if (!data) return '';
  if (typeof data === 'string') return data.slice(0, 180);
  if (data.error && (data.error.message || data.error.code)) {
    return String(data.error.message || data.error.code).slice(0, 180);
  }
  try { return JSON.stringify(data).slice(0, 180); } catch (e) { return ''; }
}

async function chat(settings, messages, { json = false, temperature = 0.6 } = {}) {
  if (!hasKey(settings)) throw new Error('NO_KEY');
  if (!settings.baseUrl) throw new Error('未填写接口地址');
  const payload = {
    model: String(settings.model || '').trim() || 'deepseek-chat',
    messages,
    temperature,
    stream: false,
  };
  if (json) payload.response_format = { type: 'json_object' };

  let res = await requestOnce(settings, payload);
  if (res.statusCode === 400 && json) {
    delete payload.response_format;
    res = await requestOnce(settings, payload);
  }
  if (res.statusCode < 200 || res.statusCode >= 300) {
    throw new Error(`HTTP ${res.statusCode} ${errorDetail(res.data)}`.trim());
  }
  const data = res.data;
  const content = data && data.choices && data.choices[0] && data.choices[0].message
    ? data.choices[0].message.content
    : '';
  if (!content) throw new Error('模型返回为空');
  return content;
}

async function testConnection(settings) {
  const content = await chat(settings, [
    { role: 'user', content: '只回复：OK' },
  ], { json: false, temperature: 0 });
  return String(content).trim().slice(0, 60) || 'OK';
}

// ---------- 帮我填 ----------
async function llmDraft(settings, state, name, type) {
  const names = S.catNames(state, type);
  const categoryText = names.length ? names.join('、') : '其他';
  const unitText = C.UNITS.join('、');
  const system = `你是冰箱管理助手。用户要录入一样${type === 'ready' ? '即食' : '食材'}，名称是「${name}」。
只输出 JSON 对象：{"name":"规范化名称","category":"分类","quantity":1,"unit":"份","location":"冷藏","storageOptions":[{"location":"冷藏","scenario":"1-3 天内吃掉","recommended":true},{"location":"冷冻","scenario":"长期保存 1-3 个月","recommended":false}]}
要求：
- category 必须从以下分类中选一个：${categoryText}。
- quantity 为 1-99 的整数；unit 从以下单位中选一个：${unitText}。
- storageOptions 给 2-3 个，覆盖不同场景，location 不能重复，recommended 只能有一个。
- location 必须等于 recommended 为 true 的那个 location。
- scenario 用一句话说明适用场景，例如「1-3 天内吃掉」「长期保存 1-3 个月」。`;

  const content = await chat(settings, [
    { role: 'system', content: system },
    { role: 'user', content: `请帮我填写「${name}」的录入信息。` },
  ], { json: true, temperature: 0.3 });

  const obj = parseJSON(content);
  if (!obj) throw new Error('模型返回格式异常');

  const rawCategory = String(obj.category || '').trim();
  const category = names.includes(rawCategory)
    ? rawCategory
    : (names.includes('其他') ? '其他' : (names[0] || ''));
  const qty = S.clamp(Number(obj.quantity) || 1, 1, 99);
  const unit = C.UNITS.includes(String(obj.unit || '')) ? String(obj.unit) : '份';

  const options = [];
  const seen = new Set();
  for (const raw of Array.isArray(obj.storageOptions) ? obj.storageOptions : []) {
    const loc = raw && C.LOCS.includes(raw.location) ? raw.location : null;
    if (!loc || seen.has(loc)) continue;
    seen.add(loc);
    options.push({
      location: loc,
      scenario: String(raw.scenario || '按实际情况选择').slice(0, 40),
      recommended: Boolean(raw.recommended),
    });
  }
  let location = C.LOCS.includes(obj.location) ? obj.location : null;
  if (!options.length) {
    const fallbackLoc = location || S.mockStorage(name).location;
    options.push(...S.localStorageOptions(name, fallbackLoc));
    location = fallbackLoc;
  }
  if (!location || !options.some((o) => o.location === location)) {
    location = (options.find((o) => o.recommended) || options[0]).location;
  }
  return {
    name: String(obj.name || name).slice(0, 20),
    category,
    qty,
    unit,
    location,
    storageOptions: options.map((o) => ({ ...o, recommended: o.location === location })),
    source: 'llm',
  };
}

async function buildDraft(settings, state, name, type) {
  if (hasKey(settings)) {
    try {
      return await llmDraft(settings, state, name, type);
    } catch (err) {
      // 和网页版一样：失败时退到本地演示，但把失败原因带回给页面提示
      return { ...S.localDraft(state, name, type), source: 'mock', fallbackError: humanError(err) };
    }
  }
  return S.localDraft(state, name, type);
}

// ---------- 拍照识别 ----------
async function recognizeFood(settings, dataURL) {
  if (!hasKey(settings)) throw new Error('NO_KEY');
  const prompt = '这是一张食材照片。识别照片里最主要的一种食材，只输出 JSON：{"name":"食材中文名"}。如果不确定，name 输出空字符串。';
  let content;
  try {
    content = await chat(settings, [
      {
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: dataURL } },
        ],
      },
    ], { json: true, temperature: 0.2 });
  } catch (err) {
    if (/^HTTP 400/.test(String(err.message))) {
      throw new Error('当前模型可能不支持图片，请在设置里换成支持视觉的模型（如 gpt-4o-mini）');
    }
    throw err;
  }
  const obj = parseJSON(content);
  const name = obj && typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name) throw new Error('没有识别出食材，换一张照片试试');
  return name;
}

// ---------- 优先级 ----------
async function evaluatePriority(settings, state, items) {
  if (!hasKey(settings)) {
    await S.sleep(500);
    return { source: 'mock', items: S.mockPriority(items) };
  }
  const lines = items.map((it, i) => `${i + 1}. ${it.name}｜${it.category}｜${it.location}｜已放 ${S.daysSince(it.boughtAt)} 天`).join('\n');
  const content = await chat(settings, [
    { role: 'system', content: C.PRIORITY_SYSTEM },
    { role: 'user', content: `今天是 ${S.todayISO()}。\n食材列表：\n${lines}` },
  ], { json: true, temperature: 0.25 });

  const obj = parseJSON(content);
  if (!obj || !Array.isArray(obj.items) || !obj.items.length) throw new Error('模型返回格式异常');
  const byIndex = new Map();
  obj.items.forEach((x) => {
    const idx = Number(x.index);
    if (Number.isFinite(idx)) byIndex.set(idx - 1, x);
  });
  const merged = items.map((it, i) => {
    const raw = byIndex.get(i) || obj.items.find((x) => String(x.name || '').includes(it.name)) || {};
    const fallback = S.mockPriority([it])[0];
    const rawScore = Number(raw.score);
    const score = S.clamp(Math.round(Number.isFinite(rawScore) ? rawScore : (fallback ? fallback.score : 50)), 0, 100);
    const level = C.PRIORITY_LEVELS.includes(raw.level) ? raw.level : S.levelFromScore(score);
    return {
      id: it.id, name: it.name, category: it.category, location: it.location,
      days: S.daysSince(it.boughtAt), score, level,
      reason: String(raw.reason || (fallback ? fallback.reason : '')).slice(0, 60),
      action: String(raw.action || (fallback ? fallback.action : '')).slice(0, 40),
    };
  });
  merged.sort((a, b) => b.score - a.score);
  return { source: 'llm', items: merged };
}

// ---------- 做菜 ----------
function normalizeDish(d, index) {
  if (!d || typeof d !== 'object') return null;
  const arr = (v) => (Array.isArray(v) ? v.map((x) => String(x)).filter(Boolean).slice(0, 8) : v ? [String(v)] : []);
  return {
    name: String(d.name || `菜谱 ${index + 1}`).slice(0, 30),
    summary: String(d.summary || '').slice(0, 90),
    time: String(d.time || '').slice(0, 20),
    difficulty: String(d.difficulty || d.level || '').slice(0, 10),
    uses: arr(d.uses),
    extras: arr(d.extras),
    condiments: arr(d.condiments),
    steps: arr(d.steps).slice(0, 8),
    tip: String(d.tip || '').slice(0, 140),
  };
}

async function generateRecipes(settings, state, opts) {
  if (!hasKey(settings)) {
    await S.sleep(600);
    return { source: 'mock', dishes: S.mockDishes(opts) };
  }
  const names = opts.items.map((i) => `${i.name}（${i.category}，${i.qty}${i.unit}）`).join('、');
  const condText = opts.useCondiments
    ? (opts.condiments.length ? opts.condiments.map((c) => c.name).join('、') : '无')
    : '不参考现有调料';
  const userText = `现有食材：${names}\n现有调料：${condText}\n允许补充新食材：${opts.allowExtra ? '是' : '否'}\n请给出 3 道适合现在做的菜。`;
  const content = await chat(settings, [
    { role: 'system', content: C.COOK_SYSTEM },
    { role: 'user', content: userText },
  ], { json: true, temperature: opts.rerun ? 0.95 : 0.75 });
  const obj = parseJSON(content);
  if (!obj || !Array.isArray(obj.dishes) || !obj.dishes.length) throw new Error('模型返回的菜谱格式异常');
  const dishes = obj.dishes.slice(0, 4).map(normalizeDish).filter(Boolean);
  dishes.forEach((d) => {
    if (!opts.allowExtra) d.extras = [];
    if (!opts.useCondiments) d.condiments = [];
  });
  return { source: 'llm', dishes };
}

module.exports = {
  hasKey, humanError, parseJSON, chat, testConnection,
  buildDraft, recognizeFood, evaluatePriority, generateRecipes, normalizeDish,
};
