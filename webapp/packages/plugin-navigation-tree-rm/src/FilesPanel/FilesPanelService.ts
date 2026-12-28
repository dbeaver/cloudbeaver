/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, computed, makeObservable, observable } from 'mobx';

import { UserConfigurationStorage, UserDataService } from '@cloudbeaver/core-authentication';
import { injectable, IServiceProvider } from '@cloudbeaver/core-di';
import { RESOURCES_NODE_PATH } from '@cloudbeaver/core-resource-manager';
import { LeftBarPanelService, SideBarPanelService } from '@cloudbeaver/core-ui';
import { getPathParent } from '@cloudbeaver/core-utils';
import type { IElementsTree } from '@cloudbeaver/plugin-navigation-tree';
import { ResourceManagerService } from '@cloudbeaver/plugin-resource-manager';

import { getResourceNodeId } from '../NavNodes/getResourceNodeId.js';
import { IFilesResourceType } from './IFilesResourceType.js';

export const FILES_TAB_ID = 'resource-manager-files-tab';

@injectable(() => [IServiceProvider, UserDataService, UserConfigurationStorage, ResourceManagerService, SideBarPanelService, LeftBarPanelService])
export class FilesPanelService {
  pendingNodeId: string | undefined = undefined;
  private readonly types: IFilesResourceType[];

  constructor(
    serviceProvider: IServiceProvider,
    private readonly userDataService: UserDataService,
    private readonly userConfigurationStorage: UserConfigurationStorage,
    private readonly resourceManagerService: ResourceManagerService,
    private readonly sideBarPanelService: SideBarPanelService,
    private readonly leftBarPanelService: LeftBarPanelService,
  ) {
    this.types = [...serviceProvider.getServices(IFilesResourceType)];
    makeObservable(this, {
      enabledTypes: computed,
      active: computed,
      enabled: computed,
      side: computed,
      pendingNodeId: observable,
      open: action,
      close: action,
      revealPendingNode: action,
    });
  }

  get enabledTypes(): IFilesResourceType[] {
    return this.types.filter(type => !type.disabled);
  }

  get enabled(): boolean {
    return this.resourceManagerService.enabled && this.enabledTypes.length > 0;
  }

  get side(): 'left' | 'right' {
    return this.enabledTypes.find(type => type.side)?.side ?? 'right';
  }

  private get settings() {
    const store = this.userDataService.withStorage(this.userConfigurationStorage);
    return store.getUserData('resource-manager-files', () => ({
      active: this.enabledTypes.some(type => {
        const active = type.isOpenByDefault ?? false;
        return type.legacyPanelKey ? store.getUserData(type.legacyPanelKey, () => ({ active })).active : active;
      }),
    }));
  }

  get active(): boolean {
    return this.enabled && this.settings.active;
  }

  close(): void {
    this.pendingNodeId = undefined;
    this.settings.active = false;
  }

  revealPendingNode(tree: IElementsTree): void {
    const nodeId = this.pendingNodeId;

    if (!nodeId || tree.baseRoot !== RESOURCES_NODE_PATH) {
      return;
    }

    this.pendingNodeId = undefined;

    for (const id of tree.getSelected()) {
      tree.getNodeState(id).selected = false;
    }

    for (let parent = getPathParent(nodeId); parent.startsWith(`${tree.baseRoot}/`); parent = getPathParent(parent)) {
      tree.getNodeState(parent).expanded = true;
    }

    tree.getNodeState(nodeId).selected = true;
  }

  open(resourceKey?: string): void {
    if (!this.enabled) {
      return;
    }

    this.settings.active = true;
    const panel = this.side === 'left' ? this.leftBarPanelService : this.sideBarPanelService;
    panel.tabsContainer.select(FILES_TAB_ID);

    this.pendingNodeId = resourceKey ? getResourceNodeId(resourceKey) : undefined;
  }
}
