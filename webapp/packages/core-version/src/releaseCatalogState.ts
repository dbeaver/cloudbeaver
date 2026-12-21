/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { SessionExpireService } from '@cloudbeaver/core-root';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { productMetadataSnapshot, readProductMetadata } from '@cloudbeaver/core-root/Effect/state/productMetadataState.js';
import { Cause, Effect, Exit, Semaphore } from 'effect';
import { Atom } from 'effect/reactivity';

import { fetchReleaseCatalog, type ReleaseCatalog } from './ReleaseCatalog.js';

type CatalogFailure = { readonly status: 'error'; readonly error: Error };
type SettledCatalog = { readonly status: 'ready'; readonly catalog: ReleaseCatalog } | CatalogFailure;
type MetadataResult = Atom.Type<typeof productMetadataSnapshot>['result'];

const idle = { status: 'idle' } as const;
const loading = { status: 'loading' } as const;
type CatalogSnapshot = SettledCatalog | typeof idle | typeof loading;
type AcceptedFeed = { readonly link: string | null; readonly catalog: ReleaseCatalog };
type CatalogRecord = {
  readonly snapshot: CatalogSnapshot;
  readonly owner?: MetadataResult;
  readonly accepted?: AcceptedFeed;
};

const record = Atom.make<CatalogRecord>({ snapshot: idle }).pipe(Atom.keepAlive);
const lane = Atom.make(() => Semaphore.makeUnsafe(1)).pipe(Atom.keepAlive);

export const releaseCatalogSnapshot = Atom.make((get): CatalogSnapshot => {
  const accepted = get(record);

  if (!accepted.owner) {
    return accepted.snapshot;
  }

  const metadata = get(productMetadataSnapshot);

  return !metadata.outdated && metadata.result === accepted.owner ? accepted.snapshot : idle;
});

export function loadReleaseCatalog(
  session: EffectSession,
  currentLocale: () => string,
  expiry: Pick<SessionExpireService, 'expired'>,
  retry?: CatalogFailure,
): Effect.Effect<void> {
  const active = () => session.active && !expiry.expired;
  const { registry } = session;

  return session.run(
    Effect.suspend(() => {
      if (!active()) {
        return Effect.void;
      }

      return registry.get(lane).withPermit(
        Effect.gen(function* loadAdmittedReleaseCatalog() {
          if (!active()) {
            return;
          }

          const previous = registry.get(releaseCatalogSnapshot);

          if (retry ? previous !== retry : previous.status !== 'idle') {
            return;
          }

          const accepted = registry.get(record).accepted;
          const attempt: CatalogRecord = { snapshot: loading, accepted };
          registry.set(record, attempt);

          yield* Effect.gen(function* readReleaseCatalog() {
            const product = yield* Effect.exit(
              Effect.tryPromise({
                try: () => (active() ? readProductMetadata(session, currentLocale(), true, active) : Promise.resolve(null)),
                catch: cause => cause,
              }),
            );

            if (!active()) {
              return;
            }

            const admitted = registry.get(productMetadataSnapshot);
            const owner = admitted.result;
            const isCurrent = () => {
              if (!active() || registry.get(record) !== attempt) {
                return false;
              }

              const current = registry.get(productMetadataSnapshot);

              return !current.outdated && current.result === owner;
            };

            const publish = (snapshot: SettledCatalog, feed = accepted) => {
              if (isCurrent()) {
                registry.set(record, { owner, snapshot, accepted: feed });
              }
            };

            if (Exit.isFailure(product)) {
              const cause = Cause.squash(product.cause);

              if (owner._tag === 'Failure' && !owner.waiting && Cause.squash(owner.cause) === cause) {
                publish({ status: 'error', error: toError(cause) });
              }

              return;
            }

            if (!product.value || owner._tag !== 'Success' || owner.waiting || owner.value !== product.value) {
              return;
            }

            const link = product.value.latestVersionInfo || null;
            const previousCatalog = accepted?.link === link ? accepted?.catalog : undefined;
            const superseded = Effect.callback<null>(resume => {
              if (!isCurrent()) {
                resume(Effect.succeed(null));
                return;
              }

              const release = registry.subscribe(productMetadataSnapshot, () => {
                if (!isCurrent()) {
                  release();
                  resume(Effect.succeed(null));
                }
              });

              return Effect.sync(release);
            });

            const catalog = yield* Effect.exit(Effect.raceFirst(fetchReleaseCatalog(link, isCurrent, previousCatalog), superseded));

            if (Exit.isSuccess(catalog)) {
              if (catalog.value) {
                publish({ status: 'ready', catalog: catalog.value }, { link, catalog: catalog.value });
              }
            } else if (!Cause.hasInterruptsOnly(catalog.cause)) {
              publish({ status: 'error', error: toError(Cause.squash(catalog.cause)) });
            }
          }).pipe(
            Effect.ensuring(
              Effect.sync(() => {
                if (session.active && registry.get(record) === attempt) {
                  registry.set(record, { snapshot: idle, accepted });
                }
              }),
            ),
          );
        }),
      );
    }),
  );
}

function toError(cause: unknown): Error {
  return cause instanceof Error ? cause : new Error('versions_load_fail', { cause });
}
