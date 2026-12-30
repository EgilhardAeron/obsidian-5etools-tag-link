const {JsonCache}=require("./cache.cjs");
const {Catalog,fold}=require("./catalog.cjs");
const {css}=require("./skin.cjs");

function child(base,path) {
  const url=new URL(path,base);
  if (!url.href.startsWith(base) || url.hash || url.search || /%2f|%5c/i.test(path)) throw Error("Invalid data path");
  return url.href;
}

class Provider {
  constructor(plugin,fetchJson) {
    this.plugin=plugin;
    this.engine=plugin.engine;
    this.settings=plugin.settings;
    this.base=this.engine.base;
    this.cache=new JsonCache(plugin.app.appId || plugin.app.vault?.getName(),this.settings,fetchJson);
  }
  read(path,force) {return this.cache.read(child(this.base,path),force);}
  index(force=false) {
    if(this.loading) return this.loading;
    if(this.catalog && !force) return Promise.resolve(this.catalog);
    this.loading=this.build(force).then(result=>{
      this.catalog=result;
      for(const view of this.plugin.editors || []) view.dispatch({});
      return result;
    }).finally(()=>this.loading=null);
    return this.loading;
  }
  async build(force) {
    if(force) this.cache.refreshTime=Date.now();
    this.cache.errors.clear();
    const catalog=new Catalog(this.engine.schema);
    const files=await Promise.allSettled(["search/index.json","search/index-item.json","homebrew/index.json"]
      .map((path,i)=>i===2 && !this.settings.usePreloads ? null : this.read(path,force || i===2)));
    for (const file of files.slice(0,2)) if (file.value?.x) catalog.official(file.value);
    catalog.hasOfficial=!!files[0].value?.x;
    const urls=new Set();
    for(const path of files[2].value?.toImport || []) {
      try {urls.add(child(this.base+"homebrew/",path));} catch {this.cache.errors.add("Invalid preload path");}
    }
    for (const value of this.settings.homebrewUrls) {
      try {
        const url=new URL(value);
        if (/^https?:$/.test(url.protocol) && !url.username && !url.password) urls.add(url.href);
      } catch {this.cache.errors.add("Invalid homebrew URL");}
    }
    catalog.files=0;
    const list=[...urls];
    for(let i=0;i<list.length;i+=4) {
      const batch=list.slice(i,i+4);
      const data=await Promise.allSettled(batch.map(url=>this.cache.read(url,true)));
      for(const [j,file] of data.entries()) if(file.value) {
        try {
          catalog.brew(file.value,batch[j],this.engine);
          catalog.files++;
        } catch {this.cache.errors.add("Invalid homebrew file "+new URL(batch[j]).pathname);}
      }
    }
    return catalog;
  }
  async entity(row,depth=0) {
    if (!row || depth>10) throw Error("Unresolved entity");
    const {name,prop,page,source,uid}=row;
    let entry=row.item;
    if (!entry) {
      const folder=({monster:"bestiary",spell:"spells",class:"class",classFeature:"class",subclassFeature:"class",subclass:"class"})[prop];
      let file=({skill:"skills",sense:"senses",card:"decks",itemMastery:"items-base",legendaryGroup:"bestiary/legendarygroups",facility:"bastions"})[prop] || page.replace(/\.html$/,"");
      if (folder) {
        const index=await this.read("data/"+folder+"/index.json");
        const key=folder==="class"?prop==="class"?name:uid.split("|")[1]:source;
        const path=Object.entries(index).find(([s])=>fold(s)===fold(key))?.[1];
        if (!path || !/^[\w.-]+\.json$/.test(path)) throw Error("No source file");
        file=folder+"/"+path.slice(0,-5);
      }
      const data=await this.read("data/"+file+".json");
      let items=data[prop] || [];
      if (prop==="item") items=items.concat((await this.read("data/items-base.json")).baseitem || [],data.itemGroup || []);
      entry=items.find(it=>fold(it.name)===fold(name) && fold(it.source)===fold(source) &&
        (!it.className || fold(it.className)===fold(uid.split("|")[1])) &&
        (!it.level || !/Feature$/.test(prop) || String(it.level)===uid.split("|").at(-2)) &&
        (!it.subclassShortName || fold(it.subclassShortName)===fold(uid.split("|")[3])) &&
        (!it.pantheon || fold(it.pantheon)===fold(uid.split("|")[1])) &&
        (!it.set || fold(it.set)===fold(uid.split("|")[1])));
    }
    if(!entry) throw Error("Entity missing from data");
    if(!entry._copy) return entry;
    const parent=this.catalog.named(row.tag,entry._copy.name).find(it=>fold(it.source)===fold(entry._copy.source));
    return this.engine.bridge("merge",{prop,entry,parent:await this.entity(parent,depth+1)});
  }
  async card(meta) {
    const catalog=await this.index();
    const row=catalog.find(meta);
    const entry=await this.entity(row);
    const {page,prop,name}=row;
    const references=page==="items.html"?await this.read("data/items-base.json"):undefined;
    const sources=[...catalog.sources.values()].filter(s=>s.brew).map(s=>({json:s.id,full:s.title,abbreviation:s.id}));
    const html=this.engine.bridge("render",{entry,page,prop,sources,references,base:this.base.slice(0,-1)});
    const cr=String(entry.cr?.cr ?? entry.cr ?? "");
    const spell=entry.summonedBySpellLevel!=null;
    const summon=spell || entry.summonedByClass || entry.summonedScaleByPlayerLevel;
    return {html,css,name,tag:catalog.reference(row),root:globalThis.document?.body?.classList.contains("theme-dark")?"ve-night-mode":"",body:"",local:true,
      cr,baseCr:cr,ratings:prop==="monster"?this.engine.schema.ratings:null,
      summon:summon?(spell?"scaledspellsummon":"scaledclasssummon"):null,
      minimum:spell?entry.summonedBySpellLevel:1,maximum:spell?9:20,
      token:!!(entry.hasToken || entry.token || entry.tokenUrl),art:!!(entry.hasFluffImages || entry.fluff?.images?.length)};
  }
}
module.exports={Provider,child};
