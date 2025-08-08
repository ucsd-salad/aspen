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
    private static activeWidgets = new Map<number, TextboxWidget>();
    private inputHandler?: (e: Event) => void;

    constructor(content: string, from: number, to: number, id: number, snippet: Snippet){
        super();
        this.content = content;
        this.from = from;
        this.to = to;
        this.id = id;
        this.snippet = snippet;

        TextboxWidget.activeWidgets.set(this.id, this);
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

        const resize = () => {
            input.style.width = input.value.length + 'ch';
        };

        /** 
         * Event listener to check when a textbox is edited
         *  - Resize the textbox and replace the value
         *  - Create and dispatch a custom event to update the textbox
        */ 

        this.inputHandler = (e: Event) => {
            if (!TextboxWidget.activeWidgets.has(this.id)){
                return;
            }

            resize();
            const newValue = input.value;
            const event = new CustomEvent("textboxUpdate", {
                detail:{id: this.id, content: newValue, snippet: this.snippet, view}
            });
            document.dispatchEvent(event);
        };

        input.addEventListener("input", this.inputHandler);
        input.addEventListener("mousedown", e => e.stopPropagation());
        input.addEventListener("keypress", e => e.stopPropagation());
        input.addEventListener("keydown", e => e.stopPropagation());
        input.addEventListener("keyup", e => e.stopPropagation());
        
        resize();
        return input;
    }

    destroy(){
        TextboxWidget.activeWidgets.delete(this.id);
        this.inputHandler = undefined;
    }
    
    static isActive(id: number): boolean {
        return TextboxWidget.activeWidgets.has(id);
    }

    static destroyWidget(id: number) {
        const widget = TextboxWidget.activeWidgets.get(id);
        if (widget) {
        widget.destroy();
        }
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
    private textboxUpdateHandler: (e: Event) => void;

    constructor (templates: TemplatesManager, snippets: SnippetsManager){
        this.templatesManager = templates;
        this.snippetsManager = snippets;
        this.textboxUpdateHandler = this.handleTextboxUpdate.bind(this);
        document.addEventListener('textboxUpdate', this.textboxUpdateHandler);
    }

    private handleTextboxUpdate(e: Event){
        const customEvent = e as CustomEvent<{ id: number; content: string, snippet: Snippet, view: EditorView }>;
        const { id, content, snippet, view } = customEvent.detail;

        if (!TextboxWidget.isActive(id)) {
        return;
        }

        const template = this.templatesManager.get(snippet.template_id);
        const textbox = template?.textboxes.find(t => t.id === id);
        
        if(textbox){
            this.snippetsManager.applyTextboxes(
                snippet.id,
                textbox.line,
                [textbox.from, textbox.to],
                content,
                textbox.id,
                false,
                false,
                true
            );
            textbox.content = content;
            textbox.to = textbox.from + content.length;
            this.snippetsManager.update(view);
        }
        else{
            TextboxWidget.destroyWidget(id);
        }
    }

    private generateTextboxId = (): number => {
        const id = Date.now() + (this.textboxCounter++);
        return id;
    }

    private checkTextboxExists(template: Template, line: number, position: number, content: string, snippetId?: string): Textbox | undefined{
        let textboxes = template.textboxes.filter(t => t.line === line);

        if(snippetId){
                textboxes = textboxes.filter(t => t.snippetId == snippetId);
        }

        for(const t of textboxes){
            if(t.from === position || (t.from <= position && t.to >= position + content.length)){
                return t;
            }
        }
        return;
    }

    private checkNeighboring(snippet: Snippet): number[][]{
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
        return toMerge;
    }

    private merge(template: Template, ids: number[][]){
        const textboxes = template.textboxes;
        for(const pair of ids){
            const t1 = textboxes.find(t => t.id === pair[0]);
            const t2 = textboxes.find(t => t.id === pair[1]);
            const snippet = this.snippetsManager.snippetTracker.find(s => s.id === t1!.snippetId);
            let newTextboxes : Textbox[] = [];
            if(!(t1 && t2)) return; 

            if(t1.to === t2.to){
                if(t1.from > t2.from){
                    newTextboxes = textboxes.filter(t => (t.id !== t1.id) && (t.id !== t1.id - 1));
                    this.snippetsManager.removeTextboxDeco(t1.id, snippet!);
                }
                else{
                    newTextboxes = textboxes.filter(t => (t.id !== t2.id) && (t.id !== t2.id - 1));
                    this.snippetsManager.removeTextboxDeco(t2.id, snippet!);
                }
            }
            else{
                if(t2.to > t1.to){
                    newTextboxes = textboxes.filter(t => (t.id !== t1.id));
                    this.snippetsManager.removeTextboxDeco(t1.id, snippet!);
                }
                else{
                    newTextboxes = textboxes.filter(t => (t.id !== t2.id));
                    this.snippetsManager.removeTextboxDeco(t2.id, snippet!);
                }
            }
            template.textboxes = newTextboxes;
        }
    }

    private async replace(snippet: Snippet, template: Template, line: number, position: number, content: string){
        const textbox = template.textboxes.find(t => t.snippetId === snippet.id && t.line === line && t.from === position);
        if(textbox){
            textbox.content = content;
            textbox.to = textbox.from + content.length;
            requestAnimationFrame(() => this.snippetsManager.removeTextboxDeco(textbox.id, snippet));
            await this.snippetsManager.applyTextboxes(
                snippet.id,
                line,
                [textbox.from, textbox.to],
                content,
                textbox.id
            );
        }
        else{
            console.warn("couldn't find textbox");
        }

    }

    private calculatePosition(template: Template, snippet: Snippet, line: number, tp: number, sp: number): number{
        let from;
        let sTextboxesBefore = template.textboxes.filter(t => t.snippetId === snippet.id && t.line === line && t.from < tp);
        let tTextboxesBefore = template.textboxes.filter(t => !t.snippetId && t.line === line && t.from < tp);
        if(sTextboxesBefore.length > 0){
            sTextboxesBefore = sTextboxesBefore.sort((a,b) => a.from - b.from);
            tTextboxesBefore = tTextboxesBefore.sort((a,b) => a.from - b.from);
            let sPrev = sTextboxesBefore[sTextboxesBefore.length - 1];
            const tPrev = tTextboxesBefore[tTextboxesBefore.length - 1];
            const offset = tp - tPrev.to;
            from = sPrev.to + offset;
            return from
        }
        return sp
    }

    private addPlaceholders(template: Template): string{
        const textboxes = template.textboxes.filter(t => !t.snippetId).map(t => ({ ...t }));;
        const content = this.templatesManager.getContent(template.id);
        const lines = content.split('\n');

        const tokensByLine = new Map<number, Textbox[]>();
        for(const textbox of textboxes){
            if(!tokensByLine.has(textbox.line)){
                tokensByLine.set(textbox.line, []);
            }
            tokensByLine.get(textbox.line)!.push(textbox);
        }

        for(let[i, lineTokens] of tokensByLine.entries()){
            if(i < 0 || i >= lines.length) continue;

            let line = lines[i];
            lineTokens = lineTokens.sort((a, b) => b.from - a.from);
            
            if(lineTokens.find(c => c.content === '')){
                for(let i = lineTokens.length - 1; i >= 0; i--){
                    let p = i - 1;
                    const curr = lineTokens[i];
                    if(curr.content === ''){
                        while(p >= 0 && p !== i){
                            lineTokens[p].from -= 2;
                            p--;
                        }
                    }
                }
            }
            
            for(const token of lineTokens){
                if(lineTokens.length === 0) continue;
                if(token.from < 0 || token.from > line.length){
                    console.warn("the position is out of bounds: ", token.from);
                }
                if(token.content.length > 0){
                    const endPosition = Math.min(token.from + token.content.length, line.length);
                    line = line.slice(0, token.from) + `{{${token.content}}}` + line.slice(endPosition);
                }
                else{
                    if(token.from > line.length){
                        line = line.slice(0, line.length) + ` {{}}`;
                    }
                    else if(token.from === line.length){
                        line = line.slice(0, line.length) + `{{}}`;
                    }
                    else{
                        line = line.slice(0, token.from) + `{{}}` + line.slice(token.from - 1);
                    }
                }
            }
            lines[i] = line;
        }
        return lines.join('\n');
    }

    private templateTextboxDispatcher(template: Template, line: number, position: number, content: string){
        if(template.textboxes.find(t => t.line === line && t.from === position)) return;
    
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

    private async snippetTextboxDispatcher(template: Template, editedSnippet: Snippet, newContent: string, oldContent: string, line: number, sp: number, tp: number){
        const snippets = this.snippetsManager.getSnippets(template.id);

        for(const snippet of snippets){
            let textbox = {
                id: this.generateTextboxId(),
                content: newContent,
                line: line,
                from: sp,
                to: sp + newContent.length,
                templateId: snippet.template_id,
                snippetId: snippet.id
            };

            if(snippet.id === editedSnippet.id){
                template!.textboxes.push(textbox);
                if(newContent === ''){
                    await this.snippetsManager.applyTextboxes(
                        snippet.id,
                        line,
                        [textbox.from, textbox.to],
                        newContent,
                        textbox.id,
                        false,
                        true,
                        true
                    );
                }
                else{
                    await this.snippetsManager.applyTextboxes(
                        snippet.id,
                        line,
                        [textbox.from, textbox.to],
                        newContent,
                        textbox.id
                    );
                }
            }
            else{
                // merge before calculating positions
                const toMerge = this.checkNeighboring(snippet);
                if(toMerge.length > 0){
                    this.merge(template, toMerge);
                    const tTextbox = template.textboxes.find(t => !t.snippetId && t.from === tp && t.line === line);
                    if(tTextbox && tTextbox.content !== oldContent){
                        tTextbox.content = oldContent
                        tTextbox.to = tTextbox.from + oldContent.length;
                    }
                }
                textbox.content = oldContent;
                textbox.from =  this.calculatePosition(template, snippet, line, tp, sp);
                textbox.to = textbox.from + oldContent.length;
                template!.textboxes.push(textbox);
                await this.snippetsManager.applyTextboxes(
                    snippet.id,
                    line,
                    [textbox.from, textbox.to],
                    oldContent,
                    textbox.id,
                    true
                );
            }
            const toMerge = this.checkNeighboring(snippet);
            if(toMerge.length > 0){
                this.merge(template, toMerge);
                const tTextbox = template.textboxes.find(t => !t.snippetId && t.from === tp && t.line === line);
                if(tTextbox && tTextbox.content !== oldContent){
                    tTextbox.content = oldContent
                    tTextbox.to = tTextbox.from + oldContent.length;
                }
            }
        }
    }

    diffCheck(snippet: Snippet){
        const template = this.templatesManager.get(snippet.template_id);
        const templateContent = this.templatesManager.getContent(template!.id);
        const sLines = snippet.content.split('\n');
        const tLines = templateContent.split('\n');

        if(sLines.length !== tLines.length){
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
                        const existingTextbox = this.checkTextboxExists(template!, i, sp, diffs[j + 1].value);
                        if(!existingTextbox){
                            this.templateTextboxDispatcher(template!, i, tp, diff.value);
                            this.snippetTextboxDispatcher(template!, snippet, diffs[j + 1].value, diff.value, i, sp, tp);  
                        }
                        else{
                            if(existingTextbox.content !== diffs[j + 1].value){
                                this.snippetTextboxDispatcher(template!, snippet, diffs[j + 1].value, diff.value, i, sp, tp);  
                            }
                        }
                        sp += diffs[j + 1].value.length;
                        tp += diffs[j].value.length;
                        j += 1;
                        continue;
                    }
                    else{
                        console.log(`${diff.value} removed at position ${sp}`);
                        if(!this.checkTextboxExists(template!, i, sp, "")){
                            this.templateTextboxDispatcher(template!, i, tp, diff.value);
                            this.snippetTextboxDispatcher(template!, snippet, "", diff.value, i, sp, tp);
                        }
                        tp += diff.value.length - 1;
                    } 
                }
                else if(diff.added){
                    console.log(`${diff.value} added at position ${sp}`);
                    const existingTextbox = this.checkTextboxExists(template!, i, sp, diff.value, snippet.id);
                    const token = diff.value.trim();
                    if(!existingTextbox){
                        this.templateTextboxDispatcher(template!, i, tp, "");
                        this.snippetTextboxDispatcher(template!, snippet, token, "", i, sp, tp);
                    }
                    else{
                        this.replace(snippet, template!, i, sp, token);
                    }
                    sp += diff.value.length;
                    tp += 2;
                }
                else{
                    sp += diff.value.length;
                    tp += diff.value.length;
                }
            }
        }
        requestAnimationFrame(() => {
            const newTemplateContent = this.addPlaceholders(template!);

            if(newTemplateContent !== template!.content){
                this.templatesManager.edit(template!.id, newTemplateContent);
                const updateLibrary = new CustomEvent('updateLibrary', {detail:{value: newTemplateContent}});
                document.dispatchEvent(updateLibrary);
            }
        });
    }

    async updateTextbox(snippet: Snippet, update: ViewUpdate, view: EditorView){
        const doc = view.state.doc;
        const oldDoc = update.startState.doc;
        
        const template = this.templatesManager.get(snippet.template_id);
        const textboxes = template!.textboxes.filter(t => t.snippetId === snippet.id);
        const updatedTextboxes: Textbox[] = [];

        if(textboxes.length !== 0){
            update.changes.iterChanges((fromA, toA, fromB, toB, inserted) => {
                const insertedLines = inserted.toString().split("\n").length - 1; 
                const removedLines = oldDoc.lineAt(toA).number - oldDoc.lineAt(fromA).number;
                const oldSnippetLine = snippet.start_line - (insertedLines - removedLines);
                const updateFrom = doc.lineAt(fromA).number;
                for(const textbox of textboxes){
                    const textboxLine = (oldSnippetLine + textbox.line);
                    if(updateFrom > (snippet.start_line + textbox.line)){
                        return;
                    }
                    else if(updateFrom == textboxLine){   
                        console.log("edit is in same line as textbox");
                        const updateOffset = fromA - doc.line(textboxLine).from;
                        if(updateOffset < textbox.from){
                            console.log("edit is before the textbox");
                            const delta = inserted.length - (toA - fromA);
                            textbox.from += delta;
                            textbox.to += delta;
                        }
                    }
                    updatedTextboxes.push(textbox);
                }
            });

            const promises = updatedTextboxes.map((textbox) => {
                return this.snippetsManager.applyTextboxes(
                    textbox.snippetId!,
                    textbox.line,
                    [textbox.from, textbox.to],
                    textbox.content,
                    textbox.id
                );
            });
            await Promise.all(promises);
            // console.log("template textboxes after update: ", template!.textboxes);
        }
    }


    /*
    use sharedId to get the corresponding textbox and update properly
    updateTemplateTextbox(template: Template, line: number, position: number){
        const templateTextbox = template.textboxes.find(t => !t.snippetId && t.line === line && (t.from <= position &&))
                for(const t of textboxes){
            if(t.from === position || (t.from <= position && t.to >= position + content.length)){
                return t;
            }
        }
    }
    */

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
                if(t.content === ''){
                    this.snippetsManager.applyTextboxes(
                        snippet.id,
                        k,
                        [t.from, t.to],
                        t.content,
                        t.id,
                        true
                    );
                }
                else{
                    this.snippetsManager.applyTextboxes(
                    snippet.id,
                    k,
                    [t.from, t.to],
                    t.content,
                    t.id
                    );
                }
            }

        }
    }
}
