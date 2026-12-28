/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, computed, makeObservable, observable, when } from 'mobx';

import { UserConfigurationStorage, UserDataService, UserInfoResource } from '@cloudbeaver/core-authentication';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { injectable } from '@cloudbeaver/core-di';
import { Executor } from '@cloudbeaver/core-executor';
import { getCachedDataResourceLoaderState } from '@cloudbeaver/core-resource';
import { type ITabInfoOptions, LeftBarPanelService, SideBarPanelService } from '@cloudbeaver/core-ui';
import { ActionService, MenuService } from '@cloudbeaver/core-view';
import { ResourceManagerService, ResourceManagerSettingsService } from '@cloudbeaver/plugin-resource-manager';
import { MENU_TOOLS } from '@cloudbeaver/plugin-tools-panel';

import { ACTION_RESOURCE_MANAGER } from '../Actions/ACTION_RESOURCE_MANAGER.js';
import { getResourceNodeId } from '../NavNodes/getResourceNodeId.js';
import type { IResourceManagerPanelType } from './IResourceManagerPanelType.js';

export const RESOURCE_MANAGER_TAB_ID = 'resource-manager-files-tab';

const ResourceManagerPanel = importLazyComponent(() => import('./ResourceManagerPanel.js').then(m => m.ResourceManagerPanel));

@injectable(() => [
  UserDataService,
  UserConfigurationStorage,
  ResourceManagerService,
  ResourceManagerSettingsService,
  SideBarPanelService,
  LeftBarPanelService,
  UserInfoResource,
  MenuService,
  ActionService,
])
export class ResourceManagerPanelService {
  readonly showNodeExecutor = new Executor<string>();

  private readonly types: IResourceManagerPanelType[] = [];

  constructor(
    private readonly userDataService: UserDataService,
    private readonly userConfigurationStorage: UserConfigurationStorage,
    private readonly resourceManagerService: ResourceManagerService,
    private readonly resourceManagerSettingsService: ResourceManagerSettingsService,
    private readonly sideBarPanelService: SideBarPanelService,
    private readonly leftBarPanelService: LeftBarPanelService,
    private readonly userInfoResource: UserInfoResource,
    private readonly menuService: MenuService,
    private readonly actionService: ActionService,
  ) {
    makeObservable<this, 'types'>(this, {
      types: observable.shallow,
      registerResourceType: action,
      enabledTypes: computed,
      active: computed,
      enabled: computed,
      side: computed,
      open: action,
      close: action,
    });
  }

  get enabledTypes(): IResourceManagerPanelType[] {
    return this.types.filter(type => type.isEnabled());
  }

  get enabled(): boolean {
    return this.resourceManagerService.enabled && this.enabledTypes.length > 0;
  }

  get side(): 'left' | 'right' {
    return this.resourceManagerSettingsService.side;
  }

  private get settings() {
    const store = this.userDataService.withStorage(this.userConfigurationStorage);

    return store.getUserData('resource-manager-files', () => {
      const scripts = store.getUserData('resource-manager-scripts', () => ({ active: false }));
      const datasets = store.getUserData('resource-manager-dataset', () => ({ active: this.resourceManagerSettingsService.isOpenByDefault }));

      return { active: scripts.active || datasets.active };
    });
  }

  get active(): boolean {
    return this.enabled && this.settings.active;
  }

  registerResourceType(type: IResourceManagerPanelType): void {
    this.types.push(type);
  }

  register(): void {
    const tab: ITabInfoOptions = {
      key: RESOURCE_MANAGER_TAB_ID,
      order: 0,
      name: 'plugin_navigation_tree_rm_files',
      getLoader: () => [getCachedDataResourceLoaderState(this.userInfoResource, () => undefined)],
      onClose: () => this.close(),
      panel: () => ResourceManagerPanel,
    };

    this.sideBarPanelService.tabsContainer.add({
      ...tab,
      isHidden: () => !this.active || this.side === 'left',
    });

    this.leftBarPanelService.tabsContainer.add({
      ...tab,
      isHidden: () => !this.active || this.side === 'right',
    });

    this.menuService.addCreator({ menus: [MENU_TOOLS], getItems: (context, items) => [ACTION_RESOURCE_MANAGER, ...items] });

    this.actionService.addHandler({
      id: 'resource-manager-files',
      actions: [ACTION_RESOURCE_MANAGER],
      isHidden: () => !this.enabled,
      isChecked: () => this.active,
      getLoader: () => [getCachedDataResourceLoaderState(this.userInfoResource, () => undefined)],
      handler: () => (this.active ? this.close() : this.open()),
    });
  }

  close(): void {
    this.settings.active = false;
  }

  open(resourceKey?: string): void {
    if (!this.enabled) {
      return;
    }

    this.settings.active = true;

    const panel = this.side === 'left' ? this.leftBarPanelService : this.sideBarPanelService;
    panel.tabsContainer.select(RESOURCE_MANAGER_TAB_ID);

    if (resourceKey) {
      when(
        () => !this.active || !this.showNodeExecutor.isEmpty,
        () => {
          if (this.active) {
            void this.showNodeExecutor.execute(getResourceNodeId(resourceKey));
          }
        },
      );
    }
  }
}
