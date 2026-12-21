/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { sessionReadinessRevision } from '@cloudbeaver/core-root/Effect/state/sessionReadiness.js';
import { serverConfigurationState } from '@cloudbeaver/core-root/ServerConfiguration/state/serverConfigurationState.js';
import { requestConnectionConfiguration, type updateConnection } from '@cloudbeaver/core-sdk/effect/connections';
import { driverCatalogState } from './driverCatalogState.js';
import { Atom, AtomRegistry } from 'effect/reactivity';
import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import type { DatabaseConnection } from '../../DatabaseConnection.js';
import { toCompatibleConnection } from '../compatibility/toCompatibleConnection.js';
import { admitConnectionOperation } from './admitConnectionOperation.js';
import type { InitConnectionMutationVariables } from '@cloudbeaver/core-sdk';
import { Effect } from 'effect';
import { withConnectionDirectory } from './connectionDirectoryReads.js';
import { ConnectionReadAwaitingConsent, ConnectionReadSuperseded } from './ConnectionReadContinuity.js';
import { connectionRowIdentity, invalidateProjectConnections } from './ConnectionRows.js';
import {
  cachedConnection,
  captureConnectionRead,
  captureConnectionAdmission,
  captureConnectionLifetime,
  captureDatasourceReceipt,
  connectionInventory,
  connectionWork,
  permissionRevision,
  flushConnectionInvalidations,
  supersedeConnectionDeliveries,
} from './connectionInventory.js';

export class ConnectionCommandPublicationError extends Error {
  constructor(
    readonly acknowledgement: DatabaseConnection | true,
    cause: unknown,
  ) {
    super('The connection command was acknowledged but local synchronization failed', { cause });
  }
}

export function deleteDatabaseConnection(
  session: EffectSession,
  { projectId, connectionId }: IConnectionInfoParams,
  attached: () => boolean,
): Effect.Effect<boolean, unknown> {
  const key = { projectId, connectionId };
  const admission = captureConnectionAdmission(session, key);
  const id = connectionRowIdentity(key);

  return Effect.gen(function* deleteConnection() {
    if (!admission.current() || !attached()) {
      return false;
    }

    const { registry } = session;
    const inputs = registry.get(connectionInventory);

    if (!inputs) {
      return false;
    }

    const permission = registry.get(permissionRevision);
    const readiness = registry.get(sessionReadinessRevision);
    const work = registry.get(connectionWork(session));
    const target = work.rows.find(key)?.value;
    const bound = () =>
      session.active &&
      registry.get(connectionWork(session)) === work &&
      registry.get(connectionInventory) === inputs &&
      registry.get(permissionRevision) === permission &&
      registry.get(sessionReadinessRevision) === readiness;

    const current = () => admission.current() && bound() && work.rows.find(key)?.value === target;

    const enter = () => {
      if (!current() || !attached()) {
        throw new ConnectionReadSuperseded();
      }

      if (work.statuses.get(id).awaitingConsent) {
        throw new ConnectionReadAwaitingConsent();
      }
    };

    if (!(yield* admitConnectionOperation(session, enter))) {
      return false;
    }

    const status = (loading: boolean) => {
      if (admission.current()) {
        work.statuses.update([id], previous => ({ ...previous, loading }));
        inputs.changed();
      }
    };

    return yield* work.lane.schedule(
      Effect.gen(function* remove() {
        yield* Effect.try({ try: enter, catch: cause => cause });
        yield* Effect.acquireUseRelease(
          Effect.sync(() => status(true)),
          () => withConnectionDirectory(session, enter, directory => directory.remove(key)),
          () => Effect.sync(() => status(false)),
        );

        if (!current()) {
          return false;
        }

        return yield* Effect.try({
          try: () => {
            supersedeConnectionDeliveries(session, key);

            if (!current()) {
              return false;
            }

            inputs.beforeRemoval(key);

            if (!current()) {
              return false;
            }

            Atom.batch(() => {
              work.rows.remove(key);
              work.statuses.remove([id]);
              invalidateProjectConnections(session, [projectId]);
            });

            if (!bound() || work.rows.find(key)) {
              return false;
            }

            const removed = captureConnectionAdmission(session, key);
            inputs.removalPublished(key);

            return bound() && removed.current() && !work.rows.find(key);
          },
          catch: cause => new ConnectionCommandPublicationError(true, cause),
        });
      }),
      () => flushConnectionInvalidations(session, work.lane),
    );
  });
}

export function initializeDatabaseConnection(
  session: EffectSession,
  config: InitConnectionMutationVariables,
): Effect.Effect<DatabaseConnection, unknown> {
  const { networkCredentials, ...options } = structuredClone(config);
  const input = {
    ...options,
    networkCredentials: networkCredentials && (Array.isArray(networkCredentials) ? networkCredentials : [networkCredentials]),
  };

  return changeConnectionState(session, { projectId: input.projectId, connectionId: input.connectionId }, { type: 'initialize', input });
}

