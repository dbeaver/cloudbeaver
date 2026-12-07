/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { isNumber } from '@dbeaver/js-helpers';

import { ServerQuotasApi } from '../api/ServerQuotasApi.js';

function numericQuotas(value: unknown): Readonly<Partial<Record<string, number>>> {
  if (typeof value !== 'object' || value === null) {
    return {};
  }

  return Object.fromEntries(Object.entries(value as Record<string, unknown>).filter((entry): entry is [string, number] => isNumber(entry[1])));
}

export class ServerQuotas extends Context.Service<ServerQuotas>()('cloudbeaver/ServerQuotas', {
  make: Effect.gen(function* makeServerQuotas() {
    const api = yield* ServerQuotasApi;

    return {
      readFresh: () => Effect.map(api.getServerResourceQuotas(), result => numericQuotas(result.resourceQuotas.resourceQuotas)),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
