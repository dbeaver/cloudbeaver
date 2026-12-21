/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { createElement } from 'react';
import { ConnectionInfoAiResource } from '../../ConnectionInfoAiResource.js';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { injectable } from '@cloudbeaver/core-di';

import { ConnectionFormAiService } from '../../connection-ai-settings/ConnectionFormAiService.js';

const ConnectionAiScope = importLazyComponent(() => import('./ConnectionAiScope.js').then(m => m.ConnectionAiScope));

@injectable(() => [ConnectionFormAiService, ConnectionInfoAiResource])
export class ConnectionAiScopeService {
  constructor(
    private readonly connectionFormAiService: ConnectionFormAiService,
    private readonly connectionInfoAiResource: ConnectionInfoAiResource,
  ) {}

  register(): void {
    this.connectionFormAiService.optionsContainer.add(
      props =>
        createElement(ConnectionAiScope, {
          ...props,
          connectionInfoAiResource: this.connectionInfoAiResource,
        }),
      0,
    );
  }
}
