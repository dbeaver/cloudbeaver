/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { UserInfoResource } from '@cloudbeaver/core-authentication';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { ExecutionContext, type ISyncExecutor, SyncExecutor } from '@cloudbeaver/core-executor';
import { BaseOptionsPanelService, type OptionsPanelService } from '@cloudbeaver/core-ui';

import { userProfileContext } from './userProfileContext.js';

const UserProfileOptionsPanel = importLazyComponent(() => import('./UserProfileOptionsPanel.js').then(m => m.UserProfileOptionsPanel));
const panelGetter = () => UserProfileOptionsPanel;

export class UserProfileOptionsPanelService extends BaseOptionsPanelService<void> {
  readonly onOpen: ISyncExecutor;
  private readonly onUserUpdated = this.userUpdateHandler.bind(this);

  constructor(
    optionsPanelService: OptionsPanelService,
    private readonly userInfoResource: UserInfoResource,
  ) {
    super(optionsPanelService, panelGetter);

    this.onOpen = new SyncExecutor();
    this.userInfoResource.onDataUpdate.addHandler(this.onUserUpdated);
  }

  releaseListeners(): void {
    this.userInfoResource.onDataUpdate.removeHandler(this.onUserUpdated);
    this.optionsPanelService.closeTask.removeNext(this.onClose);
  }

  override async open(): Promise<boolean> {
    const state = await super.open();

    if (state) {
      this.onOpen.execute();
    }

    return state;
  }

  override async close(force?: boolean): Promise<void> {
    if (!this.isOpen()) {
      return;
    }

    const context = new ExecutionContext<void>(undefined);

    if (force) {
      const userProfile = context.getContext(userProfileContext);
      userProfile.setForce(force);
    }

    await this.optionsPanelService.close(context);
  }

  private userUpdateHandler() {
    if (!this.isOpen()) {
      return;
    }

    if (!this.userInfoResource.hasAccess()) {
      this.close(true);
    }
  }
}
