async function mount(parent, popup) {
  popup.setAttribute("sandbox", "allow-same-origin");
  const ready = new Promise(resolve => popup.addEventListener("load", resolve, {once:true}));
  popup.srcdoc = `<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:"><body></body>`;
  parent.append(popup);
  await ready;
}

// Use the same viewport for media queries as a full-size page. Clip hit testing
// to the actual hover, so the surrounding Markdown remains interactive.
async function card(frame, data, display, plugin, anchor, hover) {
  if (data.name) frame.dataset.rollerName = data.name;
  const doc = frame.contentDocument;
  const win = doc.defaultView;
  skin(doc,data);
  function skin(doc,data) {
    doc.head.querySelectorAll("style").forEach(node=>node.remove());
    doc.documentElement.className = data.root;
    doc.body.className = data.body;
    for (const text of data.css) {
      const style = doc.createElement("style");
      style.textContent = text;
      doc.head.append(style);
    }
  }
  function add(parent, classes, type = "div") {
    const node = doc.createElement(type);
    node.className = classes;
    parent.append(node);
    return node;
  }
  const panel = add(doc.body, "hwin ve-hwin");
  const bar = add(panel, "ve-hoverborder hoverborder hoverborder--top ve-hoverborder--top");
  const wrap = add(panel, "hwin__wrp-table ve-hwin__wrp-table");
  wrap.append(...display(doc, data, plugin, true).childNodes);
  const bottom = add(panel, "ve-hoverborder hoverborder hoverborder--btm");
  doc.addEventListener("keydown", event => {
    if (event.key === "Escape") plugin.preview.escape();
  });
  if (!anchor) {
    // Let the note own scrolling and preserve all native typography.
    Object.assign(panel.style, {position:"relative", width:"100%", maxWidth:"none", boxShadow:"none"});
    wrap.style.maxHeight = "none";
    const fit = () => {
      if (frame.isConnected) frame.style.height = Math.ceil(panel.getBoundingClientRect().height) + "px";
    };
    new win.ResizeObserver(fit).observe(panel);
    fit();
    return;
  }
  hover.attach({frame, panel, bar, bottom, wrap, anchor, data, add, skin});
}
module.exports = {card, mount};
