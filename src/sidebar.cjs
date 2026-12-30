const {Notice} = require("obsidian");
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

// Runs inside the configured 5etools page. Never interpolate note text as code.
async function onSite(base, action, payload) {
  if (!location.href.startsWith(base) || !globalThis.Renderer?.dice?.pRollerClickUseData ||
      !globalThis.DataLoader || document.readyState !== "complete") return null;
  // Preserve the site's stylesheet order and embed its own font files.
  const sheets = Array.from(document.styleSheets, sheet => sheet.href)
    .filter(url => url?.startsWith(base + "css/"));
  const key = JSON.stringify(sheets);
  let css;
  if (action !== "media" && key !== payload.skinKey) {
    const fonts = new Map();
    const read = async url => {
      const response = await fetch(url);
      if (!response.ok) throw Error("Missing renderer asset " + url);
      return response;
    };
    const font = async url => {
      const blob = await (await read(url)).blob();
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    };
    css = await Promise.all(sheets.map(async url => {
      let text = await (await read(url)).text();
      for (const [part, path] of text.matchAll(/url\(["']?([^"')]+\.woff2(?:\?[^"')]*)?)["']?\)/gi)) {
        const href = new URL(path, url).href;
        if (!href.startsWith(base)) continue;
        if (!fonts.has(href)) fonts.set(href, font(href));
        text = text.replaceAll(part, 'url("' + await fonts.get(href) + '")');
      }
      return text;
    }));
  }
  const card = body => {
    const table = document.createElement("table");
    table.className = "ve-w-100 w-100 ve-stats stats";
    table.innerHTML = body;
    return {html:table.outerHTML, ...info, root:document.documentElement.className,
      body:document.body.className, css, key};
  };
  const {page, source, hash, fluff} = payload;
  let entity = await DataLoader.pCacheAndGet(page, source, hash);
  if (!entity) return false;
  const prop = entity.__prop || UrlUtil.PAGE_TO_PROPS[page]?.[0];
  const info = {name:entity.name, art:!!(entity.hasFluffImages || entity.fluff?.images?.length)};
  if (prop) {
    const tag = Parser.getPropTag(prop);
    if (Renderer.tag.TAG_LOOKUP[tag]) info.tag = "{@" + tag + " " + DataUtil.proxy.getUid(prop,entity,{isMaintainCase:true,isRetainDefault:true}) + "}";
  }
  const renderer = {monster:Renderer.monster, object:Renderer.object, vehicle:Renderer.vehicle}[entity.__prop];
  info.token = !!renderer?.hasToken(entity);
  if (action === "media") {
    const images = payload.kind==="token" ? [renderer.getTokenUrl(entity)] :
      (await Renderer.utils.pGetProxyFluff({entity}))?.images?.map(image=>Renderer.utils.getEntryMediaUrl(image,"href","img")) || [];
    const path = images[payload.index || 0];
    if (!path) return false;
    const url = new URL(path,base);
    if (!url.href.startsWith(base) && url.origin!=="https://5e.tools" && url.origin!=="https://etoolsimages.b-cdn.net") return false;
    const response = await fetch(url);
    if (!response.ok) return false;
    const blob = await response.blob();
    if (!blob.type.startsWith("image/") || blob.size>32000000) return false;
    const src = await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result);
      reader.onerror=reject;
      reader.readAsDataURL(blob);
    });
    return {src,count:images.length};
  }
  if (page === UrlUtil.PG_BESTIARY && ScaleCreature.isCrInScaleRange(entity)) {
    info.ratings = Parser.CRS;
    info.baseCr = String(entity.cr?.cr ?? entity.cr);
  }
  if (page === UrlUtil.PG_BESTIARY && (entity.summonedBySpellLevel != null || entity.summonedByClass || entity.summonedScaleByPlayerLevel)) {
    const spell = entity.summonedBySpellLevel != null;
    info.summon = spell ? "scaledspellsummon" : "scaledclasssummon";
    info.minimum = spell ? entity.summonedBySpellLevel : 1;
    info.maximum = spell ? 9 : 20;
    const custom = payload.customHashId && Renderer.monster.getUnpackedCustomHashId(payload.customHashId);
    info.level = payload.level ?? (spell ? custom?._scaledSpellSummonLevel : custom?._scaledClassSummonLevel);
    if (info.level >= info.minimum && info.level <= info.maximum) {
      entity = await (spell ? ScaleSpellSummonedCreature : ScaleClassSummonedCreature).scale(entity, Number(info.level));
    }
  } else if (info.ratings?.includes(payload.cr)) {
    if (payload.cr !== info.baseCr) entity = await ScaleCreature.scale(entity, Parser.crToNumber(payload.cr));
  } else if (payload.customHashId) {
    entity = await Renderer.hover.pApplyCustomHashId(page, entity, payload.customHashId);
  }
  info.cr = String(entity.cr?.cr ?? entity.cr ?? "");
  if (fluff) {
    const description = await Renderer.utils.pGetProxyFluff({entity});
    if (description?.entries?.length) {
      info.fluff = true;
      return card(Renderer.hover.getCompactRenderedFluffString(description));
    }
  }
  const render = Renderer.hover.getFnRenderCompact(page, {isStatic:true}) ||
    Renderer.hover.getFnRenderCompact("generic");
  return card(render(entity));
}

