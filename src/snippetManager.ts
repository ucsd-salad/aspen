/* eslint-disable prefer-const */
/* eslint-disable eqeqeq */
/* eslint-disable curly */
/* eslint-disable prettier/prettier */
/* eslint-disable @typescript-eslint/quotes */
/* eslint-disable prettier/prettier */
import { RangeSetBuilder, StateEffect, Range, StateField, Annotation } from '@codemirror/state';
import { ContentsManager } from "@jupyterlab/services";
import { TemplatesManager } from './TemplatesManager';
import { Snippet, Template } from "./types";
import { FormattedContent } from './LibraryWidget';
import {
  Decoration,
  DecorationSet,
  EditorView,
  ViewUpdate
} from '@codemirror/view';
import { TextboxWidget } from './TextboxesManager';
import { getTriggeredByCtrlEnter, setTriggeredByCtrlEnter } from './customkeyBinds';

/**
 * SnippetsManager Class
 * 
 * Responsible for managing snippet instances within the editor.
 * This class handles the creation, tracking, updating, and visualization of snippets.
 * It maintains the connection between snippet/template instances in the editor and their templates.
 */

// Defining annotation for when textbox changes document to prevent diff check from running when a textbox updates
export const InternalUpdate = Annotation.define<boolean>();
export const UpdateDocument = Annotation.define<boolean>();
// Defining StateEffect and StateField for textbox updates
export const updateTextboxEffect = StateEffect.define<DecorationSet>();
export const textboxStateField = StateField.define<DecorationSet>({
      create(){
        return Decoration.none;
      },
      update(deco, tr){
        for(let effect of tr.effects){
          if(effect.is(updateTextboxEffect)){
            return effect.value;
          }
        }
        return deco;
      },
      provide: f => EditorView.decorations.from(f)
    });

export class SnippetsManager {
  public cellCounter; /** Counter for generating unique cell IDs */
  public snippetTracker: Snippet[]; /** Array to keep track of all active snippets */
  public cellMap: Map<EditorView, string>; /** Map to associate editor views with their unique cell IDs */
  //private contentsManager : ContentsManager;
  private templatesManager : TemplatesManager;
  private textboxMap: Map<number, Range<Decoration>>; /** Map to help track textbox decorations for updates */

  /**
   * Initializes a new instance of the SnippetsManager
   */
  constructor( contentsManager : ContentsManager, templates : TemplatesManager){
    this.snippetTracker = [];
    this.cellMap = new Map();
    this.cellCounter = 0;
    this.templatesManager = templates;
    this.textboxMap = new Map<number, Range<Decoration>>();
    

    //this.contentsManager = contentsManager;
    /**Purpose: If the template is deleted it will call deleteSnippets */
    document.addEventListener('TemplateDeleted', (event: Event) => {
    const customEvent = event as CustomEvent;
    const templateID = customEvent.detail.templateID;

    this.deleteSnippetsByTemplate(templateID);
  });
  }

  /**
   * Assigns a unique cell ID to an editor view
   * 
   * @param view - The editor view to assign an ID to
   * @returns The assigned cell ID
   * 
   * If the view already has an ID, returns the existing ID.
   * Otherwise, increments the counter and assigns a new ID.
   */
  assignCellID(view : EditorView, cell_id : string) {
    if(!this.cellMap.has(view)) {
      this.cellMap.set(view, cell_id);
    }
    return this.cellMap.get(view);
  }

  /*
  getView(cell_id: string){
    for(const [view, id] of this.cellMap.entries()){
      if(id === cell_id){
        return view;
      }
    }
    return undefined;
  }
  */

  /**
   * Creates a new snippet instance in the editor
   * 
   * @param view - The editor view where the snippet is being created
   * @param startLine - The starting line number of the snippet
   * @param endLine - The ending line number of the snippet
   * @param templateID - The ID of the template this snippet is based on
   * @param content - The code content of the snippet
   * 
   * Method is called when a template is dropped or pasted into the editor.
   * It creates a new Snippet object and adds it to the snippetTracker.
   */
  create(view: EditorView, startLine: number, endLine: number, templateID: string, content: string, notebookId : string, cellIndex : string){
    const cellID = this.assignCellID(view, cellIndex);
    const snippet = {
      id: `${Date.now()}`,
      notebook_id : notebookId,
      cell_id: cellID ?? "", 
      content: content,
      start_line: startLine,
      end_line: endLine,
      template_id: templateID
    }
    this.snippetTracker.push(snippet);
    return snippet;
  }

