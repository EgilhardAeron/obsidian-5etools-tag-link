const test = require("node:test");
const assert = require("node:assert/strict");
const {EditorState, StateField, EditorSelection} = require("@codemirror/state");
const {parseHTML} = require("linkedom");
const Module = require("node:module");
const field = StateField.define({create:()=>true, update:v=>v});
const host = {
  ItemView:class {}, MarkdownView:class {},
  Plugin: class {
    app = {workspace:{getLeavesOfType:()=>[], on:()=>{}}};
    registerView() {}
    registerInterval() {}
    registerEvent() {}
    loadData() {return {mode:"opengate",tools5eUrl:"https://5e.tools"};}
    registerEditorExtension(extension) {this.extension=extension;}
    registerMarkdownPostProcessor(fn) {this.read=fn;}
    registerMarkdownCodeBlockProcessor(name, fn) {this.block = {name, fn};}
    register() {}
    registerDomEvent() {}
    addSettingTab() {}
    addCommand() {}
  },
  Notice: class {}, PluginSettingTab:class {}, editorLivePreviewField:field
};
global.window = {setInterval:()=>0};
global.document = parseHTML("<body></body>").document;
const load = Module._load;
let Plugin, decorations, insertion;
try {
  Module._load = function(id, ...args) {
    return id === "obsidian" ? host : load.call(this,id,...args);
  };
  insertion = require("./../src/insertion.cjs").insertion;
  Plugin = require("../main.js");
  decorations = require("../src/live.cjs").decorations;
} finally { Module._load = load; }

test("bundle loads, reads legacy settings and requests a core viewer tab", async () => {
  const plugin = new Plugin();
  await plugin.onload();
  assert.equal(plugin.block.name, "5etools");
  const {document} = parseHTML("<p>{@spell Light}</p>");
  plugin.read(document.firstChild);
  const url = document.querySelector("a").href;
  assert.equal(url,"https://5e.tools/spells.html#light_phb");
  let next;
  const leaf = {setViewState:state=>next=state, view:{getViewType:()=>next?.type || "empty"}};
  plugin.app = {workspace:{getRightLeaf:()=>leaf, getLeavesOfType:()=>[], revealLeaf:async()=>{}}};
  await plugin.open(url);
  assert.deepEqual(next,{type:"webviewer",state:{url,navigate:true},active:false});
  leaf.setViewState = () => { throw Error("disabled"); };
  leaf.view.getViewType = () => "empty";
  leaf.detach = () => next=null;
  let external;
  global.window = {open:value=>external=value};
  try {await plugin.open(url);} finally {global.window = {setInterval:()=>0};}
  assert.equal(next,null);
  assert.equal(external,url);
});

test("Live Preview hides backticks, respects selection and source mode", async () => {
  const plugin = new Plugin();
  await plugin.onload();
  const doc = "x {@h} and `{@spell Fly}`.";
  function ranges(pos, live) {
    const state = EditorState.create({doc, selection:EditorSelection.cursor(pos), extensions:live?[field]:[]});
    const result = [];
    decorations({state,visibleRanges:[{from:0,to:doc.length}]}, plugin)
      .between(0,doc.length,(a,b)=>{result.push(doc.slice(a,b));});
    return result;
  }
  assert.deepEqual(ranges(0,true),["{@h}","`{@spell Fly}`"]);
  assert.deepEqual(ranges(4,true),["`{@spell Fly}`"]);
  assert.deepEqual(ranges(0,false),[]);
});

test("pinned previews coexist and Escape closes the foreground window", async () => {
  const plugin = new Plugin();
  await plugin.onload();
  const manager = plugin.preview;
  const make = () => ({frame: document.createElement("iframe")});
  const first = make(), second = make();
  for (const hover of [first, second]) {
    manager.windows.add(hover);
    manager.pin(hover, true);
    manager.leave(hover);
    assert.equal(hover.timer, undefined);
  }
  manager.raise(first);
  manager.escape();
  assert.deepEqual([...manager.windows], [second]);
  manager.closeAll();
  assert.equal(manager.windows.size, 0);
});

test("closing a pending preview prevents a delayed popup", async () => {
  const plugin = new Plugin();
  await plugin.onload();
  const manager = plugin.preview;
  let resolve;
  plugin.sidebar.invoke = () => new Promise(done => {resolve = done;});
  const hover = {frame:document.createElement("iframe")};
  manager.windows.add(hover);
  const loaded = manager.load(document, hover, {});
  manager.closeAll();
  resolve({css:[""]});
  await loaded;
  assert.equal(hover.frame.isConnected,false);
});

test("insert at the cursor with complete Markdown fences and preserve surrounding text", () => {
  const tag = "{@creature Goblin|MM}";
  const editor = {getLine:()=>"headtail", getCursor:()=>({line:0,ch:4})};
  assert.equal(insertion(editor,tag,false).text, tag);
  assert.equal(insertion(editor,tag,true).text,"\n```5etools\n"+tag+"\n```\n\n");
});

test("Web viewer results are forwarded once without executing another roll", async () => {
  const plugin = new Plugin();
  await plugin.onload();
  const events = {};
  const web = {
    getURL:()=>"https://5e.tools/bestiary.html", isLoadingMainFrame:()=>false,
    addEventListener:(key,fn)=>events[key]=fn, removeEventListener:()=>{},
    executeJavaScript:async code=>{ web.code=code;return true; }
  };
  const sent=[];
  plugin.roller.send = async data=>{sent.push(data);return true;};
  plugin.web.attach(web);
  const channel = web.code.match(/obsidian-5e-[a-f0-9-]+:/)[0];
  const row = {name:"Goblin",parts:[["roll","15"]]};
  await events["console-message"]({message:channel+JSON.stringify({row})});
  web.getURL=()=>"https://example.org/";
  await events["console-message"]({message:channel+JSON.stringify({row})});
  assert.deepEqual(sent,[{row}]);
});
