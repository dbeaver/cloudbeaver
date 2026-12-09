/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { GraphQLTransport } from '@cloudbeaver/core-sdk';
import { isNumber } from '@dbeaver/js-helpers';

import { ServerQuotaResource, type ServerResourceQuotasResource } from './ServerResourceQuotasResource.js';
import { ServerConfiguration } from './ServerConfigResource.js';

interface IQuotas {
  sqlMaxRunningQueries: number;
  sqlResultSetRowsLimit: number;
  sqlResultSetMemoryLimit: number;
  sqlTextPreviewMaxLength: number;
  sqlBinaryPreviewMaxLength: number;
}

type QuotaKey = keyof IQuotas;

const DEFAULT_QUOTAS: IQuotas = {
  sqlMaxRunningQueries: 100,
  sqlResultSetRowsLimit: 100000,
  sqlResultSetMemoryLimit: 2000000,
  sqlTextPreviewMaxLength: 4096,
  sqlBinaryPreviewMaxLength: 261120,
};

export class QuotasService {
  get quotas(): IQuotas {
    return {
      sqlMaxRunningQueries: this.getQuota('sqlMaxRunningQueries'),
      sqlResultSetRowsLimit: this.getQuota('sqlResultSetRowsLimit'),
      sqlResultSetMemoryLimit: this.getQuota('sqlResultSetMemoryLimit'),
      sqlTextPreviewMaxLength: this.getQuota('sqlTextPreviewMaxLength'),
      sqlBinaryPreviewMaxLength: this.getQuota('sqlBinaryPreviewMaxLength'),
    };
  }

  constructor(private readonly serverResourceQuotasResource: ServerResourceQuotasResource) {}

  /**
   * Quotas should be manually loaded from ServerResourceQuotasResource before using this method
   */
  getQuota(key: QuotaKey): number {
    const serverQuota = this.serverResourceQuotasResource.data?.[key];

    if (isNumber(serverQuota)) {
      return serverQuota;
    }

    return DEFAULT_QUOTAS[key];
  }
}

export class ServerQuotaAccess extends Context.Service<ServerQuotaAccess, QuotasService>()('@cloudbeaver/core-root/ServerQuotaAccess') {
  static readonly layer = Layer.effect(ServerQuotaAccess, Effect.map(ServerQuotaResource, resource => new QuotasService(resource)));
}

export class ServerQuotas extends Context.Service<
  ServerQuotas,
  {
    readonly getQuota: (key: QuotaKey) => Effect.Effect<number>;
    readonly load: Effect.Effect<void, unknown>;
    readonly onOutdated: (handler: () => void) => () => void;
  }
>()('@cloudbeaver/core-root/ServerQuotas') {
  static readonly layer = Layer.effect(
    ServerQuotas,
    Effect.gen(function* makeServerQuotas() {
      const resource = yield* ServerQuotaResource;
      const quotas = yield* ServerQuotaAccess;

      return ServerQuotas.of({
        getQuota: key => Effect.sync(() => quotas.getQuota(key)),
        load: Effect.tryPromise(() => resource.load()).pipe(Effect.asVoid),
        onOutdated: handler => {
          resource.onDataOutdated.addHandler(handler);
          return () => resource.onDataOutdated.removeHandler(handler);
        },
      });
    }),
  ).pipe(Layer.provideMerge(ServerQuotaAccess.layer));
}

const syncQuotasWithConfiguration = Layer.effectDiscard(
  Effect.gen(function* syncQuotasWithConfiguration() {
    const config = yield* ServerConfiguration;
    const quotas = yield* ServerQuotaResource;
    yield* Effect.acquireRelease(Effect.sync(() => quotas.sync(config)), unsubscribe => Effect.sync(unsubscribe));
  }),
);

export const serverQuotasLayer = Layer.merge(ServerQuotas.layer, syncQuotasWithConfiguration).pipe(
  Layer.provideMerge(Layer.merge(ServerQuotaResource.layer, ServerConfiguration.layer)),
  Layer.provide(GraphQLTransport.layer),
);
