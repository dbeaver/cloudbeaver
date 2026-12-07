/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { ServerSettingsCatalogApi } from '../api/ServerSettingsCatalogApi.js';

export class ServerSettingsCatalog extends Context.Service<ServerSettingsCatalog>()('cloudbeaver/ServerSettingsCatalog', {
  make: Effect.gen(function* makeServerSettingsCatalog() {
    const api = yield* ServerSettingsCatalogApi;

    return {
      readFresh: () => Effect.map(api.getProductSettings(), result => result.settings),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
