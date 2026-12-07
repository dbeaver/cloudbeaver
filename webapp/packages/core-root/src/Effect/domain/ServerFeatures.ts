/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { ServerFeaturesApi } from '../api/ServerFeaturesApi.js';

export class ServerFeatures extends Context.Service<ServerFeatures>()('cloudbeaver/ServerFeatures', {
  make: Effect.gen(function* makeServerFeatures() {
    const api = yield* ServerFeaturesApi;

    return {
      readFresh: () => Effect.map(api.listFeatureSets(), result => result.features),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
