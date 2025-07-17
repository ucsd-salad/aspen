/* eslint-disable @typescript-eslint/quotes */
/* eslint-disable prettier/prettier */
import {ReactWidget} from "@jupyterlab/ui-components";
import * as React from "react";
import {useState} from "react";
import "../style/index.css";
import "../style/base.css";
import { copyIcon, editIcon, deleteIcon, caretDownIcon, caretRightIcon } from '@jupyterlab/ui-components';
import { Template, Snippet, Textbox } from "./types";
import { TemplatesManager } from './TemplatesManager';
import { SnippetsManager } from './snippetManager';
import { TextboxesManager } from './TextboxesManager';
import { Synchronization } from "./Synchronization";

/**
 * TODO: possibly move updates into the REACT component itself....
 * pass in templatesManager / snippetsManager into component...
 * useEffect for state updates
 * edge case : handle array updates outside of component, implement Signaling possibly
 */

/**
 * React Library Component.
 */
function Library({
  templates,
  snippets,
  deleteTemplate,
  renameTemplate,
  editTemplate,
  syncTemplate,
  toggleTemplateColor,
  activeTemplateHighlightIds,
  lastCreatedTemplateId
}: {
  templates: Template[],
  snippets: Snippet[],
  deleteTemplate: (id: string, name: string) => void,
  renameTemplate: (id: string, name: string) => void,
  editTemplate: (id: string, name: string) => void,
  syncTemplate: (id: string, newContent : string) => void,
  toggleTemplateColor: (id: string) => void,
  activeTemplateHighlightIds: Set<string>,
  lastCreatedTemplateId?: string
}) {
  // console.log("Library received templates:", templates);
  const [expandedTemplates, setExpandedTemplates] = useState<{[key: string]: boolean}>({});
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [newName, setNewName] = useState<string>("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [newContent, setNewContent] = useState<string>("");

  const toggleTemplate = (id: string) => {
    setExpandedTemplates((prev) => ({
      ...prev,
      [id]: !prev[id], // Toggle specific template's expanded state
    }));
  };

  // when a template is created, toggle it open
  React.useEffect(() => {
    if (lastCreatedTemplateId) {
      toggleTemplate(lastCreatedTemplateId);
    }
  }, [lastCreatedTemplateId]);

  const handleDragStart = (event: React.DragEvent<HTMLDivElement>, template: Template) => {
    //added a line before and after the content in order to be able to get out of template, issue still there tho if we delete it it wont work
    event.dataTransfer.setData("text/plain", "\n" + template.content + "\n");
    event.dataTransfer.setData("application/json", JSON.stringify(template)); // Store full template info
    event.dataTransfer.effectAllowed = "copy";
  };

  const handleCopy = (template: Template) => {
    const jsonData = JSON.stringify(template);
    const parsedData = JSON.parse(jsonData);
    
    navigator.clipboard.writeText(parsedData.content).then(() => {
      localStorage.setItem("templateId", parsedData.id);
      console.log("Copied to clipboard successfully!");
    });
  }

  const handleRenameStart = (template: Template) => {
    setRenamingId(template.id); // enter renaming mode
    setNewName(template.name); // current name is prefilled
  }

  const handleRenameChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setNewName(event.target.value);
  }

  const handleRenameConfirm = (id: string) => {
    if (newName.trim() !== "") {
      renameTemplate(id, newName.trim());
    }
    setRenamingId(null); // exit renaming mode
  }

  const handleEditStart = (template: Template) => {
    console.log("inside handleEditStart")
    setEditingId(template.id); // enter editing mode
    setNewContent(template.content); // current content is prefilled
    // console.log("editing mode");
  }

  const handleEditChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    console.log("Inside handleEdit change")
    const textarea = event.target;
    setNewContent(textarea.value);
    textarea.style.height = "auto";
  }

  const handleEditConfirm = (id: string) => {
    console.log("finally confirming edit.... gdtting out of Edit Mode!")
    if (newContent.trim() !== "") {
      editTemplate(id, newContent.trim());
      syncTemplate(id, newContent)
    }
    setEditingId(null); // exit editing mode
    console.log("New content captured: ", newContent)
  }

  // Function to parse template into plain text and textboxes
  // Enables react to render textboxes in library
  const parseTemplate = (content: string) => {
    // console.log("content passed into parseTemplate: ", content);
    const parts = content.split(/({{.*?}})/g);
    console.log("parts ", parts);
    return parts.map(part => {
      if(part.startsWith('{{') && part.endsWith('}}')){
        return{
          type: 'textbox',
          value: part.slice(2, -2).trim()
        };
      }
      else{
        return{
          type: 'text',
          value: part
        }
      }
    });
  }

  // Function to render textboxes in templates
  // TODO: fix styling to match textbox widget
  const renderTextboxes = (content: string ) => {
    const parsed = parseTemplate(content);
    return parsed.map((t, i) => {
      if(t.type === 'text'){
        return <span key={`text-${i}`}>{t.value}</span>
      }
      else{
        return (
          <input
            key={`input-${i}`}
            defaultValue={t.value}
            readOnly
            style={{
               backgroundColor: '#e0f7df',
              border: '1px solid #97a97c',
              borderRadius: '4px',
              padding: '1px 4px',
              fontSize: 'inherit',
              fontFamily: 'inherit',
              width: `${Math.max(t.value.length, 1)}ch`,
              margin: '0 2px',
            }}
          />
        );
      }
    });
  }

  return (
    <div className="library-container">
      <h3 className="library-title">Your Templates</h3>

      {templates.length > 0 ? (
        templates.map((template) => (
          <div className="template-item" key={template.id}>
            {/** Section corresponding to when the template is not opened */}
            <div className="template-header">
              <button className="template-toggle" onClick={() => toggleTemplate(template.id)}>
                {expandedTemplates[template.id] ? <caretDownIcon.react tag="span" height="16px" width="16px"/>: <caretRightIcon.react tag="span" height="16px" width="16px"/>}
              </button>
              
              {renamingId === template.id ? (
                <input
                className="rename-input"
                type="text"
                value={newName}
                onChange={handleRenameChange}
                onBlur={() => handleRenameConfirm(template.id)} // when user clicks outside, confirms rename
                onKeyDown={(e) => e.key === "Enter" && handleRenameConfirm(template.id)} // when user presses enter, confirms rename
                autoFocus // user can type in field without clicking first
                />
              ): (
              <span className="template-name" onClick={() => handleRenameStart(template)}>
                {template.name}
              </span>
              )}

              <div className="template-buttons">
                <button 
                  className={`template-toggle ${activeTemplateHighlightIds.has(template.id) ? "template-highlight-active" : ""}`}
                  title={activeTemplateHighlightIds.has(template.id) ? "Hide highlights" : "Show highlights"} 
                  onClick={() => {
                    toggleTemplateColor(template.id);
                  }}
                >
                  <span style={{
                    color: activeTemplateHighlightIds.has(template.id) ? template.color : "gray"
                  }}>▣</span>
                </button>

                <button className="template-copy" title="Copy to clipboard" onClick={() => handleCopy(template)}>
                  <copyIcon.react tag="span" height="16px" width="16px"/>
                </button>
                <button className="template-edit" title="Edit template" onClick={() => handleEditStart(template)}>
                  <editIcon.react tag="span" height="16px" width="16px"/>
                </button>

                <button className="template-delete" title="Delete template" onClick={() => deleteTemplate(template.id, template.name)}>
                  <deleteIcon.react tag="span" height="16px" width="16px"/>
                </button>
              </div>
            </div>
            
            {/** Section corresponding to when the template is opened */}
            {expandedTemplates[template.id] && (
              <div className="template-content"
                // cannot drag and drop the template currently being edited
                draggable={editingId !== template.id}
                onDragStart={(event) => {
                    if (editingId !== template.id) {
                      handleDragStart(event, template);
                    }
                  }}
              >
              
                {editingId === template.id ?  (
                  <textarea
                    className="edit-content-textarea"
                    value={newContent}
                    onChange={handleEditChange}
                    onBlur={() => handleEditConfirm(template.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleEditConfirm(template.id);
                      } else if (e.key === "Tab") {
                        e.preventDefault();
                        const start = e.currentTarget.selectionStart;
                        const end = e.currentTarget.selectionEnd;
                        setNewContent(
                          newContent.substring(0, start) + "  " + newContent.substring(end) // Inserts 2 spaces
                        );
                        setTimeout(() => {
                          e.currentTarget.selectionStart = e.currentTarget.selectionEnd = start + 2; // Move cursor
                        }, 0);
                      }
                    }}
                    autoFocus
                  />
                ): (
                  <p className="template-snippet" 
                    onClick={() => handleEditStart(template)}
                    data-template-id={template.id}  
                    draggable 
                    onDragStart={(event) => handleDragStart(event, template)}
                  >
                    {renderTextboxes(template.content)}
                  </p>
                )}
              </div>
            )}
          </div>
        ))
      ): (
        <p>No templates available</p>
      )}
    </div>
  );
}

