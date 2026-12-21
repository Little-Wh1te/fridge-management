// 冰箱里剩啥？ · 常量与默认值（从网页 v0.2 移植）
const STORAGE_KEY = 'fridge-miniprogram-v2';

const TABS = {
  food: {
    key: 'food', label: '食材',
    iconOn: '/assets/icons/fridge-on.png', iconOff: '/assets/icons/fridge-off.png',
  },
  ready: {
    key: 'ready', label: '即食',
    iconOn: '/assets/icons/cookie-on.png', iconOff: '/assets/icons/cookie-off.png',
  },
  condiment: {
    key: 'condiment', label: '调料',
    iconOn: '/assets/icons/bottle-on.png', iconOff: '/assets/icons/bottle-off.png',
  },
};

const TAB_KEYS = ['food', 'ready', 'condiment'];
const LOCS = ['冷藏', '冷冻', '常温'];
const UNITS = ['份', '个', '袋', '盒', '瓶', '把', '块', '斤'];
const LOC_EMOJI = { 冷藏: '🧊', 冷冻: '❄️', 常温: '🌤️' };
const LOC_CLASS = { 冷藏: 'cold', 冷冻: 'frozen', 常温: 'room' };

const CAT_EMOJI = {
  蔬菜: '🥬', 肉类: '🥩', 海鲜: '🦐', 蛋奶: '🥚', 豆制品: '🫘',
  主食: '🍚', 剩菜: '🍱', 其他: '🍽️', 零食: '🍪', 水果: '🍎',
};
const CAT_COLORS = {
  蔬菜: '#2FA84F', 肉类: '#D8433B', 海鲜: '#0E8FA8', 蛋奶: '#B98600',
  豆制品: '#8C6B45', 主食: '#C9761B', 剩菜: '#7B7B80', 其他: '#7B7B80',
  零食: '#C9761B', 水果: '#D6336C',
};
const DEFAULT_CATS = {
  food: ['蔬菜', '肉类', '海鲜', '蛋奶', '豆制品', '主食', '剩菜', '其他'].map((name) => ({ name, emoji: CAT_EMOJI[name] })),
  ready: ['零食', '水果'].map((name) => ({ name, emoji: CAT_EMOJI[name] })),
};
const CAT_EMOJIS = ['🥬', '🥩', '🦐', '🥚', '🫘', '🍚', '🍱', '🍽️', '🍪', '🍎', '🥛', '🧀', '🍞', '🥟', '🌶️', '🍯', '🥫', '🧂', '🍤', '🥦'];

const SHELF_LIFE = {
  蔬菜: { 冷藏: 7, 冷冻: 60, 常温: 21 },
  肉类: { 冷藏: 3, 冷冻: 90, 常温: 1 },
  海鲜: { 冷藏: 2, 冷冻: 60, 常温: 1 },
  蛋奶: { 冷藏: 14, 冷冻: 30, 常温: 3 },
  豆制品: { 冷藏: 5, 冷冻: 30, 常温: 2 },
  主食: { 冷藏: 5, 冷冻: 30, 常温: 3 },
  剩菜: { 冷藏: 2, 冷冻: 30, 常温: 1 },
  水果: { 冷藏: 10, 冷冻: 60, 常温: 5 },
  零食: { 冷藏: 30, 冷冻: 120, 常温: 90 },
  其他: { 冷藏: 7, 冷冻: 60, 常温: 7 },
};

const SORT_OPTIONS = {
  food: [
    { key: 'location', label: '按存放位置' },
    { key: 'category', label: '按食材种类' },
    { key: 'days', label: '按放置天数' },
    { key: 'priority', label: '按优先程度' },
  ],
  ready: [
    { key: 'location', label: '按存放位置' },
    { key: 'category', label: '按即食分类' },
    { key: 'days', label: '按放置天数' },
    { key: 'priority', label: '按优先程度' },
  ],
  condiment: [
    { key: 'name', label: '按名称' },
    { key: 'order', label: '按添加顺序' },
  ],
};

const PROVIDERS = {
  deepseek: { label: 'DeepSeek', base: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  openai: { label: 'OpenAI', base: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  custom: { label: '自定义', base: '', model: '' },
};

const DEFAULT_SETTINGS = {
  provider: 'deepseek',
  baseUrl: PROVIDERS.deepseek.base,
  model: PROVIDERS.deepseek.model,
  apiKey: '',
};

const DEFAULT_SORTS = {
  food: { key: 'days', dir: 'asc' },
  ready: { key: 'days', dir: 'asc' },
  condiment: { key: 'name', dir: 'asc' },
};

const PRIORITY_LEVELS = ['紧急', '尽快', '留意', '正常', '可缓'];
const PRIORITY_SYSTEM = `你是冰箱食材的优先级评估助手。根据食材名称、分类、存放位置、已放天数，判断每样食材的紧急程度。
只输出 JSON 对象：{"items":[{"index":1,"level":"紧急|尽快|留意|正常|可缓","score":0,"reason":"20字以内","action":"15字以内"}]}
要求：
- score 是 0-100 的整数，越大越紧急。
- 必须为输入中的每一样食材各输出一条，index 与输入编号一致，不要遗漏。
- level 与 score 要匹配：85 以上为紧急，65-84 为尽快，45-64 为留意，25-44 为正常，25 以下为可缓。
- 参考常识：海鲜、生肉、剩菜、切开的水果和绿叶菜最容易坏；冷冻食品、干货、零食耐放；冷藏一般 3-7 天，冷冻 1-3 个月。
- action 要具体，例如「今天做掉」「今晚焯水后冷冻」。`;

const COOK_SYSTEM = `你是「冰箱里剩啥？」App 里的中餐厨师助手。根据用户现有食材，给出能立刻执行的家常菜方案。
只输出一个 JSON 对象，不要 markdown 代码块，不要任何解释。JSON 结构：
{"dishes":[{"name":"菜名","summary":"一句话卖点","time":"约 20 分钟","difficulty":"简单","uses":["用到的现有食材"],"extras":["需要额外购买的食材，没有就空数组"],"condiments":["用到的调料"],"steps":["步骤1","步骤2","步骤3"],"tip":"一条实用小贴士"}]}
硬性要求：输出 3 道菜；每道菜 3-5 步，具体可操作；如果用户不允许额外食材，extras 必须为空数组；如果用户不参考现有调料，不要依赖特定品牌调料。`;

module.exports = {
  STORAGE_KEY, TABS, TAB_KEYS, LOCS, UNITS, LOC_EMOJI, LOC_CLASS,
  CAT_EMOJI, CAT_COLORS, DEFAULT_CATS, CAT_EMOJIS, SHELF_LIFE, SORT_OPTIONS,
  PROVIDERS, DEFAULT_SETTINGS, DEFAULT_SORTS, PRIORITY_LEVELS, PRIORITY_SYSTEM,
  COOK_SYSTEM,
};
