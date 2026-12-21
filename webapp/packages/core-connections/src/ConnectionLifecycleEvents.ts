/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { Executor, ExecutorInterrupter, type IChainLink, type IExecutionContextProvider, type IExecutor } from '@cloudbeaver/core-executor';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { cachedConnection, captureConnectionAdmission, readConnectionEvidence } from './Effect/state/connectionInventory.js';
import { closeDatabaseConnection, deleteDatabaseConnection } from './Effect/state/connectionCommands.js';

import type { IConnectionInfoParams } from './CONNECTION_INFO_PARAM_SCHEMA.js';
import type { ConnectionInfoResource } from './ConnectionInfoResource.js';
import type { IConnectionExecutorData } from './ConnectionsManagerService.js';

interface IConnectionLifecycleInputs {
  readonly onConnectionClose: ConnectionInfoResource['onConnectionClose'];
  readonly captureSession: () => EffectSession | undefined;
  readonly listProjectConnectionKeys: () => IConnectionInfoParams[];
  readonly beginDisconnectProgress: () => { close(): void; reject(error: unknown): void };
}

export class ConnectionLifecycleInputs extends Context.Service<ConnectionLifecycleInputs, IConnectionLifecycleInputs>()(
  'cloudbeaver/ConnectionLifecycleInputs',
) {}

function removeLink<T>(chain: Array<IChainLink<T, any>>, link: IChainLink<T, any> | undefined): void {
  if (!link) {
    return;
  }

  const index = chain.indexOf(link);

  if (index !== -1) {
    chain.splice(index, 1);
  }
}

function createConnectionLifecycleEvents(inputs: IConnectionLifecycleInputs) {
  const { onConnectionClose } = inputs;
  const onDisconnect = new Executor<IConnectionExecutorData>();
  const onDelete = new Executor<IConnectionExecutorData>();
  const afterClose = (key: IConnectionInfoParams): IConnectionExecutorData => ({ connections: [key], state: 'after' });

  onDelete.before(onDisconnect);
  onConnectionClose.next(onDisconnect, afterClose);

  const disconnectBeforeDelete = onDelete.chain.find(link => link.executor === onDisconnect && link.type === 'before');
  const disconnectAfterClose = onConnectionClose.chain.find(
    link => link.executor === onDisconnect && link.map === afterClose && link.type === 'next',
  );

  let disconnecting = false;

  function closeConnected(session: EffectSession, key: IConnectionInfoParams) {
    return cachedConnection(session, key)?.connected ? Effect.asVoid(closeDatabaseConnection(session, key)) : Effect.void;
  }

  function closeWithProgress(progress: ReturnType<IConnectionLifecycleInputs['beginDisconnectProgress']>, close: Effect.Effect<void, unknown>) {
    return close.pipe(
      Effect.andThen(Effect.try({ try: progress.close, catch: error => error })),
      Effect.catch(error => Effect.sync(() => progress.reject(error))),
    );
  }

  return {
    lifecycle: {
      onDisconnect,
      onDelete,

      deleteConnection(params: IConnectionInfoParams) {
        return Effect.gen(function* deleteConnection() {
          const { projectId, connectionId } = params;
          const session = inputs.captureSession();

          if (!session?.active) {
            return false;
          }

          const key = { projectId, connectionId };
          const evidence = yield* readConnectionEvidence(session, key);
          const canDelete = () => evidence.isCurrent() && evidence.connection.canDelete;

          if (!canDelete()) {
            return false;
          }

          const contexts = yield* Effect.tryPromise({
            try: () => onDelete.execute({ connections: [key], state: 'before' }),
            catch: error => error,
          });

          if (!canDelete() || ExecutorInterrupter.isInterrupted(contexts)) {
            return false;
          }

          if (!(yield* deleteDatabaseConnection(session, key, canDelete)) || !session.active) {
            return false;
          }

          // Keep the existing unawaited terminal dispatch, including its disconnect link.
          void onDelete.execute({ connections: [key], state: 'after' });

          return true;
        });
      },

      closeAllConnections() {
        return Effect.gen(function* closeAllConnections() {
          const session = inputs.captureSession();

          if (!session?.active || disconnecting) {
            return;
          }

          const connectionParams = inputs.listProjectConnectionKeys();
          const targets = connectionParams.map(key => ({ key, admission: captureConnectionAdmission(session, key) }));
          const contexts = yield* Effect.tryPromise({
            try: () => onDisconnect.execute({ connections: connectionParams, state: 'before' }),
            catch: error => error,
          });

          if (!session.active || disconnecting || ExecutorInterrupter.isInterrupted(contexts)) {
            return;
          }

          disconnecting = true;
          const progress = inputs.beginDisconnectProgress();

          yield* closeWithProgress(
            progress,
            Effect.gen(function* closeProjectConnections() {
              for (const { key, admission } of targets) {
                const active = yield* Effect.try({ try: () => session.active, catch: error => error });

                if (!active) {
                  break;
                }

                if (admission.current()) {
                  yield* closeConnected(session, key);
                }
              }
            }),
          ).pipe(
            Effect.ensuring(
              Effect.sync(() => {
                disconnecting = false;
              }),
            ),
          );
        });
      },

      closeConnection(params: IConnectionInfoParams) {
        return Effect.gen(function* closeConnection() {
          const { projectId, connectionId } = params;
          const session = inputs.captureSession();
          const key = { projectId, connectionId };

          if (!session?.active || !cachedConnection(session, key)?.connected) {
            return;
          }

          const admission = captureConnectionAdmission(session, key);
          const contexts = yield* Effect.tryPromise({
            try: () => onDisconnect.execute({ connections: [key], state: 'before' }),
            catch: error => error,
          });

          if (!admission.current() || ExecutorInterrupter.isInterrupted(contexts) || !cachedConnection(session, key)?.connected) {
            return;
          }

          const progress = inputs.beginDisconnectProgress();
          yield* closeWithProgress(progress, closeConnected(session, key));
        });
      },
    },
    release() {
      removeLink(onConnectionClose.chain, disconnectAfterClose);
      removeLink(onDelete.chain, disconnectBeforeDelete);
    },
  };
}

