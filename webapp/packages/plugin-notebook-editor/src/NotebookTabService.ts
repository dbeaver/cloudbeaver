/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { makeObservable, observable } from 'mobx';

import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { ConfirmationDialog, importLazyComponent } from '@cloudbeaver/core-blocks';
import { injectable } from '@cloudbeaver/core-di';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { NavNodeInfoResource, NavNodeManagerService } from '@cloudbeaver/core-navigation-tree';
import { ProjectInfoResource } from '@cloudbeaver/core-projects';
import { CachedMapAllKey, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import { getRmResourceKey, isRMResourceNode, ResourceManagerResource } from '@cloudbeaver/core-resource-manager';
import { createPath, getPathName, getPathParents, getPathParts } from '@cloudbeaver/core-utils';
import { AIChatConversationsResource } from '@cloudbeaver/plugin-ai-chat';
import { type ITab, type ITabNavigationContext, NavigationTabsService, TabNavigationContext } from '@cloudbeaver/plugin-navigation-tabs';
import type { IElementsTree } from '@cloudbeaver/plugin-navigation-tree';
import { getResourceKeyFromNodeId } from '@cloudbeaver/plugin-navigation-tree-rm';

import type { NotebookDocument } from './NotebookDocument.js';
import { NotebookEditorService, type NotebookSource } from './NotebookEditorService.js';

const handlerId = 'notebook-editor';

const NotebookTab = importLazyComponent(() => import('./NotebookTab.js').then(m => m.NotebookTab));
const NotebookPanel = importLazyComponent(() => import('./NotebookPanel.js').then(m => m.NotebookPanel));

function isNotebookTab(tab: ITab): tab is ITab<NotebookSource> {
  return tab.handlerId === handlerId;
}

function isFileTab(tab: ITab): tab is ITab<{ resourceKey: string }> {
  return isNotebookTab(tab) && 'resourceKey' in tab.handlerState;
}

function isSameOrDescendant(key: string, root: string): boolean {
  return key === root || getPathParents(key).includes(root);
}

@injectable(() => [
  NotebookEditorService,
  UserInfoResource,
  ProjectInfoResource,
  ResourceManagerResource,
  NavNodeInfoResource,
  NavNodeManagerService,
  NavigationTabsService,
  CommonDialogService,
  NotificationService,
  AIChatConversationsResource,
])
export class NotebookTabService {
  readonly documents = new Map<string, NotebookDocument>();

  constructor(
    private readonly notebookEditorService: NotebookEditorService,
    private readonly userInfoResource: UserInfoResource,
    private readonly projectInfoResource: ProjectInfoResource,
    private readonly resourceManagerResource: ResourceManagerResource,
    private readonly navNodeInfoResource: NavNodeInfoResource,
    private readonly navNodeManagerService: NavNodeManagerService,
    private readonly navigationTabsService: NavigationTabsService,
    private readonly commonDialogService: CommonDialogService,
    private readonly notificationService: NotificationService,
    private readonly aiChatConversationsResource: AIChatConversationsResource,
  ) {
    makeObservable(this, {
      documents: observable.shallow,
    });
  }

  registerTabHandler(): void {
    this.navigationTabsService.registerTabHandler<NotebookSource>({
      key: handlerId,
      getTabComponent: () => NotebookTab,
      getPanelComponent: () => NotebookPanel,
      onRestore: tab => this.restore(tab),
      canClose: tab => this.canClose(tab),
      onCloseSilent: tab => {
        this.documents.delete(tab.id);
      },
      onUnload: tab => {
        this.documents.delete(tab.id);
      },
    });

    this.navNodeManagerService.onCanOpen.addHandler((data, contexts) => {
      if (this.getNotebookKey(data.nodeId)) {
        contexts.getContext(this.navNodeManagerService.navigationNavNodeContext).markOpen();
      }
    });

    this.navNodeManagerService.navigator.addHandler(async (data, contexts) => {
      const key = this.getNotebookKey(data.nodeId);

      if (key) {
        await this.open({ resourceKey: key }, contexts.getContext(this.navigationTabsService.navigationTabContext));
      }
    });

    this.resourceManagerResource.onMove.addHandler(({ from, to }) => {
      const sourceDepth = getPathParts(from).length;

      for (const tab of this.navigationTabsService.findTabs(isFileTab)) {
        const key = tab.handlerState.resourceKey;

        if (isSameOrDescendant(key, from)) {
          const relativePath = getPathParts(key).slice(sourceDepth);

          this.navigationTabsService.updateHandlerState(tab.id, { resourceKey: createPath(to, ...relativePath) });
        }
      }
    });

    this.resourceManagerResource.onItemDelete.addHandler(keys => {
      ResourceKeyUtils.forEach(keys, key => {
        for (const tab of this.navigationTabsService.findTabs(isFileTab)) {
          const current = tab.handlerState.resourceKey;

          if (isSameOrDescendant(current, key)) {
            this.navigationTabsService.closeTabSilent(tab.id, true);
          }
        }
      });
    });

    this.aiChatConversationsResource.onItemDelete.addHandler(keys => {
      ResourceKeyUtils.forEach(keys, id => {
        for (const tab of this.navigationTabsService.findTabs(isNotebookTab)) {
          if ('conversationId' in tab.handlerState && tab.handlerState.conversationId === id) {
            this.navigationTabsService.closeTabSilent(tab.id, true);
          }
        }
      });
    });
  }

  getTitle(source: NotebookSource): string {
    if ('conversationId' in source) {
      return this.aiChatConversationsResource.get(source.conversationId)?.caption ?? source.conversationId;
    }

    return getPathName(source.resourceKey);
  }

  async openConversation(conversationId: string): Promise<void> {
    const context = new TabNavigationContext(this.navigationTabsService, this.userInfoResource);

    await this.open({ conversationId }, context);
  }

  async create(tree?: IElementsTree): Promise<void> {
    const notebook = await this.notebookEditorService.create(tree);

    if (notebook) {
      const context = new TabNavigationContext(this.navigationTabsService, this.userInfoResource);

      await this.open({ resourceKey: notebook.key }, context, notebook.document);
    }
  }

  private getNotebookKey(nodeId: string): string | undefined {
    const node = this.navNodeInfoResource.get(nodeId);

    if (!node || !isRMResourceNode(node) || node.folder) {
      return;
    }

    const key = getResourceKeyFromNodeId(nodeId);

    return key && this.notebookEditorService.canRead({ resourceKey: key }) ? key : undefined;
  }

  private async open(source: NotebookSource, context: ITabNavigationContext, created?: NotebookDocument): Promise<void> {
    try {
      const existing = this.navigationTabsService.findTab(tab => {
        if (!isNotebookTab(tab)) {
          return false;
        }

        return 'conversationId' in source
          ? 'conversationId' in tab.handlerState && tab.handlerState.conversationId === source.conversationId
          : 'resourceKey' in tab.handlerState && tab.handlerState.resourceKey === source.resourceKey;
      });

      if (existing) {
        context.registerTab(existing);
        this.navigationTabsService.selectTab(existing.id);

        return;
      }

      const document = created ?? (await this.notebookEditorService.read(source));

      if (!this.notebookEditorService.canRead(source)) {
        return;
      }

      const tab = context.openNewTab<NotebookSource>({
        handlerId,
        projectId: 'resourceKey' in source ? getRmResourceKey(source.resourceKey).projectId : null,
        handlerState: source,
      });

      this.documents.set(tab.id, document);
    } catch (error) {
      this.notificationService.logException(error as Error, 'plugin_notebook_open_error');
    }
  }

  private async restore(tab: ITab<NotebookSource>): Promise<boolean> {
    const source = tab.handlerState;

    try {
      if ('conversationId' in source) {
        await this.aiChatConversationsResource.load(source.conversationId);
      } else {
        if (!source.resourceKey || !tab.projectId || getRmResourceKey(source.resourceKey).projectId !== tab.projectId) {
          return false;
        }

        await this.projectInfoResource.load(CachedMapAllKey);
      }

      if (!this.notebookEditorService.canRead(source)) {
        return false;
      }

      const document = await this.notebookEditorService.read(source);

      this.documents.set(tab.id, document);

      return true;
    } catch {
      return false;
    }
  }

  private async canClose(tab: ITab<NotebookSource>): Promise<boolean> {
    const document = this.documents.get(tab.id);

    if (document?.saving) {
      return false;
    }

    if (!document?.dirty) {
      return true;
    }

    const { status } = await this.commonDialogService.open(ConfirmationDialog, {
      title: this.getTitle(tab.handlerState),
      message: 'plugin_notebook_discard_message',
      confirmActionText: 'plugin_notebook_discard',
    });

    return status === DialogueStateResult.Resolved;
  }
}
