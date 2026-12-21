/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import type { ProductSession } from '@cloudbeaver/core-root/module';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { SessionExpireService } from '@cloudbeaver/core-root';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { RouterService } from '@cloudbeaver/core-routing';

import { activateSessionExpiredDialog } from './activateSessionExpiredDialog.js';
import { bindSessionExpiredDialog, SessionExpiredDialog } from './bindSessionExpiredDialog.js';
import { registerSessionExpiredDialog } from './registerSessionExpiredDialog.js';

@injectable(() => [RouterService, NotificationService, CommonDialogService, SessionExpireService])
export class SessionExpiredDialogBootstrap extends Bootstrap {
  constructor(
    private readonly routerService: RouterService,
    private readonly notificationService: NotificationService,
    private readonly commonDialogService: CommonDialogService,
    private readonly sessionExpireService: SessionExpireService,
  ) {
    super();
  }

  override register(): void {
    registerSessionExpiredDialog(this.sessionExpireService, this.commonDialogService, this.notificationService, SessionExpiredDialog, () =>
      this.routerService.reload(),
    );
  }

  registerWithApplicationRegistration(
    registration: ApplicationRegistration,
    application: ProductSession['Service']['application'],
    isCurrent: () => boolean,
  ): void {
    const reload = () => this.routerService.reload();
    const dialog = bindSessionExpiredDialog(application, reload);
    activateSessionExpiredDialog(registration, () =>
      registerSessionExpiredDialog(this.sessionExpireService, this.commonDialogService, this.notificationService, dialog, reload, isCurrent),
    );
  }
}
