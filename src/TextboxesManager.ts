import { diffChars } from 'diff';
import { TemplatesManager } from './TemplatesManager';
import { SnippetsManager } from './snippetManager';
import { LibraryWidget } from './LibraryWidget';
import { Snippet, /* Textbox ,*/ Template } from './types';
import { EditorView, /* Decoration, DecorationSet, */ WidgetType } from '@codemirror/view'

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
    private templatesManager : TemplatesManager
    private snippetsManager : SnippetsManager
    // private libraryWidget : LibraryWidget

    constructor (templates: TemplatesManager, snippets: SnippetsManager, library: LibraryWidget){
        this.templatesManager = templates;
        this.snippetsManager = snippets;
        // this.libraryWidget = library;
    }

    templateTextboxDispatcher(template: Template, position: number,){
        const newContent = template.content.slice(0, position) + "{{}}" + template.content.slice(position);
        this.templatesManager.edit(template.id, newContent);
        console.log("updated template content", newContent);
        // this.templatesManager.upd()
    }

    snippetTextboxDispatcher(position: number, view: EditorView): void{
        this.snippetsManager.assignDecorations(view);
    }

    diffCheck(snippet: Snippet, view: EditorView): void{
        console.log("diffCheck function called")
        const template = this.templatesManager.get(snippet.template_id);
        let templateContent =  template?.content;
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
                    this.templateTextboxDispatcher(template, p);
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
