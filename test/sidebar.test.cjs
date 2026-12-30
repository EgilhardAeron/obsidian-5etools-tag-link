const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const load = Module._load;
let Sidebar;
try {
  Module._load = function(id,...args) {
    return id === "obsidian" ? {} : load.call(this,id,...args);
  };
  Sidebar = require("../src/sidebar.cjs").Sidebar;
} finally { Module._load = load; }

test("sidebar reuses a single Web viewer for native cards", async () => {
  const base = "http://127.0.0.1:8768/5etools/";
  const views = [];
  let url;
  const leaf = {
    view:{getViewType:()=>"webviewer"},
    getViewState:()=>({state:{url}}),
    setViewState:({state})=>{url=state.url;}
  };
  const workspace = {getLeavesOfType:()=>views, getRightLeaf:()=>{views.push(leaf);return leaf;}, revealLeaf:async()=>{}};
  const sidebar = new Sidebar({app:{workspace},engine:{base}});
  await sidebar.show();
  assert.equal(url,base+"index.html");
  await sidebar.show(base+"spells.html");
  assert.equal(views.length,1);
  assert.equal(url,base+"spells.html");
});
