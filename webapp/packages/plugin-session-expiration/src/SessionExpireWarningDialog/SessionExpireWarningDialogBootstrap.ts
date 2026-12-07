/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, injectable, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { ServerConfigResource, SessionExpireService, SessionResource } from '@cloudbeaver/core-root';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

import { activateSessionExpireWarning } from './activateSessionExpireWarning.js';
import { SessionExpireWarningRegistration } from './SessionExpireWarningRegistration.js';

const SessionExpireWarningDialog = importLazyComponent(() => import('./SessionExpireWarningDialog.js').then(m => m.SessionExpireWarningDialog));

function bindWarningDialog(
  dialogs: Pick<CommonDialogService, 'open' | 'rejectDialog'>,
): ConstructorParameters<typeof SessionExpireWarningRegistration>[0] {
  return { open: () => dialogs.open(SessionExpireWarningDialog, undefined), reject: dialog => dialogs.rejectDialog(dialog) };
}

export function registerSessionExpireWarningDialogSlot(registerBootstrapSlot: RegisterBootstrapSlot): void {
  registerBootstrapSlot(provider => {
    const [application] = provider.getServices(ApplicationRegistration);

    if (!application) {
      return provider.getService(SessionExpireWarningDialogBootstrap);
    }

    const registration = new SessionExpireWarningRegistration(
      bindWarningDialog(provider.getService(CommonDialogService)),
      provider.getService(SessionExpireService),
      provider.getService(ServerConfigResource),
      provider.getService(SessionResource),
      provider.getService(UserInfoResource),
    );

    return { register: () => activateSessionExpireWarning(application, registration), load: () => {} };
  });
}

@injectable(() => [CommonDialogService, SessionExpireService, ServerConfigResource, SessionResource, UserInfoResource])
export class SessionExpireWarningDialogBootstrap extends Bootstrap {
  private readonly registration: SessionExpireWarningRegistration;

  constructor(
    commonDialogService: CommonDialogService,
    sessionExpireService: SessionExpireService,
    serverConfigResource: ServerConfigResource,
    sessionResource: SessionResource,
    userInfoResource: UserInfoResource,
  ) {
    super();

    this.registration = new SessionExpireWarningRegistration(
      bindWarningDialog(commonDialogService),
      sessionExpireService,
      serverConfigResource,
      sessionResource,
      userInfoResource,
    );
  }

  override register(): void {
    this.registration.register();
  }

  protected override dispose(): void {
    this.registration.dispose();
  }
}
