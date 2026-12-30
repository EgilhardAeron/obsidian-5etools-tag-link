// Store JSON only. A vault never shares its private catalogue with another vault.
class JsonCache {
  constructor(name,settings,fetchJson) {
    this.settings=settings;
    this.fetchJson=fetchJson;
    this.pending=new Map();
    this.memory=new Map();
    this.errors=new Set();
    if (typeof indexedDB !== "undefined") this.db=new Promise(resolve=>{
      const req=indexedDB.open("5etools-tag-link:"+name,1);
      req.onupgradeneeded=()=>req.result.createObjectStore("json");
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>resolve(null);
    });
  }
  async store(op,...args) {
    const db=await this.db;
    if (!db) return;
    try {
      return await new Promise((resolve,reject)=>{
        const tx=db.transaction("json",op==="get"?"readonly":"readwrite");
        const req=tx.objectStore("json")[op](...args);
        tx.oncomplete=()=>resolve(req.result);
        tx.onabort=()=>reject(tx.error);
      });
    } catch {this.errors.add("Persistent cache unavailable");}
  }
  read(url,force=false) {
    if (!this.pending.has(url)) {
      this.pending.set(url,this.load(url,force).finally(()=>this.pending.delete(url)));
    }
    return this.pending.get(url);
  }
  async load(url,force) {
    const staleBefore=this.refreshTime || 0;
    let entry=this.memory.get(url) || await this.store("get",url);
    if (!this.settings.offline && (force || !entry || entry.time<staleBefore || Date.now()-entry.time>86400000*this.settings.cacheDays)) {
      let timer;
      try {
        const data=await Promise.race([this.fetchJson(url),new Promise((_,reject)=>{
          timer=setTimeout(()=>reject(Error("Timed out")),12000);
        })]);
        if (!data || typeof data!=="object") throw Error("Invalid JSON");
        this.errors.delete("Using stale cache for "+new URL(url).pathname);
        this.errors.delete("Missing "+new URL(url).pathname);
        entry={data,time:Date.now()};
        await this.store("put",entry,url);
      } catch(error) {
        this.errors.add((entry?"Using stale cache for ":"Missing ")+new URL(url).pathname);
        if (!entry) throw error;
      } finally {clearTimeout(timer);}
    }
    if (!entry) throw Error("Not cached for offline use");
    if (this.memory.size>=48) this.memory.delete(this.memory.keys().next().value);
    this.memory.set(url,entry);
    return entry.data;
  }
  async clear() {
    await Promise.allSettled(this.pending.values());
    await this.store("clear");
    this.memory.clear();
    this.errors.clear();
  }
}
module.exports={JsonCache};
