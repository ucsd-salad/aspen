/* eslint-disable @typescript-eslint/quotes */
/* eslint-disable prettier/prettier */
import { TemplatesManager } from "./TemplatesManager";
import { SnippetsManager } from "./snippetManager";
import { LibraryWidget } from "./LibraryWidget";

export class Synchronization {
    private templatesManager : TemplatesManager
    private snippetsManager : SnippetsManager
    private libraryWidget : LibraryWidget

    constructor (templatesManagerInstance : TemplatesManager, snippetsManagerInstance : SnippetsManager, libraryWidgetInstance : LibraryWidget){
        this.templatesManager = templatesManagerInstance;
        this.snippetsManager = snippetsManagerInstance;
        this.libraryWidget = libraryWidgetInstance
    }

    
    syncFromTemplate(id : string, newContent : string ) : void {
        try {
            
            // detect if a textbox was edited
            // if so, we need to call an edited version of editAll()
            // if no textbox was edited, call the version of editAll() which will just regularly apply the content of the template
        } catch ( error : unknown ) {
            console.error("Failed to sync templates, error thrown ", error);
            return;
        }
    }

    /**
     * 2 cases to consider: user makes changes to template and synchs, user makes changes to instance and synchs
     * when we push from the template, we set cases to false since template already is edited
     */
    synch( templateId : string, content : string, pushFromInstance : boolean, textboxEdit : boolean) : void {
        try {
            if (pushFromInstance){
                this.templatesManager.edit(templateId, content)
            }
            // detect if a textbox was edited, 
            this.snippetsManager.editAll(templateId, content, textboxEdit)
            this.libraryWidget.update()
        } catch ( error : unknown ){
            console.error("Error trying to sync: ", error)
            return
        }
    }
}