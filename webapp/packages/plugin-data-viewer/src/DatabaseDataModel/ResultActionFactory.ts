/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createService, type SingleServiceType } from '@cloudbeaver/core-di';

import type { IDatabaseDataResult } from './IDatabaseDataResult.js';
import type { IDatabaseDataSource } from './IDatabaseDataSource.js';

export type ResultActionKey<T = unknown> = SingleServiceType<T, any[]>;

export interface IResultActionInputs {
  readonly source: IDatabaseDataSource;
  readonly result: IDatabaseDataResult;
  readonly action: <T>(key: ResultActionKey<T>) => T;
}

export interface IResultActionFactory<T> {
  readonly key: ResultActionKey<T>;
  readonly create: (inputs: IResultActionInputs) => T;
}

export const ResultActionFactory = createService<IResultActionFactory<unknown>>('ResultActionFactory');

export function resultActionFactory<T, const TDependencies extends readonly ResultActionKey[]>(
  key: ResultActionKey<T>,
  dependencies: TDependencies,
  create: (
    inputs: Omit<IResultActionInputs, 'action'> & {
      readonly action: <TAction>(dependency: ResultActionKey<TAction> & NoInfer<TDependencies[number]>) => TAction;
    },
  ) => NoInfer<T>,
): IResultActionFactory<T> {
  return {
    key,
    create: inputs =>
      create({
        ...inputs,
        action: <TAction>(dependency: ResultActionKey<TAction> & NoInfer<TDependencies[number]>): TAction => {
          if (!dependencies.includes(dependency)) {
            throw new Error(`Result action ${key.name} did not declare ${dependency.name} as a dependency`);
          }

          return inputs.action<TAction>(dependency);
        },
      }),
  };
}
