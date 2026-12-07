/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AsyncTaskApi } from '@cloudbeaver/core-root/AsyncTask/AsyncTaskApi.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { DataTransferParameters } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { GlobalConstants } from '@cloudbeaver/core-utils';
import { Effect, Layer, Queue } from 'effect';
import { Atom } from 'effect/reactivity';

import type { IExportContext } from '../IExportContext.js';
import { DataTransferTaskApi } from './DataTransferTaskApi.js';
import { cleanupExportTask, type ExportTaskState, exportTaskState, followExportTask, submitExportTask } from './ExportTask.js';

interface IExportProcess {
  readonly state: ExportTaskState;
  readonly name?: string;
  readonly query?: string;
  readonly wake: Queue.Queue<void>;
}

export const exportProcesses = Atom.make<ReadonlyMap<string, IExportProcess>>(new Map()).pipe(Atom.keepAlive);

export async function startExportProcess(
  session: EffectSession,
  context: IExportContext,
  parameters: DataTransferParameters,
  report: (error: Error, title: string) => void,
): Promise<string> {
  const transport = session.active ? session.registry.get(sessionGraphQLTransport) : null;

  if (!transport) {
    throw new Error('The data transfer session is no longer active');
  }

  const admission = {
    enter() {
      if (!session.active) {
        throw new Error('The data transfer session is no longer active');
      }
    },
  };

  const request = submitExportTask(context, parameters).pipe(
    Effect.provide(DataTransferTaskApi.layer.pipe(Layer.provide(transport.protocolLayer))),
    Effect.provideService(GraphQLRequestAdmission, admission),
  );

  const task = await Effect.runPromise(request);

  if (!session.active) {
    return task.id;
  }

  const api = AsyncTaskApi.layer.pipe(Layer.provide(transport.protocolLayer));
  const state = exportTaskState(task);

  const wake = Effect.runSync(Queue.sliding<void>(1));
  const { registry } = session;
  registry.update(exportProcesses, current => new Map(current).set(task.id, { state, name: context.name, query: context.query, wake }));

  const reportWhileActive = (error: Error, title: string) => {
    if (session.active) {
      report(error, title);
    }
  };

  if (state.status === 'Ready') {
    const cleanup = cleanupExportTask(task.id, reportWhileActive).pipe(
      Effect.provide(api),
      Effect.provideService(GraphQLRequestAdmission, admission),
    );

    Effect.runFork(session.run(cleanup));
  }

  if (state.status === 'Pending') {
    const read = () => {
      const process = session.active ? registry.get(exportProcesses).get(task.id) : undefined;

      return process?.wake === wake ? process.state : undefined;
    };

    const follow = followExportTask(task.id, {
      read,
      write: state => {
        if (!session.active) {
          return;
        }

        registry.update(exportProcesses, current => {
          const process = current.get(task.id);

          return process?.wake === wake ? new Map(current).set(task.id, { ...process, state }) : current;
        });
      },
      wake: Queue.take(wake),
      report: reportWhileActive,
    }).pipe(Effect.provide(api), Effect.provideService(GraphQLRequestAdmission, admission));

    Effect.runFork(session.run(follow));
  }

  return task.id;
}

export function discardExport(session: EffectSession | null, id: string): void {
  if (!session?.active) {
    return;
  }

  session.registry.update(exportProcesses, current => {
    if (!current.has(id)) {
      return current;
    }

    const next = new Map(current);
    next.delete(id);

    return next;
  });
}

export function cancelExport(session: EffectSession | null, id: string): void {
  if (!session?.active) {
    return;
  }

  const process = session.registry.get(exportProcesses).get(id);

  if (process?.state.status === 'Pending') {
    session.registry.update(exportProcesses, current => new Map(current).set(id, { ...process, state: { status: 'Cancelling' } }));
    Queue.offerUnsafe(process.wake, undefined);
  }
}

export function downloadExport(session: EffectSession | null, id: string): void {
  if (session?.active && session.registry.get(exportProcesses).get(id)?.state.status === 'Ready') {
    discardExport(session, id);
  }
}

export function exportDownloadUrl(state: ExportTaskState | undefined): string | undefined {
  return state?.status === 'Ready' ? GlobalConstants.absoluteServiceUrl('/data/', state.fileId) : undefined;
}
