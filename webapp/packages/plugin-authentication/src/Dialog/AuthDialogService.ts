/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { CommonDialogs, type CommonDialogService, type DialogResult } from '@cloudbeaver/core-dialogs';

import type { IAuthOptions } from '../IAuthOptions.js';
import { importLazyComponent } from '@cloudbeaver/core-blocks';

const AuthDialog = importLazyComponent(() => import('./AuthDialog.js').then(m => m.AuthDialog));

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

  closeLoginForm(): void {
    if (this.dialog) {
      this.commonDialogService.rejectDialog(this.dialog);
    }
  }
}

export class AuthenticationDialogs extends Context.Service<AuthenticationDialogs, AuthDialogService>()('@cloudbeaver/plugin-authentication/AuthenticationDialogs') {
  static readonly layer = Layer.effect(AuthenticationDialogs, Effect.map(CommonDialogs, dialogs => new AuthDialogService(dialogs)));
}
