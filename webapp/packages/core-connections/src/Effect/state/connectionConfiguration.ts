/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { ConnectionConfigInput, TestConnectionMutation } from '@cloudbeaver/core-sdk';
import { requestConnectionConfiguration } from '@cloudbeaver/core-sdk/effect/connections';
import { Effect } from 'effect';
import { AtomRegistry } from 'effect/reactivity';

import type { DatabaseConnection } from '../../DatabaseConnection.js';
import { toCompatibleConnection } from '../compatibility/toCompatibleConnection.js';
import { admitConnectionOperation } from './admitConnectionOperation.js';
import { ConnectionReadSuperseded } from './ConnectionReadContinuity.js';
import { captureConnectionLifetime } from './connectionInventory.js';
import { acceptCreatedConnection } from './connectionCommands.js';

export function connectionConfiguration(config: ConnectionConfigInput): ReturnType<typeof snapshotConfiguration> {
  return snapshotConfiguration(structuredClone(config));
}

function snapshotConfiguration({ networkHandlersConfig, ...options }: ConnectionConfigInput) {
  return {
    ...options,
    networkHandlersConfig: networkHandlersConfig && (Array.isArray(networkHandlersConfig) ? networkHandlersConfig : [networkHandlersConfig]),
  };
}

export function createDatabaseConnection(
  session: EffectSession,
  projectId: string,
  config: ConnectionConfigInput,
  draftCurrent: () => boolean,
): Effect.Effect<DatabaseConnection, unknown> {
  const lifetime = captureConnectionLifetime(session);
  const input = connectionConfiguration(config);
  const enter = () => {
    if (!lifetime.current() || !draftCurrent()) {
      throw new ConnectionReadSuperseded();
    }
  };

  return Effect.gen(function* createConnection() {
    if (!(yield* admitConnectionOperation(session, enter))) {
      return yield* Effect.fail(new Error('Connection creation was not admitted'));
    }

    const { connection } = yield* requestConnectionConfiguration(enter, api => api.createConnection({ projectId, config: input })).pipe(
      Effect.provideService(AtomRegistry.AtomRegistry, session.registry),
    );

    if (!connection.id || connection.projectId !== projectId) {
      return yield* Effect.fail(new Error('Connection creation acknowledgement did not match the requested project'));
    }

    const created = toCompatibleConnection(connection);

    return input.hidden || !lifetime.current() ? created : yield* acceptCreatedConnection(session, created, true);
  });
}

export function testDatabaseConnection(
  session: EffectSession,
  projectId: string,
  config: ConnectionConfigInput,
  draftCurrent: () => boolean,
): Effect.Effect<TestConnectionMutation['connection'], unknown> {
  const input = connectionConfiguration(config);
  const lifetime = captureConnectionLifetime(session);
  const enter = () => {
    if (!lifetime.current() || !draftCurrent()) {
      throw new ConnectionReadSuperseded();
    }
  };

  return session.run(
    Effect.gen(function* testConnection() {
      const { connection } = yield* requestConnectionConfiguration(enter, api => api.testConnection({ projectId, config: input }));
      yield* Effect.try({ try: enter, catch: cause => cause });
      const { connectionError, connectTime, serverVersion, clientVersion, id } = connection;

      return {
        id,
        connectTime: connectTime ?? undefined,
        serverVersion: serverVersion ?? undefined,
        clientVersion: clientVersion ?? undefined,
        connectionError: connectionError
          ? {
              message: connectionError.message ?? undefined,
              errorCode: connectionError.errorCode ?? undefined,
              stackTrace: connectionError.stackTrace ?? undefined,
            }
          : undefined,
      };
    }),
  );
}
