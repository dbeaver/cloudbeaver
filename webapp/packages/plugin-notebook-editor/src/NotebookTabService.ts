/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import {
  connectionProvider,
  connectionSetter,
  executionContextProvider,
  objectCatalogProvider,
  objectCatalogSetter,
  objectSchemaProvider,
  objectSchemaSetter,
} from '@cloudbeaver/core-connections';
import { injectable } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { NavNodeInfoResource, NavNodeManagerService } from '@cloudbeaver/core-navigation-tree';
import { ProjectInfoResource, projectProvider } from '@cloudbeaver/core-projects';
import { CachedMapAllKey, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import { getRmResourceKey, isRMResourceNode, ResourceManagerResource } from '@cloudbeaver/core-resource-manager';
import { createPath, getPathParents, getPathParts } from '@cloudbeaver/core-utils';
import { type ITab, type ITabNavigationContext, NavigationTabsService, TabNavigationContext } from '@cloudbeaver/plugin-navigation-tabs';
import type { IElementsTree } from '@cloudbeaver/plugin-navigation-tree';
import { getResourceKeyFromNodeId } from '@cloudbeaver/plugin-navigation-tree-rm';

import type { NotebookDocument } from './NotebookDocument.js';
import { NotebookEditorService } from './NotebookEditorService.js';
import { NotebookExecutionService } from './NotebookExecutionService.js';

const handlerId = 'notebook-editor';

const NotebookTab = importLazyComponent(() => import('./NotebookTab.js').then(m => m.NotebookTab));
const NotebookPanel = importLazyComponent(() => import('./NotebookPanel.js').then(m => m.NotebookPanel));

export interface INotebookTabState {
  resourceKey: string;
}

function isNotebookTab(tab: ITab): tab is ITab<INotebookTabState> {
  return tab.handlerId === handlerId;
}

function isSameOrDescendant(key: string, root: string): boolean {
  return key === root || getPathParents(key).includes(root);
}

@injectable(() => [
  NotebookEditorService,
  NotebookExecutionService,
  UserInfoResource,
  ProjectInfoResource,
  ResourceManagerResource,
  NavNodeInfoResource,
  NavNodeManagerService,
  NavigationTabsService,
  NotificationService,
])
export class NotebookTabService {
  constructor(
    private readonly notebookEditorService: NotebookEditorService,
    private readonly notebookExecutionService: NotebookExecutionService,
    private readonly userInfoResource: UserInfoResource,
    private readonly projectInfoResource: ProjectInfoResource,
    private readonly resourceManagerResource: ResourceManagerResource,
    private readonly navNodeInfoResource: NavNodeInfoResource,
    private readonly navNodeManagerService: NavNodeManagerService,
    private readonly navigationTabsService: NavigationTabsService,
    private readonly notificationService: NotificationService,
  ) {}

  registerTabHandler(): void {
    const execution = this.notebookExecutionService;

    this.navigationTabsService.registerTabHandler<INotebookTabState>({
      key: handlerId,
      getTabComponent: () => NotebookTab,
      getPanelComponent: () => NotebookPanel,
      onRestore: tab => this.restore(tab),
      canClose: tab => this.notebookEditorService.canCloseDocument(tab.id, tab.handlerState.resourceKey),
      onCloseSilent: tab => this.close(tab.id),
      onUnload: tab => this.close(tab.id),
      extensions: [
        projectProvider(tab => tab.projectId ?? undefined),
        connectionProvider(tab => execution.getContext(tab.id)?.connectionKey),
        connectionSetter((key, tab) => execution.setConnection(tab, key)),
        executionContextProvider(tab => execution.getContext(tab.id)?.info),
        objectCatalogProvider(tab => execution.getContext(tab.id)?.info?.defaultCatalog),
        objectSchemaProvider(tab => execution.getContext(tab.id)?.info?.defaultSchema),
        objectCatalogSetter((catalog, tab) => execution.updateContainer(tab, catalog, execution.getContext(tab.id)?.info?.defaultSchema)),
        objectSchemaSetter((schema, tab) => execution.updateContainer(tab, execution.getContext(tab.id)?.info?.defaultCatalog, schema)),
      ],
    });

    this.navNodeManagerService.onCanOpen.addHandler((data, contexts) => {
      if (this.getNotebookKey(data.nodeId)) {
        contexts.getContext(this.navNodeManagerService.navigationNavNodeContext).markOpen();
      }
    });

    this.navNodeManagerService.navigator.addHandler(async (data, contexts) => {
      const key = this.getNotebookKey(data.nodeId);

      if (key) {
        await this.open(key, contexts.getContext(this.navigationTabsService.navigationTabContext));
      }
    });

    this.resourceManagerResource.onMove.addHandler(({ from, to }) => {
      const sourceDepth = getPathParts(from).length;

      for (const tab of this.navigationTabsService.findTabs(isNotebookTab)) {
        const key = tab.handlerState.resourceKey;

        if (isSameOrDescendant(key, from)) {
          const relativePath = getPathParts(key).slice(sourceDepth);

          this.navigationTabsService.updateHandlerState(tab.id, { resourceKey: createPath(to, ...relativePath) });
        }
      }
    });

    this.resourceManagerResource.onItemDelete.addHandler(keys => {
      ResourceKeyUtils.forEach(keys, key => {
        for (const tab of this.navigationTabsService.findTabs(isNotebookTab)) {
          const current = tab.handlerState.resourceKey;

          if (isSameOrDescendant(current, key)) {
            this.navigationTabsService.closeTabSilent(tab.id, true);
          }
        }
      });
    });
  }

  async create(tree?: IElementsTree): Promise<void> {
    const notebook = await this.notebookEditorService.create(tree);

    if (notebook) {
      const context = new TabNavigationContext(this.navigationTabsService, this.userInfoResource);

      await this.open(notebook.key, context, notebook.document);
    }
  }

  private getNotebookKey(nodeId: string): string | undefined {
    const node = this.navNodeInfoResource.get(nodeId);

    if (!node || !isRMResourceNode(node) || node.folder) {
      return;
    }

    const key = getResourceKeyFromNodeId(nodeId);

    return key && this.notebookEditorService.canRead(key) ? key : undefined;
  }

  private async open(key: string, context: ITabNavigationContext, created?: NotebookDocument): Promise<void> {
    try {
      const existing = this.navigationTabsService.findTab(tab => isNotebookTab(tab) && tab.handlerState.resourceKey === key);

      if (existing) {
        context.registerTab(existing);
        this.navigationTabsService.selectTab(existing.id);

        return;
      }

      const document = created ?? (await this.notebookEditorService.read(key));

      const tab = context.openNewTab<INotebookTabState>({
        handlerId,
        projectId: getRmResourceKey(key).projectId,
        handlerState: { resourceKey: key },
      });

      await this.openDocument(tab, document);
    } catch (error) {
      this.notificationService.logException(error as Error, 'plugin_notebook_open_error');
    }
  }

  private async restore(tab: ITab<INotebookTabState>): Promise<boolean> {
    const key = tab.handlerState.resourceKey;

    if (!key || !tab.projectId || getRmResourceKey(key).projectId !== tab.projectId) {
      return false;
    }

    try {
      await this.projectInfoResource.load(CachedMapAllKey);

      if (!this.notebookEditorService.canRead(key)) {
        return false;
      }

      const document = await this.notebookEditorService.read(key);

      await this.openDocument(tab, document);

      return true;
    } catch {
      return false;
    }
  }

  private async openDocument(tab: ITab<INotebookTabState>, document: NotebookDocument): Promise<void> {
    this.notebookEditorService.openDocument(tab.id, document);
    await this.notebookExecutionService.open(tab, document);
  }

  private close(tabId: string): Promise<void> {
    this.notebookEditorService.closeDocument(tabId);
    return this.notebookExecutionService.dispose(tabId);
  }
}
