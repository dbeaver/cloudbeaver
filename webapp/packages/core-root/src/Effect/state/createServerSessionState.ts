/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { SessionState } from '@cloudbeaver/core-sdk/effect/authentication';
import { Cause, type Context, Effect, Exit, Option, Schema, Semaphore } from 'effect';
import { Atom, AsyncResult } from 'effect/reactivity';

import type { ServerSession } from '../domain/ServerSession.js';
import { SessionLanguageRejected } from '../domain/errors/SessionLanguageRejected.js';
import type { EffectSessionWork } from '../lifecycle/createScopedWork.js';
import { SessionAction } from './SessionAction.js';
import { createSessionPermissionsState } from './createSessionPermissionsState.js';

const sessionEvent = Schema.Struct({
  isValid: Schema.optional(Schema.NullOr(Schema.Boolean)),
  isCacheExpired: Schema.optional(Schema.NullOr(Schema.Boolean)),
  remainingTime: Schema.Number.check(Schema.isInt32()),
  lastAccessTime: Schema.Number,
  locale: Schema.String,
  actionParameters: Schema.optional(Schema.Unknown),
});

type SessionFailure = Effect.Error<ReturnType<Context.Service.Shape<typeof ServerSession>['open']>>;

export function createServerSessionState(service: Context.Service.Shape<typeof ServerSession>, work: EffectSessionWork) {
  const permissions = createSessionPermissionsState(service, work);
  const query = Atom.make<AsyncResult.AsyncResult<SessionState, SessionFailure>>(AsyncResult.initial()).pipe(Atom.keepAlive);
  const revision = Atom.make(0).pipe(Atom.keepAlive);
  const synchronizedRevision = Atom.make(-1).pipe(Atom.keepAlive);
  const outdated = Atom.make(get => get(revision) !== get(synchronizedRevision));
  const pendingAction = Atom.make<SessionAction | null>(null).pipe(Atom.keepAlive);
  const lane = Semaphore.makeUnsafe(1);
  const invalidate = Effect.andThen(
    permissions.invalidate,
    Atom.update(revision, value => value + 1),
  );

  let opened = false;
  let completed = 0;
  let eventVersion = 0;

  const captureAction = (snapshot: SessionState) =>
    Atom.update(pendingAction, pending => pending ?? Option.getOrNull(Schema.decodeUnknownOption(SessionAction)(snapshot.actionParameters)));

  const interruptQuery = Atom.update(query, current => AsyncResult.failureWithPrevious(Cause.interrupt(), { previous: Option.some(current) }));

  const refreshSnapshot = (defaultLocale: string) =>
    work(
      Effect.suspend(() => {
        const requested = completed;

        return lane.withPermit(
          Effect.gen(function* refreshServerSession() {
            if (requested !== completed && (yield* Atom.get(synchronizedRevision)) === (yield* Atom.get(revision))) {
              return yield* Atom.getResult(query);
            }

            yield* Atom.update(query, AsyncResult.waiting);

            return yield* Effect.gen(function* synchronizeServerSession() {
              while (true) {
                const requestedRevision = yield* Atom.get(revision);
                const requestedEventVersion = eventVersion;
                let result = yield* Effect.exit(opened ? service.readFresh() : service.open({ defaultLocale }));

                if (Exit.isFailure(result) && Cause.hasInterruptsOnly(result.cause)) {
                  return yield* Effect.failCause(result.cause);
                }

                if (Exit.isSuccess(result)) {
                  opened = true;
                }

                if (requestedRevision !== (yield* Atom.get(revision))) {
                  continue;
                }

                const current = yield* Atom.get(query);

                if (Exit.isSuccess(result)) {
                  const latest = AsyncResult.value(current);

                  if (requestedEventVersion !== eventVersion && Option.isSome(latest)) {
                    result = Exit.succeed(latest.value);
                  } else {
                    yield* captureAction(result.value);
                  }
                }

                completed++;
                yield* Atom.set(synchronizedRevision, requestedRevision);
                yield* Atom.set(query, AsyncResult.fromExitWithPrevious(result, Option.some(current)));

                return yield* Atom.getResult(query);
              }
            }).pipe(Effect.onInterrupt(() => interruptQuery));
          }),
        );
      }),
    );

  const readSnapshot = (defaultLocale: string) =>
    work(
      Effect.gen(function* readServerSession() {
        const result = yield* Atom.get(query);

        if (result.waiting || (yield* Atom.get(synchronizedRevision)) === (yield* Atom.get(revision))) {
          return yield* Atom.getResult(query, { suspendOnWaiting: true });
        }

        return yield* refreshSnapshot(defaultLocale);
      }),
    );

  const changeLanguage = (locale: string, defaultLocale: string) =>
    work(
      Effect.gen(function* changeServerSessionLanguage() {
        yield* readSnapshot(defaultLocale);

        return yield* lane.withPermit(
          Effect.uninterruptibleMask(restore =>
            Effect.gen(function* writeServerSessionLanguage() {
              const current = Option.getOrNull(AsyncResult.value(yield* Atom.get(query)));

              if (current?.locale !== locale) {
                yield* restore(service.changeLanguage({ locale })).pipe(
                  Effect.onError(cause =>
                    cause.reasons.length > 0 &&
                    cause.reasons.every(reason => reason._tag === 'Fail' && reason.error instanceof SessionLanguageRejected)
                      ? Effect.void
                      : invalidate,
                  ),
                );

                const latest = Option.getOrNull(AsyncResult.value(yield* Atom.get(query)));

                if (latest) {
                  eventVersion++;
                  yield* Atom.set(query, AsyncResult.success({ ...latest, locale }));
                }
              }

              yield* invalidate;

              return Option.getOrNull(AsyncResult.value(yield* Atom.get(query)));
            }),
          ),
        );
      }),
    );

  const applyEvent = (input: unknown) =>
    work(
      Effect.gen(function* applyServerSessionEvent() {
        const current = yield* Atom.get(query);
        const snapshot = Option.getOrNull(AsyncResult.value(current));

        if (!snapshot) {
          return null;
        }

        const event = yield* Schema.decodeUnknownEffect(sessionEvent)(input);
        const wire = yield* Schema.encodeEffect(SessionState)(snapshot);
        const next = yield* Schema.decodeUnknownEffect(SessionState)({
          ...wire,
          valid: event.isValid ?? snapshot.valid,
          remainingTime: event.remainingTime,
          actionParameters: event.actionParameters ?? null,
          cacheExpired: event.isCacheExpired ?? snapshot.cacheExpired,
          lastAccessTime: String(event.lastAccessTime),
          locale: event.locale,
        });

        eventVersion++;
        yield* captureAction(next);
        yield* Atom.set(query, AsyncResult.success(next, { waiting: current.waiting }));

        return next;
      }),
    );

  return {
    permissions,
    query,
    revision,
    outdated,
    pendingAction,
    invalidate,
    readSnapshot,
    refreshSnapshot,
    readFresh: work(service.readFresh()),
    readPermissionsFresh: work(service.readPermissionsFresh()),
    changeLanguage,
    languageMutation: Atom.fn((input: { locale: string; defaultLocale: string }) => changeLanguage(input.locale, input.defaultLocale)),
    applyEvent,
  };
}

export type ServerSessionState = ReturnType<typeof createServerSessionState>;
