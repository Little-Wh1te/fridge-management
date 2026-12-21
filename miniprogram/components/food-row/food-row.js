Component({
  properties: {
    item: { type: Object, value: {} },
    version: { type: Number, value: 0, observer() { this.closeRow(); } },
    activeId: { type: String, value: '', observer(val) { if (this.data.offset < 0 && val !== this.data.item.id) this.closeRow(); } },
  },
  data: {
    offset: 0,
    actionWidth: 180,
    dragging: false,
  },
  lifetimes: {
    attached() {
      let width = 375;
      try {
        const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
        width = info.windowWidth || width;
      } catch (e) { /* ignore */ }
      this.setData({ actionWidth: Math.round(width * 176 / 750) });
    },
  },
  methods: {
    closeRow() {
      if (this.data.offset !== 0 || this.data.dragging) {
        this.setData({ offset: 0, dragging: false });
      }
    },
    emitClose() {
      this.triggerEvent('close', { id: this.data.item.id });
    },
    onTouchStart(e) {
      if (!e.touches || !e.touches.length) return;
      this._startX = e.touches[0].clientX;
      this._startY = e.touches[0].clientY;
      this._base = this.data.offset;
      this._horizontal = null;
      this._moved = false;
      this._suppressTap = false;
      this.setData({ dragging: true });
    },
    onTouchMove(e) {
      if (!e.touches || !e.touches.length) return;
      const dx = e.touches[0].clientX - this._startX;
      const dy = e.touches[0].clientY - this._startY;
      if (this._horizontal === null) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        this._horizontal = Math.abs(dx) > Math.abs(dy);
      }
      if (!this._horizontal) return;
      this._moved = Math.abs(dx) > 6;
      const next = Math.min(0, Math.max(-this.data.actionWidth, this._base + dx));
      this.setData({ offset: next });
    },
    onTouchEnd() {
      if (this._horizontal === null) {
        this.setData({ dragging: false });
        return;
      }
      if (!this._horizontal) {
        this.setData({ dragging: false });
        return;
      }
      this._suppressTap = this._moved;
      if (this._suppressTap) {
        setTimeout(() => { this._suppressTap = false; }, 260);
      }
      const shouldOpen = this.data.offset < -this.data.actionWidth * 0.3;
      const target = shouldOpen ? -this.data.actionWidth : 0;
      this.setData({ offset: target, dragging: false });
      if (shouldOpen) {
        this.triggerEvent('open', { id: this.data.item.id });
      } else if (this._base < -1) {
        this.emitClose();
      }
    },
    onTouchCancel() {
      this.setData({ dragging: false, offset: 0 });
      this.emitClose();
    },
    onTap() {
      if (this._suppressTap) return;
      if (this.data.offset < 0) {
        this.closeRow();
        this.emitClose();
        return;
      }
      this.triggerEvent('edit', { id: this.data.item.id });
    },
    onToggle() {
      if (this.data.offset < 0) {
        this.closeRow();
        this.emitClose();
      }
      this.triggerEvent('toggle', { id: this.data.item.id });
    },
    onAction(e) {
      const action = e.currentTarget.dataset.act;
      this.setData({ offset: 0, dragging: false });
      this.triggerEvent('delete', { id: this.data.item.id, action });
    },
  },
});
