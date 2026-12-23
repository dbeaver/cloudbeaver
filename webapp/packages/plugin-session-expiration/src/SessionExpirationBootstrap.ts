/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { SessionExpireWarningDialogService } from './SessionExpireWarningDialog/SessionExpireWarningDialogService.js';
import { SessionExpiredDialogService } from './SessionExpireDialog/SessionExpiredDialogService.js';

@injectable(() => [SessionExpireWarningDialogService, SessionExpiredDialogService])
export class SessionExpirationBootstrap extends Bootstrap {
  constructor(
    private readonly sessionExpireWarningDialogService: SessionExpireWarningDialogService,
    private readonly sessionExpiredDialogService: SessionExpiredDialogService,
  ) {
    super();
  }

  override register(): void {
    this.sessionExpireWarningDialogService.register();

    this.sessionExpiredDialogService.register();
  }
}
