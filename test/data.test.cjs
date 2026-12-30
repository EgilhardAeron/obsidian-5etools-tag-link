const test=require("node:test");
const assert=require("node:assert/strict");
const {engine}=require("../src/engine.cjs");
const {scripts}=require("../renderer-source.cjs");
const {Provider,child}=require("../src/provider.cjs");
const {JsonCache}=require("../src/cache.cjs");
const {formatTag,scaleOf}=require("../src/tags.cjs");
const {choices,trigger}=require("../src/search.cjs");
const {validate,problem}=require("../src/validation.cjs");
const {placement}=require("../src/geometry.cjs");
const base="https://example.org/5etools/";
const data={
  "search/index.json":{m:{s:{MM:0,XMM:1}},x:[
    {n:"Goblin",c:1,u:"goblin_mm",s:0},{n:"Goblin",c:1,u:"goblin_xmm",s:1},
    {n:"Fighter 2; Action Surge",c:30,u:"action%20surge_fighter_phb_2_phb",s:"PHB"}]},
  "search/index-item.json":{m:{s:{}},x:[]},
  "homebrew/index.json":{toImport:["a.json","b.json"]},
  ...Object.fromEntries(["A","B"].map(id=>["homebrew/"+id.toLowerCase()+".json",{
    _meta:{sources:[{json:"Brew"+id,full:"Brew "+id}]},
    condition:[{name:"Frozen",alias:["Icy"],source:"Brew"+id,entries:["From "+id]}]
  }]))
};
async function setup() {
  const plugin={engine:engine(scripts,base),settings:{showHomebrew:true,showAliases:true,edition:"2024",preferredSources:[],usePreloads:true,homebrewUrls:[],cacheDays:1},app:{}};
  plugin.provider=new Provider(plugin,async url=>data[url.slice(base.length)]);
  await plugin.provider.index();
  return plugin;
}
test("two same-name brews render independently offline",async()=>{
  const plugin=await setup();
  plugin.settings.offline=true;
  for(const id of ["A","B"]) {
    const card=await plugin.provider.card(plugin.engine.meta("condition","Frozen|Brew"+id));
    assert.ok(card.html.includes("From "+id));
    assert.equal(card.tag,"{@condition Frozen|Brew"+id+"}");
  }
});
test("registry completion, aliases, fuzzy matches and edition priority",async()=>{
  const p=await setup();
  assert.ok((await choices(p,"@cre")).find(x=>x.key==="@creature"));
  assert.equal((await choices(p,"@creature gobln"))[0].entry.source,"XMM");
  assert.equal((await choices(p,"@condition icy"))[0].alias,"Icy");
  p.settings.preferredSources=["MM"];
  assert.equal((await choices(p,"@creature gob"))[0].entry.source,"MM");
  const ctx=trigger({line:1,ch:7},{getLine:()=>"a {@cre} end"});
  assert.equal(ctx.end.ch,8);
  assert.equal(ctx.start.ch,2);
});
test("diagnostics skip other fences and frontmatter, and check nested entities",async()=>{
  const p=await setup();
  const lines=["---","{@x}","---","```js","{@x}","```","```5etools","{@b {@creature Gobln|MM}}","```","{@x}","{@creature Goblin|Bad}","{@dice"];
  const list=validate(lines.join("\n"),p);
  assert.deepEqual(list.map(i=>i.line),[7,9,10,11]);
  assert.match(list[0].message,/Goblin/);
  assert.match(problem("{@creature Goblin}",p),/editions/);
  assert.match(problem("{@creature Goblin|MM||scaled=99}",p),/rating/);
  assert.equal(problem("{@classFeature Action Surge|Fighter||2}",p),undefined);
});
test("cache deduplicates reads and retains valid bytes on sync failure",async()=>{
  let count=0;
  const settings={cacheDays:7};
  const cache=new JsonCache("test",settings,async()=>{if(count++) throw Error();return {ok:true};});
  const [a,b]=await Promise.all([cache.read(base),cache.read(base)]);
  assert.equal(a,b);assert.equal(count,1);
  assert.equal(await cache.read(base,true),a);
  settings.offline=true;
  assert.equal(await cache.read(base),a);
  await cache.clear();
  await assert.rejects(cache.read(base));
  assert.equal(count,2);
  for(const value of ["../out","//evil.example","https://bad.example","%2e%2e/path"]) assert.throws(()=>child(base,value));
});
test("custom scale and display text preserve native positional parameters",()=>{
  assert.equal(formatTag("{@creature Goblin|MM}",{scale:scaleOf({cr:"2",baseCr:"1/4"})}),"{@creature Goblin|MM||scaled=2}");
  assert.equal(formatTag("{@deity A|B|C}",{alias:"D"}),"{@deity A|B|C|D}");
  assert.equal(formatTag("{@classFeature A|B||2|C}",{alias:"D"}),"{@classFeature A|B||2|C|D}");
  assert.throws(()=>formatTag("{@spell Light}",{alias:"x|y"}));
});
test("floating previews avoid overlap and clamp restored positions",()=>{
  const anchor={left:0,top:0,bottom:10,right:10};
  const box=placement(anchor,200,200,1000,800,[{top:0,left:0,right:200,bottom:200}]);
  assert.ok(box.x>=200 || box.y>=200);
  assert.deepEqual(placement(anchor,200,200,1000,800,[],{x:2000,y:-1}),{x:794,y:0});
});
