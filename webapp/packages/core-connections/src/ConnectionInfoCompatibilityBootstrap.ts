/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { Effect, Exit, Scope } from 'effect';

import { ConnectionInfoResource } from './ConnectionInfoResource.js';

@injectable(() => [ConnectionInfoResource])
export class ConnectionInfoCompatibilityBootstrap extends Bootstrap {
  private registrations?: Scope.Closeable;

  constructor(private readonly connectionInfoResource: ConnectionInfoResource) {
    super();
  }

  override register(): void {
    if (this.registrations) {
      return;
    }

    const scope = (this.registrations = Effect.runSync(Scope.make('sequential')));
    this.connectionInfoResource.attachCompatibilityHooks(scope, () => this.registrations === scope);
  }

  protected override dispose(): void {
    const scope = this.registrations;
    this.registrations = undefined;

    if (scope) {
      Effect.runSync(Scope.close(scope, Exit.void));
    }
  }
}
