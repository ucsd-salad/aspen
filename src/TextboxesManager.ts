import { diffWords } from 'diff';
import { TemplatesManager } from './TemplatesManager';
import { SnippetsManager, updateTextboxEffect } from './snippetManager';
import { ISnippet, ITextbox, ITemplate, DiffPosition } from './types';
// import { EditorView, ViewUpdate }from '@codemirror/view';
import { LibraryWidget } from './LibraryWidget';
import { RangeSet, } from '@codemirror/state';
import { Decoration, EditorView } from '@codemirror/view';

/**
 * Class responsible for creating, managing, tracking, and updating textboxes.
 * Maintains connections between textboxes in templates (library view) and textboxes in snippets (editor).
 */

export class TextboxesManager {
    private templatesManager : TemplatesManager
    private snippetsManager : SnippetsManager
    private libraryWidget : LibraryWidget | undefined;
    private textboxCounter = 0;
    // private ignoreUpdate: Set<number>;
    private ignoreDiff: Set<string>;

    constructor (templates: TemplatesManager, snippets: SnippetsManager ){
        this.templatesManager = templates;
        this.snippetsManager = snippets;
        // this.ignoreUpdate = new Set<number>();
        this,this.ignoreDiff = new Set<string>();
    }

    setLibraryWidget( library : LibraryWidget){
        this.libraryWidget = library;
    }

    /**
     * Function to generate textbox IDs.
     * @returns a numerical ITextbox ID.
     */

    private generateTextboxId = (): number => {
        const id = Date.now() + (this.textboxCounter++);
        return id;
    }

    /**
     * Helper function to check whether a textbox already exists at a particular line and character position. Searches all textboxes in a line,
     * including both template and snippet textboxes.
     * @param template - The linked template.
     * @param line - The line (relative to the template/snippet) where the textbox is located.
     * @param position - The character position of the textbox in the template (relative to line).
     * @param content - The content of the textbox to search for. 
     * @param snippetId - Optional parameter to search for existing textboxes within a snippet only, excluding template textboxes. 
     * @param checkContent - Optional parameter to exclude textboxes that have the same content as the `content` paramenter
     * 
     * @returns The textbox that is found. If a textbox is not found, `undefined` is returned instead.
     */

    // TODO: Function will have to be deleted or modified since we are recalculating
    /*
    private checkTextboxExists(template: ITemplate, line: number, position: number, content: string, snippetId?: string, checkContent?: boolean): ITextbox | undefined{
        let textboxes = template.textboxes.filter(t => t.line === line);
        if(snippetId){
            textboxes = textboxes.filter(t => t.snippetId === snippetId);
        }
        for(const t of textboxes){
            if(t.from === position || (t.from <= position && t.to >= position + content.length) || t.to === position || t.to === position + content.length){
                if(checkContent){
                    if(t.content !== content){
                        return t;
                    }
                    continue;
                }
                else{
                    return t;
                }
            }
        }
        return;
    }
    */

    private checkTextboxExists(template: ITemplate, line: number, from: number): ITextbox | undefined{
        let textboxes = template.textboxes.filter(t => t.line === line && t.from === from && !t.snippetId);
        if(textboxes.length > 1){
            console.warn("More than one textbox at the same position: ", textboxes);
            return;
        }
        else if(textboxes.length == 1){
            return textboxes[0];
        }
        return;
    }

    /**
     * Helper function to help calculate the positions of textboxes in non-edited snippets. Calculates the position based on the to value of the previous
     * textbox within the line and an offset of the number of characters between the previous textbox and the textbox to be inserted (given by the template's textbox).
     * 
     * @param template - The template linked to the snippet.
     * @param snippet - The snippet where the textbox will be inserted.
     * @param line - The line (relative to the template/snippet) where the textbox is located.
     * @param tp - Template position: character position of the textbox in the template (relative to line).
     * @param sp - Snippet position: character position of the textbox in the snippet (relative to line).
     * @returns The `from` value of the textbox.
     */

