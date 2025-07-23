import { diffWords } from 'diff';
import { TemplatesManager } from './TemplatesManager';
import { SnippetsManager } from './snippetManager';
import { Snippet, Textbox, Template } from './types';
import { EditorView, WidgetType, ViewUpdate }from '@codemirror/view';

// TextboxWidget Class: Provides the DOM widget for textboxes in the editor

export class TextboxWidget extends WidgetType{
    content: string;
    from: number;
    to: number;
    id: number;
    snippet: Snippet;

    constructor(content: string, from: number, to: number, id: number, snippet: Snippet){
        super();
        this.content = content;
        this.from = from;
        this.to = to;
        this.id = id;
        this.snippet = snippet;
    }
    
    eq(other: TextboxWidget): boolean{
        return other.id === this.id;
    }

    toDOM(view: EditorView){
        const input = document.createElement("input");
        input.type = "text";
        input.value = this.content;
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
                detail:{id: this.id, content: newValue, snippet: this.snippet, view}
            });
            document.dispatchEvent(event);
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
    private templatesManager : TemplatesManager
    private snippetsManager : SnippetsManager
    private textboxCounter = 0;

    constructor (templates: TemplatesManager, snippets: SnippetsManager){
        this.templatesManager = templates;
        this.snippetsManager = snippets;

       /** 
         * Event listener that activates when a textbox widget's input is edited
         *  - Resize the textbox and replace the value
         *  - Create and dispatch a custom event to update the textbox
        */ 
        document.addEventListener('textboxUpdate', e => {
            const customEvent = e as CustomEvent<{ id: number; content: string, snippet: Snippet, view: EditorView}>;
            const { id, content, snippet, view } = customEvent.detail;
            // console.log(customEvent.detail);

            // Get the textbox that was edited
            const template = this.templatesManager.get(snippet.template_id);
            const textbox = template!.textboxes.find(t => t.id === id);
            
            if(textbox){
                this.snippetsManager.applyTextboxes(
                    snippet.id,
                    textbox.line,
                    [textbox.from, textbox.to],
                    content,
                    textbox.id
                );
                textbox.content = content;
                textbox.to = textbox.from + content.length;
                this.snippetsManager.update(view); 
                console.log("updated snippets ", this.snippetsManager.snippetTracker);
            }
            else{
                console.log("textbox not found, textboxTracker:", template!.textboxes);
            }
        });
    }

    snippetTextboxes(template: Template, snippetId: string): Textbox[]{
        return template.textboxes.filter(t => t.snippetId === snippetId);
    }

    generateTextboxId = (): number => {
        const id = Date.now() + (this.textboxCounter++);
        return id;
    }

    checkTextboxExists(template: Template, line: number, position: number, content: string): Textbox | undefined{
        const templateTextboxes = template.textboxes;
        for(const t of templateTextboxes){
            if(t.line === line){
                if(t.from <= position && t.to >= position + content.length){
                    console.log("textbox found: ", t);
                    return t;
                }
            }
        }
        return;
    }

    checkNeighboring(snippet: Snippet): number[][]{
        const template = this.templatesManager.get(snippet.template_id);
        const textboxes = template!.textboxes.filter(t => (t.snippetId === snippet.id));
        const lineMap = new Map<number,{from: number, to: number, id: number}[]>();
        const toMerge: number[][] = [];
        for(const t of textboxes){
            if(!(lineMap.has(t.line))){
                lineMap.set(t.line, []);
            }
            lineMap.get(t.line)!.push({
                from: t.from,
                to: t.to,
                id: t.id
            });
        }

        for(const line of lineMap.keys()){
            const lineTextboxes = lineMap.get(line);
            if (!lineTextboxes || lineTextboxes.length < 2){
                continue;
            }

            lineTextboxes.sort((a, b) => a.from - b.from);
            for(let i = 0; i < lineTextboxes.length - 1; i++){
                const curr = lineTextboxes[i];
                const next = lineTextboxes[i + 1];
                if(next.from <= curr.to){
                    toMerge.push([curr.id, next.id]);
                }
            }
        }
        console.log("toMerge: ", toMerge);
        return toMerge;
    }

    merge(template: Template, ids: number[][]){
        const textboxes = template.textboxes;
        for(const pair of ids){
            const t1 = textboxes.find(t => t.id === pair[0]);
            const t2 = textboxes.find(t => t.id === pair[1]);
            const snippet = this.snippetsManager.snippetTracker.find(s => s.id === t1!.snippetId);
            
            let newTextboxes;
            if(t2!.to >= t1!.to){
                newTextboxes = textboxes.filter(t => (t.id !== t1!.id) && (t.id !== t2!.id - 1));
                this.snippetsManager.removeTextboxDeco(t1!.id, snippet!);
            }
            else{
                newTextboxes = textboxes.filter(t => (t.id !== t2!.id) && (t.id !== t1!.id - 1));
                this.snippetsManager.removeTextboxDeco(t2!.id, snippet!);
            }
            template.textboxes = newTextboxes;
            console.log("template textboxes: ", template.textboxes);
        }
    }

   
    addPlaceholders(template: Template, changes: {content: string, line: number, position: number}[]): string{
        const templateContent = template.content.split("\n");
        const regex = /{{\s*(.*?)\s*}}/g;
        let offset = 0;
        templateContent.forEach((str, line) => {
            let match: RegExpExecArray | null;
            while((match = regex.exec(str)) !== null){
                const mContent = match[1].trim();
                const mPosition = match.index - offset;
                if(!(changes.find(c => c.line === line && c.position === mPosition))){
                    changes.push({
                        content: mContent,
                        line: line,
                        position: mPosition
                    });
                }
                offset += 4;
            }
        });
        console.log("placeholders to be added: ", changes);
        const content = this.templatesManager.getContent(template.id);
        const lines = content.split('\n');
        for(let i = lines.length - 1; i >= 0; i--){
            const lineChanges = changes.filter(c => c.line === i);
            if(lineChanges.length === 0){
                continue;
            }
            let line = lines[i];
            lineChanges.sort((a, b) => b.position - a.position);
            for(const change of lineChanges){
                if(change.content.length > 0){
                    line = line.slice(0, change.position) + `{{${change.content}}}` + line.slice(change.position + change.content.length);
                }
                else{
                    line = line.slice(0, change.position - 1) + ' {{}}' + line.slice(change.position - 1);
                }
            }
            lines[i] = line;
        }
        return lines.join('\n');
    }

    templateTextboxDispatcher(template: Template, line: number, position: number, content: string){
        const textbox = {
            id: this.generateTextboxId(),
                content: content,
                line: line,
                from: position,
                to: position + content.length,
                templateId: template.id
        }
        template.textboxes.push(textbox);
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

    async snippetTextboxDispatcher(template: Template, editedSnippet: Snippet, newContent: string, oldContent: string, line: number, position: number){
        const snippets = this.snippetsManager.getSnippets(template.id);
        for(const snippet of snippets){
            let textbox = {
                id: this.generateTextboxId(),
                content: newContent,
                line: line,
                from: position,
                to: position + newContent.length,
                templateId: snippet.template_id,
                snippetId: snippet.id
            };
            if(snippet.id === editedSnippet.id){
                template!.textboxes.push(textbox);
                await this.snippetsManager.applyTextboxes(snippet.id, line, [textbox.from, textbox.to], newContent, textbox.id);
                const toMerge = this.checkNeighboring(editedSnippet);
                if(toMerge.length > 0){
                    this.merge(template, toMerge);
                }
            }
            else{
                textbox.content = oldContent;
                textbox.to = position + oldContent.length;
                template!.textboxes.push(textbox);
                await this.snippetsManager.applyTextboxes(snippet.id, line, [textbox.from, textbox.to], oldContent, textbox.id, true);
            }
        }
    }

    diffCheck(snippet: Snippet): void{
        const template = this.templatesManager.get(snippet.template_id);
        const templateContent = this.templatesManager.getContent(template!.id);
        console.log("template content: ", templateContent);
        console.log("snippet content: ", snippet.content);
        const sLines = snippet.content.split('\n');
        const tLines = templateContent.split('\n');
        let changes = [];

        if(sLines.length != tLines.length){
            console.warn("the number of lines in the snippet is different from the number of lines in the template");
            return;
        }

        for(let i = 0; i < tLines.length; i++){
            const tLine = tLines[i];
            const sLine = sLines[i];
            
            if(tLine === sLine){
                continue;
            }

            const diffs = diffWords(tLine, sLine);
            console.log("diff output", diffs);
            let sp = 0;
            let tp = 0;
            for(let j = 0; j < diffs.length; j++){
                const diff = diffs[j];
                if(diff.removed){
                    if(j + 1 < diffs.length && diffs[j + 1].added){
                        console.log(`${diffs[j + 1].value} replaced at position ${sp}`);
                        if(!this.checkTextboxExists(template!, i, sp, diffs[j + 1].value)){
                            this.templateTextboxDispatcher(template!, i, tp, diff.value);
                            this.snippetTextboxDispatcher(template!, snippet, diffs[j + 1].value, diff.value, i, sp);  
                        }
                        changes.push({
                            content: diff.value,
                            line: i,
                            position: tp
                        });       
                        sp += diffs[j + 1].value.length;
                        tp += diffs[j].value.length;
                        j += 1;
                        continue;
                    }
                    else{
                        console.log(`${diff.value} removed at position ${sp}`);
                        if(!this.checkTextboxExists(template!, i, sp, "")){
                            this.templateTextboxDispatcher(template!, i, tp, diff.value);
                            this.snippetTextboxDispatcher(template!, snippet, "", diff.value, i, sp);
                        }
                        changes.push({
                                content: diff.value,
                                line: i,
                                position: tp
                        });    
                    } 
                }
                else if(diff.added){
                    console.log(`${diff.value} added at position ${sp}`);
                    if(!this.checkTextboxExists(template!, i, sp, diff.value)){
                        this.templateTextboxDispatcher(template!, i, tp, "");
                        this.snippetTextboxDispatcher(template!, snippet, diff.value, "", i, sp);
                    }
                    changes.push({
                        content: "",
                        line: i,
                        position: tp
                    });
                    sp += diff.value.length;
                    tp += diff.value.length;
                }
                else{
                    sp += diff.value.length;
                    tp += diff.value.length;
                }
            }
        }
        const newTemplateContent = this.addPlaceholders(template!, changes);
        console.log("textbox tracker: ", template!.textboxes);
        this.templatesManager.edit(template!.id, newTemplateContent);
    }

    updateTextbox(snippet: Snippet, update: ViewUpdate, view: EditorView): void{
        const doc = view.state.doc;
        const template = this.templatesManager.get(snippet.template_id);
        const textboxes = template!.textboxes.filter(t => t.snippetId === snippet.id);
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
                // const insertedLines = inserted.toString().split("\n").length - 1;
                // const removedLines = doc.lineAt(toA).number - doc.lineAt(fromA).number;
                const updateFrom = doc.lineAt(fromA).number;
                const updateTo = doc.lineAt(toA).number;
                for(const textbox of textboxes){
                    const textboxLine = snippet.start_line + textbox.line;
                    //case 1 -> edits in same line as textbox
                    if(updateFrom <= textboxLine && updateTo >= textboxLine){
                        console.log("edit is in same line as textbox");
                        const updateOffset = fromA - doc.line(textboxLine).from;
                        // case 2.1 -> edit is before the textbox
                        if(updateOffset < textbox.from){
                            const delta = inserted.length - (toA - fromA);
                            console.log("the delta is: ", delta);
                            textbox.from += delta;
                            textbox.to += delta;
                            console.log("edit before the textbox, new from and to: ", textbox.from, textbox.to);
                        }
                    }
                    // case 2 -> lines inserted/removed before textbox
                    else if(updateFrom < textboxLine){
                        console.log("edit is in the line before the textbox");
                        // textbox.line += insertedLines - removedLines;
                    }
                }
            });
            console.log("new textbox tracker: ", template!.textboxes);
            for(const textbox of textboxes){
                this.snippetsManager.applyTextboxes(
                    textbox.snippetId!,
                    textbox.line,
                    [textbox.from, textbox.to],
                    textbox.content,
                    textbox.id
                );
            }
        }
    }

    dropTextboxes(snippet: Snippet){
        const template = this.templatesManager.get(snippet.template_id);
        if(!template) return;
        const textboxes = template.textboxes.filter(t => !t.snippetId);
        let lines = snippet.end_line - snippet.start_line;
        let textboxMap = new Map<number, Textbox[]>();
        while(lines >= 0){
            textboxMap.set(lines, []);
            lines--;
        }
        
        for(const t of textboxes){
            const textbox = {
                id: this.generateTextboxId(),
                content: t.content,
                line: t.line,
                from: t.from,
                to: t.to,
                templateId: t.templateId,
                snippetId: snippet.id
            }
            template.textboxes.push(textbox);
            textboxMap.get(t.line)!.push(textbox);
        }

        for(const k of textboxMap.keys()){
            const arr = textboxMap.get(k);
            for(const t of arr!){
                this.snippetsManager.applyTextboxes(snippet.id, k, [t.from, t.to], t.content, t.id);
            }
        }
        console.log("updated textbox tracker: ", template.textboxes);
    }
}