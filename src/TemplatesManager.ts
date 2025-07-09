/* eslint-disable curly */
/* eslint-disable @typescript-eslint/quotes */
/* eslint-disable prettier/prettier */
import { ITemplate, IContentsManager } from "./types";

/**
 * TemplatesManager Class
 * 
 * This class is responsible for managing templates within the application.
 * It handles creation, storage, retrieval, updating, and deletion of templates.
 * Templates are stored both in-memory as an array and persisted as JSON files.
 */
export class TemplatesManager {
  /** Array containing all loaded templates */
  private templates: ITemplate[]; // TODO:refactor so it is private! this needs to be done during libWidget refactor
  
  /** JupyterLab's ContentsManager to handle file operations */
  private contentsManager: IContentsManager;

  activeTemplateHighlightIds: Set<string> = new Set();

  /**
   * Initializes a new instance of the TemplatesManager
   * Sets up an empty templates array and creates a ContentsManager instance
   */
  constructor(contentManager: IContentsManager){
    this.templates = [];
    this.contentsManager = contentManager;
  }

  getAll() : ITemplate[] {
    return this.templates
  }

  get(templateId: string): ITemplate | undefined {
    return this.templates.find(template => template.id === templateId);
  }

  /**
   * Creates a new template from the provided code snippet
   * 
   * @param codeSnippet - The code content to be saved as a template
   * 
   */

  async create(codeSnippet: string) : Promise<ITemplate | void> {
    const template: ITemplate = {
      id: `${Date.now()}`, 
      name: `Template ${this.templates.length + 1}`, 
      content: codeSnippet,
      dateCreated: new Date(),
      dateUpdated: new Date(),
      tags: [],
      color: this.assignColor()  // Default color
    }
    this.templates.push(template);
    this.activeTemplateHighlightIds.add(template.id);

    try {
      await this.contentsManager.save(`/snippets/${template.name}.json`, {
        type: "file",
        format: "text",
        content: JSON.stringify(template,null,2)
      });
      return template;
    }
    catch (error) {
      console.error("Error saving file", error);
    }
  }

  /**
   * Deletes a template from both the in-memory array and filesystem
   * 
   * @param id - The unique identifier of the template to delete
   * @param name - The name of the template (used for file path construction)
   */
  async delete(templateId : string ) : Promise<void> {
    const template = this.get(templateId);
    if (!template) return;

    // Filter out the template with the specified ID
    this.templates = this.templates.filter(template => template.id !== templateId);

    try {
      await this.contentsManager.delete(`/snippets/${template.name}.json`);
      document.dispatchEvent(new CustomEvent('TemplateDeleted', {
        detail : {templateID : templateId}
      }));
    } catch (error : unknown ) {
      console.error(`Failed to delete template ${template.name} ${templateId}`, error);
    }
  }

  /**
   * Renames a template and updates its file path
   * 
   * @param id - The unique identifier of the template to rename
   * @param newName - The new name to assign to the template
   * 
   */
  async rename(templateId: string, newName: string) : Promise<void> {
    const template = this.get(templateId);
    if (!template) return;

    const oldName = template.name;
    const oldPath = `/snippets/${template.name}.json`;
    const newPath = `/snippets/${newName}.json`;

    template.name = newName;
    template.dateUpdated = new Date();

    try {
      await this.contentsManager.save(oldPath, {
        type: "file",
        format: "text",
        content: JSON.stringify(template, null, 2)
      });
      await this.contentsManager.rename(oldPath, newPath);
    } catch (error) {
      console.error(`Error renaming template file for ${oldName}`, error);
    }
  }

  /**
   * Updates the content of an existing template
   * 
   * @param id - The unique identifier of the template to edit
   * @param newContent - The new content to replace the existing template content
   * 
   */
  async edit(templateId: string, newContent: string) : Promise<void> {
    const template = this.get(templateId);
    if (!template) return;

    template.content = newContent;
    template.dateUpdated = new Date();

    const filePath = `/snippets/${template.name}.json`;

    try {
      await this.contentsManager.save(filePath, {
        type : "file",
        format: "text",
        content: JSON.stringify(template, null, 2)
      })
    } catch (error : unknown ) {
      console.error("Error updating template content", error);
    }
  }
  
  /**
   * Generates a random color for the specific template and its
   * corresponding snippets
   */
  assignColor() : string {
    const letters = '0123456789ABCDEF';
    let color = '#';
    for (let i = 0; i < 6; i++) {
      color += letters[Math.floor(Math.random() * 16)];
    }
    return color;
  }

  /**
   * Turns the coloring for a template on or off.
   * When first created, it should be on.
   * If toggled off, it is deleted from the list.
   */
  toggleColor (id: string) : void {
    if (this.activeTemplateHighlightIds.has(id)) {
      this.activeTemplateHighlightIds.delete(id); // turn OFF
    } else {
      this.activeTemplateHighlightIds.add(id); // turn ON
    }  
    // Dispatch an event to notify the editor to update decorations
    document.dispatchEvent(new CustomEvent("Toggle Template Highlight", {
      detail: {templateId: id}
    }));
  }

  /**
   * Loads all templates from the filesystem into memory.
   * 
   * Used to initialize or refresh the templates array using the persisted JSON files.
   * It provides data persistence across browser reloads and sessions.
   * 
   */
  async loadTemplates() : Promise<void> {
    // Clear existing templates before loading
    this.templates = [];

    try {
      const model = await this.contentsManager.get("/snippets");
      
      if (model.type === "directory") {
        for (const file of model.content) {
          try {
            const fileModel = await this.contentsManager.get(file.path);
            const templateData = JSON.parse(fileModel.content as string);

            const template: ITemplate = {
              id: templateData.id || `${Date.now()}`,  // Use provided ID or generate new one
              name: templateData.name || file.name,    // Use provided name or filename
              content: templateData.content || "",     // Use provided content or empty string
              dateCreated: new Date(templateData.dateCreated || Date.now()),
              dateUpdated: new Date(templateData.dateUpdated || Date.now()),
              tags: templateData.tags || [],           // Use provided tags or empty array
              color: templateData.color || "#ffffff"   // Use provided color or default white
            };

            this.templates.push(template);
          }
          catch (error) {
            console.error(`Error loading or parsing file: ${file.path}`, error);
          }
        }
      }
    }
    catch (error) {
      console.error("Error fetching snippets directory:", error);
    }
  }
}