    /**
     * Helper function to normalize the positions of placeholders when an empty textbox is added to the template.
     * In templates, empty textboxes come from insertion diffs and result in an offset of 1-2 characters depending on what was inserted.
     * @param lineTokens - Set of textboxes/tokens in a line
     * @param line  - The line's content 
     */

    private normalizePositions(lineTokens: ITextbox[], line: string){
        if(lineTokens.find(c => c.content === '')){
            // Decrement since lineTokens is sorted in descending order
            for(let i = lineTokens.length - 1; i >= 0; i--){
                let p = i - 1;
                const curr = lineTokens[i];
                 // If the current textbox is empty, normalize the positions of the following textboxes
                if(curr.content === ''){
                    const prevChar = line.slice(curr.from - 1, curr.from);
                    while(p >= 0 && p !== i){
                        // If the insertion doesn't contain a space (the previous character is not a space), only increment the following textboxes by 1
                        if(!(/\s/.test(prevChar))){
                            lineTokens[p].from += 1
                        }
                        lineTokens[p].from -= 2;
                        p--;
                    }
                }
            }
        }
    }

    /**
     * Method that updates the template content with placeholders ({{}}) where textboxes are rendered in the library. 
     * @param template - The template to be updated. 
     * @returns The updated template content with placeholders.
     */

    private addPlaceholders(template: ITemplate): string{
        const textboxes = template.textboxes.filter(t => !t.snippetId).map(t => ({ ...t }));;
        const content = this.templatesManager.getContent(template.id, true);
        const lines = content.split('\n');

        // Map the tokens/textboxes by line. Each line is mapped to an array of textboxes in that line
        const tokensByLine = new Map<number, ITextbox[]>();
        for(const textbox of textboxes){
            if(!tokensByLine.has(textbox.line)){
                tokensByLine.set(textbox.line, []);
            }
            tokensByLine.get(textbox.line)!.push(textbox);
        }

        for(let[i, lineTokens] of tokensByLine.entries()){
            if(i < 0 || i >= lines.length) continue;

            let line = lines[i];
            // Sort the array of textboxes in descending order to ensure placeholders are inserted at the correct positions as the line updates
            lineTokens = lineTokens.sort((a, b) => b.from - a.from);
            this.normalizePositions(lineTokens, line);
        
            for(const token of lineTokens){
                if(lineTokens.length === 0) continue;

                if(token.from < 0 || token.from > line.length){
                    console.warn("the position is out of bounds: ", token.from);
                }
                if(token.content.length > 0){
                    // Make sure the text sliced isn't out of bounds
                    const endPosition = Math.min(token.from + token.content.length, line.length);
                    line = line.slice(0, token.from) + `{{${token.content}}}` + line.slice(endPosition);
                }
            }
            lines[i] = line;
        }
        return lines.join('\n');
    }

    /**
     * Method that creates textboxes in templates.
     * @param template - The template where the textbox is created.
     * @param line - The line (relative to the template/snippet) where the textbox is located.
     * @param position - The character position of the textbox in the template (relative to line).
     * @param content - The content of the textbox (original text).
     * 
     */

    // TODO: Textboxes are only added to the template during replacements
    private templateTextboxDispatcher(template: ITemplate, line: number, position: number, content: string){
        // Check to prevent extra textboxes from being created
        if(template.textboxes.find(t => t.line === line && (t.from === position))) return;

        const existingTemplateTextbox = template.textboxes.find(t => t.line === line && (t.to === position + content.length));
        if(existingTemplateTextbox){
            if(position < existingTemplateTextbox.from){
                template.textboxes = template.textboxes.filter(t => t.id !== existingTemplateTextbox.id);
            }
        }
        const textbox = {
            id: this.generateTextboxId(),
            content: content,
            line: line,
            from: position,
            to: position + content.length,
            templateId: template.id,
        }
        template.textboxes.push(textbox);
        this.libraryWidget?.update()
    }

