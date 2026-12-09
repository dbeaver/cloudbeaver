/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import type { SingleServiceType } from '@cloudbeaver/core-di';

import type { IDatabaseDataAction } from './IDatabaseDataAction.js';
import type { IDatabaseDataResult } from './IDatabaseDataResult.js';
import type { IDatabaseDataSource } from './IDatabaseDataSource.js';

interface IResultActionInput {
  readonly source: IDatabaseDataSource<any, any>;
  readonly result: IDatabaseDataResult;
  readonly getAction: <T>(action: SingleServiceType<T, any[]>) => T;
}

interface IResultActionFactory {
  readonly key: SingleServiceType<unknown, any[]>;
  readonly create: CreateResultAction;
}

type CreateResultAction = (input: IResultActionInput) => IDatabaseDataAction<any, any>;

export class ResultActionFactories extends Context.Service<
  ResultActionFactories,
  {
    readonly get: (key: IResultActionFactory['key']) => CreateResultAction | undefined;
    readonly add: (contributions: readonly IResultActionFactory[]) => Effect.Effect<void>;
  }
>()('@cloudbeaver/plugin-data-viewer/ResultActionFactories') {
  static readonly layer = Layer.effect(
    ResultActionFactories,
    Effect.sync(() => {
      const factories = new Map<IResultActionFactory['key'], CreateResultAction>();

      return ResultActionFactories.of({
        get: key => factories.get(key),
        add: contributions =>
          Effect.sync(() => {
            for (const { key, create } of contributions) {
              if (factories.has(key)) {
                throw new Error(`Result action factory already registered: ${key.name}`);
              }

              factories.set(key, create);
            }
          }),
      });
    }),
  );
}

export function resultAction<T extends IDatabaseDataAction<any, any>>(
  key: SingleServiceType<T, any[]>,
  create: (context: IResultActionInput) => T,
): IResultActionFactory {
  return { key, create };
}

/** Contributes factories at app startup. Each result scope owns the resulting action instances. */
export function resultActionLayer(...contributions: readonly IResultActionFactory[]): Layer.Layer<ResultActionFactories> {
  return resultActionLayerFrom(Effect.succeed(contributions));
}

export function resultActionLayerFrom<R>(
  contributions: Effect.Effect<readonly IResultActionFactory[], never, R>,
): Layer.Layer<ResultActionFactories, never, R> {
  return Layer.effectDiscard(Effect.flatMap(ResultActionFactories, factories => Effect.flatMap(contributions, factories.add))).pipe(
    Layer.provideMerge(ResultActionFactories.layer),
  );
}
