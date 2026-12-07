/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { UserInfoResource } from '@cloudbeaver/core-authentication';
import type { DialogResult } from '@cloudbeaver/core-dialogs';
import { type ServerConfigResource, SESSION_EXPIRE_MIN_TIME, type SessionExpireService, type SessionResource } from '@cloudbeaver/core-root';

export class SessionExpireWarningRegistration {
  private warning?: { dialog: Promise<DialogResult>; check: ReturnType<SessionResource['captureValidityCheck']> };
  private warningRevision = 0;

  constructor(
    private readonly dialogs: { open: () => Promise<DialogResult>; reject: (dialog: Promise<DialogResult>) => void },
    private readonly sessionExpireService: Pick<SessionExpireService, 'expired' | 'onSessionExpire' | 'sessionExpired'>,
    private readonly serverConfigResource: Pick<ServerConfigResource, 'configurationMode' | 'data'>,
    private readonly sessionResource: Pick<SessionResource, 'captureValidityCheck' | 'data' | 'onDataOutdated' | 'onDataUpdate'>,
    private readonly userInfoResource: Pick<UserInfoResource, 'hasAccess'>,
  ) {}

  register(): void {
    this.sessionExpireService.onSessionExpire.addHandler(this.close);
    this.sessionResource.onDataUpdate.addHandler(this.onSessionUpdate);
    this.sessionResource.onDataOutdated.addHandler(this.onSessionInvalidation);
  }

  dispose(): void {
    this.sessionExpireService.onSessionExpire.removeHandler(this.close);
    this.sessionResource.onDataUpdate.removeHandler(this.onSessionUpdate);
    this.sessionResource.onDataOutdated.removeHandler(this.onSessionInvalidation);
    ++this.warningRevision;
    this.close();
  }

  private readonly onSessionUpdate = () => {
    const state = this.sessionResource.data;

    if (state) {
      this.handleSessionResourceDataUpdate(state.valid, state.remainingTime);
    }
  };

  private readonly onSessionInvalidation = () => {
    if (this.warning && !this.warning.check.isCurrent()) {
      this.close();
      this.warning = undefined;
    }
  };

  private handleSessionResourceDataUpdate(isValid: boolean, remainingTime: number): void {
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

    if (remainingTime <= SESSION_EXPIRE_MIN_TIME) {
      void this.open();
    } else {
      this.close();
    }
  }

  private async open(): Promise<void> {
    if (this.warning) {
      return;
    }

    const check = this.sessionResource.captureValidityCheck();

    if (!check.isCurrent()) {
      return;
    }

    const revision = ++this.warningRevision;
    const isCurrent = () => check.isCurrent() && revision === this.warningRevision && !this.sessionExpireService.expired;
    const dialog = this.dialogs.open();
    this.warning = { dialog, check };

    try {
      await dialog;

      if (this.warning?.dialog === dialog) {
        this.warning = undefined;
      }

      if (isCurrent()) {
        const sessionState = await check.read();

        if (isCurrent()) {
          if (sessionState.valid) {
            check.ping();
          } else {
            this.sessionExpireService.sessionExpired();
          }
        }
      }
    } catch (error) {
      if (isCurrent()) {
        console.error(error);
      }
    }
  }

  private readonly close = () => {
    if (this.warning) {
      this.dialogs.reject(this.warning.dialog);
    }
  };
}
