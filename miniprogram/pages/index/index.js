const C = require('../../utils/constants');
const S = require('../../utils/store');
const AI = require('../../utils/ai');

const settingsProviderList = Object.keys(C.PROVIDERS).map((key) => ({ key, label: C.PROVIDERS[key].label }));

Page({
  data: {
    statusBarHeight: 20,
    navBarHeight: 44,
    tabs: Object.values(C.TABS),
    units: C.UNITS,
    locs: C.LOCS,
    catEmojis: C.CAT_EMOJIS,
    settingsProviders: settingsProviderList,

    tab: 'food',
    tabTitle: '食材',
    subtitleMain: '',
    subtitleUrgent: 0,
    sortSummary: '',
    allSelected: false,
    showPriorityLink: false,
    showSelectAll: false,
    showAddLink: false,
    fabCount: 0,
    showCoach: false,
    groups: [],
    condiments: [],
    rowVersion: 0,
    activeSwipeId: '',
    scrollAnchor: '',
    emptyIcon: '/assets/icons/fridge-off.png',
    emptyTitle: '还没有记录',
    emptySub: '点击右上角 + 把第一样东西记进来',
    emptyAction: '添加食材',
    undo: null,

    sheet: '',
    sheetVisible: false,
    showAdd: false,
    add: {
      type: 'food', name: '', category: '', qty: 1, unit: '份', unitIndex: 0,
      date: '', location: '冷藏', storageOptions: [], note: '',
      filling: false, recognizing: false, managerOpen: false, managerName: '',
      managerEmoji: '🍽️', categories: [], managerCategories: [],
    },
    showEdit: false,
    edit: {
      id: '', tab: 'food', isCondiment: false, title: '编辑食材', name: '',
      categoryName: '', emoji: '', avatarBg: '', meta: '', location: '冷藏',
      date: '', daysHint: '', priority: null, levelClass: '',
    },
    showSort: false,
    sort: { tab: 'food', key: 'days', dir: 'asc', options: [] },
    showSettings: false,
    settings: {
      provider: 'deepseek', baseUrl: '', model: '', apiKey: '',
      showKey: false, testing: false, status: '', statusOk: false,
    },
    showPriority: false,
    priority: {
      loading: false, error: '', raw: '', source: '', sourceLabel: '',
      items: [], urgentTitle: '', urgentSub: '', synced: 0,
    },
    showCook: false,
    cook: {
      stage: 'select', title: '帮我做菜', cancelLabel: '取消',
      selected: [], selectedCount: 0, useCondiments: true, allowExtra: false,
      condimentsPreview: '', aiHint: '', loading: false, error: '', raw: '',
      source: '', sourceLabel: '', dishes: [],
    },
  },

  onLoad() {
    let statusBarHeight = 20;
    let navBarHeight = 44;
    try {
      const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      statusBarHeight = info.statusBarHeight || statusBarHeight;
      const rect = wx.getMenuButtonBoundingClientRect();
      if (rect && rect.top) {
        navBarHeight = Math.max(40, (rect.top - statusBarHeight) * 2 + rect.height);
      }
    } catch (e) { /* keep defaults */ }
    this.store = S.loadState();
    this.selection = new Set();
    this.tab = 'food';
    this._rowVersion = 0;
    this._undoTimer = null;
    this.setData({ statusBarHeight, navBarHeight });
    this.refresh();
  },

  onUnload() {
    if (this._undoTimer) clearTimeout(this._undoTimer);
  },

  // ---------- 通用 ----------
  allItems() {
    return [...(this.store.items.food || []), ...(this.store.items.ready || [])];
  },
  selectedItems() {
    return this.allItems().filter((i) => this.selection.has(i.id));
  },
  rowVM(item) {
    const state = this.store;
    const color = S.catColor(state, item.category);
    return {
      id: item.id,
      name: item.name,
      qtyText: `${item.qty}${item.unit}`,
      categoryName: item.category,
      categoryEmoji: S.catEmoji(state, item.category),
      categoryColor: color,
      categoryBg: S.hexToRgba(color, 0.14),
      location: item.location,
      locationEmoji: C.LOC_EMOJI[item.location] || '',
      locationClass: C.LOC_CLASS[item.location] || 'cold',
      daysText: S.daysText(item),
      levelClass: item.priority ? S.levelClass(item.priority.level) : S.freshness(item),
      selected: this.selection.has(item.id),
    };
  },
  refresh() {
    const state = this.store;
    const tab = this.tab;
    const isCond = tab === 'condiment';
    const items = state.items[tab] || [];
    for (const id of Array.from(this.selection)) {
      if (!S.findItem(state, id)) this.selection.delete(id);
    }
    const sorted = S.sortedItems(state, tab);
    let groups = [];
    let condiments = [];
    if (isCond) {
      condiments = sorted.map((c) => ({ id: c.id, name: c.name, avatar: String(c.name || '').slice(0, 1) }));
    } else if (sorted.length) {
      const config = state.sort[tab] || C.DEFAULT_SORTS[tab];
      const grouping = config.key === 'location' || config.key === 'category';
      if (grouping) {
        groups = S.groupItems(sorted, config.key).map((g) => ({
          key: g.key,
          title: g.key,
          count: g.items.length,
          emoji: config.key === 'location' ? (C.LOC_EMOJI[g.key] || '📦') : S.catEmoji(state, g.key),
          items: g.items.map((it) => this.rowVM(it)),
        }));
      } else {
        groups = [{ key: 'all', title: '', count: sorted.length, emoji: '', items: sorted.map((it) => this.rowVM(it)) }];
      }
    }
    this._rowVersion = (this._rowVersion || 0) + 1;
    const subtitleMain = isCond
      ? (items.length ? `共 ${items.length} 种调料` : '还没有调料')
      : (items.length ? `共 ${items.length} 种` : '还没有记录');
    const subtitleUrgent = isCond ? 0 : items.filter((i) => S.freshness(i) === 'urgent').length;
    const allSelected = items.length > 0 && items.every((i) => this.selection.has(i.id));
    const emptyAction = isCond ? '添加调料' : (tab === 'food' ? '添加食材' : '添加即食');
    this.setData({
      tab,
      tabTitle: C.TABS[tab].label,
      subtitleMain,
      subtitleUrgent,
      sortSummary: S.sortSummary(state, tab),
      allSelected,
      showPriorityLink: !isCond && items.length > 0,
      showSelectAll: !isCond && items.length > 0,
      showAddLink: isCond && items.length > 0,
      fabCount: isCond ? 0 : this.selection.size,
      showCoach: !isCond && sorted.length > 0 && !state.prefs.hintDismissed,
      groups,
      condiments,
      rowVersion: this._rowVersion,
      activeSwipeId: '',
      emptyIcon: C.TABS[tab].iconOff,
      emptyTitle: isCond ? '还没有调料' : (tab === 'food' ? '冰箱还空着' : '还没有即食'),
      emptySub: isCond ? '点「添加」记下第一瓶调料。' : '点击右上角 + 把第一样东西记进来',
      emptyAction,
    });
  },

  closeSheet(input) {
    const name = typeof input === 'string'
      ? input
      : (input && input.currentTarget && input.currentTarget.dataset ? input.currentTarget.dataset.sheet : '');
    const map = {
      add: 'showAdd', edit: 'showEdit', sort: 'showSort',
      settings: 'showSettings', priority: 'showPriority', cook: 'showCook',
    };
    if (!name) {
      this.setData({
        showAdd: false, showEdit: false, showSort: false,
        showSettings: false, showPriority: false, showCook: false,
        sheetVisible: false,
      });
      return;
    }
    const key = map[name];
    if (key) this.setData({ [key]: false, sheetVisible: false });
  },
  onSheetAfterLeave() {
    if (!this.data.sheetVisible) this.setData({ sheet: '' });
  },
  openSettingsFromSheet(e) {
    const name = e.currentTarget.dataset.sheet;
    if (name) this.closeSheet(name);
    setTimeout(() => this.openSettings(), 320);
  },

  // ---------- 顶栏 / Tab / 选择 / 删除 ----------
  onHeaderAdd() { this.openAdd(this.tab); },
  switchTab(e) {
    const key = e.currentTarget.dataset.tab;
    if (!key || key === this.tab) return;
    this.tab = key;
    this.selection.clear();
    this.refresh();
    this.setData({ scrollAnchor: '' }, () => {
      this.setData({ scrollAnchor: 'list-top' });
    });
  },
  onSelectAll() {
    const items = this.store.items[this.tab] || [];
    const ids = items.map((i) => i.id);
    const all = ids.length > 0 && ids.every((id) => this.selection.has(id));
    if (all) ids.forEach((id) => this.selection.delete(id));
    else ids.forEach((id) => this.selection.add(id));
    this.refresh();
  },
  toggleSelection(id) {
    if (this.selection.has(id)) this.selection.delete(id);
    else this.selection.add(id);
    this.refresh();
  },
  onRowToggle(e) { this.toggleSelection(e.detail.id); },
  onRowOpen(e) { this.setData({ activeSwipeId: e.detail.id }); },
  onRowClose(e) {
    if (this.data.activeSwipeId === e.detail.id) this.setData({ activeSwipeId: '' });
  },
  onRowEdit(e) {
    const found = S.findItem(this.store, e.detail.id);
    if (found) this.openEdit(found.item, found.tab);
  },
  onRowDelete(e) { this.deleteItem(e.detail.id, e.detail.action); },
  onCondimentTap(e) {
    const found = S.findItem(this.store, e.currentTarget.dataset.id);
    if (found) this.openEdit(found.item, found.tab);
  },
  dismissCoach() {
    this.store.prefs.hintDismissed = true;
    S.saveState(this.store);
    this.refresh();
  },
  deleteItem(id, action) {
    const found = S.findItem(this.store, id);
    if (!found) return;
    const { item, tab, index } = found;
    S.removeItem(this.store, id);
    this.selection.delete(id);
    S.saveState(this.store);
    this.refresh();
    const verb = action === 'eaten' ? '吃掉了' : action === 'tossed' ? '丢掉了' : '删除了';
    this.showUndo(`「${item.name}」已${verb}`, { item, tab, index, action });
  },
  showUndo(message, payload) {
    if (this._undoTimer) clearTimeout(this._undoTimer);
    this.setData({ undo: { message, ...payload } });
    this._undoTimer = setTimeout(() => {
      this.setData({ undo: null });
      this._undoTimer = null;
    }, 3600);
  },
  undoDelete() {
    const undo = this.data.undo;
    if (!undo) return;
    if (this._undoTimer) clearTimeout(this._undoTimer);
    this._undoTimer = null;
    S.restoreItem(this.store, undo.tab, undo.index, undo.item);
    S.saveState(this.store);
    this.setData({ undo: null });
    this.refresh();
    wx.showToast({ title: '已撤销', icon: 'none' });
  },
  clearUndo() {
    if (this._undoTimer) clearTimeout(this._undoTimer);
    this._undoTimer = null;
    this.setData({ undo: null });
  },

  // ---------- 添加 ----------
  openAdd(defaultType) {
    const type = defaultType || this.tab;
    const cats = S.catList(this.store, type);
    this.setData({
      showAdd: true,
      sheet: 'add',
      sheetVisible: true,
      add: {
        type,
        name: '',
        category: cats[0] ? cats[0].name : '',
        qty: 1,
        unit: '份',
        unitIndex: Math.max(0, C.UNITS.indexOf('份')),
        date: S.todayISO(),
        location: '冷藏',
        storageOptions: [],
        note: '',
        filling: false,
        recognizing: false,
        managerOpen: false,
        managerName: '',
        managerEmoji: '🍽️',
        categories: cats,
        managerCategories: [],
      },
    });
  },
  refreshAddView() {
    const add = this.data.add;
    const cats = S.catList(this.store, add.type);
    let category = add.category;
    if (!cats.some((c) => c.name === category)) category = cats[0] ? cats[0].name : '';
    const unitIndex = C.UNITS.indexOf(add.unit);
    const managerCategories = add.managerOpen
      ? cats.map((c) => ({ ...c, count: S.categoryItemCount(this.store, add.type, c.name) }))
      : [];
    this.setData({
      'add.category': category,
      'add.categories': cats,
      'add.unitIndex': unitIndex < 0 ? 0 : unitIndex,
      'add.managerCategories': managerCategories,
    });
  },
  onAddTypeTap(e) {
    const type = e.currentTarget.dataset.type;
    if (!type || type === this.data.add.type) return;
    const cats = S.catList(this.store, type);
    this.setData({
      'add.type': type,
      'add.category': cats[0] ? cats[0].name : '',
      'add.categories': cats,
      'add.qty': 1,
      'add.unit': '份',
      'add.unitIndex': Math.max(0, C.UNITS.indexOf('份')),
      'add.location': '冷藏',
      'add.storageOptions': [],
      'add.note': '',
      'add.managerOpen': false,
      'add.managerName': '',
      'add.managerEmoji': '🍽️',
      'add.managerCategories': [],
    });
  },
  onAddNameInput(e) { this.setData({ 'add.name': e.detail.value }); },
  onAddFill() {
    if (this.data.add.filling || this.data.add.recognizing) return;
    this.fillAdd(undefined, '');
  },
  decorateOptions(options) {
    return (options || []).map((o) => ({
      ...o,
      locationEmoji: C.LOC_EMOJI[o.location] || '',
      locationClass: C.LOC_CLASS[o.location] || 'cold',
    }));
  },
  applyDraft(draft) {
    const state = this.store;
    const add = this.data.add;
    const cats = S.catList(state, add.type);
    const names = cats.map((c) => c.name);
    const category = names.includes(draft.category) ? draft.category : (cats[0] ? cats[0].name : '');
    const unit = C.UNITS.includes(draft.unit) ? draft.unit : '份';
    this.setData({
      'add.name': draft.name || add.name,
      'add.category': category,
      'add.categories': cats,
      'add.qty': draft.qty,
      'add.unit': unit,
      'add.unitIndex': Math.max(0, C.UNITS.indexOf(unit)),
      'add.location': draft.location,
      'add.storageOptions': this.decorateOptions(draft.storageOptions),
      'add.note': `${draft.source === 'mock' ? '演示模式' : '大模型'}已自动填写，可修改`,
    });
  },
  async fillAdd(nameOverride, recognizedName) {
    if (this.data.add.type === 'condiment') return false;
    if (this.data.add.filling) return false;
    const name = String(nameOverride !== undefined ? nameOverride : (this.data.add.name || '')).trim();
    if (!name) {
      wx.showToast({ title: '先输入食材名称', icon: 'none' });
      return false;
    }
    this.setData({ 'add.filling': true });
    try {
      const draft = await AI.buildDraft(this.store.settings, this.store, name, this.data.add.type);
      this.applyDraft(draft);
      let note = `${draft.source === 'mock' ? '演示模式' : '大模型'}已自动填写，可修改`;
      if (recognizedName) note = `已识别为「${recognizedName}」并自动填写，可修改`;
      if (draft.fallbackError) {
        wx.showToast({ title: '大模型失败，已用本地规则', icon: 'none' });
        if (!recognizedName) note = '大模型填写失败，已用本地规则填写，可修改';
      }
      this.setData({ 'add.filling': false, 'add.note': note });
      return true;
    } catch (err) {
      this.setData({ 'add.filling': false });
      wx.showModal({ title: '帮我填失败', content: AI.humanError(err), showCancel: false });
      return false;
    }
  },
  onAddPhoto(e) {
    const source = e.currentTarget.dataset.source;
    if (this.data.add.filling || this.data.add.recognizing) return;
    if (!AI.hasKey(this.store.settings)) {
      wx.showToast({ title: '拍照识别需要先在设置里配置支持视觉的模型 API Key', icon: 'none' });
      return;
    }
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: [source === 'camera' ? 'camera' : 'album'],
      sizeType: ['compressed'],
      success: (res) => {
        const file = res.tempFiles && res.tempFiles[0];
        if (file && file.tempFilePath) this.recognizePhoto(file.tempFilePath);
      },
      fail: (err) => {
        const msg = (err && err.errMsg) || '';
        if (!/cancel/i.test(msg)) wx.showToast({ title: '打开相机/相册失败', icon: 'none' });
      },
    });
  },
  compressImage(src) {
    return new Promise((resolve) => {
      if (!wx.compressImage) return resolve(src);
      wx.compressImage({
        src,
        quality: 70,
        compressedWidth: 1024,
        success: (res) => resolve(res.tempFilePath || src),
        fail: () => resolve(src),
      });
    });
  },
  imageMime(src) {
    return new Promise((resolve) => {
      wx.getImageInfo({
        src,
        success: (res) => resolve(res.type === 'png' ? 'image/png' : 'image/jpeg'),
        fail: () => resolve('image/jpeg'),
      });
    });
  },
  readBase64(filePath) {
    return new Promise((resolve, reject) => {
      wx.getFileSystemManager().readFile({
        filePath,
        encoding: 'base64',
        success: (res) => resolve(res.data),
        fail: (err) => reject(new Error((err && err.errMsg) || '读取图片失败')),
      });
    });
  },
  async recognizePhoto(filePath) {
    if (this.data.add.recognizing) return;
    this.setData({ 'add.recognizing': true, 'add.note': '正在识别照片…' });
    try {
      const compressed = await this.compressImage(filePath);
      const mime = await this.imageMime(compressed);
      const base64 = await this.readBase64(compressed);
      const detected = await AI.recognizeFood(this.store.settings, `data:${mime};base64,${base64}`);
      this.setData({ 'add.name': detected, 'add.note': `识别到「${detected}」，正在自动填写…` });
      const ok = await this.fillAdd(detected, detected);
      this.setData({ 'add.recognizing': false });
      if (!ok) this.setData({ 'add.note': `已识别为「${detected}」，请手动填写` });
    } catch (err) {
      this.setData({ 'add.recognizing': false, 'add.note': '' });
      wx.showModal({ title: '识别失败', content: AI.humanError(err), showCancel: false });
    }
  },
  onAddLocationTap(e) {
    const loc = e.currentTarget.dataset.loc;
    if (C.LOCS.includes(loc)) this.setData({ 'add.location': loc });
  },
  onAddCategoryTap(e) { this.setData({ 'add.category': e.currentTarget.dataset.cat }); },
  onAddQtyStep(e) {
    const next = S.clamp(this.data.add.qty + Number(e.currentTarget.dataset.step || 0), 1, 99);
    this.setData({ 'add.qty': next });
  },
  onAddUnitChange(e) {
    const index = Number(e.detail.value);
    const unit = C.UNITS[index] || '份';
    this.setData({ 'add.unit': unit, 'add.unitIndex': index });
  },
  onAddDateChange(e) { this.setData({ 'add.date': e.detail.value }); },
  onAddManagerToggle() {
    const add = this.data.add;
    const open = !add.managerOpen;
    const cats = S.catList(this.store, add.type);
    this.setData({
      'add.managerOpen': open,
      'add.managerCategories': open
        ? cats.map((c) => ({ ...c, count: S.categoryItemCount(this.store, add.type, c.name) }))
        : [],
    });
  },
  onAddManagerNameInput(e) { this.setData({ 'add.managerName': e.detail.value }); },
  onAddEmojiTap(e) { this.setData({ 'add.managerEmoji': e.currentTarget.dataset.emoji }); },
  onAddCategoryAdd() {
    const add = this.data.add;
    const name = String(add.managerName || '').trim();
    if (!name) { wx.showToast({ title: '请输入分类名称', icon: 'none' }); return; }
    if (name.length > 8) { wx.showToast({ title: '分类名最多 8 个字', icon: 'none' }); return; }
    const ok = S.addCategory(this.store, add.type, name, add.managerEmoji);
    if (!ok) { wx.showToast({ title: '这个分类已经存在', icon: 'none' }); return; }
    S.saveState(this.store);
    this.setData({ 'add.category': name, 'add.managerName': '' });
    this.refresh();
    this.refreshAddView();
    wx.showToast({ title: `已新增分类「${name}」`, icon: 'none' });
  },
  onAddCategoryDelete(e) {
    const name = e.currentTarget.dataset.cat;
    const type = this.data.add.type;
    const cats = S.catList(this.store, type);
    if (cats.length <= 1) { wx.showToast({ title: '至少要保留一个分类', icon: 'none' }); return; }
    const count = S.categoryItemCount(this.store, type, name);
    wx.showModal({
      title: '删除分类？',
      content: `删除「${name}」？该分类下的 ${count} 样内容会归到「其他」或第一个分类。`,
      confirmText: '删除',
      confirmColor: '#FF3B30',
      success: (res) => {
        if (!res.confirm) return;
        const fallback = S.deleteCategory(this.store, type, name);
        if (!fallback) { wx.showToast({ title: '至少要保留一个分类', icon: 'none' }); return; }
        S.saveState(this.store);
        if (this.data.add.category === name) this.setData({ 'add.category': fallback });
        this.refresh();
        this.refreshAddView();
        wx.showToast({ title: `已删除分类「${name}」`, icon: 'none' });
      },
    });
  },
  submitAdd() {
    const add = this.data.add;
    if (add.filling || add.recognizing) {
      wx.showToast({ title: '正在填写，请稍等', icon: 'none' });
      return;
    }
    const name = String(add.name || '').trim();
    if (!name) { wx.showToast({ title: '请输入名称', icon: 'none' }); return; }
    if (add.type === 'condiment') {
      this.store.items.condiment.push(S.mkCond(name));
    } else {
      const cats = S.catList(this.store, add.type);
      const category = cats.some((c) => c.name === add.category) ? add.category : (cats[0] ? cats[0].name : '');
      if (!category) { wx.showToast({ title: '请先添加一个分类', icon: 'none' }); return; }
      this.store.items[add.type].push({
        id: S.uid(), name, category, qty: add.qty, unit: add.unit,
        boughtAt: add.date || S.todayISO(), location: add.location, createdAt: Date.now(),
      });
    }
    if (this.tab !== add.type) {
      this.tab = add.type;
      this.selection.clear();
    }
    S.saveState(this.store);
    this.refresh();
    this.closeSheet('add');
    wx.showToast({ title: `已添加「${name}」`, icon: 'none' });
  },

  // ---------- 编辑 ----------
  openEdit(item, tab) {
    const state = this.store;
    if (tab === 'condiment') {
      this.setData({
        showEdit: true,
        sheet: 'edit',
        sheetVisible: true,
        activeSwipeId: '',
        edit: {
          id: item.id, tab, isCondiment: true, title: '编辑调料', name: item.name,
          categoryName: '', emoji: '', avatarBg: '', meta: '', location: '冷藏',
          date: '', daysHint: '', priority: null, levelClass: '',
        },
      });
      return;
    }
    const color = S.catColor(state, item.category);
    const p = item.priority;
    const days = S.daysSince(item.boughtAt);
    this.setData({
      showEdit: true,
      sheet: 'edit',
      sheetVisible: true,
      activeSwipeId: '',
      edit: {
        id: item.id,
        tab,
        isCondiment: false,
        title: tab === 'food' ? '编辑食材' : '编辑即食',
        name: item.name,
        categoryName: item.category,
        emoji: S.catEmoji(state, item.category),
        avatarBg: S.hexToRgba(color, 0.14),
        meta: `${item.category} · ${item.qty}${item.unit} · 当前在${item.location}`,
        location: item.location,
        date: item.boughtAt,
        daysHint: days === 0 ? '今天开始存放' : `已放置 ${days} 天`,
        priority: p ? {
          level: p.level, reason: p.reason, action: p.action, source: p.source,
          sourceLabel: p.source === 'mock' ? '演示模式' : '大模型',
        } : null,
        levelClass: p ? S.levelClass(p.level) : '',
      },
    });
  },
  onEditCondimentNameInput(e) { this.setData({ 'edit.name': e.detail.value }); },
  onEditLocationTap(e) { this.setData({ 'edit.location': e.currentTarget.dataset.loc }); },
  onEditDateChange(e) {
    const date = e.detail.value;
    const days = S.daysSince(date);
    this.setData({
      'edit.date': date,
      'edit.daysHint': days === 0 ? '今天开始存放' : `已放置 ${days} 天`,
    });
  },
  onEditSave() {
    const edit = this.data.edit;
    const found = S.findItem(this.store, edit.id);
    if (!found) { this.closeSheet('edit'); return; }
    const { item, tab } = found;
    if (tab === 'condiment') {
      const name = String(edit.name || '').trim();
      if (!name) { wx.showToast({ title: '名称不能为空', icon: 'none' }); return; }
      item.name = name;
      S.saveState(this.store);
      this.refresh();
      this.closeSheet('edit');
      wx.showToast({ title: '已保存', icon: 'none' });
      return;
    }
    if (!edit.date) { wx.showToast({ title: '请选择开始存放时间', icon: 'none' }); return; }
    const changed = item.location !== edit.location || item.boughtAt !== edit.date;
    item.location = edit.location;
    item.boughtAt = edit.date;
    if (changed) delete item.priority;
    S.saveState(this.store);
    this.refresh();
    this.closeSheet('edit');
    wx.showToast({ title: `已更新「${item.name}」`, icon: 'none' });
  },
  onEditDelete() {
    const edit = this.data.edit;
    wx.showModal({
      title: '删除？',
      content: `「${edit.name}」会被删除，可在提示条里撤销。`,
      confirmText: '删除',
      confirmColor: '#FF3B30',
      success: (res) => {
        if (!res.confirm) return;
        this.closeSheet('edit');
        this.deleteItem(edit.id, 'delete');
      },
    });
  },

  // ---------- 排序 ----------
  openSort() {
    const tab = this.tab;
    const current = this.store.sort[tab] || C.DEFAULT_SORTS[tab];
    const evaluated = (this.store.items[tab] || []).filter((i) => i.priority).length;
    const options = (C.SORT_OPTIONS[tab] || []).map((o) => ({
      ...o,
      sub: o.key === 'priority' ? (evaluated ? `已评估 ${evaluated} 样` : '需先点「优先级」评估') : '',
    }));
    this.setData({
      showSort: true,
      sheet: 'sort',
      sheetVisible: true,
      sort: { tab, key: current.key, dir: current.dir, options },
    });
  },
  onSortKeyTap(e) { this.setData({ 'sort.key': e.currentTarget.dataset.key }); },
  onSortDirTap(e) { this.setData({ 'sort.dir': e.currentTarget.dataset.dir }); },
  onSortDone() {
    const sort = this.data.sort;
    if (sort.key === 'priority' && !(this.store.items[sort.tab] || []).some((i) => i.priority)) {
      wx.showToast({ title: '还没有评估结果，先点「优先级」', icon: 'none' });
      return;
    }
    this.store.sort[sort.tab] = { key: sort.key, dir: sort.dir };
    S.saveState(this.store);
    this.refresh();
    this.closeSheet('sort');
    const opt = (C.SORT_OPTIONS[sort.tab] || []).find((o) => o.key === sort.key);
    wx.showToast({ title: `排序：${opt ? opt.label : ''} · ${sort.dir === 'asc' ? '顺序' : '倒序'}`, icon: 'none' });
  },

  // ---------- 设置 ----------
  openSettings() {
    const s = this.store.settings || C.DEFAULT_SETTINGS;
    this.setData({
      showSettings: true,
      sheet: 'settings',
      sheetVisible: true,
      settings: {
        provider: s.provider || 'deepseek',
        baseUrl: s.baseUrl || '',
        model: s.model || '',
        apiKey: s.apiKey || '',
        showKey: false,
        testing: false,
        status: '',
        statusOk: false,
      },
    });
  },
  onSettingsProviderTap(e) {
    const key = e.currentTarget.dataset.provider;
    const preset = C.PROVIDERS[key];
    if (!preset) return;
    const patch = { 'settings.provider': key, 'settings.status': '' };
    if (preset.base) {
      patch['settings.baseUrl'] = preset.base;
      patch['settings.model'] = preset.model;
    }
    this.setData(patch);
  },
  onSettingsBaseInput(e) { this.setData({ 'settings.baseUrl': e.detail.value }); },
  onSettingsModelInput(e) { this.setData({ 'settings.model': e.detail.value }); },
  onSettingsKeyInput(e) { this.setData({ 'settings.apiKey': e.detail.value }); },
  onSettingsToggleKey() { this.setData({ 'settings.showKey': !this.data.settings.showKey }); },
  async onSettingsTest() {
    const s = this.data.settings;
    if (s.testing) return;
    if (!String(s.baseUrl || '').trim()) { this.setData({ 'settings.status': '请先填写接口地址', 'settings.statusOk': false }); return; }
    if (!String(s.apiKey || '').trim()) { this.setData({ 'settings.status': '请先填写 API Key', 'settings.statusOk': false }); return; }
    this.setData({ 'settings.testing': true, 'settings.status': '连接中…', 'settings.statusOk': false });
    try {
      const res = await AI.testConnection({
        provider: s.provider, baseUrl: s.baseUrl.trim(), model: s.model.trim(), apiKey: s.apiKey.trim(),
      });
      this.setData({ 'settings.testing': false, 'settings.status': `连接正常 · ${res}`, 'settings.statusOk': true });
    } catch (err) {
      this.setData({ 'settings.testing': false, 'settings.status': AI.humanError(err), 'settings.statusOk': false });
    }
  },
  onSettingsSave() {
    const s = this.data.settings;
    const baseUrl = String(s.baseUrl || '').trim();
    const model = String(s.model || '').trim();
    if (!baseUrl) { wx.showToast({ title: '请填写接口地址', icon: 'none' }); return; }
    if (!model) { wx.showToast({ title: '请填写模型名称', icon: 'none' }); return; }
    this.store.settings = {
      provider: s.provider,
      baseUrl,
      model,
      apiKey: String(s.apiKey || '').trim(),
    };
    S.saveState(this.store);
    this.closeSheet('settings');
    wx.showToast({ title: AI.hasKey(this.store.settings) ? '设置已保存' : '已保存 · 未填 Key 时为演示模式', icon: 'none' });
  },
  onSettingsReset() {
    wx.showModal({
      title: '恢复示例数据？',
      content: '当前食材、调料、分类、排序和设置都会被重置。',
      confirmText: '恢复',
      confirmColor: '#FF3B30',
      success: (res) => {
        if (!res.confirm) return;
        this.store = S.seedState();
        this.selection.clear();
        this.tab = 'food';
        S.saveState(this.store);
        this.refresh();
        this.closeSheet('settings');
        wx.showToast({ title: '已恢复示例数据', icon: 'none' });
      },
    });
  },

  // ---------- 优先级 ----------
  openPriority() {
    if (this.tab === 'condiment') return;
    const items = S.sortedItems(this.store, this.tab);
    if (!items.length) { wx.showToast({ title: '还没有可评估的食材', icon: 'none' }); return; }
    this.setData({
      showPriority: true,
      sheet: 'priority',
      sheetVisible: true,
      priority: {
        loading: true, error: '', raw: '', source: '', sourceLabel: '',
        items: [], urgentTitle: '', urgentSub: '', synced: 0,
      },
    });
    this.runPriority();
  },
  onPriorityAgain() {
    if (this.data.priority.loading) return;
    this.setData({
      'priority.loading': true, 'priority.error': '', 'priority.raw': '',
      'priority.items': [], 'priority.urgentTitle': '', 'priority.urgentSub': '', 'priority.synced': 0,
    });
    this.runPriority();
  },
  async runPriority() {
    const tab = this.tab;
    const items = S.sortedItems(this.store, tab);
    try {
      const res = await AI.evaluatePriority(this.store.settings, this.store, items);
      const synced = S.syncPriorities(this.store, res.items, res.source);
      S.saveState(this.store);
      this.refresh();
      const urgent = res.items.filter((i) => i.level === '紧急' || i.level === '尽快');
      const top = urgent.slice(0, 2).map((i) => i.name).join('、');
      const viewItems = res.items.map((p, idx) => {
        const color = S.catColor(this.store, p.category);
        return {
          ...p,
          rank: idx + 1,
          categoryEmoji: S.catEmoji(this.store, p.category),
          categoryBg: S.hexToRgba(color, 0.14),
          levelClass: S.levelClass(p.level),
        };
      });
      this.setData({
        priority: {
          loading: false,
          error: '',
          raw: '',
          source: res.source,
          sourceLabel: res.source === 'mock' ? '演示模式 · 本地估算' : '大模型评估',
          items: viewItems,
          urgentTitle: urgent.length ? `最该先吃：${top}` : '目前都不着急',
          urgentSub: urgent.length ? `${urgent.length} 样建议优先处理` : '按保鲜期估算，暂时没有明显风险',
          synced,
        },
      });
    } catch (err) {
      this.setData({
        priority: {
          loading: false,
          error: AI.humanError(err),
          raw: String(err && err.message ? err.message : err),
          source: '', sourceLabel: '', items: [], urgentTitle: '', urgentSub: '', synced: 0,
        },
      });
    }
  },

  // ---------- 帮我做菜 ----------
  condimentsPreview() {
    const names = (this.store.items.condiment || []).map((c) => c.name);
    if (!names.length) return '调料页还是空的';
    return `将读取：${names.slice(0, 4).join('、')}${names.length > 4 ? '…' : ''}`;
  },
  cookSelectedChips() {
    return this.selectedItems().map((i) => ({ id: i.id, name: i.name }));
  },
  updateCookChips() {
    const sel = this.selectedItems();
    this.setData({
      'cook.selected': sel.map((i) => ({ id: i.id, name: i.name })),
      'cook.selectedCount': sel.length,
      'cook.condimentsPreview': this.condimentsPreview(),
    });
  },
  openCook() {
    const sel = this.selectedItems();
    if (!sel.length) { wx.showToast({ title: '先勾选想用的食材，再点「帮我做菜」', icon: 'none' }); return; }
    this.setData({
      showCook: true,
      sheet: 'cook',
      sheetVisible: true,
      cook: {
        stage: 'select', title: '帮我做菜', cancelLabel: '取消',
        selected: sel.map((i) => ({ id: i.id, name: i.name })),
        selectedCount: sel.length, useCondiments: true, allowExtra: false,
        condimentsPreview: this.condimentsPreview(),
        aiHint: AI.hasKey(this.store.settings)
          ? '会把所选食材与偏好发给大模型，生成 3 道菜。'
          : '当前未配置 API Key，使用本地演示菜谱引擎生成建议。',
        loading: false, error: '', raw: '', source: '', sourceLabel: '', dishes: [],
      },
    });
  },
  onCookRemoveChip(e) {
    this.selection.delete(e.currentTarget.dataset.id);
    this.refresh();
    this.updateCookChips();
  },
  onCookSelectAll() {
    this.allItems().forEach((i) => this.selection.add(i.id));
    this.refresh();
    this.updateCookChips();
  },
  onCookClear() {
    this.selection.clear();
    this.refresh();
    this.updateCookChips();
  },
  onCookCondimentsChange(e) { this.setData({ 'cook.useCondiments': !!e.detail.value }); },
  onCookExtraChange(e) { this.setData({ 'cook.allowExtra': !!e.detail.value }); },
  onCookGenerate() {
    if (!this.selectedItems().length) { wx.showToast({ title: '还没有选食材', icon: 'none' }); return; }
    this.generateCook(false);
  },
  onCookAgain() {
    if (this.data.cook.loading) return;
    this.generateCook(true);
  },
  async generateCook(rerun) {
    const selected = this.selectedItems();
    if (!selected.length) { wx.showToast({ title: '还没有选食材', icon: 'none' }); return; }
    const cook = this.data.cook;
    this.setData({
      'cook.stage': 'loading', 'cook.title': '推荐菜谱', 'cook.cancelLabel': '关闭',
      'cook.loading': true, 'cook.error': '', 'cook.raw': '', 'cook.dishes': [],
      'cook.source': '', 'cook.sourceLabel': '',
    });
    try {
      const res = await AI.generateRecipes(this.store.settings, this.store, {
        items: selected,
        condiments: this.store.items.condiment || [],
        useCondiments: cook.useCondiments,
        allowExtra: cook.allowExtra,
        rerun,
      });
      this.setData({
        'cook.stage': 'result',
        'cook.loading': false,
        'cook.dishes': res.dishes,
        'cook.source': res.source,
        'cook.sourceLabel': res.source === 'mock' ? '演示模式 · 本地菜谱' : '大模型生成',
        'cook.title': '推荐菜谱',
        'cook.cancelLabel': '关闭',
      });
    } catch (err) {
      this.setData({
        'cook.stage': 'error',
        'cook.loading': false,
        'cook.error': AI.humanError(err),
        'cook.raw': String(err && err.message ? err.message : err),
        'cook.title': '推荐菜谱',
        'cook.cancelLabel': '关闭',
      });
    }
  },
});
