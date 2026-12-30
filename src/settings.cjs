const {PluginSettingTab,Setting,Notice}=require("obsidian");
const {baseUrl}=require("./engine.cjs");

class Settings extends PluginSettingTab {
  constructor(plugin) {
    super(plugin.app,plugin);
    this.owner=plugin;
  }
  display() {
    const el=this.containerEl;
    el.empty();
    const plugin=this.owner, settings=plugin.settings, provider=plugin.provider;
    const set=(key,value)=>{settings[key]=value;return plugin.persist();};
    const heading=title=>new Setting(el).setName(title).setHeading();
    const toggle=(key,name,desc="")=>new Setting(el).setName(name).setDesc(desc)
      .addToggle(t=>t.setValue(settings[key]).onChange(v=>set(key,v)));
    const range=(key,name,min,max,step)=>new Setting(el).setName(name)
      .addSlider(s=>s.setLimits(min,max,step).setValue(settings[key]).setDynamicTooltip().onChange(v=>set(key,v)));
    const list=(key,name,desc)=>new Setting(el).setName(name).setDesc(desc)
      .addTextArea(t=>t.setValue(settings[key].join("\n")).onChange(v=>set(key,v.split(key==="homebrewUrls"?/\n/:/[,\n]/).map(s=>s.trim()).filter(Boolean))));
    const button=(name,label,fn)=>new Setting(el).setName(name).addButton(b=>b.setButtonText(label).onClick(async()=>{
      b.setDisabled(true);
      try {await fn();this.display();} catch(err){new Notice(err.message);}
      finally {b.setDisabled(false);}
    }));
    heading("General");
    new Setting(el).setName("5etools URL").setDesc("Trusted site with access to insertion and roll controls. Reload the plugin after changing the URL or ignored tags.")
      .addText(t=>{
        t.setValue(settings.tools5eUrl);
        t.inputEl.onchange=()=>{
          const url=baseUrl(t.getValue().trim());
          if(url) set("tools5eUrl",url);
          else {t.setValue(settings.tools5eUrl);new Notice("Enter a valid HTTP or HTTPS base URL.");}
        };
      });
    new Setting(el).setName("Use core Web viewer").addToggle(t=>t.setValue(settings.mode!=="link").onChange(v=>set("mode",v?"webviewer":"link")));
    heading("Inline tags");
    toggle("inlineFonts","Use 5etools typography for inline references");
    toggle("showIcons","Show icons");
    toggle("showSources","Show source codes");
    list("ignoredTags","Ignored tags","One name per line, or comma-separated.");
    heading("Embeds");
    range("embedsWidth","Maximum width (px)",300,1200,50);
    toggle("lazyEmbeds","Load cards near the viewport");
    toggle("remoteCards","Prefer live site cards","Uses the configured Web viewer version, including its theme and fonts.");
    heading("Hover previews");
    toggle("hoverEnabled","Enable hover");
    range("hoverDelay","Delay (ms)",0,1500,20);
    toggle("showImages","Show artwork and token controls");
    toggle("rememberWindows","Restore pinned previews on startup");
    heading("Dice Roller");
    toggle("autoRoller","Reveal the roller on each roll");
    toggle("keepRolls","Save new rolls across restarts","Use Clear in a session to remove its saved history.");
    range("rollLimit","Saved rolls per session",50,2000,50);
    new Setting(el).setName("Saved macros").setDesc(Object.keys(settings.macros).join(", ") || "No macros")
      .addButton(b=>b.setButtonText("Open roller").onClick(()=>plugin.roller.send()));
    heading("Search and autocomplete");
    toggle("enableSuggest","Suggest tags while typing");
    toggle("showAliases","Include aliases");
    toggle("showHomebrew","Include homebrew in search");
    new Setting(el).setName("Preferred edition").addDropdown(d=>d.addOptions({any:"Any",2014:"2014",2024:"2024"})
      .setValue(settings.edition).onChange(v=>set("edition",v)));
    list("preferredSources","Preferred source codes","Highest priority first.");
    heading("Data and homebrew");
    toggle("autoIndex","Load index at startup");
    toggle("offline","Use cached data only","Stops data downloads and automatic viewer fallback. Explicit links still open.");
    toggle("usePreloads","Import homebrew/index.json","Refresh after changing sources.");
    list("homebrewUrls","Additional trusted JSON files","One HTTP(S) URL per line. Refresh to apply.");
    range("cacheDays","Official data cache lifetime (days)",1,30,1);
    button("Refresh sources and index","Refresh",async()=>{
      if(settings.offline) throw Error("Offline mode is enabled.");
      await provider.index(true);
    });
    button("Remove downloaded data for this vault","Clear cache",async()=>{
      await provider.cache.clear();
      provider.catalog=null;
    });
    heading("Diagnostics");
    toggle("diagnostics","Underline issues in Live Preview");
    const cat=provider.catalog;
    new Setting(el).setName("Renderer 2.37.0 · "+plugin.engine.names.length+" tags")
      .setDesc([cat?cat.rows.length+" entries · "+cat.files+" homebrew files":"Index not loaded",
        provider.lastError,...provider.cache.errors].filter(Boolean).join(" · "));
    button("Test index connection","Test",async()=>{
      if(settings.offline) throw Error("Offline mode is enabled.");
      const data=await provider.read("search/index.json",true);
      new Notice(provider.cache.errors.has("Using stale cache for "+new URL("search/index.json",provider.base).pathname)?
        "Connection failed. Cached index available.":"Index available · "+data.x.length+" records");
    });
  }
}
module.exports={Settings};
