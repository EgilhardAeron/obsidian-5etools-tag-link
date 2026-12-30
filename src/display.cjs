const {parseDocument} = require("htmlparser2");
const {scan} = require("./engine.cjs");

const inline = new Set("span a b i s u sup sub kbd code strong em small mark".split(" "));
const quick = new Map([["skill","skills"], ["sense","vision%20and%20light"]]);

function destination(attrs, base) {
  const section = quick.get(attrs["data-vet-page"]);
  const href = section ? base + "quickreference.html#bookref-quick,2," + section : attrs.href;
  if (!href) return;
  try {
    const url = new URL(href, base);
    if (/^https?:$/.test(url.protocol) && !url.username && !url.password) return url.href;
  } catch { /* Invalid links remain plain text. */ }
}

function reference(a) {
  const page = a["data-vet-page"], source = a["data-vet-source"], hash = a["data-vet-hash"];
  if (!page || !source || !hash) return null;
  return {page, source, hash, customHashId:a["data-vet-preload-id"] || a["data-vet-custom-hash-id"]};
}

// Parse without a browser DOM. Never attach upstream event handlers or raw markup.
const block = new Set("table tr th td tbody thead tfoot caption div p ul ol li hr br h1 h2 h3 h4".split(" "));
function display(doc, match, plugin, preview = false) {
  const root = doc.createElement("span");
  root.className = "tools5e";
  if (!preview) {
    root.dataset.tag = match.raw;
    if (match.warning) {root.classList.add("tools5e-warning");root.title=match.warning;}
    if(plugin.settings?.inlineFonts) root.classList.add("tools5e-font");
    if(plugin.settings?.showIcons) {
      const icon=doc.createElement("span");
      icon.className="tools5e-icon";
      icon.textContent=({creature:"♞",spell:"✧",item:"⚔",dice:"⚄",damage:"⚄"})[match.raw.split(" ")[0].slice(2)] || "◇";
      root.append(icon);
    }
  }
  function append(parent, node) {
    if (node.type === "text") return parent.append(doc.createTextNode(node.data));
    if (node.type !== "tag" || !inline.has(node.name) && !(preview && block.has(node.name))) return;
    const a = node.attribs;
    const url = destination(a, plugin.engine.base);
    const el = doc.createElement(url ? "a" : node.name === "a" ? "span" : node.name);
    if (preview) {
      el.className = a.class || "";
      for (const key of ["data-roll-min","data-roll-max","data-rd-isroller","data-roll-name","data-roll-name-ancestor"]) {
        if (a[key] != null) el.setAttribute(key,a[key]);
      }
      for (const attr of ["rowspan","width","height","align"]) {
        if (a[attr]) el.setAttribute(attr, a[attr]);
      }
      if (a.style && !/url|@|\\/i.test(a.style)) el.style.cssText = a.style;
    }
    if (preview && /^\d{1,2}$/.test(a.colspan)) el.setAttribute("colspan", a.colspan);
    if (url) {
      el.href = url;
      el.rel = "noopener noreferrer";
      el.addEventListener("click", event => {
        if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        event.stopPropagation();
        plugin.open(url);
      });
    }
    const source = a["data-vet-source"];
    if (source) el.title = source;
    if (match.warning) el.title=match.warning;
    if (a.title && !a["data-packed-dice"] && !a["data-rd-loader-path"]) el.title = a.title;
    if (a["data-vet-entry"]) {
      try { el.title = JSON.parse(a["data-vet-entry"]).entries.join("\n"); } catch {}
    }
    const meta = reference(a);
    if (meta) plugin.preview?.bind(el, meta);
    if (a["data-packed-dice"]) {
      try {
        const entry = JSON.parse(a["data-packed-dice"]);
        if (typeof entry.toRoll === "string") {
          el.classList.add("tools5e-dice");
          el.tabIndex = 0;
          el.setAttribute("role","button");
          el.title = "Roll " + entry.toRoll + " in 5etools";
          const roll = event => {
            event.preventDefault();
            event.stopPropagation();
            const table = el.closest("th[data-rd-isroller=true]") ?
              Array.from(el.closest("table").querySelectorAll("td[data-roll-min]"), td =>
                [td.dataset.rollMin,td.dataset.rollMax,...Array.from(td.parentElement.cells).slice(1).map(cell=>cell.textContent)]) : null;
            const label = a["data-roll-name"] || el.closest("[data-roll-name-ancestor]")?.dataset.rollNameAncestor ||
              el.closest("p")?.querySelector("b, .ve-rd__h")?.textContent?.trim().replace(/[.:]$/,"");
            plugin.roller.roll({...entry,name:entry.name || label}, event, doc.defaultView?.frameElement?.dataset.rollerName, table);
          };
          el.addEventListener("click", roll);
          el.addEventListener("keydown", event => {
            if (event.key === "Enter" || event.key === " ") roll(event);
          });
        }
      } catch { /* Invalid metadata stays inert. */ }
    }
    for (const c of (a.class || "").split(/\s+/)) {
      if (/^ve-(small-caps|small|large|capitalize|dnd-font|muted|strike-double|underline-double|rd__highlight|rd__comic(?:--h[1-4]|--note)?)$/.test(c)) el.classList.add("tools5e-" + c.slice(3));
    }
    const color = /^(background-color|color): (#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})|var\(--[\w-]+\))$/i.exec(a.style);
    if (color) el.style.setProperty(color[1], color[2]);
    const font = /^font-family: '([\w -]+)'$/.exec(a.style);
    if (font) el.style.fontFamily = font[1];
    for (const child of node.children) append(el, child);
    parent.append(el);
    if (!preview && source && plugin.settings?.showSources) {
      const badge=doc.createElement("sup");
      badge.textContent=source;
      parent.append(badge);
    }
  }
  for (const node of parseDocument(match.html).children) append(root, node);
  if (!root.textContent) root.textContent = match.raw || "";
  return root;
}

function reading(element, plugin) {
  const doc = element.ownerDocument;
  const walker = doc.createTreeWalker(element, 4);
  const nodes = [];
  while (walker.nextNode()) {
    const n = walker.currentNode;
    if (/\{[@#]/.test(n.data) && !n.parentElement.closest("pre,a,script,style,textarea,svg,math,.math,.tools5e,.frontmatter,.metadata-container")) nodes.push(n);
  }
  for (const n of nodes) {
    const fragment = doc.createDocumentFragment();
    let offset = 0;
    for (const match of scan(n.data, plugin.engine)) {
      fragment.append(n.data.slice(offset, match.start), display(doc, match, plugin));
      offset = match.end;
    }
    if (!offset) continue;
    fragment.append(n.data.slice(offset));
    const code = n.parentElement;
    if (code.matches("code") && code.childNodes.length === 1 && code !== element) code.replaceWith(fragment);
    else n.replaceWith(fragment);
  }
}

module.exports = {reading, display, reference};