    /**
     * Method that creates textboxes in snippets. Dispatches textboxes in both the edited snippet and other snippet instances of the same template.
     * @param template - The linked template.
     * @param editedSnippet - The snippet that was edited/has diffs.
     * @param newContent - The content of the textbox after the change (in the edited snippet).
     * @param oldContent - The original content of the textbox before the change.
     * @param line - The line (relative to the template/snippet) where the textbox is located.
     * @param sp - Snippet position: character position of the textbox in the snippet (relative to line).
     * @param tp - Template position: character position of the textbox in the template (relative to line).
     * @param spaceBefore - Optional parameter indicating whether the textbox was created with a space before the insertion. 
     */
    
    // TO-DO: Get each snippets view vs passing one view in 
    private async snippetTextboxDispatcher(diffPositions: Map<string, DiffPosition>, template: ITemplate, view: EditorView){
        const snippets = this.snippetsManager.getSnippets(template.id);
        const textboxMap = this.snippetsManager.textboxMap;
        type Pending = {
            view: EditorView,
            decos: RangeSet<Decoration>;
        }
        const viewDecos = new Map<EditorView, RangeSet<Decoration>>();
        const pending: Pending[] = [];
        for(const [key, position] of diffPositions.entries()){
            const { id, original, positions } = position;
            const [lineStr, tpStr] = key.split(':');

            const line = parseInt(lineStr);
            const tp = parseInt(tpStr);

            textboxMap.set(id, RangeSet.empty);
            for(const s of snippets){
                const snippetPos = positions.get(s.id);
                const content = snippetPos?.content ?? original;
                const from = snippetPos?.pos ?? tp;
                const to = from + content.length;

                const highlight: ITextbox = {
                    id: id,
                    content: content,
                    line: line,
                    from: from,
                    to: to,
                    templateId: template.id,
                    snippetId: s.id
                };
                console.log("highlight being created: ", highlight);
                template.textboxes.push(highlight);

                const doc = view.state.doc;
                const targetLine = doc.line(s.start_line + line);
                let absFrom = targetLine.from + from;
                let absTo = targetLine.from + to;
                const color = this.snippetsManager.hexToRgba(template.color) || '#7a7a7a83'

                const newDeco = Decoration.mark({
                attributes: {
                    style : `background-color: ${color}`,
                },
                inclusive: false,
                textboxId: id
                }).range(absFrom, absTo);
                
                const existing = viewDecos.get(view) ?? RangeSet.empty;
                viewDecos.set(view, existing.update({add: [newDeco]}));

                const currDecos = textboxMap.get(id);
                if(!currDecos){
                    console.warn("Curr decos not found");
                    continue;
                }
                const updatedDecos = currDecos.update({
                    add: [newDeco]
                });
                textboxMap.set(id, updatedDecos);

                for(const [view, decos] of viewDecos.entries()){
                    pending.push({view, decos});
                }
            }
        }

        console.log("pending highlights: ", pending);
        await new Promise<void>((resolve) => {
            requestAnimationFrame(() => {
                for(const {view, decos} of pending){
                    view.dispatch({
                        effects: updateTextboxEffect.of(decos),
                    });
                }
                resolve();
            });
        });
    }

