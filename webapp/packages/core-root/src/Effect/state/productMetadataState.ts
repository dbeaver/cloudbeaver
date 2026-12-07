/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { GraphQLRequestAdmission } from '@cloudbeaver/core-sdk/effect';
import { Cause, type Context, Effect, Option } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

import { serverConfigurationState } from '../../ServerConfiguration/state/serverConfigurationState.js';
import type { ProductMetadata } from '../domain/ProductMetadata.js';
import type { EffectSession } from '../lifecycle/EffectSession.js';
import { serverSessionState } from './serverSessionState.js';

export type ProductInfo = Effect.Success<ReturnType<ProductMetadata['Service']['readFresh']>>;
type ProductResult = AsyncResult.AsyncResult<ProductInfo, unknown>;
const initial: ProductResult = AsyncResult.initial();
const refreshRevision = Atom.make(0).pipe(Atom.keepAlive);

const binding = Atom.make(get => {
  const configuration = get(serverConfigurationState);
  const server = get(serverSessionState);
  const metadata = get(service);

  return configuration && server && metadata
    ? {
        configuration,
        server,
        metadata,
        configurationRevision: get(configuration.revision),
        sessionRevision: get(server.revision),
        refreshRevision: get(refreshRevision),
      }
    : null;
}).pipe(Atom.keepAlive);

type Binding = NonNullable<Atom.Type<typeof binding>>;
const service = Atom.make<Context.Service.Shape<typeof ProductMetadata> | null>(null).pipe(Atom.keepAlive);
const record = Atom.make<{ owner: Binding; result: ProductResult } | null>(null).pipe(Atom.keepAlive);
const flights = new WeakMap<EffectSession, { owner: Binding; read: Promise<ProductInfo>; callers: Set<() => boolean>; readonly denied: boolean }>();
const alwaysCurrent = () => true;

export const productMetadataSnapshot = Atom.make(get => {
  const current = get(binding);
  const accepted = get(record);
  const result = current && accepted ? accepted.result : initial;

  return { data: Option.getOrNull(AsyncResult.value(result)), outdated: !current || accepted?.owner !== current, result };
});

export function initializeProductMetadata(metadata: Context.Service.Shape<typeof ProductMetadata>) {
  return Effect.acquireRelease(Atom.set(service, metadata), () => Atom.set(service, null));
}

export function invalidateProductMetadata(session: EffectSession): void {
  if (session.active) {
    session.registry.update(refreshRevision, revision => revision + 1);
  }
}

export class ProductMetadataSuperseded extends Error {
  constructor() {
    super('The product metadata read was superseded');
  }
}

export function readProductMetadata(session: EffectSession, locale: string, retry = false, admitted?: () => boolean): Promise<ProductInfo> {
  const { registry } = session;
  const owner = session.active ? registry.get(binding) : null;

  if (!owner || (admitted && !admitted())) {
    return Promise.reject(new ProductMetadataSuperseded());
  }

  const current = () => session.active && registry.get(binding) === owner;
  const ownsRead = admitted ?? alwaysCurrent;
  const accept = (data: ProductInfo) => {
    if (!current() || !ownsRead()) {
      throw new ProductMetadataSuperseded();
    }

    return data;
  };

  const pending = flights.get(session);

  if (pending?.owner === owner) {
    if (pending.denied) {
      return pending.read.catch(() => {
        if (!current() || !ownsRead()) {
          throw new ProductMetadataSuperseded();
        }

        return readProductMetadata(session, locale, retry, admitted);
      });
    }

    pending.callers.add(ownsRead);

    return admitted ? pending.read.then(accept) : pending.read;
  }

  const previous = registry.get(record);

  if (previous?.owner === owner) {
    if (previous.result._tag === 'Success' && !previous.result.waiting) {
      const read = Promise.resolve(previous.result.value);
      return admitted ? read.then(accept) : read;
    }

    if (previous.result._tag === 'Failure' && !retry) {
      return Promise.reject(Cause.squash(previous.result.cause));
    }
  }

  const callers = new Set([ownsRead]);
  const hasCaller = () => [...callers].some(isCurrent => isCurrent());
  let denied = false;
  const enter = () => {
    if (!current()) {
      throw new ProductMetadataSuperseded();
    }

    if (!hasCaller()) {
      denied = true;
      throw new ProductMetadataSuperseded();
    }
  };

  const waiting = { owner, result: AsyncResult.waiting(previous?.result ?? initial) };
  const read = Promise.resolve().then(async () => {
    try {
      enter();
      registry.set(record, waiting);

      const request = Effect.gen(function* readAdmittedProductMetadata() {
        const configurationResult = yield* Atom.get(owner.configuration.query);
        yield* retry && configurationResult._tag === 'Failure' ? owner.configuration.refreshSnapshot : owner.configuration.readSnapshot;
        yield* Effect.sync(enter);
        const sessionResult = yield* Atom.get(owner.server.query);
        yield* retry && sessionResult._tag === 'Failure' ? owner.server.refreshSnapshot(locale) : owner.server.readSnapshot(locale);
        yield* Effect.sync(enter);

        return yield* owner.metadata.readFresh().pipe(Effect.provideService(GraphQLRequestAdmission, { enter }));
      });

      const data = await Effect.runPromise(session.run(request));
      enter();
      registry.set(record, { owner, result: AsyncResult.success(data) });

      return data;
    } catch (error) {
      if (!current()) {
        throw new ProductMetadataSuperseded();
      }

      if (denied || !hasCaller()) {
        denied = true;

        if (registry.get(record) === waiting) {
          registry.set(record, previous);
        }

        throw new ProductMetadataSuperseded();
      }

      registry.set(record, {
        owner,
        result: AsyncResult.failureWithPrevious(Cause.fail(error), { previous: Option.fromUndefinedOr(previous?.result) }),
      });

      throw error;
    } finally {
      if (flights.get(session)?.read === read) {
        flights.delete(session);
      }
    }
  });

  flights.set(session, {
    owner,
    read,
    callers,
    get denied() {
      return denied;
    },
  });

  return admitted ? read.then(accept) : read;
}
