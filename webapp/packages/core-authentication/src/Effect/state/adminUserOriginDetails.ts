/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { CachedResourceParamKey, type ResourceKey, type ResourceKeySimple, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import type { SessionExpireService } from '@cloudbeaver/core-root';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { type IObjectPropertyInfo, ObjectPropertyLength } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission, type GraphQLTransport, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { GetAdminUserOriginDetailsGraphQLGroup } from '@cloudbeaver/core-sdk/effect/authentication';
import { Cause, Effect, Exit } from 'effect';
import { GraphQLClient } from 'effect/graphql';
import { Atom } from 'effect/reactivity';

import type { AdminUser, UsersResource } from '../../UsersResource.js';

export type AdminUserOriginDetails = readonly (readonly IObjectPropertyInfo[])[];
type Entry = { readonly transport: GraphQLTransport['Service'] } & (
  | { readonly kind: 'pending'; readonly promise: Promise<void>; readonly controller: AbortController; readonly originsKey: string | undefined }
  | { readonly kind: 'ready'; readonly originsKey: string | undefined; readonly origins: AdminUserOriginDetails }
  | { readonly kind: 'failed'; readonly cause: unknown }
  | { readonly kind: 'removed' }
);

const client = GraphQLClient.make(GetAdminUserOriginDetailsGraphQLGroup);
const entries = Atom.make<ReadonlyMap<string, Entry>>(new Map()).pipe(Atom.keepAlive);
const watches = new WeakMap<EffectSession, Atom.Atom<void>>();
const empty: AdminUserOriginDetails = [];
const lengths = {
  LONG: ObjectPropertyLength.Long,
  MEDIUM: ObjectPropertyLength.Medium,
  MULTILINE: ObjectPropertyLength.Multiline,
  SHORT: ObjectPropertyLength.Short,
  TINY: ObjectPropertyLength.Tiny,
};

export const adminUserOriginDetailsSnapshot = Atom.family((userId: string | null) =>
  Atom.make(get => {
    const transport = get(sessionGraphQLTransport);
    const entry = userId === null ? undefined : get(entries).get(userId);

    return { available: transport !== null && userId !== null, entry: entry?.transport === transport ? entry : undefined };
  }),
);

function originOrder(user: AdminUser | undefined): string | undefined {
  return user && JSON.stringify(user.origins.map(({ type, subType }) => [type, subType]));
}

function watchUsers(session: EffectSession, users: UsersResource): void {
  let watch = watches.get(session);

  if (!watch) {
    watch = Atom.make(get => {
      const { registry } = session;
      const update = (key: ResourceKey<string>, change: (entry: Entry | undefined, userId: string) => Entry | undefined) => {
        if (!session.active) {
          return;
        }

        const previous = registry.get(entries);
        const keys = users.aliases.isAlias(key, CachedResourceParamKey)
          ? previous.keys()
          : ResourceKeyUtils.toArray(users.aliases.transformToKey(key));

        let next: Map<string, Entry> | undefined;
        const cancelled: AbortController[] = [];

        for (const userId of keys) {
          const entry = previous.get(userId);
          const updated = change(entry, userId);

          if (entry === updated) {
            continue;
          }

          next ??= new Map(previous);

          if (entry?.kind === 'pending') {
            cancelled.push(entry.controller);
          }

          if (updated) {
            next.set(userId, updated);
          } else {
            next.delete(userId);
          }
        }

        if (next) {
          registry.set(entries, next);
          cancelled.forEach(controller => controller.abort());
        }
      };

      const invalidate = (key: ResourceKey<string>) => update(key, entry => (entry?.kind === 'removed' ? entry : undefined));
      const remove = (key: ResourceKeySimple<string>) => {
        const transport = session.active ? registry.get(sessionGraphQLTransport) : null;

        if (transport) {
          update(key, () => ({ kind: 'removed', transport }));
        }
      };

      const reconcile = (key: ResourceKey<string>) =>
        update(key, (entry, userId) => {
          const current = originOrder(users.get(userId));
          const unavailable = entry?.kind === 'removed' && current !== undefined;
          const captured = entry?.kind === 'ready' || (entry?.kind === 'pending' && entry.originsKey !== undefined);

          return unavailable || (captured && entry.originsKey !== current) ? undefined : entry;
        });

      const clear = (key: ResourceKey<string>) => {
        if (users.aliases.isAlias(key, CachedResourceParamKey)) {
          invalidate(key);
        }
      };

      users.onDataOutdated.addHandler(invalidate);
      users.onItemDelete.addHandler(remove);
      users.onItemUpdate.addHandler(reconcile);
      users.onDataUpdate.addHandler(clear);
      get.addFinalizer(() => {
        users.onDataOutdated.removeHandler(invalidate);
        users.onItemDelete.removeHandler(remove);
        users.onItemUpdate.removeHandler(reconcile);
        users.onDataUpdate.removeHandler(clear);
      });
    }).pipe(Atom.keepAlive);

    watches.set(session, watch);
  }

  session.registry.get(watch);
}

export function loadAdminUserOriginDetails(
  session: EffectSession,
  users: UsersResource,
  expiry: Pick<SessionExpireService, 'expired'>,
  userId: string,
  retryOf?: Entry,
): Promise<void> {
  if (!session.active || expiry.expired) {
    return Promise.resolve();
  }

  const { registry } = session;
  const transport = registry.get(sessionGraphQLTransport);

  if (!transport) {
    return Promise.resolve();
  }

  const { entry } = registry.get(adminUserOriginDetailsSnapshot(userId));

  if (entry?.kind === 'pending') {
    return entry.promise;
  }

  if (entry && (entry.kind !== 'failed' || entry !== retryOf)) {
    return Promise.resolve();
  }

  watchUsers(session, users);

  let originsKey: string | undefined;
  const controller = new AbortController();
  const ownsEntry = () => session.active && registry.get(sessionGraphQLTransport) === transport && registry.get(entries).get(userId) === pending;
  const enter = () => {
    if (!ownsEntry() || expiry.expired || (originsKey !== undefined && originsKey !== originOrder(users.get(userId)))) {
      throw new Error('The user origin detail read was superseded');
    }
  };

  const request = Effect.gen(function* readUserOriginDetails() {
    yield* Effect.try(enter);
    const user = yield* Effect.tryPromise({ try: () => users.load(userId), catch: cause => cause });
    yield* Effect.try(enter);

    if (user?.userId !== userId) {
      return { originsKey: undefined, origins: empty };
    }

    originsKey = originOrder(user);

    const originCount = user.origins.length;
    const { user: details } = yield* client.pipe(
      Effect.flatMap(api => api.getAdminUserOriginDetails({ userId })),
      Effect.provideService(GraphQLRequestAdmission, { enter }),
      Effect.provide(transport.protocolLayer),
    );

    const origins =
      details.origins.length === originCount
        ? details.origins.map(({ details }) =>
            (details ?? []).map((property): IObjectPropertyInfo => ({
              ...property,
              length: lengths[property.length],
              features: [...property.features],
              validValues: property.validValues && [...property.validValues],
            })),
          )
        : empty;

    return { originsKey, origins };
  });

  const set = (value?: Entry) =>
    registry.update(entries, previous => {
      const next = new Map(previous);

      if (value) {
        next.set(userId, value);
      } else {
        next.delete(userId);
      }

      return next;
    });

  const promise = Promise.resolve().then(async () => {
    const result = await Effect.runPromiseExit(session.run(request), { signal: controller.signal });

    if (!ownsEntry()) {
      return;
    }

    if (expiry.expired || ((originsKey !== undefined || Exit.isSuccess(result)) && originsKey !== originOrder(users.get(userId)))) {
      set();
    } else if (Exit.isSuccess(result)) {
      set({ kind: 'ready', transport, ...result.value });
    } else {
      set({ kind: 'failed', transport, cause: Cause.squash(result.cause) });
    }
  });

  const pending: Entry = {
    kind: 'pending',
    transport,
    controller,
    promise,
    get originsKey() {
      return originsKey;
    },
  };

  set(pending);

  return promise;
}
