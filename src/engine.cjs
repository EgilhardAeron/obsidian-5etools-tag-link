const vm = require("node:vm");

function baseUrl(value) {
  try {
    const url = new URL(value);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.search || url.hash) return null;
    return url.href.replace(/\/*$/, "/");
  } catch { return null; }
}

// The renderer modifies built-in prototypes. Keep those changes out of Obsidian.
function engine(scripts, base, ignored = []) {
  const ctx = vm.createContext({base}, {codeGeneration: {strings: false, wasm: false}});
  for (const script of scripts) vm.runInContext(script, ctx);
  const names = vm.runInContext(`
    globalThis.Hist = {util: {getCleanHash: hash => hash.replace(/,+/g, ",").replace(/,$/, "").toLowerCase()}};
    globalThis.BrewUtilShared = {getValidColor: value => value};
    globalThis.FontManager = {pAddFont: async () => {}};
    Renderer.get().setBaseUrl(base);
    Object.keys(Renderer.tag.TAG_LOOKUP).filter(name => name.startsWith("@") || name.startsWith("#"))
  `, ctx);
  const canonical = new Map(names.map(name => [name.toLowerCase(), name]));
  canonical.set("@monster", "@creature");
  canonical.set("@classtype", "@class");
  const skip = new Set(ignored.map(name => name.toLowerCase().replace(/^(?![@#])/, "@")));
  const render = new vm.Script("Renderer.get().render(input)");
  const cache = new Map();
  function html(raw) {
    if (cache.has(raw)) return cache.get(raw);
    let result = null;
    try {
      ctx.input = raw.replace(/\\\|/g, "|").replace(/\{([@#][\w-]+)(?=[\s}])/g, (_, key) => {
        const name = canonical.get(key.toLowerCase()) || key;
        if (skip.has(name.toLowerCase())) throw Error("Ignored");
        return "{" + name;
      });
      // Hash references are expanded by the site data loader, outside inline rendering.
      if (ctx.input.startsWith("{#")) {
        const [key, body] = ctx.input.slice(1, -1).split(/ (.*)/);
        if (!names.includes(key) || !body) return null;
        const [name, , label] = body.split("|");
        result = (label || name).replaceAll("&", "&amp;").replaceAll("<", "&lt;");
      } else result = render.runInContext(ctx, {timeout: 100});
    } catch { /* Leave unsupported or incomplete input editable. */ }
    if (cache.size >= 512) cache.delete(cache.keys().next().value);
    cache.set(raw, result);
    return result;
  }
  const schema = JSON.parse(vm.runInContext(`JSON.stringify({
    props:{...Parser.PROP_TO_TAG, legendaryGroup:"legroup", monsterFluff:"creatureFluff"},
    categories:Parser.CAT_ID_TO_PROP, sources:Parser.SOURCE_JSON_TO_FULL, ratings:Parser.CRS,
    pages:{...Object.fromEntries(Renderer.tag.TAGS.filter(t=>t.page).map(t=>[t.tagName,t.page])),
      book:"book.html",adventure:"adventure.html"}
  })`,ctx));
  const call = new vm.Script("JSON.stringify(tagLinkBridge(method, JSON.parse(payload)))");
  function bridge(method, data) {
    ctx.method=method;
    ctx.payload=JSON.stringify(data);
    try { return JSON.parse(call.runInContext(ctx, {timeout:1000})); }
    finally { ctx.payload=null; }
  }
  function meta(tag,text) {
    try { return bridge("meta",{tag:canonical.get("@"+tag.toLowerCase()) || "@"+tag,text}); }
    catch { return null; }
  }
  return {html, names, base, schema, bridge, meta, canonical, skip};
}

// Return actual offsets, including when identical tags occur on the same line.
function* scan(text, engine) {
  let depth = 0, start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\n") depth = 0;
    if (text[i] === "{" && (depth || text[i+1] === "@" || text[i+1] === "#")) {
      if (!depth++) start = i;
    } else if (text[i] === "}" && depth && !--depth) {
      if (i - start > 8192) continue;
      const raw = text.slice(start, i + 1);
      const html = engine.html(raw);
      if (html) yield {start, end: i + 1, raw, html};
    }
  }
}

module.exports = {engine, scan, baseUrl};
