import { diffWords } from 'diff';
import { TemplatesManager } from './TemplatesManager';
import { SnippetsManager } from './snippetManager';
import { Snippet, Textbox, Template } from './types';
import { EditorView, WidgetType, ViewUpdate }from '@codemirror/view';

export class TextboxWidget extends WidgetType{
    name: string;
    from: number;
    to: number;
    id: number;

    constructor(name: string, from: number, to: number, id: number){
        super();
        this.name = name;
        this.from = from;
        this.to = to;
        this.id = id;
    }
    
    eq(other: TextboxWidget): boolean{
        return other.id === this.id;
    }

    toDOM(view: EditorView){
        const input = document.createElement("input");
        input.type = "text";
        input.value = this.name;
        input.style.width =  input.value.length + 'ch';
        input.style.background = "#cfe1b9";
        input.style.border = "2px solid #97a97c";
        input.style.borderRadius =  "4px";
        input.style.fontSize = "inherit";
        input.style.boxSizing = "content-box";
        input.style.paddingInlineStart = "2px";
        input.style.paddingInlineEnd = "2px";
        input.style.fontFamily = "inherit";
        input.style.letterSpacing = "inherit";
        input.style.fontWeight = "inherit";
        input.style.whiteSpace = "nowrap";

        const resize = () => {
            input.style.width = input.value.length + 'ch';
        };

        document.body.appendChild(input);

        input.addEventListener("mousedown", e => e.stopPropagation());
        input.addEventListener("keydown", e => e.stopPropagation());
        input.addEventListener("keypress", e => e.stopPropagation());
        input.addEventListener("keyup", e => e.stopPropagation());

        input.addEventListener("input", e => {
            resize();
            const newValue = input.value;
            const event = new CustomEvent("textboxUpdate", {
                detail:{id: this.id, content: newValue, view}
            });
            document.dispatchEvent(event);
        });
        
        resize();
        return input;
    }

    ignoreEvent(): boolean{
        return false;
    }

    stopEvent(): boolean{
        return true;
    }
}

export class TextboxesManager {
    public textboxesTracker : Textbox[];
    // public textboxesMap : Map<number, number>;
    private templatesManager : TemplatesManager
    private snippetsManager : SnippetsManager

    constructor (templates: TemplatesManager, snippets: SnippetsManager){
        this.textboxesTracker = [];
        // this.textboxesMap = new Map<number, number>();
        this.templatesManager = templates;
        this.snippetsManager = snippets;

        document.addEventListener('textboxUpdate', e => {
            const customEvent = e as CustomEvent<{ id: number; content: string, view: EditorView}>;
            const { id, content, view } = customEvent.detail;
            console.log(customEvent.detail);
            const target = this.textboxesTracker.find(t => t.id === id);
            
            if(target){
                if(target.snippetId){
                    console.log("OLD target", target)
                    this.snippetsManager.applyTextboxes(
                        target.templateId,
                        target.snippetId!,
                        target.line,
                        [target.from, target.to],
                        content,
                        target.id
                    );
                }
                target.content = content;
                this.snippetsManager.update(view);
                target.to = target.from + content.length;
                console.log("NEW target", target);
                console.log("updated snippets ", this.snippetsManager.snippetTracker);
            }
            else{
                console.warn("textbox not found, textboxId was: ", id)
                console.log("textboxTracker:", this.textboxesTracker);
            }
        });
    }

    get(id: number): Textbox | undefined {
        return this.textboxesTracker.find(t => t.id === id);
    }

    generateTextboxId = (): number => {
        const id = Date.now();
        return id;
    }

    templateTextboxDispatcher(template: Template, oldContent: string, line: number, position: number, snippet: Snippet, updated: string, view: EditorView){
        const templateContent = this.templatesManager.getContent(template.id);
        let newContent = "";

        const docLine = view.state.doc.lineAt(position);
        const linePos = position - docLine.from;
        console.log("position & linePos", position, linePos);
        if(templateContent){
            //checking if there is already a textbox at the position -> if there is, don't create a new textbox
            const targetTextbox = this.textboxesTracker.filter(t => ((t.line === line) && (t.from <= position || t.to >= position) && (!t.snippetId)));
             if(targetTextbox.length > 1){
                console.warn("something is very wrong (targetTextbox length is greater than 1)");
                return;
            }

            if(targetTextbox.length == 1){
                targetTextbox[0].from = position;
                targetTextbox[0].from = position + oldContent.length;
            }
            else{
                const textbox : Textbox = {
                    id: this.generateTextboxId(), 
                    content: "",
                    line: line,
                    from: linePos,
                    to: linePos + oldContent.length,
                    templateId: template.id
                }
                this.textboxesTracker.push(textbox);

                // this is kinda different from how we planned (because i think we wanted the textbox to be empty but this would affect the template content so i have this)
                newContent = templateContent.slice(0, position) + `{{${oldContent}}}` + template.content.slice(position + oldContent.length);
                this.templatesManager.edit(template.id, newContent);
                console.log("updated template content", newContent);

                // also add a textbox to the edited snippet side
                const snippetTextbox : Textbox = {
                    id: this.generateTextboxId(), 
                    content: updated,
                    line: line,
                    from: linePos,
                    to: linePos + updated.length,
                    templateId: template.id,
                    snippetId: snippet.id
                }
                this.textboxesTracker.push(snippetTextbox);
                this.snippetsManager.applyTextboxes(template.id, snippet.id, line, [snippetTextbox.from, snippetTextbox.to], snippetTextbox.content, snippetTextbox.id);
                console.log("snippet textbox: ", snippetTextbox);
            }
        }
    }
    /*
    TODO:
        1. Called when template textbox is updated (for now)
        2. update textboxesTracker with new textboxes
    */
    snippetTextboxDispatcher(templateId: string, textboxId: number, relativePos: number): void{
        let snippets = this.snippetsManager.snippetTracker.filter(s => s.template_id === templateId);
        console.log("snippets: ", snippets);
        const t = this.get(textboxId);
        console.log("textboxid ", textboxId);
        console.log("textbox tracker ", this.textboxesTracker);
        if(t){
            for(const snippet of snippets){
                // this needs to also fiter by position or something because this just gives the first found match by snippet id
                // if there are multiple textboxes in one snippet this is problematic
                let existingTextbox = this.textboxesTracker.find(t => t.snippetId === snippet.id);
                console.log("existingTextbox: ", existingTextbox);
                // If there is already a textbox at the position -> do not update this textbox?
                // Otherwise, create a new textbox
                if(!existingTextbox){
                    const textbox : Textbox = {
                        id: this.generateTextboxId(),
                        content: t.content, 
                        line: snippet.start_line + relativePos,
                        from: t.from,
                        to: t.to,
                        templateId: templateId,
                        snippetId: snippet.id
                    }
                    this.textboxesTracker.push(textbox);
                    console.log("textboxTracker after snippetTextboxDispatcher was called: ", this.textboxesTracker );
                    this.snippetsManager.applyTextboxes(
                        templateId,
                        snippet.id,
                        textbox.line,
                        [t.from, t.to],
                        t.content,
                        textbox.id
                    );
                }
            }
        } 
        else{
            console.log("for some reason the textbox was not found");
        }
    }

