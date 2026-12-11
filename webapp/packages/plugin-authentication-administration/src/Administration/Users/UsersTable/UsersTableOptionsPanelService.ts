/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { inject } from '@cloudbeaver/core-di';
import { UsersResource } from '@cloudbeaver/core-authentication';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { BaseOptionsPanelService, OptionsPanelService } from '@cloudbeaver/core-ui';

const UsersTableOptionsPanel = importLazyComponent(() => import('./UsersTableOptionsPanel.js').then(m => m.UsersTableOptionsPanel));
const panelGetter = () => UsersTableOptionsPanel;

export class UsersTableOptionsPanelService extends BaseOptionsPanelService<string> {
  private readonly usersResource = inject(UsersResource);

  constructor() {
    super(inject(OptionsPanelService), panelGetter);

    this.usersResource.onItemDelete.addHandler(data => {
      if (data === this.itemId) {
        this.close();
      }
    });
  }
}
