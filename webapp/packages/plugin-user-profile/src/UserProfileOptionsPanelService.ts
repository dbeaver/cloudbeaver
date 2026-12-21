/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { injectable } from '@cloudbeaver/core-di';
import { ExecutionContext, type ISyncExecutor, SyncExecutor } from '@cloudbeaver/core-executor';
import { BaseOptionsPanelService, OptionsPanelService } from '@cloudbeaver/core-ui';

import { userProfileContext } from './userProfileContext.js';

const UserProfileOptionsPanel = importLazyComponent(() => import('./UserProfileOptionsPanel.js').then(m => m.UserProfileOptionsPanel));
const panelGetter = () => UserProfileOptionsPanel;

@injectable(() => [OptionsPanelService, UserInfoResource])
export class UserProfileOptionsPanelService extends BaseOptionsPanelService<void> {
  readonly onOpen: ISyncExecutor;
  readonly onSessionReset = new SyncExecutor();
  private retired = false;

  constructor(
    optionsPanelService: OptionsPanelService,
    private readonly userInfoResource: UserInfoResource,
  ) {
    super(optionsPanelService, panelGetter);

    this.onOpen = new SyncExecutor();
    this.userInfoResource.onDataUpdate.addHandler(this.userUpdateHandler);
  }

  resetSession(): void {
    this.optionsPanelService.invalidate(panelGetter);
    this.onSessionReset.execute();
  }

  dispose(): void {
    this.retired = true;
    this.userInfoResource.onDataUpdate.removeHandler(this.userUpdateHandler);
    this.optionsPanelService.closeTask.removeNext(this.onClose);
  }

  override async open(): Promise<boolean> {
    if (this.retired) {
      return false;
    }

    const state = await super.open();

    if (this.retired) {
      return false;
    }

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

  private readonly userUpdateHandler = () => {
    if (!this.isOpen()) {
      return;
    }

    if (!this.userInfoResource.hasAccess()) {
      void this.close(true);
    }
  };
}
