const {Modal, SuggestModal, Setting} = require("obsidian");

function ask(app, title, initial = "") {
  return new Promise(resolve => {
    new class extends Modal {
      onOpen() {
        this.titleEl.textContent = title;
        let field;
        const submit = () => {resolve(field.getValue().trim()); this.close();};
        new Setting(this.contentEl).addText(t => {
          field=t.setValue(initial);
          t.inputEl.onkeydown = e => { if (e.key==="Enter" && !e.isComposing) submit(); };
        }).addButton(b=>b.setCta().setButtonText("OK").onClick(submit));
        field.inputEl.select();
      }
      onClose() { resolve(null); }
    }(app).open();
  });
}

function pick(app, title, items, label, action) {
  const modal = new class extends SuggestModal {
    getSuggestions(query) {
      return items.filter(it=>label(it).toLowerCase().includes(query.toLowerCase())).slice(0,100);
    }
    renderSuggestion(item,el) {el.textContent = label(item);}
    onChooseSuggestion(item) {return action(item);}
  }(app);
  modal.setPlaceholder(title);
  modal.open();
}
module.exports = {ask,pick};
