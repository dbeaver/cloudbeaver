/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { GraphQLRequestAdmission, type ServerConfigInput } from '@cloudbeaver/core-sdk/effect';
import { Context, Effect, Layer, Semaphore } from 'effect';

import { ServerConfigurationApi } from '../api/ServerConfigurationApi.js';
import { ConfigurationWriteRejected } from './errors/ConfigurationWriteRejected.js';
import { ConfigurationWriteAdmission } from './ConfigurationWriteAdmission.js';
import { ConfigurationWriteReceipt } from './ConfigurationWriteReceipt.js';

export class ServerConfiguration extends Context.Service<ServerConfiguration>()('cloudbeaver/ServerConfiguration', {
  make: Effect.gen(function* makeServerConfiguration() {
    const api = yield* ServerConfigurationApi;
    const writes = yield* Semaphore.make(1);
    const admission = yield* ConfigurationWriteAdmission;

    return {
      readFresh: () => Effect.map(api.serverConfig(), result => result.serverConfig),
      configure: (configuration: ServerConfigInput) =>
        writes.withPermit(
          admission.run(
            Effect.gen(function* configureAdmittedServer() {
              const receipt = yield* ConfigurationWriteReceipt;
              return yield* Effect.uninterruptibleMask(restore =>
                Effect.gen(function* observeServerConfigurationWrite() {
                  yield* receipt.enter;
                  const result = yield* restore(Effect.suspend(() => api.configureServer({ configuration })));

                  if (!result.configureServer) {
                    return yield* Effect.fail(new ConfigurationWriteRejected({ operation: 'configureServer' }));
                  }

                  yield* receipt.acknowledge;
                }),
              );
            }),
          ),
        ),
      updateProduct: (configuration: Readonly<Record<string, unknown>>) =>
        writes.withPermit(
          admission.run(
            Effect.gen(function* updateAdmittedProductConfiguration() {
              const receipt = yield* ConfigurationWriteReceipt;
              return yield* Effect.uninterruptibleMask(restore =>
                Effect.gen(function* observeProductConfigurationWrite() {
                  const request = Effect.suspend(() => api.updateProductConfiguration({ configuration }));
                  const { enterAtFetch } = receipt;

                  if (!enterAtFetch) {
                    yield* receipt.enter;
                  }

                  const result = yield* restore(
                    enterAtFetch ? request.pipe(Effect.provideService(GraphQLRequestAdmission, { enter: enterAtFetch })) : request,
                  );

                  if (!result.adminUpdateProductConfiguration) {
                    return yield* Effect.fail(new ConfigurationWriteRejected({ operation: 'updateProductConfiguration' }));
                  }

                  yield* receipt.acknowledge;
                }),
              );
            }),
          ),
        ),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
