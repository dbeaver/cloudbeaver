/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { CommonDialogService, type DialogResult, DialogueStateResult } from '@cloudbeaver/core-dialogs';

import type { IAuthOptions } from '../IAuthOptions.js';
import { ConfirmationDialog, importLazyComponent } from '@cloudbeaver/core-blocks';

const AuthDialog = importLazyComponent(() => import('./AuthDialog.js').then(m => m.AuthDialog));

@injectable(() => [CommonDialogService])
export class AuthDialogService {
  get isPersistent(): boolean {
    return this.persistent;
  }

  private persistent: boolean;
  private dialog: Promise<DialogResult> | null;

  constructor(private readonly commonDialogService: CommonDialogService) {
    this.persistent = false;
    this.dialog = null;
  }

  showLoginForm(
    persistent = false,
    options: IAuthOptions = {
      providerId: null,
    },
  ): Promise<DialogResult> {
    if (this.dialog) {
      return this.dialog;
    }

    this.persistent = persistent;
    this.dialog = this.commonDialogService.open(AuthDialog, options, { persistent });
    this.dialog.finally(() => {
      this.dialog = null;
      this.persistent = false;
    });

    return this.dialog;
  }

  async confirmForceLogout(): Promise<boolean> {
    const { status } = await this.commonDialogService.open(ConfirmationDialog, {
      title: 'authentication_auth_force_session_logout_popup_title',
      message: 'authentication_auth_force_session_logout_popup_message',
    });

    return status === DialogueStateResult.Resolved;
  }

  closeLoginForm(): void {
    if (this.dialog) {
      this.commonDialogService.rejectDialog(this.dialog);
    }
  }
}
