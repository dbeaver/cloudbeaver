/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { activeUserSnapshot } from '@cloudbeaver/core-authentication/Effect/state/activeUserState.js';
import { EAdminPermission } from '@cloudbeaver/core-root';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { serverSessionState } from '@cloudbeaver/core-root/Effect/state/serverSessionState.js';
import { serverConfigurationState } from '@cloudbeaver/core-root/ServerConfiguration/state/serverConfigurationState.js';
import type { AiSettingsConfig } from '@cloudbeaver/core-sdk';
import { getAiSettings, GraphQLRequestAdmission, saveAiSettings, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { Effect, Exit, Option, Semaphore } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';
import { AsyncResult, Atom } from 'effect/reactivity';

export type AISettings = getAiSettings.Result['settings'];

const client = GraphQLClient.make(GraphQLGroup.make(getAiSettings, saveAiSettings));
export const aiSettingsRevision = Atom.make(0).pipe(Atom.keepAlive);
const binding = Atom.make(get => {
  const configuration = get(serverConfigurationState);
  const transport = get(sessionGraphQLTransport);
  const revision = get(aiSettingsRevision);

  return configuration && transport ? { configuration, transport, revision, configurationRevision: get(configuration.revision) } : null;
}).pipe(Atom.keepAlive);
type Binding = NonNullable<Atom.Type<typeof binding>>;
const initial = AsyncResult.initial<AISettings, unknown>();
const accepted = Atom.make<{ owner: Binding; result: AsyncResult.AsyncResult<AISettings, unknown> } | null>(null).pipe(Atom.keepAlive);
const lane = Atom.make(() => Semaphore.makeUnsafe(1)).pipe(Atom.keepAlive);
const uncertain = Atom.make(false).pipe(Atom.keepAlive);
export const aiSettingsRecoveryPrincipal = Atom.make<string | undefined>(undefined).pipe(Atom.keepAlive);
const settledPrincipal = Atom.map(activeUserSnapshot, ({ fresh, user }) => {
  if (!fresh) {
    return undefined;
  }

  return user?.isAnonymous === false ? user.userId : null;
});

const recoveryAdmission = Atom.make(get => {
  const principal = get(settledPrincipal);
  const server = get(serverSessionState);
  const permissions = server && get(server.permissions.snapshot);

  return { principal, allowed: !!permissions && !permissions.outdated && permissions.grants.includes(EAdminPermission.admin) };
});

export const aiSettingsSnapshot = Atom.make(get => {
  const owner = get(binding);
  const record = get(accepted);
  const result = record?.owner === owner ? (record?.result ?? initial) : initial;

  return { result, previous: record?.result ?? initial, fresh: result._tag === 'Success' && !result.waiting };
});

export function observeAISettingsRecovery(session: EffectSession, principal: string, current: () => boolean, complete: () => void): () => void {
  const { registry } = session;
  let started = false;

  return registry.subscribe(
    recoveryAdmission,
    admission => {
      if (started || !current() || admission.principal === undefined) {
        return;
      }

      if (admission.principal !== principal) {
        started = true;
        complete();

        return;
      }

      if (!admission.allowed) {
        return;
      }

      started = true;
      const admitted = () => {
        if (!current()) {
          return false;
        }

        const latest = registry.get(recoveryAdmission);

        return latest.principal === principal && latest.allowed;
      };

      void Effect.runPromiseExit(runAISettings(session, admitted, undefined, false, true)).then(() => {
        if (current()) {
          complete();
        }
      });
    },
    { immediate: true },
  );
}

export function runAISettings(
  session: EffectSession,
  current: () => boolean,
  command?: AiSettingsConfig,
  retry = false,
  recovery = false,
): Effect.Effect<AISettings, unknown> {
  const { registry } = session;
  const owner = current() ? registry.get(binding) : null;

  if (!owner) {
    return Effect.fail(new Error('The AI settings session is unavailable'));
  }

  const live = () => current() && registry.get(binding) === owner;
  const enter = () => {
    if (!live()) {
      throw new Error('The AI settings operation was superseded');
    }
  };
  const fetch = (write?: AiSettingsConfig, admit = enter) =>
    client.pipe(
      Effect.flatMap(api =>
        write === undefined
          ? Effect.map(api.getAiSettings(), value => value.settings)
          : Effect.map(api.saveAiSettings({ settings: write }), value => value.result),
      ),
      Effect.provide(owner.transport.protocolLayer),
      Effect.provideService(GraphQLRequestAdmission, { enter: admit }),
    );
  const publish = (data: AISettings) => registry.set(accepted, { owner, result: AsyncResult.success(data) });

  return session.run(
    registry.get(lane).withPermit(
      Effect.gen(function* runAISettingsOperation() {
        yield* Effect.try(enter);
        const previous = registry.get(accepted);

        if (!command && previous?.owner === owner && !retry) {
          if (previous.result._tag === 'Success') {
            return previous.result.value;
          }

          if (previous.result._tag === 'Failure') {
            return yield* Effect.failCause(previous.result.cause);
          }
        }

        const prerequisite = registry.get(owner.configuration.query);
        const prepare = retry && prerequisite._tag === 'Failure' ? owner.configuration.refreshSnapshot : owner.configuration.readSnapshot;
        const principal = command === undefined ? registry.get(settledPrincipal) : undefined;
        const waiting = { owner, result: AsyncResult.waiting(previous?.result ?? initial) };
        const restoreRecovery = () => {
          if (session.active && registry.get(accepted) === waiting) {
            registry.set(accepted, previous);
          }
        };

        registry.set(accepted, waiting);
        const result = yield* Effect.exit(
          prepare.pipe(
            Effect.andThen(Effect.try(enter)),
            Effect.andThen(command === undefined || registry.get(uncertain) ? fetch() : Effect.succeed(undefined)),
          ),
        );

        if (recovery && (!live() || Exit.isFailure(result))) {
          restoreRecovery();
        }

        yield* Effect.try(enter);

        if (Exit.isFailure(result)) {
          if (!recovery) {
            registry.set(accepted, {
              owner,
              result: AsyncResult.failureWithPrevious(result.cause, { previous: Option.fromUndefinedOr(previous?.result) }),
            });
          }

          return yield* Effect.failCause(result.cause);
        }

        if (result.value !== undefined) {
          if (principal && registry.get(settledPrincipal) === principal) {
            registry.set(aiSettingsRecoveryPrincipal, principal);
          }

          publish(result.value);

          if (!command) {
            return result.value;
          }

          registry.set(uncertain, false);

          if (
            (command.defaultConfiguration === undefined || command.defaultConfiguration === result.value.defaultConfiguration) &&
            (command.language === undefined || command.language === result.value.language)
          ) {
            return result.value;
          }

          return yield* Effect.fail(new Error('AI settings were reloaded after an unconfirmed save. Review them before saving again.'));
        }

        let entered = false;
        const outcome = yield* Effect.uninterruptibleMask(restore =>
          Effect.exit(
            restore(
              fetch(command, () => {
                enter();
                entered = true;
              }),
            ),
          ).pipe(
            Effect.tap(exit =>
              Effect.sync(() => {
                if (current()) {
                  if (live() && Exit.isSuccess(exit)) {
                    publish(exit.value);
                  } else if (entered) {
                    registry.set(uncertain, true);
                    registry.update(aiSettingsRevision, revision => revision + 1);
                  } else if (live()) {
                    registry.set(accepted, previous);
                  }
                }
              }),
            ),
          ),
        );

        if (Exit.isFailure(outcome)) {
          return yield* Effect.failCause(outcome.cause);
        }

        yield* Effect.try(enter);
        return outcome.value;
      }),
    ),
  );
}
