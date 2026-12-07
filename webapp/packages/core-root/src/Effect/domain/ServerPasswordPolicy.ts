/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { ServerPasswordPolicyApi } from '../api/ServerPasswordPolicyApi.js';

export class ServerPasswordPolicy extends Context.Service<ServerPasswordPolicy>()('cloudbeaver/ServerPasswordPolicy', {
  make: Effect.gen(function* makeServerPasswordPolicy() {
    const api = yield* ServerPasswordPolicyApi;

    return {
      readFresh: () => Effect.map(api.getPasswordPolicy(), result => result.passwordPolicy.passwordPolicyConfiguration),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
