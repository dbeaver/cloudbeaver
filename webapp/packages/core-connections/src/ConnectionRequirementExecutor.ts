/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { Executor, ExecutorInterrupter } from '@cloudbeaver/core-executor';

import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { isConnectionInfoParamEqual } from './ConnectionInfoResource.js';
import { captureConnectionAdmission, readConnectionEvidence } from './Effect/state/connectionInventory.js';
import type { IRequireConnectionExecutorData } from './ConnectionsManagerService.js';

type CurrentSession = () => EffectSession | undefined;

export class ConnectionRequirementSession extends Context.Service<ConnectionRequirementSession, CurrentSession>()(
  'cloudbeaver/ConnectionRequirementSession',
) {}

export function captureConnectionRequirement(session: EffectSession, data: IRequireConnectionExecutorData): IRequireConnectionExecutorData {
  const key = { projectId: data.key.projectId, connectionId: data.key.connectionId };
  return { key, resetCredentials: data.resetCredentials, admission: captureConnectionAdmission(session, key) };
}

function createConnectionRequirementExecutor(current: CurrentSession) {
  const executor = new Executor<IRequireConnectionExecutorData>(
    null,
    (a, b) => a.admission?.session === b.admission?.session && isConnectionInfoParamEqual(a.key, b.key),
  );

  const loadConnection = async (data: IRequireConnectionExecutorData) => {
    const session = data.admission?.session ?? current();

    if (!session?.active || data.admission?.current() === false) {
      throw new Error('Connection requirement was superseded');
    }

    await Effect.runPromise(readConnectionEvidence(session, data.key));
  };

  executor.addHandler(loadConnection);

  return { executor, detachLoad: () => executor.removeHandler(loadConnection) };
}

export class ConnectionRequirementExecutor extends Context.Service<ConnectionRequirementExecutor>()('cloudbeaver/ConnectionRequirementExecutor', {
  make: Effect.gen(function* makeConnectionRequirementExecutor() {
    const current = yield* ConnectionRequirementSession;
    const { executor, detachLoad } = createConnectionRequirementExecutor(current);
    let active = true;

    executor.addContextCreator(ExecutorInterrupter.interruptContext, (_, data) => {
      let interrupted = false;

      return {
        get interrupted() {
          return interrupted || !active || data.admission?.current() === false;
        },
        interrupt: () => {
          interrupted = true;
        },
      };
    });

    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        active = false;
        detachLoad();
      }),
    );

    return {
      executor,
      isActive: () => active,
      request: (data: IRequireConnectionExecutorData) => {
        const session = current();
        const captured = session?.active ? captureConnectionRequirement(session, data) : undefined;

        return Effect.suspend(() =>
          active && captured?.admission?.current()
            ? Effect.asVoid(Effect.tryPromise({ try: () => executor.execute(captured), catch: error => error }))
            : Effect.void,
        );
      },
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
  static readonly unscoped = (current: CurrentSession): Executor<IRequireConnectionExecutorData> =>
    createConnectionRequirementExecutor(current).executor;
}
