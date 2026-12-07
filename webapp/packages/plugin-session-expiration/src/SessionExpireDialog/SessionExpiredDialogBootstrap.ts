/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { SessionExpireService } from '@cloudbeaver/core-root';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { RouterService } from '@cloudbeaver/core-routing';

import { activateSessionExpiredDialog } from './activateSessionExpiredDialog.js';
import { bindSessionExpiredDialog, SessionExpiredDialog } from './bindSessionExpiredDialog.js';
import { registerSessionExpiredDialog } from './registerSessionExpiredDialog.js';

export function registerSessionExpiredDialogSlot(registerBootstrapSlot: RegisterBootstrapSlot): void {
  registerBootstrapSlot(provider => {
    const router = provider.getService(RouterService);
    const notifications = provider.getService(NotificationService);
    const dialogs = provider.getService(CommonDialogService);
    const expiry = provider.getService(SessionExpireService);
    const reload = () => router.reload();
    const dialog = bindSessionExpiredDialog(provider, reload);
    const [registration] = provider.getServices(ApplicationRegistration);
    const runtime = registration ? provider.getService(EffectCompatibilityBootstrap) : undefined;

    return {
      register: () => {
        if (registration && runtime) {
          const application = runtime.application;

          activateSessionExpiredDialog(registration, () =>
            registerSessionExpiredDialog(expiry, dialogs, notifications, dialog, reload, () => !application.isDisposed),
          );
        } else {
          registerSessionExpiredDialog(expiry, dialogs, notifications, dialog, reload);
        }
      },
      load: () => {},
    };
  });
}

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
}
