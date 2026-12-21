/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { authChangeLocalPassword, updateUserPreferences } from '@cloudbeaver/core-sdk/effect/authentication';
import { md5 } from '@cloudbeaver/core-utils';
import { Context, Data, Effect, Layer } from 'effect';

import { AuthenticationApi } from '../api/AuthenticationApi.js';

export class PasswordChangeRejected extends Data.TaggedError('PasswordChangeRejected') {
  override get message(): string {
    return 'The password change was not acknowledged';
  }
}

export class ActiveUser extends Context.Service<ActiveUser>()('cloudbeaver/ActiveUser', {
  make: Effect.gen(function* makeActiveUser() {
    const api = yield* AuthenticationApi;

    return {
      readFresh: () => Effect.map(api.getActiveUser(), result => result.user),
      readMetaParametersFresh: () => Effect.map(api.getActiveUserMetaParameters(), result => result.user),
      updatePreferences: (input: updateUserPreferences.Variables) => Effect.map(api.updateUserPreferences(input), result => result.user),
      changeLocalPassword: ({ oldPassword, newPassword }: authChangeLocalPassword.Variables) =>
        Effect.flatMap(
          api.authChangeLocalPassword({ oldPassword: md5(oldPassword).toUpperCase(), newPassword: md5(newPassword).toUpperCase() }),
          result => (result.authChangeLocalPassword ? Effect.void : Effect.fail(new PasswordChangeRejected())),
        ),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
