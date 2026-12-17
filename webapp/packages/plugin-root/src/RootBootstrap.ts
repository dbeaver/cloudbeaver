/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { DataSynchronizationResolverService } from './DataSynchronization/DataSynchronizationResolverService.js';
import { ServerNodeChangedDialogService } from './ServerNodeChangedDialog/ServerNodeChangedDialogService.js';
import { NetworkStateNotificationService } from './NetworkStateNotification/NetworkStateNotificationService.js';

@injectable(() => [DataSynchronizationResolverService, ServerNodeChangedDialogService, NetworkStateNotificationService])
export class RootBootstrap extends Bootstrap {
  constructor(
    private readonly dataSynchronizationResolverService: DataSynchronizationResolverService,
    private readonly serverNodeChangedDialogService: ServerNodeChangedDialogService,
    private readonly networkStateNotificationService: NetworkStateNotificationService,
  ) {
    super();
  }

  override register(): void {
    this.dataSynchronizationResolverService.register();

    this.serverNodeChangedDialogService.register();
    this.networkStateNotificationService.register();
  }
}