  /**
   * Deletes all snippets associated with a specific template ID
   * 
   * @param templateID - The ID of the template whose snippets should be deleted
   * 
   * This method filters the snippetTracker to remove all snippets that match the given template ID.
   */

  deleteSnippetsByTemplate(templateID: string) {
    this.snippetTracker = this.snippetTracker.filter(snippet => {
      const keep = snippet.template_id !== templateID;
      if (!keep) {
        console.log(`Removed snippet for template ID: ${templateID}`);
      }
      return keep;
    });
    // console.log(`Snippets remaining after delete:`, this.snippetTracker);
  }

  //UNLESS I MAKE UPDATE TAKE IN ANOTHER VARABLE BEING EXIT SNIPPET AND IF ITS TRUE THEN DONT EXPAND AND SAME WITH THE OTHER THING???
  /**
   * Updates all snippet line positions after editor changes
   * 
   * @param view - The editor view being updated
   * @param update - The ViewUpdate object containing information about the changes
   * 
   * This method adjusts the start and end line numbers of snippets when:
   * - Text is inserted or deleted before a snippet (shifts the snippet)
   * - Text is inserted or deleted within a snippet (expands or contracts the snippet)
   * 
   * Known issues:
   * - Relies on template start and end positions which may not be accurate
   * - Requires cell ID to update the correct line numbers when multiple cells exist
   */
  update(view: EditorView, update?: ViewUpdate) {
      if (!update) return;
      const cellID = this.cellMap.get(view);
      if (!cellID) return;
  
      const oldDoc = update.startState.doc; //this is the previous editor state
      const newDoc = update.state.doc;     
      const newTotalLines = newDoc.lines; 
      
      //from A and to A are the new things that were added, so we checking it with old doc to see what was inserted and what was not
      update.changes.iterChanges((fromA, toA, fromB, toB, insertedText) => {
        const insertedLines = insertedText.toString().split("\n").length - 1; //how many new line inerted
        const removedLines = oldDoc.lineAt(toA).number - oldDoc.lineAt(fromA).number; //how many lines removed
    
        for (const snippet of this.snippetTracker) {
          let { start_line, end_line } = snippet;
          if (snippet.cell_id !== cellID) continue; 
          //  Text inserted above 
          if (fromA < oldDoc.line(start_line).from) {
            start_line += insertedLines - removedLines;
            end_line += insertedLines - removedLines;
          }
          else if (fromA >= oldDoc.line(start_line).from && toA <= oldDoc.line(end_line).to) {
                const atStart = (fromA === oldDoc.line(start_line).from);
                const AtEnd = (toA === oldDoc.line(end_line).to);
            //must be at the very start or very end and have clicked the keybind in order to exit snippet
                if(AtEnd && getTriggeredByCtrlEnter()){
                  setTriggeredByCtrlEnter(false);
                  continue;
                }
                else if(atStart && getTriggeredByCtrlEnter()){
                  setTriggeredByCtrlEnter(false);
                  start_line += 1;
                }
            end_line += insertedLines - removedLines;
          }
    
          //Prevent out-of-bounds issues
          start_line = Math.max(1, Math.min(start_line, newTotalLines));
          end_line = Math.max(start_line, Math.min(end_line, newTotalLines));
    
          snippet.start_line = start_line;
          snippet.end_line = end_line;

          const startPos = newDoc.line(start_line).from;
          const endPos = newDoc.line(end_line).to;
          const updatedSnippet = newDoc.sliceString(startPos, endPos);
          snippet.content = updatedSnippet;

          /* console.log("Updated Snippet content", {
            snippet_id : snippet.template_id,
            start_line,
            end_line,
            contentLength : updatedSnippet.length     
          })
          */
        }
      });
    }

  unsync( snippetId: string) : void {
    const snippet = this.snippetTracker.find(s => s.id === snippetId);

    if (!snippet){
      console.warn("Snippet to unsync is not found in the snippet tracker array");
      return;
    }

    this.snippetTracker = this.snippetTracker.filter(s => s.id !== snippetId);
    const template = this.templatesManager.get(snippet.template_id);
     if (!template){
      console.warn("Template not found during unsync");
      return;
    }

    template.textboxes = template.textboxes.filter(t => t.snippetId !== snippetId);
    this.removeSnippetTextboxDecos(template, snippet);
  }

