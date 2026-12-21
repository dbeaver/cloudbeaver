/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { ServerConfigResource, SessionExpireService, SessionResource } from '@cloudbeaver/core-root';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

import { activateSessionExpireWarning } from './activateSessionExpireWarning.js';
import { SessionExpireWarningRegistration } from './SessionExpireWarningRegistration.js';

const SessionExpireWarningDialog = importLazyComponent(() => import('./SessionExpireWarningDialog.js').then(m => m.SessionExpireWarningDialog));

function bindWarningDialog(
  dialogs: Pick<CommonDialogService, 'open' | 'rejectDialog'>,
): ConstructorParameters<typeof SessionExpireWarningRegistration>[0] {
  return { open: () => dialogs.open(SessionExpireWarningDialog, undefined), reject: dialog => dialogs.rejectDialog(dialog) };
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

  registerWithApplicationRegistration(application: ApplicationRegistration): void {
    activateSessionExpireWarning(application, this.registration);
  }

  protected override dispose(): void {
    this.registration.dispose();
  }
}
