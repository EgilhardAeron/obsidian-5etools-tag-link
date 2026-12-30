const {fold}=require("./catalog.cjs");
const {validate}=require("./validation.cjs");

const hints={
  creature:"name|source|display|scaled=CR",subclass:"subclass|class|class source|source|display",
  classFeature:"name|class|class source|level|source|display",
  subclassFeature:"name|class|class source|subclass|subclass source|level|source|display",
  card:"name|set|source|display",deity:"name|pantheon|source|display",
  dice:"formula|display|label",damage:"formula|display|label",scaledice:"base|levels|increment",
  scaledamage:"base|levels|increment",link:"display|URL",adventure:"display|ID|chapter|section",book:"display|ID|chapter|section"
};
function trigger(cursor,editor) {
  const line=editor.getLine(cursor.line);
  const match=/\{[@#][^{}]*$/.exec(line.slice(0,cursor.ch));
  if(!match) return null;
  const next=/^[^{}\n]*?\}/.exec(line.slice(cursor.ch));
  return {start:{line:cursor.line,ch:match.index},end:{line:cursor.line,ch:cursor.ch+(next?.[0].length || 0)},query:match[0].slice(1)};
}
async function choices(plugin,query) {
  const {engine,settings}=plugin;
  if(!query.includes(" ")) return engine.names.filter(key=>fold(key).startsWith(fold(query)) && !engine.skip.has(fold(key)))
    .map(key=>({key,hint:hints[key.slice(1)] || (engine.schema.pages[key.slice(1)]?"name|source|display":"")}));
  const key=engine.canonical.get(fold(query.split(" ")[0]));
  const tag=key?.slice(1);
  if(!tag || !engine.schema.pages[tag] || engine.skip.has(fold(key))) return [];
  const cat=await plugin.provider.index();
  const [name,source]=query.slice(query.indexOf(" ")+1).split("|");
  return cat.search(name,tag,settings,source?100:25).filter(r=>!source || fold(r.entry.uid.split("|")[1]).startsWith(fold(source)));
}
function render(plugin,result,el) {
  if(result.key) {el.textContent=result.key+"  "+result.hint;return;}
  const {entry,alias}=result;
  el.createDiv({text:(alias?alias+" → ":"")+entry.name+" · "+entry.source+(entry.brew?" · Homebrew":"")});
  el.createDiv({cls:"suggestion-note",text:[entry.tag,entry.edition,plugin.provider.catalog.sources.get(fold(entry.source))?.title,
    entry.pageNumber?"p. "+entry.pageNumber:""].filter(Boolean).join(" · ")});
  plugin.preview.bind(el,{page:entry.page,hash:entry.hash,source:entry.source});
}
function installSearch(plugin) {
  if(!plugin.registerEditorSuggest) return;
  const {EditorSuggest,SuggestModal,Notice}=require("obsidian");
  const {app,provider}=plugin;
  const suggest=new class extends EditorSuggest {
    onTrigger(pos,editor) {return plugin.settings.enableSuggest?trigger(pos,editor):null;}
    getSuggestions(ctx) {return choices(plugin,ctx.query);}
    renderSuggestion(item,el) {render(plugin,item,el);}
    selectSuggestion(item) {
      if(!this.context) return;
      const {editor,start,end}=this.context;
      const text=item.key?"{"+item.key+(["@h","@m","@hom"].includes(item.key)?"}":" "):provider.catalog.reference(item.entry,item.alias);
      editor.replaceRange(text,start,end);
      editor.setCursor({line:start.line,ch:start.ch+text.length});
    }
  }(app);
  plugin.registerEditorSuggest(suggest);
  plugin.suggest=suggest;
  plugin.addCommand({id:"search",name:"Search 5etools",callback:async()=>{
    const catalog=await provider.index();
    const modal=new class extends SuggestModal {
      getSuggestions(q) {return catalog.search(q,null,plugin.settings);}
      renderSuggestion(item,el) {render(plugin,item,el);}
      onChooseSuggestion(item,event) {return plugin.web.notes.insert(catalog.reference(item.entry,item.alias),false,event);}
    }(app);
    modal.setPlaceholder("Search 5etools");
    modal.open();
  }});
  async function check(files) {
    const cat=await provider.index();
    const results=[];
    for(const file of files) {
      const text=await app.vault.cachedRead(file);
      for(const issue of validate(text,plugin)) results.push({file,...issue});
    }
    if(!cat.hasOfficial || provider.cache.errors.size) new Notice("Partial 5etools index. Some references could not be verified.");
    if(!results.length) return new Notice("No issues found in "+files.length+" notes.");
    const {pick}=require("./choices.cjs");
    pick(app,results.length+" issues",results,i=>i.file.path+" · "+(i.line+1)+" · "+i.raw+" · "+i.message,async i=>{
      const leaf=app.workspace.getLeaf("tab");
      await leaf.openFile(i.file,{state:{mode:"source"}});
      leaf.view.editor?.setSelection({line:i.line,ch:i.start},{line:i.line,ch:i.end});
    });
  }
  plugin.addCommand({id:"validate-note",name:"Validate current note",editorCallback:(_,view)=>view.file && check([view.file])});
  plugin.addCommand({id:"validate-all",name:"Validate all vault tags",callback:()=>check(app.vault.getMarkdownFiles())});
}
module.exports={trigger,choices,installSearch};