  getView(id: string) : EditorView | undefined{
    for(const [view, cellId] of this.cellMap.entries()){
      if(cellId === id){
        return view;
      }
    }
  }

  /**
 * Creates decorations to visually highlight snippets in the editor
 * 
 * @param view - The editor view to apply decorations to
 * @returns A DecorationSet containing all the visual decorations for snippets

* This method creates border decorations around snippets to visually distinguish them
* in the editor. It applies borders to the start and end lines of each snippet.
* 
* Potential enhancements:
* - Use different border colors based on the template type
* - Implement different color schemes for dark and light editor modes
* 
 */
assignDecorations(view: EditorView): DecorationSet {
    const cellID = this.cellMap.get(view);
    if (!cellID) return Decoration.none;
    const builder = new RangeSetBuilder<Decoration>();
    
    const snippetsInCell = this.snippetTracker
    .filter(s => s.cell_id === cellID)
    .filter(s => this.templatesManager.activeTemplateHighlightIds.has(s.template_id))
    .sort((a, b) => a.start_line - b.start_line);

    //goes through the snippetTracker and checks startline/endline for each
    for (const snippet of snippetsInCell) {
      const startLine = view.state.doc.line(snippet.start_line);
      const endLine = view.state.doc.line(snippet.end_line);
      // Remove empty snippets (where start line equals end line)
      if (startLine == endLine) {
        continue;
      }
      const template = this.templatesManager.get(snippet.template_id);
      const borderColor = template ? template.color : undefined;

      builder.add(startLine.from, startLine.from, Decoration.line({
          attributes: { 
            style: `border-top: 2px solid ${borderColor}; border-left: 2px solid ${borderColor}; border-right: 2px solid ${borderColor};`,
            class: 
            'snippet-start-line',
            'data-cell-id': snippet.cell_id.toString(),
            'data-start-line': snippet.start_line.toString(),
            'data-end-line': snippet.end_line.toString(),
            'data-associated-template': snippet.template_id.toString(),
            'data-snippet-id' : snippet.id.toString()
          },
        })
      );
    
      builder.add(endLine.from, endLine.from, Decoration.line({
          attributes: { 
            style: `border-bottom: 2px solid ${borderColor}; border-left: 2px solid ${borderColor}; border-right: 2px solid ${borderColor};`,
            class: 
            'snippet-end-line',
            'data-snippet-id': snippet.cell_id.toString() // Store snippet ID as data attribute
          },
        })
      );
    }
    
    return builder.finish();
  }

  /**
   * Loads snippets from persistent storage
   * 
   * This method is intended to restore snippets when the editor is reopened.
   * 
   * TODO: Implement this method to load saved snippets 
   */
  load() {
    // TODO: Implementation needed
  }

  // Arrow functions automatically bind this to the instance where they were defined.
  editAll = ( templateId : string , templateContent : FormattedContent[], pushFromTemplate : boolean ) => {
    console.log("WITHIN EDIT ALL")
    // use the cell id and start / end lines to apply changes in the DOM.
    // returns array of snippets
    let snippets : Snippet[] = this.snippetTracker.filter(snippet => snippet.template_id === templateId) // ERROR HERE
    console.log("Found the following snippet instances to update", snippets)

    for (const snippet of snippets){
      if (!snippet) {
        console.log(`Failed to find snippet with ID ${templateId}.`)
        return
      }
      const correspondingTemplateContent = templateContent.find(template => template.snippetId == snippet.id)
      if (!correspondingTemplateContent){
        console.log("Could not find the needed template content - in editAll")
        return;
      }
  
      // find the editor view ID for the cell
      let targetView : EditorView | undefined;
      for (const [view, cellId] of this.cellMap.entries()) {
        if (cellId === snippet.cell_id) {
          targetView = view;
          break;
        }
      }
      if (!targetView) {
        console.log(`Editor view for cell ID ${snippet} not found`)
        return;
      }
      
      const doc = targetView.state.doc;
      const startPos = doc.line(snippet.start_line).from;
      const endPos = doc.line(snippet.end_line).to;
  
      // create transaction to replace the content
      targetView.dispatch({
        changes : {
          from : startPos,
          to: endPos,
          insert : correspondingTemplateContent.templateContent
        }
      })
  
      snippet.content = correspondingTemplateContent.templateContent
      console.log(`Updated snippet ${templateId} with the new template content - HERE IT IS ${snippet.content}!`)
    }
  }

