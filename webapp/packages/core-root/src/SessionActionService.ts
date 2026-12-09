/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import { Executor, type IExecutor, type ISyncContextLoader } from '@cloudbeaver/core-executor';

import { type ISessionAction, type SessionResource, SessionStateResource } from './SessionResource.js';

interface ISessionActionContext {
  processed: boolean;
  process(): void;
}

export class SessionActionService {
  static readonly acquire = Effect.gen(function* acquireSessionActions() {
    const session = yield* SessionStateResource;
    const scope = yield* Effect.scope;

    // The constructor consumes any pending session action; keep this at first use.
    return yield* Effect.cached(
      Effect.acquireRelease(
        Effect.sync(() => new SessionActionService(session)),
        actions => Effect.sync(() => session.onDataUpdate.removeHandler(actions.onSessionUpdated)),
      ).pipe(Effect.provideService(Scope.Scope, scope)),
    );
  });

  private actionToProcess: ISessionAction | null;
  readonly onAction: IExecutor<ISessionAction | null>;

  constructor(readonly sessionResource: SessionResource) {
    this.actionToProcess = sessionResource.processAction();
    this.onAction = new Executor<ISessionAction | null>(undefined, (a, b) => a === b);
    this.onAction
      .setInitialDataGetter(() => this.actionToProcess)
      .addPostHandler((data, contexts) => {
        const processInfo = contexts.getContext(sessionActionContext);

        if (processInfo.processed) {
          this.actionToProcess = null;
        }
      });

    this.sessionResource.onDataUpdate.addHandler(this.onSessionUpdated);
  }

  private readonly onSessionUpdated = () => {
    const action = this.sessionResource.processAction();

    if (action) {
      this.actionToProcess = action;
    }

    this.onAction.execute(action);
  };
}

export class SessionActions extends Context.Service<SessionActions, Effect.Effect<SessionActionService>>()('@cloudbeaver/core-root/SessionActions') {
  static readonly layer = Layer.effect(SessionActions, SessionActionService.acquire);
}

export const sessionActionContext: ISyncContextLoader<ISessionActionContext, ISessionAction | null> = function sessionActionContext(contexts, data) {
  return {
    processed: false,
    process() {
      this.processed = true;
    },
  };
};
