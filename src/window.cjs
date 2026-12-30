const {placement} = require("./geometry.cjs");
const {formatTag,scaleOf} = require("./tags.cjs");
const {Notice} = require("obsidian");

function attachWindow(manager, hover, {frame, panel, bar, bottom, wrap, anchor, data, add, skin}) {
  const doc = frame.contentDocument;
  const win = doc.defaultView;
  const {plugin, display} = manager;
  const title = add(bar, "window-title min-w-0 ve-overflow-ellipsis", "span");
  title.textContent = data.name || hover.label;
  bar.dataset.perm = "true";
  const controls = add(bar, "ve-flex ve-flex-v-center");
  const button = (name, icon, click) => {
    const el = add(controls, "ve-hwin__top-border-icon hwin__top-border-icon glyphicon glyphicon-" + icon, "span");
    el.title = name;
    el.setAttribute("role","button");
    el.setAttribute("aria-label", name);
    el.tabIndex = 0;
    el.onclick = click;
    el.onkeydown = event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        el.click();
      }
    };
    return el;
  };

  hover.panel = panel;
  let manual = hover.box || null;
  if (manual) {
    panel.style.width = manual.width+"px";
    wrap.style.height = manual.height+"px";
  }
  const saveBox = () => {
    hover.box = {x:panel.offsetLeft, y:panel.offsetTop, width:panel.offsetWidth, height:wrap.offsetHeight};
    manager.save();
  };
  const position = () => {
    if (!frame.isConnected) return;
    const w = win.innerWidth, h = win.innerHeight;
    const width = panel.offsetWidth, height = panel.offsetHeight;
    const others = [...manager.windows].filter(h=>h !== hover && h.panel).map(h=>h.panel.getBoundingClientRect());
    const {x,y} = placement(anchor,width,height,w,h,others,manual);
    panel.style.left = x+"px";
    panel.style.top = y+"px";
    frame.style.clipPath = "inset("+y+"px "+(w-x-width)+"px "+(h-y-height)+"px "+x+"px)";
  };
  const freeze = () => {
    manual = {x:panel.offsetLeft, y:panel.offsetTop};
    manager.pin(hover, true);
  };
  function drag(handle, resize) {
    handle.onpointerdown = event => {
      if (event.button !== 0 || controls.contains(event.target)) return;
      event.preventDefault();
      freeze();
      const {x,y} = manual;
      const w = panel.offsetWidth, h = wrap.offsetHeight;
      if (handle.hasPointerCapture && event.isTrusted) handle.setPointerCapture(event.pointerId);
      handle.onpointermove = move => {
        const dx = move.clientX - event.clientX, dy = move.clientY - event.clientY;
        if (resize) {
          panel.style.width = Math.max(260, Math.min(w+dx, win.innerWidth-x))+"px";
          wrap.style.height = Math.max(75, Math.min(h+dy, win.innerHeight-y-24))+"px";
        } else manual = {x:x+dx,y:y+dy};
        position();
      };
      handle.onpointerup = handle.onpointercancel = handle.onlostpointercapture = () => {
        handle.onpointermove = null;
        saveBox();
      };
    };
  }
  doc.addEventListener("pointerdown", () => manager.raise(hover), true);
  drag(bar, false);
  bottom.style.cursor = "nwse-resize";
  bottom.style.minHeight = "5px";
  bottom.title = "Drag to resize";
  drag(bottom, true);
  const minimize = () => {
    freeze();
    bar.dataset.displayTitle = String(bar.dataset.displayTitle !== "true");
    panel.classList.toggle("ve-hwin--minified", bar.dataset.displayTitle === "true");
    panel.classList.toggle("hwin--minified", bar.dataset.displayTitle === "true");
    position();
  };
  bar.ondblclick = e => { if (!controls.contains(e.target)) minimize(); };

  let request = 0;
  let cr = data.cr;
  let mode = data.fluff ? "description" : "stats";
  let rating, level;
  let current = data;
  async function change(next, index = 0) {
    freeze();
    const id = ++request;
    const media = next === "token" || next === "art";
    const meta = {...hover.meta, fluff:next === "description", cr:rating?.value, level:level?.value, kind:next, index};
    panel.style.cursor = "progress";
    try {
      const result = await plugin.sidebar.invoke(media ? "media" : "preview", meta);
      if (!frame.isConnected || id !== request) return;
      if (!result || (meta.fluff && !result.fluff)) throw Error("Unavailable");
      if (media) {
        const img = doc.createElement("img");
        img.alt = title.textContent;
        img.src = result.src;
        img.style.cssText = "display:block;max-width:100%;max-height:70vh;margin:auto";
        img.style.cursor = "zoom-in";
        img.onclick = () => {
          const zoomed = img.style.cursor === "zoom-out";
          img.style.maxWidth = zoomed ? "100%" : "none";
          img.style.maxHeight = zoomed ? "70vh" : "none";
          img.style.cursor = zoomed ? "zoom-in" : "zoom-out";
        };
        await img.decode();
        if (id !== request || !frame.isConnected) return;
        wrap.replaceChildren(img);
        if (result.count > 1) {
          const nav = add(wrap, "ve-flex ve-flex-h-center");
          for (const step of [-1,1]) {
            const arrow = add(nav,"ve-btn ve-btn-default","button");
            arrow.textContent = step === 1 ? "Next" : "Previous";
            arrow.onclick = () => change(next, (index + step + result.count) % result.count);
          }
        }
      } else {
        if (result.css!==current.css) skin(doc,result);
        const content = display(doc, result, plugin, true);
        wrap.replaceChildren(...content.childNodes);
        current = result;
        Object.assign(hover.meta,{cr:meta.cr,level:meta.level,fluff:meta.fluff});
        manager.save();
        cr = result.cr;
        if (rating) rating.value = cr;
      }
      mode = next;
      wrap.scrollTop = 0;
      position();
    } catch (error) {
      if (id !== request || !frame.isConnected) return;
      if (rating) rating.value = cr;
      if (level) level.value = current.level || "";
      new Notice("5etools — " + next + " unavailable for " + title.textContent);
    } finally {
      if (id === request) panel.style.cursor = "";
    }
  }
  if (data.summon) {
    level = add(controls,"","select");
    level.title = data.summon === "scaledspellsummon" ? "Spell level" : "Class level";
    level.style.cssText = "height:16px;font-size:11px;padding:0;line-height:1";
    level.add(new win.Option("Base",""));
    for (let i=data.minimum;i<=data.maximum;i++) level.add(new win.Option("Lv "+i, String(i)));
    level.value = data.level || "";
    level.onchange = () => change("stats");
  } else if (data.ratings?.includes(cr)) {
    rating = add(controls, "", "select");
    rating.title = "Scale challenge rating";
    rating.style.cssText = "height:16px;font-size:11px;padding:0;line-height:1";
    for (const value of data.ratings) {
      const option = add(rating, "", "option");
      option.value = value;
      option.textContent = "CR " + value + (value === data.baseCr ? " *" : "");
    }
    rating.value = cr;
    rating.onchange = () => change("stats");
  }
  const toggle = name => () => change(mode === name ? "stats" : name);
  button("Statistics", "list-alt", () => change("stats"));
  button("Description", "book", toggle("description"));
  if (plugin.settings.showImages && data.art) button("Artwork", "picture", toggle("art"));
  if (plugin.settings.showImages && data.token) button("Token", "user", toggle("token"));
  if (data.tag) {
    const insert = (block,event) => plugin.web.notes.insert(formatTag(data.tag,{scale:scaleOf(current)}),block,event);
    button("Insert tag (Ctrl to copy)", "tag", event => insert(false,event));
    button("Insert statblock (Ctrl to copy)", "th-list", event => insert(true,event));
    button("Copy tag", "copy", () => insert(false,{ctrlKey:true}));
  }
  if (hover.href) button("Open in 5etools", "new-window", () => plugin.open(hover.href));
  button("Minimize or restore", "minus", minimize);
  hover.pinButton = button("Pin", "pushpin", () => manager.pin(hover, !hover.pinned));
  manager.pin(hover, hover.pinned);
  button("Close (Ctrl to close all)", "remove", event =>
    event.ctrlKey || event.metaKey ? manager.closeAll() : manager.close(hover));
  position();
  if (hover.pinned && !hover.box) saveBox();
  new win.ResizeObserver(position).observe(panel);
  win.addEventListener("resize", position);
}
module.exports = {attachWindow};
