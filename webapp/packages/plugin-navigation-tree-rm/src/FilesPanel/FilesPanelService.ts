/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, computed, makeObservable, observable } from 'mobx';

import { UserConfigurationStorage, UserDataService, UserInfoResource } from '@cloudbeaver/core-authentication';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { injectable, IServiceProvider } from '@cloudbeaver/core-di';
import { getCachedDataResourceLoaderState } from '@cloudbeaver/core-resource';
import { RESOURCES_NODE_PATH } from '@cloudbeaver/core-resource-manager';
import { type ITabInfoOptions, LeftBarPanelService, SideBarPanelService } from '@cloudbeaver/core-ui';
import { getPathParents } from '@cloudbeaver/core-utils';
import { ActionService, createAction, MenuService } from '@cloudbeaver/core-view';
import type { IElementsTree } from '@cloudbeaver/plugin-navigation-tree';
import { ResourceManagerService } from '@cloudbeaver/plugin-resource-manager';
import { MENU_TOOLS } from '@cloudbeaver/plugin-tools-panel';

import { getResourceNodeId } from '../NavNodes/getResourceNodeId.js';
import { IFilesResourceType } from './IFilesResourceType.js';

export const FILES_TAB_ID = 'resource-manager-files-tab';
const FilesPanel = importLazyComponent(() => import('./FilesPanel.js').then(m => m.FilesPanel));
const ACTION_FILES = createAction('resource-manager-files-enable', { label: 'plugin_navigation_tree_rm_show_files', type: 'checkbox' });

@injectable(() => [
  IServiceProvider,
  UserDataService,
  UserConfigurationStorage,
  ResourceManagerService,
  SideBarPanelService,
  LeftBarPanelService,
  UserInfoResource,
  MenuService,
  ActionService,
])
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
    private readonly userInfoResource: UserInfoResource,
    private readonly menuService: MenuService,
    private readonly actionService: ActionService,
  ) {
    this.types = serviceProvider.getServices(IFilesResourceType);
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

  register(): void {
    const tab: ITabInfoOptions = {
      key: FILES_TAB_ID,
      order: 0,
      name: 'plugin_navigation_tree_rm_files',
      getLoader: () => [getCachedDataResourceLoaderState(this.userInfoResource, () => undefined)],
      onClose: () => this.close(),
      panel: () => FilesPanel,
    };

    this.sideBarPanelService.tabsContainer.add({
      ...tab,
      isHidden: () => !this.active || this.side === 'left',
    });

    this.leftBarPanelService.tabsContainer.add({
      ...tab,
      isHidden: () => !this.active || this.side === 'right',
    });

    this.menuService.addCreator({ menus: [MENU_TOOLS], getItems: (context, items) => [ACTION_FILES, ...items] });
    this.actionService.addHandler({
      id: 'resource-manager-files',
      actions: [ACTION_FILES],
      isHidden: () => !this.enabled,
      isChecked: () => this.active,
      getLoader: () => [getCachedDataResourceLoaderState(this.userInfoResource, () => undefined)],
      handler: () => (this.active ? this.close() : this.open()),
    });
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

    void tree.show(nodeId, getPathParents(nodeId));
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
