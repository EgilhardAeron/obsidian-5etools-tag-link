const {ask,pick} = require("./choices.cjs");
const {formatTag} = require("./tags.cjs");
const {Notice, MarkdownView} = require("obsidian");

function insertion(editor, tag, block) {
  const pos = editor.getCursor("to");
  if (!block) return {pos, text:tag};
  const line = editor.getLine(pos.line);
  const before = line.slice(0,pos.ch) ? "\n" : "";
  const after = line.slice(pos.ch) ? "\n" : "";
  return {pos, text:before + "```5etools\n" + tag + "\n```\n" + after};
}

class NoteTarget {
  constructor(plugin) {
    this.plugin = plugin;
    const ws = plugin.app.workspace;
    const track = leaf => {
      if (leaf?.view instanceof MarkdownView) this.leaf = leaf;
    };
    track(ws.activeLeaf);
    plugin.registerEvent(ws.on("file-open", () => track(ws.activeLeaf)));
    plugin.registerEvent(ws.on("active-leaf-change",track));
  }
  async insert(tag, block, keys = {}) {
    try {
      if (typeof tag !== "string" || !/^\{@[\w-]+ [^{}\r\n`<>\[\]]{1,512}\}$/.test(tag) || !this.plugin.engine.html(tag)) {
        new Notice("No supported 5etools tag for this entity.");
        return;
      }
      const {app} = this.plugin;
      if (keys.shiftKey) {
        const alias = await ask(app, "Display text");
        if (alias == null) return;
        tag = formatTag(tag,{alias});
      }
      if (keys.ctrlKey || keys.metaKey) {
        await navigator.clipboard.writeText(block ? "```5etools\n"+tag+"\n```" : tag);
        new Notice("Copied to clipboard", 1500);
        return;
      }
      if (keys.altKey) {
        return pick(app,"Destination note",app.vault.getMarkdownFiles(),file=>file.path,async file=>{
          const leaf = app.workspace.getLeaf("tab");
          await leaf.openFile(file,{active:true,state:{mode:"source"}});
          if (leaf.view.file === file) this.write(leaf,tag,block);
        });
      }
      this.write(this.leaf,tag,block);
    } catch (error) { new Notice("Could not insert reference: "+error.message); }
  }
  write(leaf,tag,block) {
    const {app} = this.plugin;
    const view = leaf?.view;
    if (!(view instanceof MarkdownView) || !view.file || !app.workspace.getLeavesOfType("markdown").includes(leaf)
        || view.getMode() !== "source") {
      new Notice("Open the destination note in editing mode first.");
      return;
    }
    const {pos,text} = insertion(view.editor, tag, block);
    const end = view.editor.posToOffset(pos) + text.length;
    view.editor.replaceRange(text,pos);
    view.editor.setCursor(view.editor.offsetToPos(end));
    new Notice("Inserted in " + view.file.basename, 1800);
  }
}
module.exports = {NoteTarget, insertion};
