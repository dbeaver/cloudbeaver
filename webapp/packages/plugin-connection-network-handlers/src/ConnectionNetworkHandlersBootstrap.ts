/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { ConnectionSSHTabService } from './SSH/ConnectionSSHTabService.js';
import { ConnectionSSLTabService } from './SSL/ConnectionSSLTabService.js';

@injectable(() => [ConnectionSSHTabService, ConnectionSSLTabService])
export class ConnectionNetworkHandlersBootstrap extends Bootstrap {
  constructor(
    private readonly connectionSSHTabService: ConnectionSSHTabService,
    private readonly connectionSSLTabService: ConnectionSSLTabService,
  ) {
    super();
  }

  override register(): void {
    this.connectionSSHTabService.register();
    this.connectionSSLTabService.register();
  }
}
