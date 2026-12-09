/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Effect, Exit, Scope } from 'effect';
import { action, makeObservable, observable, untracked } from 'mobx';

import type { AppEffectRuntime, SingleServiceType } from '@cloudbeaver/core-di';
import type { ResultDataFormat } from '@cloudbeaver/core-sdk';

import type { IDatabaseDataAction, IDatabaseDataActionClass } from './IDatabaseDataAction.js';
import type { IDatabaseDataActions } from './IDatabaseDataActions.js';
import type { IDatabaseDataResult } from './IDatabaseDataResult.js';
import type { IDatabaseDataSource } from './IDatabaseDataSource.js';
import type { ResultActionFactories } from './ResultActionFactory.js';
import { ResultActionScope } from './ResultActionScopes.js';

export class DatabaseDataActions<TOptions, TResult extends IDatabaseDataResult> implements IDatabaseDataActions<TOptions, TResult> {
  readonly registeredActions: Map<SingleServiceType<unknown>, SingleServiceType<unknown>[]>;
  private readonly resultScopes: Map<string, ResultActionScope>;
  private disposed = false;

  constructor(
    private readonly source: IDatabaseDataSource<TOptions, TResult>,
    private readonly factories: ResultActionFactories['Service'],
    private readonly runtime: Pick<AppEffectRuntime, 'runSync'>,
    private readonly sourceScope: Scope.Closeable,
  ) {
    this.registeredActions = new Map();
    this.resultScopes = new Map();

    makeObservable<this, 'resultScopes'>(this, {
      updateResults: action,
      resultScopes: observable.shallow,
    });

    runtime.runSync(
      Scope.addFinalizer(
        sourceScope,
        Effect.sync(
          action(() => {
            this.disposed = true;
            this.resultScopes.clear();
          }),
        ),
      ),
    );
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
    const possibleImplementations = this.registeredActions
      .get(service)
      ?.filter(action => isActionSupportsFormat(action as any, this.source.dataFormat));

    const impl = possibleImplementations?.[possibleImplementations.length - 1];

    if (!impl) {
      throw new Error(`Action ${service.name} not found for format ${this.source.dataFormat}`);
    }

    return impl as SingleServiceType<T>;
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

    const key = this.registeredActions.has(Action)
      ? this.getConstructor(Action as SingleServiceType<IDatabaseDataAction<TOptions, TResult>>)
      : Action;

    const create = this.factories.get(key);

    if (!create) {
      throw new Error(`Action ${Action.name} not found for format ${this.source.dataFormat}`);
    }

    const value = untracked(() =>
      this.runtime.runSync(
        scope.getOrCreate(key, () =>
          create({
            source: this.source,
            result,
            getAction: action => this.get(result, action),
          }),
        ),
      ),
    );

    if (implementation && !(value instanceof implementation)) {
      throw new Error(`Action ${Action.name} not found for format ${this.source.dataFormat}`);
    }

    return value as T;
  }

  updateResults(results: TResult[]): this {
    if (this.disposed) {
      return this;
    }

    const scopes = Array.from(this.resultScopes.entries()).filter(([key]) => !results.find(result => result.uniqueResultId === key));

    for (const [key, scope] of scopes) {
      this.resultScopes.delete(key);
      Effect.runSync(scope.close());
    }

    for (const result of results) {
      if (!this.resultScopes.has(result.uniqueResultId)) {
        this.resultScopes.set(result.uniqueResultId, this.runtime.runSync(ResultActionScope.open(this.sourceScope)));
      }
    }

    return this;
  }

  async dispose(): Promise<void> {
    if (this.disposed) {
      return;
    }

    this.disposed = true;
    // Closing a scope does not require the runtime context (it may already be shut down).
    await Effect.runPromise(Scope.close(this.sourceScope, Exit.void));
  }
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
