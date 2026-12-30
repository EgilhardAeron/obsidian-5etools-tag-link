const {installState} = require("./state.cjs");
const {Roller} = require("./roller.cjs");
const {WebIntegration} = require("./web.cjs");
const {embed} = require("./embed.cjs");
const {Plugin, Notice} = require("obsidian");
const {engine, baseUrl} = require("./engine.cjs");
const {Sidebar} = require("./sidebar.cjs");
const {Preview} = require("./preview.cjs");
const {reading, display} = require("./display.cjs");
const {live} = require("./live.cjs");

const local = "http://127.0.0.1:8768/5etools/";

const {Settings}=require("./settings.cjs");

module.exports = class TagLink extends Plugin {
  async onload() {
    const saved = await this.loadData();
    installState(this, {
      ...saved,
      tools5eUrl: baseUrl(saved?.tools5eUrl) || local,
      ignoredTags: Array.isArray(saved?.ignoredTags) ? saved.ignoredTags.filter(x => typeof x === "string") : [],
      mode: saved?.mode === "link" ? "link" : "webviewer"
    });
    this.engine = engine(RENDERER_SCRIPTS, this.settings.tools5eUrl, this.settings.ignoredTags);
    this.provider = new (require("./provider.cjs").Provider)(this, async url => (await require("obsidian").requestUrl({url})).json);
    this.register(() => this.provider.cache.db?.then(db=>db?.close()));
    this.app.workspace.onLayoutReady?.(()=>{
      if (this.settings.autoIndex) this.provider.index().catch(error=>console.warn("5etools index",error));
    });
    this.editors=new Set();
    require("./search.cjs").installSearch(this);
    if (document.head) {
      const style=document.createElement("style");
      style.textContent=[...require("./skin.cjs").text.matchAll(/@font-face\{font-family:(Convergence|"Blambot Casual");[^}]+\}/g)]
        .map(([css,name])=>css.replace(name,name==="Convergence"?"Tools5eConvergence":"Tools5eBlambot")).join("");
      document.head.append(style);
      this.register(()=>style.remove());
    }
    this.roller = new Roller(this);
    this.web = new WebIntegration(this);
    this.registerEvent(this.app.workspace.on("layout-change", () => this.web.sync()));
    this.sidebar = new Sidebar(this);
    this.preview = new Preview(this, display);
    this.registerDomEvent(document, "keydown", event => {
      if (event.key === "Escape") this.preview.escape();
    });
    this.register(() => this.preview.dispose());
    this.app.workspace.onLayoutReady?.(() => this.preview.restore());
    this.addSettingTab(new Settings(this));
    this.registerMarkdownPostProcessor(el => reading(el, this));
    this.registerMarkdownCodeBlockProcessor("5etools", (source, el, ctx) => embed(source, el, ctx, this));
    this.registerEditorExtension(live(this));
    this.addCommand({id:"sync-data",name:"Refresh sources and index",callback:async()=>{
      if(this.settings.offline) return new Notice("Offline mode is enabled.");
      const cat=await this.provider.index(true);
      new Notice(cat.rows.length+" entries · "+this.provider.cache.errors.size+" data warnings");
    }});
    this.addCommand({id:"open-5etools", name:"Open 5etools", callback: () => this.open(this.engine.base + "index.html")});
  }

  async open(url) {
    if (this.settings.mode !== "link") {
      try {
        if (url.startsWith(this.engine.base)) {
          await this.sidebar.run(() => this.sidebar.show(url));
        } else {
          const leaf = this.app.workspace.getLeaf("tab");
          await leaf.setViewState({type:"webviewer", state:{url, navigate:true}, active:true});
          if (leaf.view.getViewType() !== "webviewer") throw Error("Web viewer disabled");
        }
        return;
      } catch (error) { console.warn("5etools viewer", error); }
      new Notice("Web viewer unavailable. Opening the link externally.");
    }
    window.open(url, "_blank", "noopener,noreferrer");
  }
};
