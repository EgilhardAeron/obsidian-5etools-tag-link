const {formatTag} = require("./tags.cjs");

const fold = s => String(s || "").normalize("NFKD").replace(/\p{Mark}/gu,"").toLowerCase().replace(/[’‘]/g,"'").trim();
const keyOf = (page,hash) => fold(page)+"|"+fold(hash);
function decode(s) { try {return decodeURIComponent(s);} catch {return s;} }
const ordinary = s=>fold(s).replace(/[^\p{Letter}\p{Number}]/gu,"");
function score(text, query) {
  if (!query) return 1;
  if (text === query) return 100;
  if (text.startsWith(query)) return 80 - Math.min(20,text.length-query.length)/2;
  if (text.includes(query)) return 55;
  if (query.length < 3) return 0;
  let index = 0;
  for (const char of query) {
    index = text.indexOf(char,index);
    if (index < 0) return 0;
    index++;
  }
  return 30 * query.length/index;
}

function uidFor(prop, item) {
  const {name,source,className,classSource,shortName,subclassShortName,subclassSource,level} = item;
  switch (prop) {
    case "classFeature": return [name,className,classSource,level,source].join("|");
    case "subclassFeature": return [name,className,classSource,subclassShortName,subclassSource,level,source].join("|");
    case "subclass": return [shortName || name,className,classSource,source].join("|");
    case "deity": return [name,item.pantheon,source].join("|");
    case "card": return [name,item.set,source].join("|");
    case "book": case "adventure": return [name,item.id].join("|");
    case "itemProperty": return [item.abbreviation,source].join("|");
    default: return [name,source].join("|");
  }
}

class Catalog {
  constructor(schema) {
    this.schema=schema;
    this.rows=[];
    this.byTag=new Map();
    this.byHash=new Map();
    this.byName=new Map();
    this.sources=new Map();
    for(const [id,title] of Object.entries(schema.sources)) this.sources.set(fold(id),{id,title});
  }
  tag(prop) {return this.schema.props[prop] || prop;}
  add(row) {
    const {tag,name,source,hash}=row;
    const page = /Feature$/.test(tag)?fold(tag):this.schema.pages[tag] || tag;
    if (!name || !source || !hash || !Object.hasOwn(this.schema.pages,tag)) return;
    const key=keyOf(page,hash);
    const prev=this.byHash.get(key);
    if (prev) {
      if (prev.name !== name && !prev.aliases.includes(name)) prev.aliases.push(name);
      return;
    }
    const aliases = [...new Set((row.aliases || []).filter(a=>typeof a==="string" && a!==name))];
    const entry={...row,aliases,page,text:ordinary(name)};
    this.byHash.set(key,entry);
    this.rows.push(entry);
    for(const [map,k] of [[this.byTag,fold(tag)],[this.byName,fold(tag)+"|"+fold(name)]]) {
      if (!map.has(k)) map.set(k,[]);
      map.get(k).push(entry);
    }
    if (!this.sources.has(fold(source))) this.sources.set(fold(source),{id:source,title:source,brew:row.brew});
  }
  official(data) {
    const sources = Object.fromEntries(Object.entries(data.m.s).map(([id,index])=>[index,id]));
    for (const it of data.x) {
      const prop = it.c===21 ? "disease" : this.schema.categories[it.c];
      if (!prop || !it.n || !it.u) continue;
      const tag = this.tag(prop);
      if(!Object.hasOwn(this.schema.pages,tag)) continue;
      const source = typeof it.s==="number" ? sources[it.s] : it.s;
      if (!source) continue;
      const fields=it.u.split("_").map(decode);
      let name=it.n, uid=name+"|"+source;
      if (prop==="classFeature" || prop==="subclassFeature") {
        name=it.n.split("; ").at(-1);
        fields[0]=name;
        fields[fields.length-1]=source;
        uid=fields.join("|");
      } else if (prop==="subclass") {
        const [cls,clsSource]=it.u.split(",")[0].split("_").map(decode);
        name=it.b || it.n.split(" (")[0];
        uid=[name,cls,clsSource,source].join("|");
      } else if (prop==="card" || prop==="deity") uid=[name,fields[1],source].join("|");
      this.add({tag,prop,name,source,hash:it.u,uid,edition:it.r2 || /^X(PHB|DMG|MM)$/.test(source)?"2024":it.r || /^(PHB|DMG|MM)$/.test(source)?"2014":"",
        aliases:[it.n,it.b],pageNumber:it.p});
    }
  }
  brew(data, url, engine) {
    for(const source of data._meta?.sources || []) if(source.json)
      this.sources.set(fold(source.json),{id:source.json,title:source.full || source.json,brew:true});
    for(const [prop,items] of Object.entries(data)) {
      const tag=this.tag(prop);
      if (!Object.hasOwn(this.schema.pages,tag) || !Array.isArray(items)) continue;
      for(const item of items) {
        const name=item.name || item.abbreviation;
        const source=item.source || item.id;
        if (!name || !source) continue;
        const uid=uidFor(prop,item);
        const meta=engine.meta(tag,uid);
        const hash=tag==="adventure" || tag==="book" ? item.id : meta?.hashHover || meta?.hash;
        this.add({tag,prop,name,source,hash,uid,brew:true,url,item,aliases:[item.srd,item.basicRules,...(Array.isArray(item.alias)?item.alias:[])],
          edition:item.edition==="one"?"2024":item.edition==="classic"?"2014":"",pageNumber:item.page});
      }
    }
  }
  find(meta) {return this.byHash.get(keyOf(meta.page,meta.hash));}
  named(tag,name) {return this.byName.get(fold(tag)+"|"+fold(name)) || [];}
  search(query, tag, settings, limit=30) {
    const candidates=tag?this.byTag.get(fold(tag))||[]:this.rows;
    const q=ordinary(query);
    const results=[];
    const preferred=settings.preferredSources.map(fold);
    for(const entry of candidates) {
      if (entry.brew && !settings.showHomebrew) continue;
      let rank=score(entry.text,q), alias;
      if(settings.showAliases && q) for (const other of entry.aliases) {
        const r=score(ordinary(other),q);
        if (r>rank) {rank=r;alias=other;}
      }
      if (!rank) continue;
      if (entry.edition===settings.edition) rank+=5;
      const order=preferred.indexOf(fold(entry.source));
      if (order!==-1) rank+=10/(order+1);
      results.push({entry,alias,rank});
    }
    return results.sort((a,b)=>b.rank-a.rank || a.entry.name.localeCompare(b.entry.name)).slice(0,limit);
  }
  reference(entry,alias) {
    return formatTag("{@"+entry.tag+" "+entry.uid+"}",{alias});
  }
}
module.exports={Catalog,fold,keyOf,uidFor,score};
