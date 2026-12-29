/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, makeObservable, observable } from 'mobx';

import { ConfirmationDialog, importLazyComponent } from '@cloudbeaver/core-blocks';
import { injectable } from '@cloudbeaver/core-di';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { NavNodeInfoResource } from '@cloudbeaver/core-navigation-tree';
import { isResourceOfType, type ProjectInfo, ProjectInfoResource, type ProjectInfoResourceType, ProjectsService } from '@cloudbeaver/core-projects';
import { getRmResourceKey, getRmResourcePath, ResourceManagerResource } from '@cloudbeaver/core-resource-manager';
import { GraphQLService } from '@cloudbeaver/core-sdk';
import { createPath, getPathName, getPathParent, getPathParents } from '@cloudbeaver/core-utils';
import { AIChatConversationsResource } from '@cloudbeaver/plugin-ai-chat';
import type { IElementsTree } from '@cloudbeaver/plugin-navigation-tree';
import { getResourceKeyFromNodeId, getResourceNodeId, ResourceManagerPanelService } from '@cloudbeaver/plugin-navigation-tree-rm';
import { ResourceManagerService } from '@cloudbeaver/plugin-resource-manager';

import { NotebookDocument } from './NotebookDocument.js';

export const NOTEBOOK_TYPE_ID = 'notebook';

export type NotebookSource = { resourceKey: string } | { conversationId: string };

const NewNotebookDialog = importLazyComponent(() => import('./NewNotebookDialog.js').then(m => m.NewNotebookDialog));

@injectable(() => [
  ProjectsService,
  ProjectInfoResource,
  ResourceManagerService,
  ResourceManagerResource,
  ResourceManagerPanelService,
  NavNodeInfoResource,
  CommonDialogService,
  NotificationService,
  GraphQLService,
  AIChatConversationsResource,
])
export class NotebookEditorService {
  private readonly documents = new Map<string, NotebookDocument>();

  constructor(
    private readonly projectsService: ProjectsService,
    private readonly projectInfoResource: ProjectInfoResource,
    private readonly resourceManagerService: ResourceManagerService,
    private readonly resourceManagerResource: ResourceManagerResource,
    private readonly resourceManagerPanelService: ResourceManagerPanelService,
    private readonly navNodeInfoResource: NavNodeInfoResource,
    private readonly commonDialogService: CommonDialogService,
    private readonly notificationService: NotificationService,
    private readonly graphQLService: GraphQLService,
    private readonly aiChatConversationsResource: AIChatConversationsResource,
  ) {
    makeObservable<this, 'documents'>(this, {
      documents: observable.shallow,
      openDocument: action,
      closeDocument: action,
    });
  }

  get enabled(): boolean {
    return this.resourceManagerService.enabled;
  }

  getDocument(tabId: string): NotebookDocument | undefined {
    return this.documents.get(tabId);
  }

  openDocument(tabId: string, document: NotebookDocument): void {
    this.documents.set(tabId, document);
  }

  closeDocument(tabId: string): void {
    this.documents.delete(tabId);
  }

  getTitle(source: NotebookSource): string {
    if ('conversationId' in source) {
      return this.aiChatConversationsResource.get(source.conversationId)?.caption ?? source.conversationId;
    }

    return getPathName(source.resourceKey);
  }

  async canCloseDocument(tabId: string, source: NotebookSource): Promise<boolean> {
    const document = this.getDocument(tabId);

    if (document?.saving) {
      return false;
    }

    if (!document?.dirty) {
      return true;
    }

    const { status } = await this.commonDialogService.open(ConfirmationDialog, {
      title: this.getTitle(source),
      message: 'plugin_notebook_discard_message',
      confirmActionText: 'plugin_notebook_discard',
    });

    return status === DialogueStateResult.Resolved;
  }

  get creatableType(): ProjectInfoResourceType | undefined {
    for (const project of this.projectsService.activeProjects) {
      const type = this.getEditableNotebookType(project);

      if (type) {
        return type;
      }
    }

    return undefined;
  }

  canEdit(project: ProjectInfo): boolean {
    return !!this.getEditableNotebookType(project);
  }

