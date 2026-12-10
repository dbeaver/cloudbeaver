/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap } from '@cloudbeaver/core-di';
import { ConnectionsAdministrationTabService } from './ConnectionsAdministrationTabService.js';

export class ConnectionsAdministrationServiceBootstrap extends Bootstrap {
  static readonly inject = [ConnectionsAdministrationTabService] as const;

  constructor(private readonly connectionsAdministrationTabService: ConnectionsAdministrationTabService) {
    super();
  }

  override register(): void | Promise<void> {
    this.connectionsAdministrationTabService.createRootTab();
  }
}
