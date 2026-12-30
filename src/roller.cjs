const {session, record} = require("./state.cjs");
const {ask, pick} = require("./choices.cjs");
const {ItemView, Notice} = require("obsidian");
const TYPE = "tools5e-dice";

// Runs in an opaque sandbox with only the bundled 5etools renderer.
function startRoller() {
  StorageUtil.pGet = async () => null;
  StorageUtil.pSet = async (_, macros) => report({macros});
  let sessionId;
  const dice = Renderer.dice;
  const report = data => parent.postMessage({toolsDice:data}, "*");
  const remembered = new WeakMap();
  function addRepeat(item, formula) {
    if (!formula) return;
    const repeat = document.createElement("button");
    repeat.className = "ve-btn ve-btn-default ve-btn-xs";
    repeat.title = "Roll again";
    repeat.textContent = "↻";
    repeat.onclick = () => dice.pRoll2(formula, {name:item.closest("[data-rollbox-last-rolled-by-name]")?.dataset.rollboxLastRolledByName || "Anon"});
    item.querySelector(".out-roll-item-button-wrp")?.append(repeat);
  }
  function mirror(row, restoring = false) {
    const escape = value => String(value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
    dice._checkHandleName(escape(row.name));
    const item = document.createElement("div");
    item.className = "out-roll-item";
    item.title = row.title;
    const body = document.createElement("div");
    const formula = row.formula || (row.parts.some(([cls])=>cls.includes("all-rolls")) ?
      (row.title || "").split(" — ").pop().replace(/^[^:]+: /,"") : "");
    for (const [cls, value] of row.parts) {
      if (formula && !row.parts.some(([c])=>c.includes("ve-italic")) && cls.includes("all-rolls")) {
        const expression = document.createElement("span");
        expression.className = "ve-muted ve-italic ve-small";
        expression.textContent = formula;
        body.append(expression, " ⇒ ");
      }
      const span = document.createElement("span");
      span.className = cls;
      span.textContent = value;
      body.append(span, " ");
    }
    item.append(body);
    if (formula) {
      const holder = document.createElement("div");
      holder.className = "out-roll-item-button-wrp";
      const copy = document.createElement("button");
      copy.className = "ve-btn ve-btn-default ve-btn-xs ve-btn-copy-roll";
      copy.title = "Copy to Input";
      const icon = document.createElement("span");
      icon.className = "glyphicon glyphicon-pencil";
      copy.append(icon);
      copy.onclick = () => {
        dice._iptRoll.value = formula.replaceAll(" ", "");
        dice._iptRoll.focus();
      };
      holder.append(copy);
      item.append(holder);
    }
    remembered.set(item, true);
    addRepeat(item,formula);
    if (!restoring) report({sessionId,row:{...row,formula}});
    dice._eleLastRolledBy.append(item);
    dice._scrollBottom();
  }
  window.addEventListener("load", () => {
    try {
      dice._showBox();
      const out = dice._eleOutRoll;
      new MutationObserver(records => {
        for (const change of records) for (const item of change.addedNodes) {
          if (!item.matches?.(".out-roll-item") || remembered.has(item)) continue;
          const name = item.closest("[data-rollbox-last-rolled-by-name]")?.dataset.rollboxLastRolledByName || "Anon";
          const formula = item.querySelector(".ve-italic.ve-small")?.textContent || "";
          const body = item.querySelector(":scope > div") || item;
          const parts = Array.from(body.childNodes, n => [n.className || "", n.textContent.trim()]).filter(p=>p[1]);
          addRepeat(item,formula);
          report({sessionId,row:{name,formula,title:item.title,parts}});
        }
        if (!out.childElementCount) report({sessionId,clear:true});
        const last = out.querySelector(".out-roll-wrp .out-roll-item:last-child");
        report({last:last?.textContent?.trim().slice(0,512), count:out.querySelectorAll(".out-roll-item").length});
      }).observe(out, {childList:true, subtree:true});
      window.addEventListener("message", async event => {
        if (event.source !== parent || !event.data?.toolsDice) return;
        const {row, entry, keys, name, dark} = event.data.toolsDice;
        try {
          const {restore, command, table} = event.data.toolsDice;
          if (restore) {
            sessionId = restore.id;
            dice.storage = restore.macros || {};
            dice._eleLastRolledBy = null;
            out.replaceChildren();
            for (const old of restore.rows) mirror(old, true);
            return;
          }
          const {opposed}=event.data.toolsDice;
          if (opposed) {
            if(opposed.length!==2 || opposed.some(v=>!dice.lang.getTree3(v))) throw Error("Invalid opposed rolls");
            const a=await dice.pRoll2(opposed[0],{name:"A"});
            const b=await dice.pRoll2(opposed[1],{name:"B"});
            if(Number.isFinite(a) && Number.isFinite(b)) dice._showMessage(a+" vs "+b+" — "+(a===b?"Tie":a>b?"A wins":"B wins"),{name:"Contest"});
            return;
          }
          if (command) return await dice.pRoll2(command,{name:"Anon",isUser:true});
          if (dark != null) return document.documentElement.classList.toggle("ve-night-mode", dark);
          if (row) return mirror(row);
          const target = document.createElement("span");
          target.dataset.packedDice = JSON.stringify(entry);
          target.dataset.rollNameAncestorRoller = name || "Obsidian";
          if (table) {
            const grid = document.createElement("table");
            const head = grid.createTHead().insertRow().appendChild(document.createElement("th"));
            head.dataset.rdIsroller = "true";
            head.append(target);
            const body = grid.createTBody();
            for (const [min,max,...values] of table) {
              const tr = body.insertRow();
              const td = tr.insertCell();
              td.dataset.rollMin = min;
              td.dataset.rollMax = max;
              for (const text of values) tr.insertCell().textContent = text;
            }
          }
          const click = new MouseEvent("click", {...keys, view:window, clientX:20, clientY:20});
          await dice.pRollerClickUseData(click, target);
        } catch (error) { report({error:String(error)}); }
      });
      report({ready:true});
    } catch (error) { report({error:String(error)}); }
  });
}

function rollerDocument() {
  const nonce = crypto.randomUUID();
  const script = code => '<script nonce="'+nonce+'">'+code.replace(/<\/script/gi,"<\\/script")+'</script>';
  return `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; font-src data:; img-src data:">
    <title>Obsidian</title><style>${require("./skin.cjs").text}</style><style>
    .rollbox {display:flex!important;position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;min-width:0;border:0}
    .rollbox-min,.head-roll{display:none!important}.out-roll{flex:1;min-height:0;overflow:auto}
    </style><body>` + RENDERER_SCRIPTS.map(script).join("") + script("("+startRoller.toString()+")()");
}

class RollerView extends ItemView {
  constructor(leaf, roller) {super(leaf); this.roller = roller;}
  restore() {
    const settings = this.roller.plugin.settings;
    const active = session(settings);
    this.send({restore:{id:active.id,rows:active.rows,macros:settings.macros}});
    this.sessionButton.textContent = active.name;
    this.sessionButton.title = active.note || "Choose session";
  }
  getViewType() {return TYPE;}
  getDisplayText() {return "5etools Dice Roller";}
  getIcon() {return "dices";}
  async onOpen() {
    const doc = this.contentEl.ownerDocument;
    const frame = this.frame = doc.createElement("iframe");
    frame.title = this.getDisplayText();
    frame.setAttribute("sandbox","allow-scripts");
    frame.style.cssText = "width:100%;height:100%;border:0;display:block";
    const bar = doc.createElement("div");
    bar.className = "tools5e-dice-bar";
    const action = (label, fn) => {
      const button = doc.createElement("button");
      button.textContent = label;
      button.onclick = fn;
      bar.append(button);
      return button;
    };
    this.sessionButton = action("Sessions", () => this.roller.choose(this));
    action("+", () => this.roller.create(this)).title = "New session for the current note";
    action("VS",async()=>{
      const values=await ask(this.roller.plugin.app,"Opposed rolls (A vs B)","1d20+3 vs 1d20+2");
      if(values) this.send({opposed:values.split(/\s+vs\s+/i)});
    }).title="Opposed rolls";
    action("Clear", () => this.roller.clear(this));
    this.contentEl.style.cssText = "padding:0;display:flex;flex-direction:column";
    frame.style.minHeight="0";
    this.ready = new Promise(resolve => {
      const timeout = setTimeout(() => resolve(false), 6000);
      this.register(() => {clearTimeout(timeout); resolve(false);});
      this.registerDomEvent(doc.defaultView, "message", event => {
        if (event.source !== frame.contentWindow || !event.data?.toolsDice) return;
        const msg = event.data.toolsDice;
        if (msg.ready) { clearTimeout(timeout); this.restore(); resolve(true); }
        const {plugin} = this.roller;
        if (msg.row || msg.clear) {
          record(plugin.settings,msg.sessionId,msg.row);
          plugin.persist();
        }
        if (msg.macros) { plugin.settings.macros = msg.macros; plugin.persist(); }
        if (msg.error) { console.warn("5etools dice",msg.error); new Notice("5etools could not complete the roll."); }
        if (msg.count != null) this.lastResult = msg;
      });
    });
    frame.srcdoc = rollerDocument();
    this.contentEl.replaceChildren(bar,frame);
    const syncTheme = () => this.send({dark:doc.body.classList.contains("theme-dark")});
    const observer = new MutationObserver(syncTheme);
    observer.observe(doc.body, {attributes:true, attributeFilter:["class"]});
    this.register(() => observer.disconnect());
    this.ready.then(ok => { if (ok && frame.isConnected) syncTheme(); });
  }
  send(payload) {
    this.frame.contentWindow.postMessage({toolsDice:payload},"*");
  }
}

class Roller {
  constructor(plugin) {
    this.plugin = plugin;
    this.workspace = plugin.app.workspace;
    plugin.registerView(TYPE, leaf => new RollerView(leaf,this));
    plugin.addCommand({id:"dice-roller", name:"Open Dice Roller", callback:()=>this.send()});
  }
  choose(view) {
    pick(this.plugin.app, "Choose session", this.plugin.settings.sessions, s=>s.name, s=>{
      this.plugin.settings.activeSession = s.id;
      view.restore();
      this.plugin.persist();
    });
  }
  async create(view) {
    const file = this.plugin.web.notes.leaf?.view.file;
    const name = await ask(this.plugin.app, "New dice session", file?.basename || new Date().toLocaleDateString());
    if (!name) return;
    const settings = this.plugin.settings;
    settings.activeSession = crypto.randomUUID();
    Object.assign(session(settings), {name, note:file?.path});
    view.restore();
    await this.plugin.persist();
  }
  clear(view) {
    const item = session(this.plugin.settings);
    item.rows = [];
    view.restore();
    this.plugin.persist();
  }
  async open(reveal = true) {
    let [leaf] = this.workspace.getLeavesOfType(TYPE);
    if (!leaf) {
      leaf = this.workspace.getRightLeaf(true);
      await leaf.setViewState({type:TYPE,active:false});
    }
    await leaf.loadIfDeferred?.();
    if (reveal) await this.workspace.revealLeaf(leaf);
    if (!await leaf.view.ready) throw Error("Dice Roller did not start");
    return leaf.view;
  }
  async send(payload) {
    try {
      this.opening ||= this.open(!payload || this.plugin.settings.autoRoller).finally(() => {this.opening = null;});
      const view = await this.opening;
      if (payload) view.send(payload);
      return true;
    } catch (error) {
      console.warn(error);
      new Notice("5etools Dice Roller unavailable.");
      return false;
    }
  }
  roll(entry, event, name, table) {
    const {shiftKey,ctrlKey,metaKey} = event;
    return this.send({entry,keys:{shiftKey,ctrlKey,metaKey},name,table});
  }
}
module.exports = {Roller, TYPE};