export function closeDatabaseConnection(
  session: EffectSession,
  { projectId, connectionId }: IConnectionInfoParams,
): Effect.Effect<DatabaseConnection, unknown> {
  return changeConnectionState(session, { projectId, connectionId }, { type: 'close' });
}

export function captureDatabasePasswordChange(
  session: EffectSession,
  { projectId, connectionId }: IConnectionInfoParams,
): {
  readonly current: () => boolean;
  readonly submit: (oldPassword: string, newPassword: string, attached: () => boolean) => Effect.Effect<boolean, unknown>;
} {
  const key = { projectId, connectionId };
  const admitted = captureConnectionRead(session, key);
  const { registry } = session;
  const current = () => {
    if (!admitted()) {
      return false;
    }

    const config = registry.get(serverConfigurationState);
    const connection = cachedConnection(session, key);
    const catalog = registry.get(driverCatalogState);

    if (!config || !registry.get(config.display)?.dbUserPasswordChangeEnabled || !connection?.connected || !connection.canEdit || !catalog) {
      return false;
    }

    const driver = registry.get(catalog.query({ driverId: connection.driverId }));

    return driver.fresh && driver.complete && !!driver.drivers[0] && !driver.drivers[0].anonymousAccess;
  };

  const submit = (oldPassword: string, newPassword: string, attached: () => boolean) => {
    const enter = () => {
      if (!current() || !attached()) {
        throw new ConnectionReadSuperseded();
      }
    };

    return Effect.suspend(() => {
      if (!current() || !attached()) {
        return Effect.fail(new ConnectionReadSuperseded());
      }

      const { lane } = registry.get(connectionWork(session));

      return lane.schedule(
        Effect.gen(function* changePassword() {
          yield* Effect.try({ try: enter, catch: cause => cause });
          return yield* withConnectionDirectory(session, enter, directory => directory.changePassword({ ...key, oldPassword, newPassword }));
        }),
        () => flushConnectionInvalidations(session, lane),
      );
    });
  };

  return { current, submit };
}

export function updateDatabaseConnection(
  session: EffectSession,
  { projectId, connectionId }: IConnectionInfoParams,
  config: updateConnection.Variables['config'],
  draftCurrent: () => boolean,
): Effect.Effect<DatabaseConnection, unknown> {
  if (config.connectionId !== connectionId) {
    return Effect.fail(new Error('Connection configuration did not match the requested connection'));
  }

  return changeConnectionState(session, { projectId, connectionId }, { type: 'update', config: structuredClone(config), draftCurrent });
}

function changeConnectionState(
  session: EffectSession,
  key: IConnectionInfoParams,
  command:
    | { type: 'initialize'; input: Parameters<import('../domain/ConnectionDirectory.js').ConnectionDirectory['Service']['initialize']>[0] }
    | { type: 'close' }
    | { type: 'update'; config: updateConnection.Variables['config']; draftCurrent: () => boolean },
) {
  const admission = captureConnectionAdmission(session, key);
  return Effect.gen(function* changeState() {
    const { registry } = session;

    if (!admission.current()) {
      return yield* Effect.fail(new ConnectionReadSuperseded());
    }

    const inputs = registry.get(connectionInventory);

    if (!inputs) {
      return yield* Effect.fail(new ConnectionReadSuperseded());
    }

    const permission = registry.get(permissionRevision);
    const readiness = registry.get(sessionReadinessRevision);
    const work = registry.get(connectionWork(session));
    const current = () =>
      admission.current() &&
      registry.get(connectionInventory) === inputs &&
      registry.get(permissionRevision) === permission &&
      registry.get(sessionReadinessRevision) === readiness;

    const enter = () => {
      if (!current() || (command.type === 'update' && !command.draftCurrent())) {
        throw new ConnectionReadSuperseded('The connection command was superseded');
      }

      if (work.statuses.get(id).awaitingConsent) {
        throw new ConnectionReadAwaitingConsent();
      }
    };

    const id = connectionRowIdentity(key);

    if (!(yield* admitConnectionOperation(session, enter))) {
      return yield* Effect.fail(new Error('The connection command was not admitted'));
    }

    const status = (loading: boolean) => {
      if (admission.current()) {
        work.statuses.update([id], previous => ({ ...previous, loading, connecting: command.type === 'initialize' && loading }));
        inputs.changed();
      }
    };

    return yield* work.lane.schedule(
      Effect.gen(function* dispatch() {
        yield* Effect.try({ try: enter, catch: cause => cause });
        const acknowledgement = yield* Effect.acquireUseRelease(
          Effect.sync(() => status(true)),
          () =>
            command.type === 'update'
              ? requestConnectionConfiguration(enter, api => api.updateConnection({ projectId: key.projectId, config: command.config })).pipe(
                  Effect.provideService(AtomRegistry.AtomRegistry, registry),
                  Effect.map(response => response.connection),
                )
              : withConnectionDirectory(session, enter, directory =>
                  command.type === 'initialize' ? directory.initialize(command.input) : directory.close(key),
                ),
          () => Effect.sync(() => status(false)),
        );

        const connection = toCompatibleConnection(acknowledgement);

        if (connection.projectId !== key.projectId || connection.id !== key.connectionId) {
          return yield* Effect.fail(new Error('Connection acknowledgement did not match the requested key'));
        }

        if (!current()) {
          return connection;
        }

        return yield* Effect.try({
          try: () => {
            if (command.type === 'update') {
              supersedeConnectionDeliveries(session, key);

              if (command.config.hidden || !current()) {
                return connection;
              }
            }

            const previous = work.rows.find(key)?.value;
            Atom.batch(() => {
              work.rows.set(key, { ...previous, ...connection }, command.type === 'update' && command.config.hidden === false ? 'listed' : undefined);
              work.statuses.update([id], old => ({
                ...old,
                loaded: true,
                outdated: false,
                needsExactRead: false,
                exception: null,
                metadataRevision: {},
              }));

              invalidateProjectConnections(session, [key.projectId]);
            });

            inputs.commandPublished(key, !!previous?.connected && !connection.connected, current);

            return current() ? (work.rows.find(key)?.value ?? connection) : connection;
          },
          catch: cause => new ConnectionCommandPublicationError(connection, cause),
        });
      }),
      () => flushConnectionInvalidations(session, work.lane),
    );
  });
}