class Sidebar {
  constructor(plugin) {
    this.plugin = plugin;
    this.queue = Promise.resolve();
  }
  run(fn) {
    const task = this.queue.then(fn);
    this.queue = task.catch(() => {});
    return task;
  }
  async show(url) {
    const workspace = this.plugin.app.workspace;
    const views = workspace.getLeavesOfType("webviewer");
    if (!views.includes(this.leaf)) {
      this.leaf = views.find(leaf => leaf.getRoot() === workspace.rightSplit &&
        leaf.getViewState().state?.url?.startsWith(this.plugin.engine.base));
    }
    if (!this.leaf) {
      this.leaf = workspace.getRightLeaf(true);
      url ||= this.plugin.engine.base + "index.html";
    }
    else if (!url && this.leaf.getViewState().state?.url === this.plugin.engine.base) {
      url = this.plugin.engine.base + "index.html";
    }
    const leaf = this.leaf;
    if (!leaf) throw Error("No right sidebar");
    if (url) {
      try {
        await leaf.setViewState({type:"webviewer", state:{url, navigate:true}, active:false});
        if (leaf.view.getViewType() !== "webviewer") throw Error("Web viewer disabled");
      } catch (error) {
        if (["empty","unknown"].includes(leaf.view.getViewType())) leaf.detach();
        this.leaf = null;
        throw error;
      }
    }
    await workspace.revealLeaf(leaf);
    await leaf.loadIfDeferred?.();
    // setViewState resolves before the guest commits a navigation. Keep fast
    // successive clicks in order, even while the viewer is being attached.
    if (url && leaf.view.containerEl) {
      for(let attempt=0;attempt<60;attempt++) {
        const guest=leaf.view.containerEl.querySelector("webview");
        try {
          if (guest?.getURL().split("#")[0]===url.split("#")[0] && !guest.isLoadingMainFrame()) break;
        } catch { /* guest still attaching */ }
        await pause(80);
      }
    }
    return leaf;
  }
  async invoke(action, payload) {
    const {settings, provider}=this.plugin;
    if (action==="preview" && (!settings.remoteCards || settings.offline) &&
        !payload.fluff && !payload.cr && !payload.level && !payload.customHashId) {
      try { return await provider.card(payload); }
      catch(error) { provider.lastError=error.message; }
    }
    if (settings.offline || settings.mode==="link") throw Error("Site access disabled");

    return this.run(async () => {
      const base = this.plugin.engine.base;
      const leaf = await this.show();
      if (action === "preview") payload = {...payload, skinKey:this.skin?.key};
      const code = "(" + onSite.toString() + ")(..." + JSON.stringify([base,action,payload]) + ")";
      for (let i=0; i<100; i++) {
        const web = leaf.view.containerEl.querySelector("webview");
        let current;
        try { current = web?.getURL(); } catch { /* guest still attaching */ }
        if (current?.startsWith(base) && !web.isLoadingMainFrame()) {
          const result = await web.executeJavaScript(code);
          if (action === "preview" && result) {
            if (result.css) this.skin = {key:result.key, css:result.css};
            result.css = this.skin.css;
          }
          if (result !== null) return result;
        }
        await pause(120);
      }
      throw Error("5etools did not load in Web viewer");
    });
  }
}
module.exports = {Sidebar};
