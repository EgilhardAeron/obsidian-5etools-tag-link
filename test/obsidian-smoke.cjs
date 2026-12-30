
// Append to a test copy of main.js in an isolated vault only. Never bundled.
const TestedPlugin=module.exports;
module.exports=class extends TestedPlugin {
  async onload() {
    await super.onload();
    this.app.workspace.onLayoutReady(()=>this.runSmoke().catch(error=>this.report("FAIL "+error.stack)));
  }
  report(message) {
    console.info("5etools smoke",message);
    if(process.env.TOOLS5E_SMOKE_LOG) require("node:fs").appendFileSync(process.env.TOOLS5E_SMOKE_LOG,message+"\n");
  }
  async runSmoke() {
    if(process.env.TOOLS5E_SMOKE!=="temporary-vault") return;
    const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const check=(value,label)=>{if(!value) throw Error(label);this.report("PASS "+label);};
    const until=async fn=>{
      for(let i=0;i<80;i++){const value=await fn();if(value) return value;await wait(150);}
      throw Error("Timeout waiting for "+fn);
    };
    const ws=this.app.workspace;
    const catalog=await this.provider.index();
    check(catalog.rows.length>100,"index "+catalog.rows.length);
    const file=await this.app.vault.create("Smoke-"+Date.now()+".md","Roll {@dice 2d6+3}\n\n\n\n{@creature Gobln|MM}\n\n{@spell Fireball|PHB}\n");
    const leaf=ws.getLeaf("tab");
    await leaf.openFile(file,{active:true,state:{mode:"source",source:false}});
    const root=leaf.view.containerEl,editor=leaf.view.editor;
    editor.setCursor({line:2,ch:0});
    const warning=await until(()=>root.querySelector(".tools5e-warning"));
    check(warning.title.includes("Goblin"),"typo suggestion");
    const choices=await this.suggest.getSuggestions({query:"@creature goblin|MM"});
    check(choices.some(r=>r.entry.uid==="Goblin|MM"),"entity completion");
    const link=await until(()=>root.querySelector('.tools5e a[href*="fireball_phb"]'));
    link.click();
    const web=await until(()=>this.sidebar.leaf?.view.containerEl.querySelector("webview"));
    await until(()=>web.getURL().includes("spells.html#fireball_phb"));
    check(true,"Web viewer navigation");
    const site=this.sidebar.leaf;
    await this.open(this.engine.base+"bestiary.html#goblin_mm");
    check(site===this.sidebar.leaf,"reuse viewer");
    const js=code=>site.view.containerEl.querySelector("webview").executeJavaScript(code);
    await until(()=>!site.view.containerEl.querySelector("webview")?.isLoadingMainFrame());
    await until(()=>js('location.href.includes("goblin_mm") && document.querySelectorAll("#pagecontent .obsidian-5e").length===2'));
    for(let i=0;i<2;i++){
      const point=await js('(()=>{const b=document.querySelectorAll("#pagecontent .obsidian-5e")['+i+'];b.scrollIntoView({block:"center"});const r=b.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()');
      await wait(300);
      for(const type of ["mouseDown","mouseUp"]) site.view.containerEl.querySelector("webview").sendInputEvent({type,...point,button:"left",clickCount:1});
      await until(()=>editor.getValue().includes(i?"```5etools":"{@creature Goblin|MM}"));
      check(true,i?"insert code block":"insert inline");
    }
    await leaf.setViewState({type:"markdown",state:{file:file.path,mode:"preview"},active:true});
    const frame=await until(()=>leaf.view.containerEl.querySelector(".tools5e-embed"));
    const die=await until(()=>frame.contentDocument?.querySelector(".tools5e-dice"));
    await frame.contentDocument.fonts.ready;
    check([...frame.contentDocument.fonts].some(f=>f.family==="Convergence" && f.status==="loaded"),"native font");
    const roller=await this.roller.open(false);
    await wait(250);
    const before=roller.lastResult?.count || 0;
    die.click();
    await until(()=>roller.lastResult?.count===before+1);
    check(true,"embedded roll");
    await js('document.querySelector("#pagecontent [data-packed-dice]").click()');
    await until(()=>roller.lastResult?.count===before+2);
    await wait(450);
    check(roller.lastResult.count===before+2,"exactly one forwarded roll");
    check(await js('getComputedStyle(document.querySelector(".rollbox")).display==="none"'),"site roller hidden");
    this.report("DONE");
  }
};
