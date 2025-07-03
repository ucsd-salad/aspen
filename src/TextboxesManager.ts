import { diffChars } from 'diff';
import { TemplatesManager } from './TemplatesManager';
import { SnippetsManager } from './snippetManager';
import { Snippet, Textbox, Template } from './types';
import { EditorView, WidgetType }from '@codemirror/view'

export class TextboxWidget extends WidgetType{
    name: string;

    constructor(name: string){
        super();
        this.name = name;
    }
    
    eq(other: TextboxWidget): boolean{
        return other.name === this.name;
    }

    toDOM(){
        const input = document.createElement("input");
        input.type = "text";
        input.value = this.name;
        input.style.width = "1ch";
        input.style.minWidth = "1ch";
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
    }

    get(id: number): Textbox | undefined {
        return this.textboxesTracker.find(t => t.id === id);
    }

    generateTextboxId = (): number => {
        const id = Date.now();
        return id;
    }

    templateTextboxDispatcher(template: Template, line: number, position: number,){
        const templateContent = this.templatesManager.getContent(template.id);
        let newContent = "";
        if(templateContent){
            newContent = templateContent.slice(0, position) + "{{}}" + template.content.slice(position);
        }
        
        const textbox : Textbox = {
            id: this.generateTextboxId(), 
            content: "",
            line: line,
            from: position,
            to: position,
            templateId: template.id
        }
        this.textboxesTracker.push(textbox);
        // this.textboxesMap.set(textbox.from, textbox.id);
        this.templatesManager.edit(template.id, newContent);
        console.log("updated template content", newContent);
    }
    /*
    TODO:
        1. Called when template textbox is updated (for now)
        2. update textboxesTracker with new textboxes
    */
    snippetTextboxDispatcher(templateId: string, textboxId: number): void{
        const snippets = this.snippetsManager.snippetTracker.filter(s => s.template_id === templateId);
        const t = this.get(textboxId);

        if(t){
        for(const snippet of snippets){
            const textbox : Textbox = {
                id: this.generateTextboxId(),
                content: t.content, 
                line: t.line,
                from: t.from,
                to: t.to,
                templateId: templateId,
                snippetId: snippet.id
            }
            this.textboxesTracker.push(textbox);
        }

        this.snippetsManager.applyTextboxes(templateId, snippets, t.line, [t.from, t.to], t.content)
        }
    }

    diffCheck(snippet: Snippet, line: number, view: EditorView): void{
        console.log("diffCheck function called")
        const template = this.templatesManager.get(snippet.template_id);
        let templateContent;
        if(template){
            templateContent =  this.templatesManager.getContent(template.id);
        }
        console.log("template content: ", templateContent);
        console.log("snippet content: ", snippet.content);
        if(!templateContent){
            console.warn("template content not found");
            templateContent = "";
        }

        const diffs = diffChars(templateContent, snippet.content);
        let p = 0;
        // parse through snippet content until diff is found -> get position of diff -> add textbox
        for(const diff of diffs){
            if(diff.added){
                // TODO: handle insertion case
                console.log(`${diff.value} added at position ${p}`);
                if(template){
                    this.templateTextboxDispatcher(template, line, p);
                }
                break;
            }
            else if(diff.removed){
                // TODO: handle deletion case
                console.log(`${diff.value} removed at position ${p}`);
                break;
            }
            else{
                p += diff.count;
            }
        }
        console.log("diff output", diffs);
    }

    updateTextbox(): void{

    }
}