  private getEditableNotebookType(project: ProjectInfo) {
    if (!this.enabled || !project.canViewResources || !project.canEditResources) {
      return;
    }

    return this.projectInfoResource.getResourceType(project, NOTEBOOK_TYPE_ID);
  }

  async create(tree?: IElementsTree): Promise<{ key: string; document: NotebookDocument } | undefined> {
    const selected = tree?.getSelected()[0];
    const node = selected ? this.navNodeInfoResource.get(selected) : undefined;

    const project =
      this.projectsService.activeProjects.find(p => p.id === node?.projectId && this.canEdit(p)) ??
      this.projectsService.activeProjects.find(p => this.canEdit(p));

    if (!project) {
      return;
    }

    const { status, result } = await this.commonDialogService.open(NewNotebookDialog, { projectId: project.id });

    if (status !== DialogueStateResult.Resolved || !result) {
      return;
    }

    const target = this.projectInfoResource.get(result.projectId);
    const type = target && this.getEditableNotebookType(target);

    if (!target || !type) {
      return;
    }

    const root = getRmResourcePath(target.id, type.rootFolder);
    const selectedKey = node && getResourceKeyFromNodeId(node.uri);

    let parent = root;

    if (selectedKey && getPathParents(selectedKey).includes(root)) {
      parent = node?.folder ? selectedKey : getPathParent(selectedKey);
    }

    const key = createPath(parent, this.projectInfoResource.getNameWithExtension(target.id, type.id, result.name));

    const document = NotebookDocument.create();
    const snapshot = document.snapshot();

    try {
      await this.resourceManagerResource.writeText(key, snapshot.text, false);
    } catch (error) {
      this.notificationService.logException(error as Error, 'plugin_notebook_create_error');

      return;
    }

    if (tree) {
      const ancestor = getPathParents(getResourceNodeId(key))
        .reverse()
        .find(id => this.navNodeInfoResource.has(id));

      await tree.refresh(ancestor ?? tree.baseRoot);
    }

    this.resourceManagerPanelService.open(key);

    return { key, document };
  }

  async read(source: NotebookSource): Promise<NotebookDocument> {
    if ('conversationId' in source) {
      const { conversation } = await this.graphQLService.sdk.getChatNotebook(source);

      return conversation.notebook == null ? NotebookDocument.create() : new NotebookDocument(conversation.notebook);
    }

    const text = await this.resourceManagerResource.readText(source.resourceKey);

    return new NotebookDocument(text);
  }

  canSave(source: NotebookSource): boolean {
    if ('conversationId' in source) {
      return !!this.aiChatConversationsResource.get(source.conversationId)?.canUseNotebook;
    }

    const project = this.projectInfoResource.get(getRmResourceKey(source.resourceKey).projectId);

    return !!project && this.canEdit(project);
  }

  async save(source: NotebookSource, document: NotebookDocument): Promise<void> {
    if (!document.dirty || document.saving || !this.canSave(source)) {
      return;
    }

    const snapshot = document.snapshot();

    document.saving = true;

    try {
      if ('conversationId' in source) {
        await this.graphQLService.sdk.saveChatNotebook({ conversationId: source.conversationId, content: snapshot.text });
      } else {
        await this.resourceManagerResource.writeText(source.resourceKey, snapshot.text, true);
      }

      document.markSaved(snapshot.revision);

      this.notificationService.logSuccess({ title: 'plugin_notebook_save_success', message: this.getTitle(source) });
    } catch (error) {
      this.notificationService.logException(error as Error, 'plugin_notebook_save_error');
    } finally {
      document.saving = false;
    }
  }

  canRead(source: NotebookSource): boolean {
    if ('conversationId' in source) {
      return this.canSave(source);
    }

    const key = source.resourceKey;
    const project = this.projectInfoResource.get(getRmResourceKey(key).projectId);
    const type = project && this.projectInfoResource.getResourceType(project, NOTEBOOK_TYPE_ID);

    return !!(this.enabled && project?.canViewResources && type && isResourceOfType(type, key));
  }
}
