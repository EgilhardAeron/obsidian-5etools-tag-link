const {parseDocument} = require("htmlparser2");
const {scan} = require("./engine.cjs");
const {display, reference} = require("./display.cjs");
const {card, mount} = require("./card.cjs");

function parseLine(text, engine) {
  const [match] = scan(text, engine);
  if (!match || match.raw !== text) return null;
  const [node] = parseDocument(match.html).children;
  return {match, meta:reference(node?.attribs || {})};
}

function embed(source, container, ctx, plugin) {
  const doc = container.ownerDocument;
  const rows = source.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (!rows.length) container.textContent = "Enter a 5etools tag, e.g. {@creature Goblin|MM}.";
  const {MarkdownRenderChild} = require("obsidian");
  const child = new MarkdownRenderChild(container);
  let disposed = false;
  child.register(() => { disposed = true; });
  ctx.addChild(child);

  for (const text of rows) {
    const row = doc.createElement("div");
    container.append(row);
    const parsed = parseLine(text, plugin.engine);
    if (!parsed) {
      row.textContent = "Expected one supported tag per line — " + text;
      continue;
    }
    const {meta, match} = parsed;
    if (!meta) {
      row.append(display(doc, match, plugin));
      continue;
    }
    async function render() {
      row.textContent = "Loading " + text + "…";
      try {
        const data = await plugin.sidebar.invoke("preview", meta);
        if (disposed) return;
        if (!data?.css?.length) throw Error("No card for " + text);
        const frame = doc.createElement("iframe");
        frame.className = "tools5e-embed";
        frame.title = text;
        frame.style.maxWidth=plugin.settings.embedsWidth+"px";
        row.replaceChildren();
        await mount(row, frame);
        if (!disposed) await card(frame, data, display, plugin);
      } catch (error) {
        if (disposed) return;
        console.warn("5etools embed", error);
        const retry = doc.createElement("button");
        retry.textContent = "Retry";
        retry.onclick = render;
        row.replaceChildren(display(doc, match, plugin), " — Card unavailable. Check Web viewer and source. ", retry);
      }
    }
    if (plugin.settings.lazyEmbeds && doc.defaultView.IntersectionObserver) {
      row.textContent=text;
      row.style.minHeight="240px";
      const observer=new doc.defaultView.IntersectionObserver(([entry])=>{
        if (!entry.isIntersecting || disposed) return;
        observer.disconnect();
        row.style.minHeight="";
        void render();
      },{rootMargin:"450px"});
      observer.observe(row);
      child.register(()=>observer.disconnect());
    } else void render();
  }
}
module.exports = {embed, parseLine};
