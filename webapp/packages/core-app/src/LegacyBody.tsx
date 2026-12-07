/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ReactElement } from 'react';

import { DialogsPortal } from '@cloudbeaver/core-blocks';
import { ClientActivityService } from '@cloudbeaver/core-client-activity';
import { useService } from '@cloudbeaver/core-di';
import { Notifications } from '@cloudbeaver/core-notifications';
import { SessionDataResource } from '@cloudbeaver/core-root';
import { ScreenService } from '@cloudbeaver/core-routing';
import { ThemeService } from '@cloudbeaver/core-theming';

import { Body } from './Body.js';

export function LegacyBody(): ReactElement {
  const themeService = useService(ThemeService);
  const screenService = useService(ScreenService);
  const sessionDataResource = useService(SessionDataResource);
  const clientActivityService = useService(ClientActivityService);

  return (
    <Body
      bindings={{ theme: themeService, screens: screenService, sessionData: sessionDataResource, clientActivity: clientActivityService }}
      dialogsSlot={<DialogsPortal />}
      notificationsSlot={<Notifications />}
    />
  );
}
