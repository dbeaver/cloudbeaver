/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { AutoRunningTask, type ITask } from '@cloudbeaver/core-executor';
import { AsyncTaskInfoService } from '@cloudbeaver/core-root';
import { toLegacyAsyncTaskInfo } from '@cloudbeaver/core-root/AsyncTask/toLegacyAsyncTaskInfo.js';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { SqlGenerateResultSetQueryQueryVariables, SqlQueryGeneratorOptions } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { Effect, Layer } from 'effect';

import { SqlEntityGeneration } from './SqlEntityGeneration.js';
import { SqlGeneratorRead } from './SqlGeneratorRead.js';

@injectable(() => [AsyncTaskInfoService, EffectCompatibilityBootstrap])
export class SqlGenerationRequests {
  constructor(
    private readonly asyncTaskInfoService: AsyncTaskInfoService,
    private readonly effects: EffectCompatibilityBootstrap,
  ) {}

  generateEntityQuery(generatorId: string, nodePathList: string | string[], options?: SqlQueryGeneratorOptions): ITask<string> {
    const session = this.effects.application.current;
    const transport = session?.active ? session.registry.get(sessionGraphQLTransport) : null;

    if (!transport) {
      return AutoRunningTask.reject(new Error('The SQL generation session is no longer active'));
    }

    const params = {
      generatorId,
      nodePathList: typeof nodePathList === 'string' ? [nodePathList] : [...nodePathList],
      generatorOptions: options && { ...options },
    };
    const start = Effect.flatMap(SqlEntityGeneration, service => service.start(params)).pipe(
      Effect.provide(SqlEntityGeneration.layer.pipe(Layer.provide(transport.protocolLayer))),
      Effect.provideService(GraphQLRequestAdmission, {
        enter: () => {
          if (!session?.active) {
            throw new Error('The SQL generation session is no longer active');
          }
        },
      }),
    );

    const task = this.asyncTaskInfoService.create(() => Effect.runPromise(Effect.map(start, toLegacyAsyncTaskInfo)));

    const operation = new AutoRunningTask<string>(
      async () => {
        try {
          const info = await this.asyncTaskInfoService.run(task);
          return info.taskResult;
        } finally {
          if (!task.pending) {
            await this.asyncTaskInfoService.remove(task.id);
          }
        }
      },
      async () => {
        try {
          await task.run();

          if (task.pending && !task.cancelled) {
            await this.asyncTaskInfoService.cancel(task.id);
          }
        } catch (exception) {
          // Task.cancel marks itself cancelled before calling the server; allow a retry on failure.
          operation.cancelled = false;
          throw exception;
        }
      },
    );

    return operation;
  }

  async generateResultSetSql(params: SqlGenerateResultSetQueryQueryVariables): Promise<string | null> {
    const selectedRows = Array.isArray(params.selectedRows) ? params.selectedRows : [params.selectedRows];
    const session = this.effects.application.current;
    const transport = session?.active ? session.registry.get(sessionGraphQLTransport) : null;

    if (!session || !transport) {
      throw new Error('The SQL generation session is no longer active');
    }

    const read = Effect.flatMap(SqlGeneratorRead, service => service.generateFromRows({ ...params, selectedRows })).pipe(
      Effect.provide(SqlGeneratorRead.layer.pipe(Layer.provide(transport.protocolLayer))),
    );

    return await Effect.runPromise(session.run(read));
  }
}