export const NEW_CONNECTION_SYMBOL = Symbol('new-connection');

export function acceptCreatedConnection(
  session: EffectSession,
  connection: DatabaseConnection,
  isNew = false,
): Effect.Effect<DatabaseConnection, unknown> {
  const lifetime = captureConnectionLifetime(session);
  return Effect.gen(function* publishCreated() {
    if (!lifetime.current()) {
      return yield* Effect.fail(new ConnectionReadSuperseded());
    }

    const inputs = session.registry.get(connectionInventory);

    if (!inputs) {
      return yield* Effect.fail(new ConnectionReadSuperseded());
    }

    const key = { projectId: connection.projectId, connectionId: connection.id };
    const work = session.registry.get(connectionWork(session));
    const previous = work.rows.find(key)?.value;
    inputs.beforeCreation(key, !!previous);

    if (!lifetime.current()) {
      return connection;
    }

    return yield* Effect.acquireUseRelease(
      Effect.sync(() =>
        captureDatasourceReceipt(session, 'created', target => target.projectId === key.projectId && target.connectionId === key.connectionId),
      ),
      receipt =>
        Effect.gen(function* publish() {
          const observed = yield* Effect.try({
            try: () => {
              const next = { ...previous, ...connection, [NEW_CONNECTION_SYMBOL]: isNew, timestamp: Date.now() };
              Atom.batch(() => {
                work.rows.set(key, next, 'listed');
                work.statuses.update([connectionRowIdentity(key)], status => ({
                  ...status,
                  loaded: true,
                  outdated: false,
                  needsExactRead: false,
                  exception: null,
                }));
              });

              inputs.creationPublished(key, !!previous?.connected && !connection.connected, receipt.current);

              return receipt.current() ? (work.rows.find(key)?.value ?? next) : next;
            },
            catch: cause => new ConnectionCommandPublicationError(connection, cause),
          });

          if (!previous && receipt.current()) {
            yield* Effect.tryPromise({
              try: () => inputs.notifyCreated(observed, receipt),
              catch: cause => new ConnectionCommandPublicationError(observed, cause),
            });
          }

          return observed;
        }),
      receipt => Effect.sync(receipt.release),
    );
  });
}

export function createConnectionFromNode(
  session: EffectSession,
  projectId: string,
  nodePath: string,
  name: string,
): Effect.Effect<DatabaseConnection, unknown> {
  const lifetime = captureConnectionLifetime(session);
  return Effect.gen(function* createFromNode() {
    if (!lifetime.current()) {
      return yield* Effect.fail(new ConnectionReadSuperseded());
    }

    const permission = session.registry.get(permissionRevision);
    const current = () => lifetime.current() && session.registry.get(permissionRevision) === permission;
    const enter = () => {
      if (!current()) {
        throw new ConnectionReadSuperseded();
      }
    };

    if (!(yield* admitConnectionOperation(session, enter))) {
      return yield* Effect.fail(new Error('Connection creation was not admitted'));
    }

    const result = yield* withConnectionDirectory(session, enter, directory => directory.createFromNode(projectId, nodePath, name));
    const connection = toCompatibleConnection(result);

    return current() ? yield* acceptCreatedConnection(session, connection) : connection;
  });
}
