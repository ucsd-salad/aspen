import { diffWords } from 'diff';
import { TemplatesManager } from './TemplatesManager';
import { SnippetsManager } from './snippetManager';
import { Snippet, Textbox, Template } from './types';
import { EditorView, WidgetType, ViewUpdate }from '@codemirror/view';

// TextboxWidget Class: Provides the DOM widget for textboxes in the editor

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

        // input.setAttribute("contenteditable", "true");

        const resize = () => {
            input.style.width = input.value.length + 'ch';
        };

        // document.body.appendChild(input);

        /** 
         * Event listener to check when a textbox is edited
         *  - Resize the textbox and replace the value
         *  - Create and dispatch a custom event to update the textbox
        */ 

        input.addEventListener("input", e => {
            resize();
            const newValue = input.value;
            const event = new CustomEvent("textboxUpdate", {
                detail:{id: this.id, content: newValue, view}
            });
            document.dispatchEvent(event);
        });

        // Prevent document from changing focus when textbox is created
        // NOTE: this kinda overwhelms the call stack ^^;
        // TODO: create focus handler and clean up focusin event listener when no longer needed
        
        const focusHandler = (e: FocusEvent) => {
            if (!(e.target instanceof Node)) return;
            if (e.target !== input || document.activeElement === input) return;
            input.focus();
            input.selectionStart = input.selectionEnd = input.value.length;
        };

        document.addEventListener("focusin", focusHandler);
        
        requestAnimationFrame(() => {
            input.click();
            input.focus();
            input.selectionStart = input.selectionEnd = input.value.length;
        });
        
        input.addEventListener("mousedown", e => e.stopPropagation());
        input.addEventListener("keypress", e => e.stopPropagation());
        input.addEventListener("keydown", e => e.stopPropagation());
        input.addEventListener("keyup", e => e.stopPropagation());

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


/**
 * TextboxesManager Class
 * 
 * Responsible for creating, managing, tracking, and updating textboxes
 * Maintains connections between textboxes in templates (library view) and textboxes in snippets (editor)
 */

export class TextboxesManager {
    public textboxesTracker : Textbox[]; // Array to keep track of all textboxes created
    private templatesManager : TemplatesManager
    private snippetsManager : SnippetsManager