  /**
   * Method to validate textbox decorations in the `textboxMap` before they are dispatched to the editor view. Checks if each entry in
   * the `textboxMap` has a valid textbox ID. 
   * @param snippet - The snippet where textboxes are being validated. Used to get the `EditorView`. 
   * @param decoset - Optional parameter to pass in the current `DecorationSet,` set of textbox decorations in the editor.
   * @returns The updated `DecorationSet` to be dispatched.
   */

  private validateTextboxes(snippet: Snippet, decoset?: DecorationSet): DecorationSet | undefined {
    const targetView = this.getView(snippet.cell_id);
    if (!targetView) return undefined;

    const template = this.templatesManager.get(snippet.template_id);
    if (!template) return undefined;

    const currDecos = decoset || targetView.state.field(textboxStateField);
    let updatedDecos = currDecos;
    const textboxes = template.textboxes.filter(t => t.snippetId);
    const validTextboxIds = new Set(textboxes.map(t => t.id));
    const toRemove: number[] = [];
    
    this.textboxMap.forEach((deco, id) => {
      // const widget = deco.value.spec.widget as TextboxWidget;
      if(!validTextboxIds.has(id)){
        toRemove.push(id);
      }
    });

    if (toRemove.length === 0) {
      return undefined;
    }

    toRemove.forEach(id => {
      TextboxWidget.destroyWidget(id);
      this.textboxMap.delete(id);
    });

    updatedDecos = updatedDecos.update({
      filter: (from, to, value) => {
        const widget = value.spec.widget as TextboxWidget;
        return !toRemove.includes(widget.id);
      }
    });
    return updatedDecos;
}

  /**
   * Function to dispatch textbox decorations in a particular `EditorView`/cell. Updates document content when needed. 
   * 
   * @param snippetId - The ID of the snippet where the textbox is linked to.
   * @param line - The line (relative to the template/snippet) where the textbox is located.
   * @param charRange - The character range ([from, to]) of the textbox that is being dispatched.
   * @param content - The content of the textbox that is being dispatched.
   * @param textboxId - The ID of the textbox that is being dispatched.
   * @param insert - Optional flag indicating whether space/spaces need to be inserted in the line to create space for the textbox.
   * @param updateDoc - Optional flag indicating whether the changes dispatched should update the document or not. If `true`, the transaction is annotated with the annotation `UpdateDocument`. If 'false', the transaction is annotated with the annotation `InternalUpdate` which prevents the document from updating.
   */

