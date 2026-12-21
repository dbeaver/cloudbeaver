/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { IFormState } from '@cloudbeaver/core-ui';
import { type IConnectionFormState, getConnectionFormOptionsPart } from '@cloudbeaver/plugin-connections';
import { createDataContext } from '@cloudbeaver/core-data-context';
import { NavigatorDefaultsBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/NavigatorDefaultsBootstrap.js';
import { ConnectionNavigatorSettings } from '@cloudbeaver/core-connections';

import { ConnectionViewPart } from './ConnectionViewPart.js';
import { ConnectionViewService } from './ConnectionViewService.js';

const DATA_CONTEXT_CONNECTION_FORM_VIEW_PART = createDataContext<ConnectionViewPart>('Connection Form View Part');

export function getConnectionViewPart(
  formState: IFormState<IConnectionFormState>,
  connectionViewService: ConnectionViewService,
  connectionNavigatorSettings: ConnectionNavigatorSettings,
  navigatorDefaults: NavigatorDefaultsBootstrap,
): ConnectionViewPart {
  return formState.getPart(DATA_CONTEXT_CONNECTION_FORM_VIEW_PART, () => {
    const optionsPart = getConnectionFormOptionsPart(formState);

    return new ConnectionViewPart(formState, optionsPart, connectionViewService, connectionNavigatorSettings, navigatorDefaults);
  });
}
