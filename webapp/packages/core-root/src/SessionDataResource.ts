/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { CachedDataResource } from '@cloudbeaver/core-resource';

import { type SessionResource, SessionStateResource } from './SessionResource.js';

export class SessionDataResource extends CachedDataResource<null> {
  readonly releaseListeners: () => void;
  constructor(sessionResource: SessionResource) {
    super(() => null);

    this.releaseListeners = this.sync(
      sessionResource,
      () => {},
      () => {},
    );
  }

  protected async loader(): Promise<null> {
    return null;
  }
}

export class SessionData extends Context.Service<SessionData, SessionDataResource>()('@cloudbeaver/core-root/SessionData') {
  static readonly layer = Layer.effect(
    SessionData,
    Effect.acquireRelease(
      Effect.map(SessionStateResource, session => new SessionDataResource(session)),
      resource => Effect.sync(resource.releaseListeners),
    ),
  );
}
