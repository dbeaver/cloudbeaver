/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { setDefaultNavigatorSettings } from '@cloudbeaver/core-sdk/effect/root';
import { Context, Effect, Layer } from 'effect';

import { ServerNavigatorDefaultsApi } from '../api/ServerNavigatorDefaultsApi.js';
import { ConfigurationWriteAdmission } from '../../ServerConfiguration/domain/ConfigurationWriteAdmission.js';
import { ConfigurationWriteReceipt } from '../../ServerConfiguration/domain/ConfigurationWriteReceipt.js';
import { NavigatorDefaultsWriteRejected } from './errors/NavigatorDefaultsWriteRejected.js';

export class ServerNavigatorDefaults extends Context.Service<ServerNavigatorDefaults>()('cloudbeaver/ServerNavigatorDefaults', {
  make: Effect.gen(function* makeServerNavigatorDefaults() {
    const api = yield* ServerNavigatorDefaultsApi;
    const admission = yield* ConfigurationWriteAdmission;

    return {
      readFresh: () => Effect.map(api.getDefaultNavigatorSettings(), result => result.defaultNavigatorSettings.defaultNavigatorSettings),
      write: (input: setDefaultNavigatorSettings.Variables) =>
        admission.run(
          Effect.gen(function* writeAdmittedNavigatorDefaults() {
            const receipt = yield* ConfigurationWriteReceipt;

            return yield* Effect.uninterruptibleMask(restore =>
              Effect.gen(function* observeNavigatorDefaultsWrite() {
                yield* receipt.enter;
                const result = yield* restore(Effect.suspend(() => api.setDefaultNavigatorSettings(input)));

                if (!result.setDefaultNavigatorSettings) {
                  return yield* new NavigatorDefaultsWriteRejected();
                }

                yield* receipt.acknowledge;

                return result.setDefaultNavigatorSettings;
              }),
            );
          }),
        ),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
