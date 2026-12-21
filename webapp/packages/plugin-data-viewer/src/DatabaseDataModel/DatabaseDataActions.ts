/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, makeObservable, observable, untracked } from 'mobx';

import type { ResultDataFormat } from '@cloudbeaver/core-sdk';

import type { IDatabaseDataAction, IDatabaseDataActionClass } from './IDatabaseDataAction.js';
import type { CreateDatabaseDataActions, IDatabaseDataActions } from './IDatabaseDataActions.js';
import { IDatabaseDataResult } from './IDatabaseDataResult.js';
import { IDatabaseDataSource } from './IDatabaseDataSource.js';
import type { ResultActionKey } from './ResultActionFactory.js';
import { type ResultActionFactories, ResultActionLifetime } from './ResultActionLifetime.js';
import { Disposable, injectable, IServiceProvider, withExternal, type IServiceScope, type SingleServiceType } from '@cloudbeaver/core-di';

@injectable(() => [IDatabaseDataSource, IServiceProvider])
export class DatabaseDataActions<TOptions, TResult extends IDatabaseDataResult>
  extends Disposable
  implements IDatabaseDataActions<TOptions, TResult>
{
  readonly registeredActions: Map<SingleServiceType<unknown>, SingleServiceType<unknown>[]>;
  private resultScopes: Map<string, IServiceScope | ResultActionLifetime>;
  private retired = false;

  constructor(
    private readonly source: IDatabaseDataSource<TOptions, TResult>,
    private readonly serviceProvider: IServiceProvider | undefined,
    private readonly resultActionFactories?: ResultActionFactories,
  ) {
    super();
    this.registeredActions = new Map();
    this.resultScopes = new Map();

    if (!resultActionFactories) {
      makeObservable<this, 'resultScopes'>(this, {
        updateResults: action,
        resultScopes: observable.shallow,
      });
    }
  }

  getLifetime(resultId: string): object | undefined {
    return this.resultScopes.get(resultId);
  }

  registerAction<T>(service: SingleServiceType<any>, implementation: SingleServiceType<T>): this {
    let implementations = this.registeredActions.get(service);

    if (!implementations) {
      implementations = [];
      this.registeredActions.set(service, implementations);
    }

    if (!implementations.includes(implementation)) {
      implementations.push(implementation);
    }

    return this;
  }
  unregisterAction<T>(service: SingleServiceType<any>, implementation: SingleServiceType<T>): this {
    const implementations = this.registeredActions.get(service);

    if (implementations) {
      const index = implementations.indexOf(implementation);

      if (index !== -1) {
        implementations.splice(index, 1);
      }
    }

    return this;
  }

  getConstructor<T extends IDatabaseDataAction<TOptions, TResult>>(service: SingleServiceType<T>): SingleServiceType<T> {
    return this.selectImplementation(service) as SingleServiceType<T>;
  }

  private selectImplementation(service: ResultActionKey): ResultActionKey {
    const possibleImplementations = this.registeredActions
      .get(service)
      ?.filter(action => isActionSupportsFormat(action as any, this.source.dataFormat));

    const impl = possibleImplementations?.[possibleImplementations.length - 1];

    if (!impl) {
      throw new Error(`Action ${service.name} not found for format ${this.source.dataFormat}`);
    }

    return impl;
  }

  tryGet<T>(result: TResult, Action: SingleServiceType<T, any[]>): T | undefined;
  tryGet<T>(result: TResult, Action: SingleServiceType<unknown>, implementation: SingleServiceType<T, any[]>): T | undefined;
  tryGet<T>(result: TResult, Action: SingleServiceType<T, any[]>, implementation?: SingleServiceType<unknown>): T | undefined {
    try {
      return this.get(result, Action, implementation!) as T;
    } catch {
      return undefined;
    }
  }

  get<T>(result: TResult, Action: SingleServiceType<T, any[]>): T;
  get<T>(result: TResult, Action: SingleServiceType<unknown>, implementation: SingleServiceType<T, any[]>): T;
  get<T>(result: TResult, Action: SingleServiceType<T, any[]>, implementation?: SingleServiceType<unknown>): T {
    const scope = this.resultScopes.get(result.uniqueResultId);

    if (!scope) {
      throw new Error(`Result ${result.uniqueResultId} not found in the source`);
    }

    const value = untracked(() => {
      if (scope instanceof ResultActionLifetime) {
        return scope.get(result, Action);
      }

      return scope.serviceProvider.getService(
        withExternal(Action)
          .set(IDatabaseDataResult, result)
          .set(IDatabaseDataSource, this.source as unknown),
      );
    });

    if (implementation && !(value instanceof implementation)) {
      throw new Error(`Action ${Action.name} not found for format ${this.source.dataFormat}`);
    }

    return value;
  }

  updateResults(results: TResult[]): this {
    if (this.retired) {
      return this;
    }

    const scopes = Array.from(this.resultScopes.entries()).filter(([key]) => !results.find(result => result.uniqueResultId === key));

    for (const [key, scope] of scopes) {
      if (!(scope instanceof ResultActionLifetime)) {
        scope[Symbol.dispose]?.();
      }

      this.resultScopes.delete(key);
    }

    for (const result of results) {
      if (!this.resultScopes.has(result.uniqueResultId)) {
        const scope = this.resultActionFactories
          ? new ResultActionLifetime(this.source as unknown as IDatabaseDataSource, this.resultActionFactories, key => this.selectImplementation(key))
          : this.serviceProvider!.createScope();

        this.resultScopes.set(result.uniqueResultId, scope);
      }
    }

    for (const [, scope] of scopes) {
      if (scope instanceof ResultActionLifetime) {
        scope.release();
      }
    }

    return this;
  }

  protected override dispose(): Promise<void> | void {
    if (this.resultActionFactories) {
      this.retired = true;
      const scopes = Array.from(this.resultScopes.values());
      this.resultScopes.clear();

      for (const scope of scopes) {
        if (scope instanceof ResultActionLifetime) {
          scope.release();
        }
      }

      return;
    }

    for (const scope of this.resultScopes.values()) {
      if (!(scope instanceof ResultActionLifetime)) {
        scope[Symbol.dispose]?.();
      }
    }

    this.resultScopes.clear();
  }
}

export function createDatabaseDataActions<TOptions, TResult extends IDatabaseDataResult>(
  provider: IServiceProvider | undefined,
  resultActionFactories?: ResultActionFactories,
): CreateDatabaseDataActions<TOptions, TResult> {
  return source => {
    const actions = new DatabaseDataActions(source, provider, resultActionFactories);

    return {
      actions,
      release: () => actions[Symbol.dispose](),
      getLifetime: resultActionFactories ? resultId => actions.getLifetime(resultId) : undefined,
    };
  };
}

function isActionSupportsFormat<TOptions, TResult extends IDatabaseDataResult>(
  action: IDatabaseDataActionClass<TOptions, TResult, IDatabaseDataAction<TOptions, TResult>> | IDatabaseDataAction<TOptions, TResult>,
  format: ResultDataFormat,
): boolean {
  if ('dataFormat' in action) {
    return !action.dataFormat || action.dataFormat.includes(format);
  }

  const constructor = action.constructor as IDatabaseDataActionClass<TOptions, TResult, IDatabaseDataAction<TOptions, TResult>>;

  return !constructor.dataFormat || constructor.dataFormat.includes(format);
}
