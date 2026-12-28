/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observable } from 'mobx';

import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { ConfirmationDialog, importLazyComponent } from '@cloudbeaver/core-blocks';
import { injectable } from '@cloudbeaver/core-di';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { NavNodeInfoResource, NavNodeManagerService } from '@cloudbeaver/core-navigation-tree';
import { isResourceOfType, type ProjectInfo, ProjectInfoResource, ProjectsService } from '@cloudbeaver/core-projects';
import { ResourceKeyUtils } from '@cloudbeaver/core-resource';
import { getRmResourceKey, getRmResourcePath, isRMResourceNode, ResourceManagerResource } from '@cloudbeaver/core-resource-manager';
import { createPath, getPathName, getPathParent, getPathParents, getPathParts } from '@cloudbeaver/core-utils';
import { type ITab, NavigationTabsService, TabNavigationContext } from '@cloudbeaver/plugin-navigation-tabs';
import type { IElementsTree } from '@cloudbeaver/plugin-navigation-tree';
import { getResourceKeyFromNodeId, ResourceManagerPanelService } from '@cloudbeaver/plugin-navigation-tree-rm';
import { ResourceManagerService } from '@cloudbeaver/plugin-resource-manager';

import { createSqlCell } from './notebookCells.js';
import { NotebookDocument } from './NotebookDocument.js';

export const NOTEBOOK_TYPE_ID = 'notebook';
const handlerId = 'notebook-editor';

const NotebookTab = importLazyComponent(() => import('./NotebookTab.js').then(m => m.NotebookTab));
const NotebookPanel = importLazyComponent(() => import('./NotebookPanel.js').then(m => m.NotebookPanel));
const NewNotebookDialog = importLazyComponent(() => import('./NewNotebookDialog.js').then(m => m.NewNotebookDialog));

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
  UserInfoResource,
  ProjectsService,
  ProjectInfoResource,
  ResourceManagerService,
  ResourceManagerResource,
  ResourceManagerPanelService,
  NavNodeInfoResource,
  NavNodeManagerService,
  NavigationTabsService,
  CommonDialogService,
  NotificationService,
])
export class NotebookEditorService {
  readonly documents = observable.map<string, NotebookDocument>();
  readonly saving = observable.set<string>();

  constructor(
    private readonly userInfoResource: UserInfoResource,
    private readonly projectsService: ProjectsService,
    private readonly projectInfoResource: ProjectInfoResource,
    private readonly resourceManagerService: ResourceManagerService,
    private readonly resourceManagerResource: ResourceManagerResource,
    private readonly resourceManagerPanelService: ResourceManagerPanelService,
    private readonly navNodeInfoResource: NavNodeInfoResource,
    private readonly navNodeManagerService: NavNodeManagerService,
    private readonly navigationTabsService: NavigationTabsService,
    private readonly commonDialogService: CommonDialogService,
    private readonly notificationService: NotificationService,
  ) {}

  get enabled(): boolean {
    return this.resourceManagerService.enabled && this.userInfoResource.isAuthenticated();
  }

  get canCreate(): boolean {
    return this.enabled && this.projectsService.activeProjects.some(project => this.canEdit(project));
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

  register(): void {
    this.navigationTabsService.registerTabHandler<INotebookTabState>({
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
    document.add(createSqlCell());

    const snapshot = document.snapshot();

    try {
      await this.resourceManagerResource.writeText(key, snapshot.text, false);
      document.markSaved(snapshot.revision);

      this.resourceManagerPanelService.open(key);
      await this.open(key, new TabNavigationContext(this.navigationTabsService, this.userInfoResource), document);
    } catch (error) {
      this.notificationService.logException(error as Error, 'plugin_notebook_create_error');
    }
  }

  async save(tab: ITab<INotebookTabState>): Promise<void> {
    const document = this.documents.get(tab.id);
    const project = tab.projectId && this.projectInfoResource.get(tab.projectId);

    if (!document?.dirty || !project || !this.canEdit(project) || this.saving.has(tab.id)) {
      return;
    }

    const snapshot = document.snapshot();

    this.saving.add(tab.id);

    try {
      await this.resourceManagerResource.writeText(tab.handlerState.resourceKey, snapshot.text, true);
      document.markSaved(snapshot.revision);
    } catch (error) {
      this.notificationService.logException(error as Error, 'plugin_notebook_save_error');
    } finally {
      this.saving.delete(tab.id);
    }
  }

  private getNotebookKey(nodeId: string): string | undefined {
    const node = this.navNodeInfoResource.get(nodeId);

    if (!node || !isRMResourceNode(node) || node.folder || !this.enabled) {
      return;
    }

    const key = getResourceKeyFromNodeId(nodeId);

    return key && this.canRead(key) ? key : undefined;
  }

  private canRead(key: string): boolean {
    const project = this.projectInfoResource.get(getRmResourceKey(key).projectId);
    const type = project && this.projectInfoResource.getResourceType(project, NOTEBOOK_TYPE_ID);

    return !!(this.enabled && project?.canViewResources && type && isResourceOfType(type, key));
  }

  private async open(key: string, context: Pick<TabNavigationContext, 'openNewTab' | 'registerTab'>, created?: NotebookDocument) {
    try {
      const existing = this.navigationTabsService.findTab(tab => isNotebookTab(tab) && tab.handlerState.resourceKey === key);

      if (existing) {
        context.registerTab(existing);
        this.navigationTabsService.selectTab(existing.id);

        return;
      }

      const document = created ?? new NotebookDocument(await this.resourceManagerResource.readText(key));

      const tab = context.openNewTab<INotebookTabState>({
        handlerId,
        projectId: getRmResourceKey(key).projectId,
        handlerState: { resourceKey: key },
      });

      this.documents.set(tab.id, document);
    } catch (error) {
      this.notificationService.logException(error as Error, 'plugin_notebook_open_error');
    }
  }

  private async restore(tab: ITab<INotebookTabState>): Promise<boolean> {
    const key = tab.handlerState.resourceKey;

    if (!key || getRmResourceKey(key).projectId !== tab.projectId || !this.canRead(key)) {
      return false;
    }

    try {
      const document = new NotebookDocument(await this.resourceManagerResource.readText(key));

      this.documents.set(tab.id, document);

      return true;
    } catch {
      return false;
    }
  }

  private async canClose(tab: ITab<INotebookTabState>): Promise<boolean> {
    if (this.saving.has(tab.id)) {
      return false;
    }

    if (!this.documents.get(tab.id)?.dirty) {
      return true;
    }

    const { status } = await this.commonDialogService.open(ConfirmationDialog, {
      title: getPathName(tab.handlerState.resourceKey),
      message: 'plugin_notebook_discard_message',
      confirmActionText: 'plugin_notebook_discard',
    });

    return status === DialogueStateResult.Resolved;
  }
}