    /**
     * Method comparing a particular snippet with its linked template. When diffs are detected, textboxes are created depending on the type of diff.
     * The three main types of diffs are replacements, removals, and insertions. 
     * 
     * @param snippet - The snippet to be compared.
     * @param inserted - The amount of characters inserted from the document update. Negative if characters were removed.
     */
    diffCheck(snippet: ISnippet, view: EditorView){
        if(this.ignoreDiff.has(snippet.id)){
            this.ignoreDiff.delete(snippet.id);
            return;
        }

        const template = this.templatesManager.get(snippet.template_id);
        if(!template) return;
        template.textboxes = template.textboxes.filter(t => !t.snippetId);
        const snippets = this.snippetsManager.getSnippets(template.id);

        const diffPositions = new Map<string, DiffPosition>();
        for(const s of snippets){
            const templateContent = this.templatesManager.getContent(template.id, true);
            const sLines = s.content.split('\n');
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
                let sp = 0;
                let tp = 0;
                for(let j = 0; j < diffs.length; j++){
                    const diff = diffs[j];
                    if(diff.removed){
                        // Case 1 : A token was replaced with a new token.
                        if(j + 1 < diffs.length && diffs[j + 1].added){
                            const key = `${i}:${tp}`;
                            // console.log(`${diff.value} replaced at position ${sp} with ${diffs[j + 1].value}`);

                        
                            if(!diffPositions.has(key)){
                                const textbox = this.checkTextboxExists(template, i, tp);
                                let textboxId;
                                if(!textbox){
                                    textboxId = this.generateTextboxId();
                                    this.templateTextboxDispatcher(template, i, tp, diff.value); 
                                }
                                else{
                                    textboxId = textbox.id;
                                    console.log("textbox exists: ", textboxId);
                                    this.snippetsManager.textboxMap.set(textbox.id, RangeSet.empty);
                                }

                                diffPositions.set(key, {
                                    id: textboxId,
                                    original: diff.value,
                                    positions: new Map(), 
                                });
                            }

                            diffPositions.get(key)!.positions.set(s.id, {
                                content: diffs[j + 1].value,
                                pos: sp
                            });

                            // Increment the snippet pointer and template pointers accordingly and increment j since we handle diffs[j + 1] in this case
                            sp += diffs[j + 1].value.length;
                            tp += diffs[j].value.length;
                            j += 1;
                            continue;
                        }
                        else{
                            // Case 2 : A token was deleted
                            console.log(`${diff.value} removed at position ${sp}`);
                            // TODO: Deletion case -> grey out text instead of adding a textbox/highlight to indicate a removal
                            // Only increment the the template pointer
                            tp += diff.value.length - 1;
                        } 
                    }
                    else if(diff.added){
                        // Case 3 : A new token was inserted.
                        console.log(`${diff.value} added at position ${sp}`);
                        // TODO: Insertion case -> add a green highlight to indicate an addition 
                        // Incrememnt the template pointer by 2 to normalize
                        tp += 2;
                    }
                    else{
                        sp += diff.value.length;
                        tp += diff.value.length;
                    }
                }
            }
        }
        console.log("diffPositions: ", diffPositions);
        this.snippetTextboxDispatcher(diffPositions, template, view);
        // After all textboxes have been created, update the template content with placeholders
        // TODO: We only need to add placeholders/textboxes during the replacement case so this logic can be moved in that code block
        requestAnimationFrame(() => {
            const newTemplateContent = this.addPlaceholders(template!);

            if(newTemplateContent !== template!.content){
                this.templatesManager.edit(template!.id, newTemplateContent);
                // Dispatch a custom event to immediately update the libary view with the updated template content
                const updateLibrary = new CustomEvent('updateLibrary', {detail:{value: newTemplateContent}});
                document.dispatchEvent(updateLibrary);
            }
        });
    }
   
    /**
     * Updates the positions of all textboxes in a particular snippet when the document is updated.
     * @param snippet - The snippet that is being updated.
     * @param update - ViewUpdate object holding changes from the update.
     * @param view - EditorView object holding the document state of a particular cell.
     */

    /* TODO: This function might need to be omitted or modified since we aren't storing snippet textboxes
    * in memory anymore and all tracking/updating is handled by diff function
    */ 

    /* 
    async updateTextboxes(snippet: ISnippet, update: ViewUpdate, view: EditorView){
        const doc = view.state.doc;
        const oldDoc = update.startState.doc;
        const template = this.templatesManager.get(snippet.template_id);
        const textboxes = template!.textboxes.filter(t => t.snippetId === snippet.id);
        const updatedTextboxes: ITextbox[] = [];
        if(textboxes.length !== 0){
            update.changes.iterChanges((fromA, toA, fromB, toB, inserted) => {
                const insertedLines = inserted.toString().split("\n").length - 1; 
                const removedLines = oldDoc.lineAt(toA).number - oldDoc.lineAt(fromA).number;
                const oldSnippetLine = snippet.start_line - (insertedLines - removedLines);
                const updateFrom = doc.lineAt(fromA).number;

                for(const textbox of textboxes){
                    if(this.ignoreUpdate.has(textbox.id)){
                        this.ignoreUpdate.delete(textbox.id);
                        continue;
                    }
                    const textboxLine = (oldSnippetLine + textbox.line);
                    if(updateFrom > (snippet.start_line + textbox.line)){
                        continue;
                    }
                    else if(updateFrom == textboxLine){   
                        const updateOffset = fromA - doc.line(textboxLine).from;
                        // Update the from and to values of the textbox if the update was before the textbox
                        if(updateOffset < textbox.from){
                            const delta = inserted.length - (toA - fromA);
                            textbox.from += delta;
                            textbox.to += delta;
                        }
                        else if(textbox.from <= updateOffset && updateOffset <= textbox.to){
                            if(inserted.length === 0 && (toA - fromA) > 0){
                                const textboxLineStart = doc.line(textboxLine).from
                                const newContent = doc.sliceString(textboxLineStart + textbox.from, textboxLineStart + textbox.to - (toA - fromA));
                                this.replace(textbox, snippet, template!, textbox.line, newContent);
                                
                            }
                            else{
                                const textboxLineStart = doc.line(textboxLine).from
                                const newContent = doc.sliceString(textboxLineStart + textbox.from, textboxLineStart + textbox.to + inserted.length);
                                this.replace(textbox, snippet, template!, textbox.line, newContent);
                            }
                            this.ignoreDiff.add(snippet.id);
                            continue;
                        }
                    }
                    updatedTextboxes.push(textbox);
                    this.snippetsManager.applyHighlights(
                        textbox.snippetId!,
                        template!,
                        textbox.line,
                        [textbox.from, textbox.to],
                        textbox.id
                    );
                }
            });

            // Batch textbox updates in a set of promises
            const promises = updatedTextboxes.map((textbox) => {
                return this.snippetsManager.applyHighlights(
                    textbox.snippetId!,
                    template!,
                    textbox.line,
                    [textbox.from, textbox.to],
                    textbox.id
                );
            });
            await Promise.all(promises);
            console.log("all textboxes in the template: ", template?.textboxes);
        }
    }
    */

    /**
     * Handles textbox creation when a template is dropped into the document.
     * @param snippet - The snippet that is being created when the template is dropped.
     */

    // TODO: Modify to create textboxes that share an id with the template textboxes
    dropTextboxes(snippet: ISnippet){
        const template = this.templatesManager.get(snippet.template_id);
        if(!template) return;
        const textboxes = template.textboxes.filter(t => !t.snippetId);
        let lines = snippet.end_line - snippet.start_line;
        // create a map by line and textboxes per line
        let textboxMap = new Map<number, ITextbox[]>();
        while(lines >= 0){
            textboxMap.set(lines, []);
            lines--;
        }
        
        for(const t of textboxes){
            const textbox = {
                id: t.id,
                content: t.content,
                line: t.line,
                from: t.from,
                to: t.to,
                templateId: t.templateId,
                snippetId: snippet.id,
            }
            template.textboxes.push(textbox);
            textboxMap.get(t.line)!.push(textbox);
        }

        /*
        for(const k of textboxMap.keys()){
            const arr = textboxMap.get(k);
            for(const t of arr!){
                // this.ignoreUpdate.add(t.id);
                this.snippetsManager.applyHighlights(
                snippet.id,
                template,
                k,
                [t.from, t.to],
                t.id,
                );
            }
        }
        */
    }
}