  async applyTextboxes(snippetId: string, line: number, charRange: number[], content: string, textboxId: number, insert?: boolean, updateDoc?: boolean) {
    const snippet = this.snippetTracker.find(s => s.id === snippetId);
    const targetView = this.getView(snippet!.cell_id);

    if (!snippet || !targetView) {
      return Decoration.none;
    }

    return new Promise((resolve) => {
      requestAnimationFrame(() => {
        const currDecos = targetView.state.field(textboxStateField);
        
        const doc = targetView.state.doc;
        const targetLine = doc.line(snippet.start_line + line);
        let from = targetLine.from + charRange[0];
        let to = targetLine.from + charRange[1];

        // Remove the old decoration if there's any
        const oldDeco = this.textboxMap.get(textboxId);
        if(oldDeco){
          TextboxWidget.destroyWidget(textboxId);
        }

        let updatedDecos = currDecos.update({
          filter: (from, to, value) => {
            const widget = value.spec.widget as TextboxWidget;
            return widget.id !== textboxId;
          }
        });

        // Based on the case, either insert one space or two spaces for textboxes created from insertions
        let docChange;
        if(insert){
          if(charRange[0] !== charRange[1]){
            if(!updateDoc){
              docChange = {from: from, to: to, insert: " "};
            }
            else{
              docChange = {from: from - 1, to: from - 1, insert: "  "};
            }
          }
          else{
            docChange = {from: from, to: to, insert: " "};
          }
        }

        // This case is only for when the input of a textbox widget is changed, which in turn should update the doc with its new value
        if(updateDoc && !insert){
          docChange = {from: from, to: to, insert: content};
        }

        let newTargetLineTo = targetLine.to;
        if(docChange){
          docChange.from = Math.max(docChange.from, targetLine.from);
          docChange.to = Math.min(docChange.to, targetLine.to);

          newTargetLineTo += docChange.insert.length;
        }

        let newFrom = from;
        let newTo = from + content.length;

        // Increment to value to prevent range errors
        if (newFrom === newTo) {
          newTo += 1;
        }

        // Handles special case with insertions capturing an extra space
        if (content.charAt(1) === ' ' && content.length === 2) {
          content = content.slice(0, 1);
          newTo -= 1;
        }

        // Extra check to make sure the ranges aren't out of bounds
        newFrom = Math.max(newFrom, targetLine.from);
        newTo = Math.min(newTo, newTargetLineTo);

        const newDeco = Decoration.replace({
          widget: new TextboxWidget(content, newFrom, newTo, textboxId, snippet),
          side: 1,
          inclusive: false
        }).range(newFrom, newTo);
        updatedDecos = updatedDecos.update({
          add: [newDeco]
        });
        
        this.textboxMap.set(textboxId, newDeco);

        const validatedDecos = this.validateTextboxes(snippet, updatedDecos) || updatedDecos;
        if(updateDoc){
          targetView.dispatch({
            changes: docChange,
            effects: updateTextboxEffect.of(validatedDecos),
            annotations: UpdateDocument.of(true)
          });
        }
        else{
          targetView.dispatch({
            changes: docChange,
            effects: updateTextboxEffect.of(validatedDecos),
            annotations: InternalUpdate.of(true)
          });
        }
        resolve(validatedDecos);
      });
    });
  }

  /**
   * Function to delete a particular textbox decoration. 
   * 
   * @param id - The ID of the textbox to be removed
   * @param snippet - The snippet the textbox is linked to.
   */

  removeTextboxDeco(id: number, snippet: Snippet){
    const targetView = this.getView(snippet.cell_id);
    if(targetView){
      TextboxWidget.destroyWidget(id);
      const currDecos = targetView.state.field(textboxStateField);
      let updatedDecos = currDecos
      const deco = this.textboxMap.get(id);
      if(deco){
        updatedDecos = updatedDecos.update({
          filter: (from, to, value) => {
            const widget = value.spec.widget as TextboxWidget;
            return widget.id !== id;
          }
        });
        this.textboxMap.delete(id);

        const validatedDecos = this.validateTextboxes(snippet, updatedDecos) || updatedDecos;

        targetView?.dispatch({
          effects: updateTextboxEffect.of(validatedDecos)
        });
      }
    }
  }

  /**
   * Function to delete all textbox decorations in a particular snippet. 
   * 
   * @param template - The linked template. 
   * @param snippet - The snippet to remove all textbox decorations of. 
   */

  removeSnippetTextboxDecos(template: Template, snippet: Snippet){
    const textboxes = template.textboxes.filter(t => t.snippetId === snippet.id);
    const targetView = this.getView(snippet.cell_id);
    if(targetView){
      const currDecos = targetView.state.field(textboxStateField);
      let updatedDecos = currDecos;
      for(const t of textboxes){
        TextboxWidget.destroyWidget(t.id);
        const deco = this.textboxMap.get(t.id);
        if(deco){
        updatedDecos = updatedDecos.update({
          filter: (from, to, value) => {
            const widget = value.spec.widget as TextboxWidget;
            return widget.id !== t.id;
          }
        });
        this.textboxMap.delete(t.id);
        }
      }
      const validatedDecos = this.validateTextboxes(snippet, updatedDecos) || updatedDecos;
      targetView?.dispatch({
          effects: updateTextboxEffect.of(validatedDecos)
        });
    }
  }

  /**
   * Helper method to get all snippets of a particular template.
   * @param templateId - The ID of the template to get the snippets of. 
   * @returns Array of the template's snippets
   */

  getSnippets(templateId: string) : Snippet[]{
    let snippets = [];
    for(const snippet of this.snippetTracker){
      const id = snippet.template_id;
      if(id === templateId){
        snippets.push(snippet);
      }
    }
    return snippets;
  }
}