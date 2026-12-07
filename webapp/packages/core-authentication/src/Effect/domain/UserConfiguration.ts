/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { authSetUserConfiguration, setUserConfigurationParameter } from '@cloudbeaver/core-sdk/effect/authentication';
import { Context, Effect, Layer } from 'effect';

import { AuthenticationApi } from '../api/AuthenticationApi.js';

export class UserConfiguration extends Context.Service<UserConfiguration>()('cloudbeaver/UserConfiguration', {
  make: Effect.gen(function* makeUserConfiguration() {
    const api = yield* AuthenticationApi;

    return {
      readFresh: () => Effect.map(api.getUserConfiguration(), result => result.user),
      replace: (input: authSetUserConfiguration.Variables) => Effect.map(api.authSetUserConfiguration(input), result => result.configuration),
      setParameter: (input: setUserConfigurationParameter.Variables) =>
        Effect.map(api.setUserConfigurationParameter(input), result => result.setUserConfigurationParameter),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
