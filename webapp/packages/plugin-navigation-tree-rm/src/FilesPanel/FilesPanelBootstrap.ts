/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { getCachedDataResourceLoaderState } from '@cloudbeaver/core-resource';
import { type ITabInfoOptions, LeftBarPanelService, SideBarPanelService } from '@cloudbeaver/core-ui';
import { ActionService, createAction, MenuService } from '@cloudbeaver/core-view';
import { MENU_TOOLS } from '@cloudbeaver/plugin-tools-panel';

import { FILES_TAB_ID, FilesPanelService } from './FilesPanelService.js';

const FilesPanel = importLazyComponent(() => import('./FilesPanel.js').then(m => m.FilesPanel));
const ACTION_FILES = createAction('resource-manager-files-enable', { label: 'plugin_navigation_tree_rm_show_files', type: 'checkbox' });

@injectable(() => [UserInfoResource, SideBarPanelService, LeftBarPanelService, FilesPanelService, MenuService, ActionService])
export class FilesPanelBootstrap extends Bootstrap {
  constructor(
    private readonly userInfoResource: UserInfoResource,
    private readonly sideBarPanelService: SideBarPanelService,
    private readonly leftBarPanelService: LeftBarPanelService,
    private readonly filesPanelService: FilesPanelService,
    private readonly menuService: MenuService,
    private readonly actionService: ActionService,
  ) {
    super();
  }

  override register(): void {
    const tab: ITabInfoOptions = {
      key: FILES_TAB_ID,
      order: 0,
      name: 'plugin_navigation_tree_rm_files',
      getLoader: () => [getCachedDataResourceLoaderState(this.userInfoResource, () => undefined)],
      onClose: () => this.filesPanelService.close(),
      panel: () => FilesPanel,
    };

    this.sideBarPanelService.tabsContainer.add({
      ...tab,
      isHidden: () => !this.filesPanelService.active || this.filesPanelService.side === 'left',
    });

    this.leftBarPanelService.tabsContainer.add({
      ...tab,
      isHidden: () => !this.filesPanelService.active || this.filesPanelService.side === 'right',
    });

    this.menuService.addCreator({ menus: [MENU_TOOLS], getItems: (context, items) => [ACTION_FILES, ...items] });
    this.actionService.addHandler({
      id: 'resource-manager-files',
      actions: [ACTION_FILES],
      isHidden: () => !this.filesPanelService.enabled,
      isChecked: () => this.filesPanelService.active,
      getLoader: () => [getCachedDataResourceLoaderState(this.userInfoResource, () => undefined)],
      handler: () => (this.filesPanelService.active ? this.filesPanelService.close() : this.filesPanelService.open()),
    });
  }
}
