/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { ServerLicenseApi } from '../api/ServerLicenseApi.js';

export class ServerLicense extends Context.Service<ServerLicense>()('cloudbeaver/ServerLicense', {
  make: Effect.gen(function* makeServerLicense() {
    const api = yield* ServerLicenseApi;

    return {
      readFresh: () => Effect.map(api.getServerLicenseStatus(), result => result.licenseStatus),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
