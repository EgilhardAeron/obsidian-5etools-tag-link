const {NoteTarget} = require("./insertion.cjs");

// Executed only in the configured site. The original roller still resolves table
// effects and prompts. Transfer its finished result, never the formula to reroll.
function connect(base, channel) {
  if (!location.href.startsWith(base) || !globalThis.Renderer?.dice) return false;
  const out = document.querySelector(".rollbox .out-roll");
  if (!out) return false;
  window.__obsidian5e?.dispose();
  const emit = console.info.bind(console);
  const send = payload => emit(channel + JSON.stringify(payload));
  const style = document.createElement("style");
  style.textContent = "@layer vetools {body .rollbox:not(.rollbox-panel),body .rollbox-min{display:none!important}}";
  document.head.append(style);
  const seen = new WeakSet();
  const results = new MutationObserver(records => {
    for (const record of records) for (const node of record.addedNodes) {
      if (node.nodeType !== 1) continue;
      const items = node.matches(".out-roll-item") ? [node] : node.querySelectorAll(".out-roll-item");
      for (const item of items) {
        if (seen.has(item)) continue;
        seen.add(item);
        const name = item.closest("[data-rollbox-last-rolled-by-name]")?.dataset.rollboxLastRolledByName || document.title;
        const body = item.querySelector(":scope > div") || item;
        const parts = Array.from(body.childNodes, part => [typeof part.className === "string" ? part.className : "",part.textContent.trim()]).filter(p=>p[1]);
        if (parts.length) send({row:{name, title:item.title, parts}});
      }
    }
  });
  results.observe(out,{subtree:true,childList:true});
  async function insert(th, block, event) {
    const {page,source,hash} = th.dataset;
    try {
      const entity = await DataLoader.pCacheAndGet(page,source,hash);
      const prop = entity?.__prop || UrlUtil.PAGE_TO_PROPS[page]?.[0];
      const tag = Parser.getPropTag(prop);
      if (!entity || !tag || !Renderer.tag.TAG_LOOKUP[tag]) throw Error();
      const uid = DataUtil.proxy.getUid(prop,entity,{isMaintainCase:true,isRetainDefault:true});
      const {ctrlKey,metaKey,altKey,shiftKey} = event;
      let scale = "";
      if (tag === "creature" && location.hash.slice(1).split(",")[0] === hash && th.closest("#pagecontent")) {
        const match = /,(scaled(?:spellsummon|classsummon)?):([0-9.]+)/.exec(location.hash);
        if (match) scale = "||" + match[1] + "=" + match[2];
      }
      send({tag:"{@" + tag + " " + uid + scale + "}",block,keys:{ctrlKey,metaKey,altKey,shiftKey}});
    } catch { send({tag:"",block}); }
  }
  const selector = ":is(.stats__th-name,.ve-stats__th-name)[data-page][data-source][data-hash]";
  function decorate(root) {
    const headers = root.matches?.(selector) ? [root] : root.querySelectorAll(selector);
    for (const th of headers) {
      const host = th.querySelector(".stats__h-name,.ve-stats__h-name")?.parentElement;
      if (!host || host.querySelector(".obsidian-5e")) continue;
      for (const [block,icon,label] of [[false,"tag","Insert tag in Obsidian"],[true,"list-alt","Insert statblock in Obsidian"]]) {
        const button = document.createElement("button");
        button.className = "obsidian-5e ve-btn ve-btn-default ve-btn-xs ml-1 mb-2 ve-ml-1 ve-mb-2 ve-self-flex-end lst-is-exporting-image__hidden no-print";
        button.type = "button";
        button.title = label;
        button.setAttribute("aria-label",label);
        const glyph = document.createElement("span");
        glyph.className = "glyphicon glyphicon-"+icon;
        button.append(glyph);
        button.onclick = event => {
          event.preventDefault();
          event.stopPropagation();
          if (event.isTrusted) void insert(th, block, event);
        };
        host.append(button);
      }
    }
  }
  decorate(document);
  const headers = new MutationObserver(records => {
    for (const record of records) for (const node of record.addedNodes) {
      if (node.nodeType === 1) decorate(node);
    }
  });
  headers.observe(document.body,{subtree:true,childList:true});
  window.__obsidian5e = {dispose() {
    results.disconnect();
    headers.disconnect();
    document.querySelectorAll(".obsidian-5e").forEach(el => el.remove());
    style.remove();
    delete window.__obsidian5e;
  }};
  return true;
}

class WebIntegration {
  constructor(plugin) {
    this.plugin = plugin;
    this.notes = new NoteTarget(plugin);
    this.attached = new Map();
    plugin.registerInterval(window.setInterval(()=>this.sync(), 1000));
    plugin.register(()=>{ for (const cleanup of this.attached.values()) cleanup(); });
    this.sync();
  }
  sync() {
    const active = new Set();
    for (const leaf of this.plugin.app.workspace.getLeavesOfType("webviewer")) {
      const web = leaf.view.containerEl.querySelector("webview");
      if (!web) continue;
      active.add(web);
      if (!this.attached.has(web)) this.attach(web);
    }
    for (const [web, cleanup] of this.attached) if (!active.has(web)) cleanup();
  }
  attach(web) {
    const base = this.plugin.engine.base;
    let channel, timer, stopped = false;
    const install = async () => {
      clearTimeout(timer);
      try {
        if (stopped || !web.getURL().startsWith(base) || web.isLoadingMainFrame()) return;
        channel = "obsidian-5e-" + crypto.randomUUID() + ":";
        const ok = await web.executeJavaScript("("+connect.toString()+")(..."+JSON.stringify([base,channel])+")");
        if (!ok && !stopped && web.getURL().startsWith(base)) timer = setTimeout(install, 1200);
      } catch { /* The next page load will retry. */ }
    };
    const cleanup = () => {
      stopped = true;
      clearTimeout(timer);
      web.removeEventListener("did-finish-load",install);
      web.removeEventListener("console-message",receive);
      this.attached.delete(web);
      try {
        if (web.getURL().startsWith(base)) web.executeJavaScript("window.__obsidian5e?.dispose()").catch(()=>{});
      } catch { /* Already detached */ }
    };
    const receive = async event => {
      if (!channel || !event.message?.startsWith(channel) || !web.getURL().startsWith(base)) return;
      let msg;
      try { msg = JSON.parse(event.message.slice(channel.length)); } catch { return; }
      if (!msg || typeof msg !== "object" || event.message.length>65536) return;
      if (msg.row) {
        const {name,parts}=msg.row;
        if(typeof name!=="string" || !Array.isArray(parts) || !parts.every(part=>
          Array.isArray(part) && part.length===2 && part.every(value=>typeof value==="string"))) return;
        if (!await this.plugin.roller.send({row:msg.row})) cleanup();
      } else this.notes.insert(msg.tag, msg.block === true, msg.keys);
    };
    this.attached.set(web, cleanup);
    web.addEventListener("console-message",receive);
    web.addEventListener("did-finish-load",install);
    void install();
  }
}
module.exports = {WebIntegration};
