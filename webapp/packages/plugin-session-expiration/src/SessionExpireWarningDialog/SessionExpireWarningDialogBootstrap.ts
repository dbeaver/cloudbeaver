/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { UserInfoResource } from '@cloudbeaver/core-authentication';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap } from '@cloudbeaver/core-di';
import type { CommonDialogService, DialogResult } from '@cloudbeaver/core-dialogs';
import { type ServerConfigResource, SESSION_EXPIRE_MIN_TIME, type SessionExpireService, type SessionResource } from '@cloudbeaver/core-root';
import type { GraphQLService } from '@cloudbeaver/core-sdk';

const SessionExpireWarningDialog = importLazyComponent(() => import('./SessionExpireWarningDialog.js').then(m => m.SessionExpireWarningDialog));
export class SessionExpireWarningDialogBootstrap extends Bootstrap {
  private dialogInternalPromise: Promise<DialogResult> | null;
  private readonly onSessionExpired = this.close.bind(this);
  private readonly onSessionUpdated = () => {
    const { valid, remainingTime } = this.sessionResource.data || {};
    this.handleSessionResourceDataUpdate(valid, remainingTime);
  };
  constructor(
    private readonly commonDialogService: CommonDialogService,
    private readonly sessionExpireService: SessionExpireService,
    private readonly serverConfigResource: ServerConfigResource,
    private readonly sessionResource: SessionResource,
    private readonly userInfoResource: UserInfoResource,
    private readonly graphQLService: GraphQLService,
  ) {
    super();
    this.dialogInternalPromise = null;
  }

  override register(): void {
    this.sessionExpireService.onSessionExpire.addHandler(this.onSessionExpired);
    this.sessionResource.onDataUpdate.addHandler(this.onSessionUpdated);
  }

  releaseListeners(): void {
    this.sessionExpireService.onSessionExpire.removeHandler(this.onSessionExpired);
    this.sessionResource.onDataUpdate.removeHandler(this.onSessionUpdated);
  }

  private handleSessionResourceDataUpdate(isValid?: boolean, remainingTime?: number) {
    if (!this.serverConfigResource.configurationMode && !this.userInfoResource.hasAccess()) {
      return;
    }

    if (!isValid) {
      this.close();
      this.sessionExpireService.sessionExpired();

      return;
    }

    const sessionDuration = this.serverConfigResource.data?.sessionExpireTime;

    if (this.sessionExpireService.expired || !sessionDuration || sessionDuration < SESSION_EXPIRE_MIN_TIME) {
      this.close();
      return;
    }

    if (remainingTime !== undefined && remainingTime <= SESSION_EXPIRE_MIN_TIME) {
      this.open();
    } else {
      this.close();
    }
  }

  private async open(): Promise<void> {
    if (!this.dialogInternalPromise) {
      this.dialogInternalPromise = this.commonDialogService.open(SessionExpireWarningDialog, undefined);
      await this.dialogInternalPromise;
      this.dialogInternalPromise = null;

      if (!this.sessionExpireService.expired) {
        const { sessionState } = await this.graphQLService.sdk.sessionState();

        if (sessionState.valid) {
          this.sessionResource.pingSession();
        } else {
          this.sessionExpireService.sessionExpired();
        }
      }
    }
  }

  private close(): void {
    if (this.dialogInternalPromise) {
      this.commonDialogService.rejectDialog(this.dialogInternalPromise);
    }
  }
}
