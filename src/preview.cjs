const {card, mount} = require("./card.cjs");
const {attachWindow} = require("./window.cjs");
const {Notice} = require("obsidian");

class Preview {
  constructor(plugin, display) {
    this.plugin = plugin;
    this.display = display;
    this.windows = new Set();
  }
  save() {
    if (this.disposed || !this.plugin.settings.rememberWindows) return;
    this.plugin.settings.windows = [...this.windows].filter(h=>h.pinned).map(({meta,label,href,box})=>({meta,label,href,box}));
    this.plugin.persist();
  }
  restore() {
    if (this.disposed || !this.plugin.settings.rememberWindows) return;
    for (const saved of this.plugin.settings.windows) {
      const el = document.createElement("a");
      el.textContent = saved.label;
      if (saved.href?.startsWith(this.plugin.engine.base)) el.href = saved.href;
      this.show(el,saved.meta,true,saved.box);
    }
  }
  dispose() {
    this.disposed = true;
    this.closeAll();
  }
  raise(hover) {
    if (!this.windows.delete(hover)) return;
    this.windows.add(hover);
    let z = 0;
    for (const item of this.windows) item.frame.style.zIndex = "calc(var(--layer-popover, 400) + " + (++z) + ")";
  }
  pin(hover, pinned) {
    const changed = hover.pinned !== pinned;
    hover.pinned = pinned;
    if (changed) this.save();
    if (pinned) clearTimeout(hover.timer);
    if (hover.pinButton) {
      hover.pinButton.title = pinned ? "Unpin" : "Pin";
      hover.pinButton.setAttribute("aria-pressed", String(pinned));
      hover.pinButton.style.color = pinned ? "#822000" : "";
    }
  }
  close(hover) {
    if (!this.windows.delete(hover)) return;
    clearTimeout(hover.timer);
    hover.frame.remove();
    if (hover.pinned) this.save();
    if (hover.parent && this.windows.has(hover.parent)) this.leave(hover.parent);
  }
  escape() {
    clearTimeout(this.pending);
    this.close([...this.windows].at(-1));
  }
  closeAll() {
    clearTimeout(this.pending);
    for (const hover of this.windows) this.close(hover);
  }
  leave(hover) {
    clearTimeout(hover.timer);
    if (hover.pinned || hover.inside) return;
    hover.timer = setTimeout(() => {
      if (![...this.windows].some(item => item.parent === hover)) this.close(hover);
    }, 300);
  }
  bind(el, meta) {
    el.classList.add("tools5e-reference");
    el.removeAttribute("title");
    let current, timer;
    el.addEventListener("mouseenter", event => {
      if (!this.plugin.settings.hoverEnabled || this.disposed) return;
      clearTimeout(this.pending);
      if (this.windows.has(current)) {
        clearTimeout(current.timer);
        this.raise(current);
        return;
      }
      this.pending = timer = setTimeout(() => {
        if (!this.disposed && el.isConnected) current = this.show(el, {...meta, fluff:event.ctrlKey || event.metaKey}, event.shiftKey);
      }, this.plugin.settings.hoverDelay);
    });
    el.addEventListener("mouseleave", () => {
      clearTimeout(timer);
      if (this.windows.has(current)) this.leave(current);
    });
  }
  show(el, meta, pinned, box) {
    const source = el.ownerDocument.defaultView.frameElement;
    const parent = [...this.windows].find(item => item.frame === source);
    const doc = parent || source?.classList.contains("tools5e-embed") ? source.ownerDocument : el.ownerDocument;
    const rect = el.getBoundingClientRect();
    const offset = source?.getBoundingClientRect();
    const anchor = {right:rect.right+(offset?.left || 0), left:rect.left+(offset?.left || 0), top:rect.top+(offset?.top || 0), bottom:rect.bottom+(offset?.top || 0)};
    const frame = doc.createElement("iframe");
    frame.className = "tools5e-preview";
    frame.title = el.textContent;
    const hover = {frame, parent, meta, label:el.textContent, href:el.href, pinned,
      box};
    hover.attach = parts => attachWindow(this, hover, parts);
    this.windows.add(hover);
    this.raise(hover);
    if (pinned && !box) this.save();
    frame.addEventListener("mouseenter", () => { hover.inside = true; clearTimeout(hover.timer); });
    frame.addEventListener("mouseleave", () => { hover.inside = false; this.leave(hover); });
    this.load(doc, hover, anchor);
    return hover;
  }
  async load(doc, hover, anchor) {
    try {
      const data = await this.plugin.sidebar.invoke("preview", hover.meta);
      if (!this.windows.has(hover)) return;
      if (!data?.css?.length) throw Error("Missing entity or styles");
      await mount(doc.body, hover.frame);
      if (this.windows.has(hover)) await card(hover.frame, data, this.display, this.plugin, anchor, hover);
    } catch (error) {
      if (!this.windows.has(hover)) return;
      this.close(hover);
      console.warn("5etools preview", error);
      new Notice("Preview unavailable. Check Web viewer and the 5etools source.");
    }
  }
}
module.exports = {Preview};