/**
 * LibraryWidget extends ReactWidget, which in turn extends Widget.
 * Widget is a core component of the Lumino library.
 * 
 * This class manages the template connection as well as renders the Library react component
 */
export class LibraryWidget extends ReactWidget {
  templateManager: TemplatesManager;
  snippetsManager: SnippetsManager;
  textboxesManager : TextboxesManager;
  synchronizeManager? : Synchronization;
  lastCreatedTemplateId?: string;

  constructor(templatesManager: TemplatesManager, snippetsManager: SnippetsManager, textboxesManager: TextboxesManager ) {
    super();
    this.addClass("jp-LibraryWidget");
    this.templateManager = templatesManager;
    this.snippetsManager = snippetsManager;
    this.textboxesManager = textboxesManager;
  }

  async createTemplate(codeSnippet: string): Promise<Template | undefined> {
    const template = await this.templateManager.create(codeSnippet);
    if (template) {
      this.lastCreatedTemplateId = template.id;
    }
    this.update();
    return template;
  }

  deleteTemplate = (id: string) => {
    this.templateManager.delete(id);
    this.update();
  }

  renameTemplate = (id: string, newName: string) => {
    this.templateManager.rename(id, newName);
    this.update();
  }

  // TODO: update with try-catch changes in main
  // TODO: do not dispatch textboxes in snippets
  editTemplate = (id: string, newContent: string) => {
    this.templateManager.edit(id, newContent);

    // find all placeholders ({{}}) by line
    const lines = newContent.split("\n");
    let matches: {
      line: number,
      start: number,
      end: number,
      content: string
    }[] = [];


    lines.forEach((str, line) => {
      const regex = /{{\s*(.*?)\s*}}/g;
      let match: RegExpExecArray | null;
      while((match = regex.exec(str)) !== null){
        matches.push({
          line: line,
          start: match.index,
          end: match.index + match[1].length,
          content: match[1].trim(),
        })
      }
    });

    // filter through textbox tracker to find all textboxes in the template
    const filteredTextboxes = this.textboxesManager.textboxesTracker.filter(t => t.templateId === id && !t.snippetId);
    let updatedTextboxes: {
      textbox: Textbox,
      relativeLine: number,
      oldContent: string
    }[] = [];
    if(filteredTextboxes.length != matches.length){
      console.warn("The number of textboxes in the template doesn't match the tracker")
    }

    // sort so that the matches and textboxes are in the correct order (by position)
    filteredTextboxes.sort((a, b) => a.from - b.from);
    matches.sort((a, b) => a.start - b.start);
    // console.log("matches", matches);

    for(let i = 0; i < matches.length; i++){
      const match = matches[i];
      const textbox = filteredTextboxes[i];

      // if the content is different from the old textbox value -> update
      if(textbox && textbox.content !== match.content){
          const old = textbox.content;
          textbox.from = match.start;
          textbox.to = match.end;
          textbox.content = match.content; 
          updatedTextboxes.push({
            textbox: textbox,
            relativeLine: match.line,
            oldContent: old
          });
      }
    }
    /*
    for(const t of updatedTextboxes){
      let relativePos = t.relativeLine;
      this.textboxesManager.snippetTextboxDispatcher(id, t.textbox.id, relativePos, t.oldContent);
    }
    */
   
    this.update();
    console.log("updated textbox tracker after editTemplate", this.textboxesManager.textboxesTracker);
  }

  toggleTemplateColor = (id: string) => {
    this.templateManager.toggleTemplateColor(id);
    this.update();
  }

  async loadTemplates() {
    await this.templateManager.loadTemplates();
    this.update();
  }

  syncTemplate =  (id : string, newContent : string) : void => {
    this.synchronizeManager?.syncFromTemplate(id, newContent)
  }

  // created a setter function since there was a deadlock in init in index
  setSynchronization ( synchronization : Synchronization) {
    this.synchronizeManager = synchronization
  }
  

  render() {
    // console.log("RENDERING LIBRARY WIDGET", this.templateManager.templates);
    return <Library
      templates={this.templateManager.templates}
      snippets={this.snippetsManager.snippetTracker}
      deleteTemplate={this.deleteTemplate}
      renameTemplate={this.renameTemplate}
      editTemplate={this.editTemplate}
      syncTemplate={this.syncTemplate}
      toggleTemplateColor={this.toggleTemplateColor}
      activeTemplateHighlightIds={this.templateManager.activeTemplateHighlightIds}
      lastCreatedTemplateId={this.lastCreatedTemplateId}
    />;
  }
}