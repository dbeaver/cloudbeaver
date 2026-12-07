/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AsyncTaskApi } from '@cloudbeaver/core-root/AsyncTask/AsyncTaskApi.js';
import { type DataTransferParameters, ServerInternalError } from '@cloudbeaver/core-sdk';
import { Effect } from 'effect';
import type { GraphQLClientError } from 'effect/graphql';

import type { IExportContext } from '../IExportContext.js';
import { DataTransferTaskApi } from './DataTransferTaskApi.js';

export type ExportTaskState =
  | { readonly status: 'Pending' | 'Cancelling' }
  | { readonly status: 'Ready'; readonly fileId: string }
  | { readonly status: 'Cancelled' | 'Failed'; readonly error: Error };

type TaskInfo = Effect.Success<ReturnType<AsyncTaskApi['Service']['read']>>;

interface IExportTaskProgress {
  readonly read: () => ExportTaskState | undefined;
  readonly write: (state: ExportTaskState) => void;
  readonly wake: Effect.Effect<void>;
  readonly report: (error: Error, title: string) => void;
}

export function submitExportTask(
  context: IExportContext,
  parameters: DataTransferParameters,
): Effect.Effect<TaskInfo, Error | GraphQLClientError.GraphQLClientError, DataTransferTaskApi> {
  return Effect.gen(function* submit() {
    const api = yield* DataTransferTaskApi;
    const input = { ...context.connectionKey, parameters };

    if (context.contextId && context.resultId) {
      const result = yield* api.exportDataFromResults({ ...input, contextId: context.contextId, resultsId: context.resultId });

      return result.taskInfo;
    }

    if (context.containerNodePath) {
      const result = yield* api.exportDataFromContainer({ ...input, containerNodePath: context.containerNodePath });

      return result.taskInfo;
    }

    return yield* Effect.fail(new Error('Context data must be provided'));
  });
}

export function exportTaskState(task: TaskInfo, cancelling = false): ExportTaskState {
  if (task.running) {
    return { status: cancelling ? 'Cancelling' : 'Pending' };
  }

  if (!task.error && typeof task.taskResult === 'string' && task.taskResult) {
    return { status: 'Ready', fileId: task.taskResult };
  }

  return {
    status: cancelling ? 'Cancelled' : 'Failed',
    error: task.error
      ? new ServerInternalError({
          message: task.error.message ?? undefined,
          errorCode: task.error.errorCode ?? undefined,
          errorType: task.error.errorType ?? undefined,
          stackTrace: task.error.stackTrace ?? undefined,
        })
      : new Error('Tasks execution returns no taskResult'),
  };
}

export function cleanupExportTask(id: string, report: IExportTaskProgress['report']): Effect.Effect<void, never, AsyncTaskApi> {
  return Effect.flatMap(AsyncTaskApi, api => api.read(id, true)).pipe(
    Effect.asVoid,
    Effect.catch(error => Effect.sync(() => report(error, 'Failed to check async task status'))),
  );
}

export function followExportTask(id: string, progress: IExportTaskProgress): Effect.Effect<void, never, AsyncTaskApi> {
  return Effect.gen(function* follow() {
    const api = yield* AsyncTaskApi;
    let cancellationConfirmed = false;

    for (;;) {
      const current = progress.read()?.status;

      if (current !== 'Pending' && current !== 'Cancelling') {
        return;
      }

      if (current === 'Cancelling' && !cancellationConfirmed) {
        cancellationConfirmed = yield* api.cancel(id).pipe(
          Effect.as(true),
          Effect.catch(error =>
            Effect.sync(() => {
              progress.write({ status: 'Pending' });
              progress.report(error, 'Failed to cancel async task');

              return false;
            }),
          ),
        );
      }

      const finished = yield* Effect.gen(function* poll() {
        const task = yield* api.read(id, false);

        if (task.running) {
          return false;
        }

        const state = exportTaskState(task, progress.read()?.status === 'Cancelling');
        progress.write(state);

        if (state.status === 'Ready') {
          yield* cleanupExportTask(task.id, progress.report);
        }

        return true;
      }).pipe(
        Effect.catch(error =>
          Effect.sync(() => {
            progress.report(error, 'Failed to check async task status');

            return false;
          }),
        ),
      );

      const next = progress.read()?.status;

      if (finished || (next !== 'Pending' && next !== 'Cancelling')) {
        return;
      }

      yield* Effect.raceFirst(Effect.sleep('1 second'), progress.wake);
    }
  });
}
