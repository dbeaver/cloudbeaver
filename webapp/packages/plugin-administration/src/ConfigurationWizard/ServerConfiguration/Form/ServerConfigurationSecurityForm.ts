/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement } from 'react';

import type { PlaceholderComponent } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';

import { ServerConfigurationService, type IConfigurationPlaceholderProps } from '../ServerConfigurationService.js';
import { BoundServerConfigurationSecurityForm } from './BoundServerConfigurationSecurityForm.js';

export const ServerConfigurationSecurityForm: PlaceholderComponent<IConfigurationPlaceholderProps> = function ServerConfigurationSecurityForm(props) {
  const serverConfigurationService = useService(ServerConfigurationService);

  return createElement(BoundServerConfigurationSecurityForm, { ...props, container: serverConfigurationService.securitySettingsContainer });
};
