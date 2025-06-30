import { diffChars, /* Change */ } from 'diff';
import { TemplatesManager } from './TemplatesManager';
import { SnippetsManager } from './snippetManager';
import { LibraryWidget } from './LibraryWidget';
import { Snippet } from './types';

export class TextboxesManager {
    private templatesManager : TemplatesManager
    // private snippetsManager : SnippetsManager
    // private libraryWidget : LibraryWidget

    constructor (templates: TemplatesManager, snippets: SnippetsManager, library: LibraryWidget){
        this.templatesManager = templates;
        // this.snippetsManager = snippets;
        // this.libraryWidget = library;
    }

    textboxDispatcher(): void{
        
    }

    diffCheck(snippet: Snippet): void{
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
        // parse through snippet content until -> get position of diff -> add textbox
        for(const diff of diffs){
            if(diff.added){
                // TODO: handle insertion case
                console.log(`${diff.value} added at position ${p}:`);
                break;
            }
            else if(diff.removed){
                // TODO: handle deletion case
                console.log(`${diff.value} removed at position ${p}:`);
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
