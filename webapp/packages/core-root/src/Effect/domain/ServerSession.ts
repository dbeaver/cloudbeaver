/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { changeSessionLanguage, openSession, readSessionLog } from '@cloudbeaver/core-sdk/effect/authentication';
import { Context, Effect, Layer } from 'effect';

import { ServerSessionApi } from '../api/ServerSessionApi.js';
import { SessionLanguageRejected } from './errors/SessionLanguageRejected.js';
import { SessionLanguageUnconfirmed } from './errors/SessionLanguageUnconfirmed.js';

export class ServerSession extends Context.Service<ServerSession>()('cloudbeaver/ServerSession', {
  make: Effect.gen(function* makeServerSession() {
    const api = yield* ServerSessionApi;

    return {
      open: (input: openSession.Variables = {}) => Effect.map(api.openSession(input), result => result.session),
      readFresh: () => Effect.map(api.sessionState(), result => result.sessionState),
      readPermissionsFresh: () => Effect.map(api.sessionPermissions(), result => result.permissions),
      update: () => Effect.map(api.updateSession(), result => result.updateSession),
      touch: () => Effect.map(api.touchSession(), result => result.touchSession),
      changeLanguage: (input: changeSessionLanguage.Variables) =>
        Effect.gen(function* changeServerLanguage() {
          const { changeSessionLanguage: acknowledgement } = yield* api.changeSessionLanguage(input);

          if (acknowledgement === false) {
            return yield* new SessionLanguageRejected({ locale: input.locale, acknowledgement });
          }

          if (acknowledgement === null) {
            return yield* new SessionLanguageUnconfirmed({ locale: input.locale, acknowledgement });
          }

          return acknowledgement;
        }),
      readLog: (input: readSessionLog.Variables) => Effect.map(api.readSessionLog(input), result => result.log),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