    constructor (templates: TemplatesManager, snippets: SnippetsManager){
        this.textboxesTracker = [];
        this.templatesManager = templates;
        this.snippetsManager = snippets;

       /** 
         * Event listener that activates when a textbox widget's input is edited
         *  - Resize the textbox and replace the value
         *  - Create and dispatch a custom event to update the textbox
        */ 
        document.addEventListener('textboxUpdate', e => {
            const customEvent = e as CustomEvent<{ id: number; content: string, view: EditorView}>;
            const { id, content, view } = customEvent.detail;
            // console.log(customEvent.detail);

            // Get the textbox that was edited
            const target = this.textboxesTracker.find(t => t.id === id);
            
            if(target){
                if(target.snippetId){
                    // console.log("OLD target", target)
                    // Call applyTextboxes to update the textbox decoration with new content + ranges
                    this.snippetsManager.applyTextboxes(
                        target.templateId,
                        target.snippetId!,
                        target.line,
                        [target.from, target.to],
                        content,
                        target.id
                    );
                }
                // Update both the textbox and the snippetsManager
                target.content = content;
                target.to = target.from + content.length;
                this.snippetsManager.update(view);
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

    /**
     * templateTextboxDispatcher:
     * Method responsible for:
     *  - Updating the template content with placeholders ({{}}) where diffs are detected
     *  - Creating a template textbox at the given position and checking that a textbox doesn't already exist at that position
     *      - The content of this textbox is the initial text (before diff) 
     *  - Creating a snippet textbox at the given position with the updated content
     *  - Updating the textboxesTracker accordinly
     * 
     * This method is called in: this.diffCheck
     */

    templateTextboxDispatcher(template: Template, oldContent: string, line: number, position: number, snippet: Snippet, updated: string, view: EditorView){
        console.log("old content", oldContent);
        const templateContent = this.templatesManager.getContent(template.id);
        let newContent = "";
        // Calculations to get the position of the diff relative to the line
        const snippetStart = view.state.doc.line(snippet.start_line).from;
        const absPos = snippetStart + position;
        const docLine = view.state.doc.lineAt(absPos);
        const linePos = absPos - docLine.from;

        if(templateContent){
            //checking if there is already a textbox at the position 
            const targetTextbox = this.textboxesTracker.find(t => (
                (t.line === line) &&
                (t.from <= position &&
                t.to >= position) && 
                (!t.snippetId)));
            // if there is -> update the values
            if(targetTextbox){
                targetTextbox.from = position;
                targetTextbox.from = position + oldContent.length;
                return;
            }
            // otherwise -> create a new textbox
            else{
                let tTextbox: Textbox;
                // if the diff was adding to/removing from a word
                if(oldContent.length > 0){
                    // create a template textbox (with the old content)
                    tTextbox = {
                        id: this.generateTextboxId(), 
                        content: oldContent,
                        line: line,
                        from: linePos,
                        to: linePos + oldContent.length,
                        templateId: template.id
                    }
                    // this is kinda different from how we planned (because i think we wanted the textbox to be empty but this would affect the template content so i have this)
                    newContent = templateContent.slice(0, position) + `{{${oldContent}}}` + template.content.slice(position + oldContent.length);
                }
                else{
                    // create an empty template textbox
                    tTextbox = {
                        id: this.generateTextboxId(), 
                        content: "",
                        line: line,
                        from: linePos,
                        to: linePos,
                        templateId: template.id
                    }
                    newContent = templateContent.slice(0, position - 1) + " {{}}" + template.content.slice(position - 1);
                }

                this.textboxesTracker.push(tTextbox);
                this.templatesManager.edit(template.id, newContent);
                // create a snippet textbox (with the new content)
                const sTextbox : Textbox = {
                    id: this.generateTextboxId(), 
                    content: updated,
                    line: line,
                    from: linePos,
                    to: linePos + updated.length,
                    templateId: template.id,
                    snippetId: snippet.id
                }
                this.textboxesTracker.push(sTextbox);
                console.log("updated: ", updated);
                this.snippetsManager.applyTextboxes(template.id, snippet.id, line, [sTextbox.from, sTextbox.to], sTextbox.content, sTextbox.id);
            }
        }
    }

    /**
     * snippetTextboxDispatcher:
     * Method responsible for:
     *  - Dispatching textboxes in snippets
     *      - When a snippet is created from a template with textboxes 
     *      - FUTURE: When a template textbox is created by the user 
     * 
     * This method is called in: editTemplate (LibraryWidget.tsx)
     */

    /*
    TODO:
        1. FIX FOR ISSUE #25
    */

    // OLD: this has to be async so applyTextboxes finishes updating the doc at each call
    // also this implementation is outdated (used to be for propagating template textbox content down to all snippets)
    async snippetTextboxDispatcher(templateId: string, textboxId: number, relativePos: number, oldContent: string): Promise<void>{
        let snippets = this.snippetsManager.snippetTracker.filter(s => s.template_id === templateId);
        // console.log("snippets: ", snippets);
        const textbox = this.get(textboxId);
        if(textbox){
            for(const snippet of snippets){
                let existingTextbox = this.textboxesTracker.find(t => (t.snippetId === snippet.id) && (textbox!.from === t.from));
                console.log("existing textbox: ", existingTextbox);
                // If there is already a textbox at the position -> do not update this textbox?
                // Otherwise, create a new textbox
                if(!existingTextbox){
                    const newTextbox : Textbox = {
                        id: this.generateTextboxId(),
                        content: textbox.content, 
                        line: snippet.start_line + relativePos,
                        from: textbox.from,
                        to: textbox.to,
                        templateId: templateId,
                        snippetId: snippet.id
                    }
                    this.textboxesTracker.push(newTextbox);

                    console.log("textboxTracker after snippetTextboxDispatcher was called: ", this.textboxesTracker );
                    await this.snippetsManager.applyTextboxes(
                        templateId,
                        snippet.id,
                        newTextbox.line,
                        [newTextbox.from, newTextbox.from + oldContent.length],
                        newTextbox.content,
                        newTextbox.id
                    );
                }
            }
        } 
        else{
            console.log("for some reason the textbox was not found");
        }
    }

    /**
     * diffCheck:
     * Method responsible for:
     *  - Running diffWords with a snippet that was edited and its linked template and getting the diff
     *  - Dispatching textboxes in the template and edited snippet (through templateTextboxDispatcher)
     * 
     * This method is called in: update (CodeMirrorPlugin.ts)
     */

    diffCheck(snippet: Snippet, line: number, view: EditorView): void{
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
            // pointer used to get the position of the diff (character level, relative to snippet content)
            let p = 0;
            // parse through snippet content until diff is found -> get position of diff -> add textbox
            for(let i = 0; i < diffs.length; i++){
                const diff = diffs[i];
                // when characters are added or removed from a word, diff outputs it as (deletion -> insertion)
                if(diff.removed){
                    if(i + 1 < diffs.length && diffs[i + 1].added){
                        console.log(`${diffs[i + 1].value} added at position ${p}`);
                        this.templateTextboxDispatcher(template, diff.value, line, p, snippet, diffs[i + 1].value, view);
                        i++;
                    }
                    else{
                        console.log(`${diff.value} removed at position ${p}`);
                        this.templateTextboxDispatcher(template, "", line, p, snippet, diff.value, view);
                    }
                }
                else if(diff.added){
                    console.log(`${diff.value} added at position ${p}`);
                     this.templateTextboxDispatcher(template, "", line, p, snippet, diff.value, view);
                    return;
                }
                else{
                    p += diff.value.length;
                }
            }
        }
    }


    /**
     * updateTextbox:
     * Method responsible for:
     *  - Updating the positions of the textboxes each time the document changes
     *  - Reapplying textbox decorations accordingly
     * 
     * This method is called in: update (CodeMirrorPlugin.ts)
     */

    updateTextbox(snippetId: string, update: ViewUpdate, view: EditorView): void{
        const doc = view.state.doc;
        const textboxes = this.textboxesTracker.filter(t => t.snippetId === snippetId);
        if(textboxes.length != 0){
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
                    }
                    //case 2 -> edits in same line as textbox
                    else if(updateFrom <= textbox.line && updateTo >= textbox.line){
                        console.log("edit is in same line as textbox");
                        const updateOffset = fromA - doc.line(textbox.line).from;
                        // case 2.1 -> edit is before the textbox
                        if(updateOffset < textbox.from){
                            const delta = inserted.length - (toA - fromA);
                            console.log("the delta is: ", delta);
                            textbox.from += delta;
                            textbox.to += delta;
                            // console.log("edit before the textbox, new from and to: ", textbox.from, textbox.to);
                        }
                    }
                }
                console.log("updated textbox tracker: ", this.textboxesTracker);
            });
            for(const textbox of textboxes){
                this.snippetsManager.applyTextboxes(
                    textbox.templateId,
                    textbox.snippetId!,
                    textbox.line,
                    [textbox.from, textbox.to],
                    textbox.content,
                    textbox.id
                );
            }
        }
    }
}

