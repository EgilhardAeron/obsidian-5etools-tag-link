const {Decoration, WidgetType, ViewPlugin} = require("@codemirror/view");
const {syntaxTree} = require("@codemirror/language");
const {editorLivePreviewField} = require("obsidian");
const {issues}=require("./validation.cjs");
const {scan} = require("./engine.cjs");
const {display} = require("./display.cjs");

class TagWidget extends WidgetType {
  constructor(match, plugin) {
    super();
    this.match = match;
    this.plugin = plugin;
  }
  eq(other) { return this.match.warning===other.match.warning && this.match.html === other.match.html && this.match.raw === other.match.raw; }
  toDOM(view) { return display(view.dom.ownerDocument, this.match, this.plugin); }
  ignoreEvent(event) { return !!event.target.closest?.("a, .tools5e-dice"); }
}

function decorations(view, plugin) {
  const {state} = view;
  if (!state.field(editorLivePreviewField, false)) return Decoration.none;
  const tree = syntaxTree(state);
  const ranges = [];
  let last = -1;
  for (const visible of view.visibleRanges) {
    for (let pos = visible.from; pos <= visible.to;) {
      const line = state.doc.lineAt(pos);
      pos = line.to + 1;
      if (line.from <= last) continue;
      last = line.from;
      if (!/\{[@#]/.test(line.text)) continue;
      const warnings=plugin.settings.diagnostics?issues(line.text,plugin):[];
      const blocked=(from,to)=>{
        let skip=false;
        tree.iterate({from,to,enter(node){
          if (node.to>from && node.from<to && /codeblock|code-block|frontmatter|comment|link|url|math|html|fencedcode/i.test(node.name)) skip=true;
        }});
        return skip;
      };
      for (const match of scan(line.text, plugin.engine)) {
        let from = line.from + match.start, to = line.from + match.end;
        if (blocked(from,to)) continue;
        const left = /`+$/.exec(line.text.slice(0, match.start))?.[0];
        const right = /^`+/.exec(line.text.slice(match.end))?.[0];
        if (left && left === right) {
          from -= left.length;
          to += left.length;
        }
        if (state.selection.ranges.some(r => r.from <= to && r.to >= from)) continue;
        for(const issue of warnings) if(issue.start>=match.start && issue.end<=match.end) {
          issue.covered=true;
          match.warning=issue.message;
        }
        ranges.push(Decoration.replace({widget:new TagWidget(match, plugin)}).range(from, to));
      }
      for(const issue of warnings) {
        const from=line.from+issue.start,to=line.from+issue.end;
        if(!issue.covered && !blocked(from,to)) ranges.push(Decoration.mark({
          class:"tools5e-warning",attributes:{title:issue.message}
        }).range(from,to));
      }
    }
  }
  return Decoration.set(ranges,true);
}

function live(plugin) {
  return ViewPlugin.fromClass(class {
    constructor(view) {
      this.decorations = decorations(view, plugin);
      this.catalog=plugin.provider.catalog;
      plugin.editors?.add(view);
      this.view=view;
    }
    destroy(){plugin.editors?.delete(this.view);}
    update(update) {
      if (this.catalog!==plugin.provider.catalog || update.docChanged || update.viewportChanged || update.selectionSet ||
          syntaxTree(update.startState) !== syntaxTree(update.state) ||
          update.startState.field(editorLivePreviewField, false) !== update.state.field(editorLivePreviewField, false))
        this.decorations = decorations(update.view, plugin);
      this.catalog=plugin.provider.catalog;
    }
  }, {decorations: instance => instance.decorations});
}
module.exports = {live, decorations};