export class ConnectionLifecycleEvents extends Context.Service<ConnectionLifecycleEvents>()('cloudbeaver/ConnectionLifecycleEvents', {
  make: Effect.gen(function* makeConnectionLifecycleEvents() {
    const inputs = yield* ConnectionLifecycleInputs;
    const owner = yield* Effect.acquireRelease(
      Effect.sync(() => createConnectionLifecycleEvents(inputs)),
      owner => Effect.sync(owner.release),
    );

    return owner.lifecycle;
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
  static readonly unscoped = (inputs: IConnectionLifecycleInputs): Context.Service.Shape<typeof ConnectionLifecycleEvents> =>
    createConnectionLifecycleEvents(inputs).lifecycle;
}

export function registerConnectionDisconnectHandler(
  registration: ApplicationRegistration,
  onDisconnect: IExecutor<IConnectionExecutorData>,
  disconnect: (
    data: IConnectionExecutorData,
    contexts: IExecutionContextProvider<IConnectionExecutorData>,
    isAttached: () => boolean,
  ) => Promise<void>,
): void {
  const contribution = Layer.effectDiscard(
    Effect.acquireRelease(
      Effect.sync(() => {
        let attached = true;
        const isAttached = () => attached;
        const handler = (data: IConnectionExecutorData, contexts: IExecutionContextProvider<IConnectionExecutorData>) =>
          disconnect(data, contexts, isAttached);

        onDisconnect.addHandler(handler);

        return () => {
          attached = false;
          onDisconnect.removeHandler(handler);
        };
      }),
      release => Effect.sync(release),
    ),
  );

  registration.acquire(contribution, Context.empty());
}