    diffCheck(snippet: Snippet, line: number, view: EditorView): void{
        console.log("diffCheck function called")
        const template = this.templatesManager.get(snippet.template_id);
        if(template){
            let templateContent =  this.templatesManager.getContent(template.id);
            console.log("template content: ", templateContent);
            console.log("snippet content: ", snippet.content);
            if(!templateContent){
                console.warn("template content not found");
                templateContent = "";
            }
            const diffs = diffWords(templateContent, snippet.content);
            console.log("diff output", diffs);
            let p = 0;
            // parse through snippet content until diff is found -> get position of diff -> add textbox
            for(let i = 0; i < diffs.length; i++){
                const diff = diffs[i];
                if(diffs[i].added){
                    console.log(`${diffs[i].value} added at position ${p}`);
                    // wordDiff is by token level so when characters are added to a word, it follows a removal of the initial word
                    if(i >= 1 && diffs[i - 1].removed){
                        this.templateTextboxDispatcher(template, diffs[i - 1].value, line, p, snippet, diff.value, view);
                    }
                    else{
                        /*
                        this.templateTextboxDispatcher(template, diff.value, line, p, snippet, diff.value, view);
                        */
                    }
                }
                else if(diff.removed){
                    // TODO: handle deletion case
                    console.log(`${diffs[i].value} removed at position ${p}`);
                }
                else{
                    p += diff.value.length;
                }
            }
        }
    }

    updateTextbox(snippetId: string, update: ViewUpdate, view: EditorView): void{
        const doc = view.state.doc;
        const textboxes = this.textboxesTracker.filter(t => t.snippetId === snippetId);

        /**
         * FOR REFERENCE:
         * fromA - from range edited from old doc
         * toA - to range edited from old doc
         * fromB - from range in new doc
         * toB - to range in new doc
         * inserted - text that was inserted
         */
        update.changes.iterChanges((fromA, toA, fromB, toB, inserted) => {
            const insertedLines = inserted.toString().split("\n").length - 1;
            const removedLines = doc.lineAt(toA).number - doc.lineAt(fromA).number;
            const updateFrom = doc.lineAt(fromA).number;
            const updateTo = doc.lineAt(toA).number;

            for(const textbox of textboxes){
                // case 1 -> lines inserted/removed before textbox
                if(updateFrom < textbox.line){
                    textbox.line += insertedLines - removedLines;
                    this.snippetsManager.applyTextboxes(
                        textbox.templateId,
                        textbox.snippetId!,
                        textbox.line,
                        [textbox.from, textbox.to],
                        textbox.content,
                        textbox.id
                    );
                }
                //case 2 -> edits in same line as textbox
                else if(updateFrom <= textbox.line && updateTo >= textbox.line){
                    const updateOffset = fromA - doc.line(textbox.line).from;
                    // case 2.1 -> edit is before the textbox
                    if(updateOffset < textbox.from){
                        const delta = (toB - fromB) - (toA - fromA);
                        console.log("the delta is: ", delta);
                        textbox.from += delta;
                        textbox.to += delta;
                        this.snippetsManager.applyTextboxes(
                            textbox.templateId,
                            textbox.snippetId!,
                            textbox.line,
                            [textbox.from, textbox.to],
                            textbox.content,
                            textbox.id
                        );
                        // console.log("edit before the textbox, new from and to: ", textbox.from, textbox.to);
                    }
                    // case 2.2 -> edit is after textbox
                    else if(updateOffset > textbox.to){
                        console.log("case 2.2 -> do nothing");
                    }
                    // case 2.3 -> edit is in textbox
                    else{
                        console.log("case 2.3 -> do something");
                    }
                }
            }
            console.log("updated textbox tracker: ", this.textboxesTracker);
        });
    }
}

