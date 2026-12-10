/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { inject } from '@cloudbeaver/core-di';
import { AdministrationScreenService } from '@cloudbeaver/core-administration';

import { ADMINISTRATION_SERVER_CONFIGURATION_ITEM } from './ServerConfiguration/ADMINISTRATION_SERVER_CONFIGURATION_ITEM.js';

export class ServerConfigurationAdministrationNavService {
  private readonly administrationScreenService = inject(AdministrationScreenService);

  navToSettings(): void {
    this.administrationScreenService.navigateToItem(ADMINISTRATION_SERVER_CONFIGURATION_ITEM);
  }
}
