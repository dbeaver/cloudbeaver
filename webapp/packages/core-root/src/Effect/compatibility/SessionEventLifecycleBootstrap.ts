/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { Effect, Exit, Scope } from 'effect';

import { ServerNodeService } from '../../ServerNodeService.js';
import { SessionEventSource } from '../../SessionEventSource.js';
import { SessionExpireEventService } from '../../SessionExpireEventService.js';
import { SessionResource } from '../../SessionResource.js';

@injectable(() => [SessionEventSource, SessionResource, ServerNodeService, SessionExpireEventService])
export class SessionEventLifecycleBootstrap extends Bootstrap {
  private scope?: Scope.Closeable;

  constructor(
    private readonly sessionEventSource: SessionEventSource,
    private readonly sessionResource: SessionResource,
    private readonly serverNodeService: ServerNodeService,
    private readonly sessionExpireEventService: SessionExpireEventService,
  ) {
    super();
  }

  override register(): void {
    if (this.scope) {
      return;
    }

    const scope = (this.scope = Effect.runSync(Scope.make('sequential')));
    const attach = (subscribe: () => () => void) => Effect.acquireRelease(Effect.sync(subscribe), release => Effect.sync(release));

    Effect.runSync(
      Effect.gen({ self: this }, function* installSessionEventHandlers() {
        yield* attach(() => this.sessionResource.attachEvents(this.sessionEventSource));

        yield* attach(() => this.serverNodeService.attach());

        yield* attach(() => this.sessionExpireEventService.attach());
      }).pipe(Scope.provide(scope)),
    );
  }

  override load(): void {
    this.sessionEventSource.start();
  }

  protected override dispose(): void {
    if (this.scope) {
      Effect.runSync(Scope.close(this.scope, Exit.void));
      this.scope = undefined;
    }
  }
}
