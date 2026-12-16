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
import type { IDatabaseDataActions } from './IDatabaseDataActions.js';
import { IDatabaseDataResult } from './IDatabaseDataResult.js';
import { IDatabaseDataSource } from './IDatabaseDataSource.js';
import { Container, Disposable, formatServiceId, Layer, type ServiceId, inject } from '@cloudbeaver/core-di';

interface IResultScope<TResult> {
  readonly container: Container<any>;
  result: TResult;
}

export class DatabaseDataActions<TOptions, TResult extends IDatabaseDataResult>
  extends Disposable
  implements IDatabaseDataActions<TOptions, TResult>
{
  private readonly source = inject(IDatabaseDataSource) as unknown as IDatabaseDataSource<TOptions, TResult>;
  private readonly serviceProvider: Container<any> = inject(Container);

  readonly registeredActions: Map<ServiceId<unknown>, ServiceId<unknown>[]>;
  private resultScopes: Map<string, IResultScope<TResult>>;

  constructor() {
    super();

    this.registeredActions = new Map();
    this.resultScopes = new Map();

    makeObservable<this, 'resultScopes'>(this, {
      updateResults: action,
      resultScopes: observable.shallow,
    });
  }

  registerAction<T>(service: ServiceId<any>, implementation: ServiceId<T>): this {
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

  unregisterAction<T>(service: ServiceId<any>, implementation: ServiceId<T>): this {
    const implementations = this.registeredActions.get(service);

    if (implementations) {
      const index = implementations.indexOf(implementation);

      if (index !== -1) {
        implementations.splice(index, 1);
      }
    }

    return this;
  }

  getConstructor<T extends IDatabaseDataAction<TOptions, TResult>>(service: ServiceId<T>): ServiceId<T> {
    const possibleImplementations = this.registeredActions
      .get(service)
      ?.filter(action => isActionSupportsFormat(action as any, this.source.dataFormat));

    const impl = possibleImplementations?.[possibleImplementations.length - 1];

    if (!impl) {
      throw new Error(`Action ${formatServiceId(service)} not found for format ${this.source.dataFormat}`);
    }

    return impl as ServiceId<T>;
  }

  tryGet<T>(result: TResult, Action: ServiceId<T>): T | undefined;
  tryGet<T>(result: TResult, Action: ServiceId<unknown>, implementation: ServiceId<T>): T | undefined;
  tryGet<T>(result: TResult, Action: ServiceId<T>, implementation?: ServiceId<unknown>): T | undefined {
    try {
      return this.get(result, Action, implementation!) as T;
    } catch {
      return undefined;
    }
  }

  get<T>(result: TResult, Action: ServiceId<T>): T;
  get<T>(result: TResult, Action: ServiceId<unknown>, implementation: ServiceId<T>): T;
  get<T>(result: TResult, Action: ServiceId<T>, implementation?: ServiceId<unknown>): T {
    const scope = this.resultScopes.get(result.uniqueResultId);

    if (!scope) {
      throw new Error(`Result ${result.uniqueResultId} not found in the source`);
    }

    const value = untracked(() => scope.container.getUnsafe(Action));

    if (implementation && typeof implementation === 'function' && !(value instanceof implementation)) {
      throw new Error(`Action ${formatServiceId(Action)} not found for format ${this.source.dataFormat}`);
    }

    return value;
  }

  updateResults(results: TResult[]): this {
    const scopes = Array.from(this.resultScopes.entries()).filter(([key]) => !results.find(result => result.uniqueResultId === key));

    for (const [key, scope] of scopes) {
      scope.container.dispose();
      this.resultScopes.delete(key);
    }

    for (const result of results) {
      const existing = this.resultScopes.get(result.uniqueResultId);

      if (existing) {
        existing.result = result;
        continue;
      }

      const scope: IResultScope<TResult> = {
        result,
        container: this.serviceProvider.createChildUnsafe(Layer.external(IDatabaseDataResult, () => scope.result)),
      };

      this.resultScopes.set(result.uniqueResultId, scope);
    }

    return this;
  }

  override dispose(): Promise<void> | void {
    for (const scope of this.resultScopes.values()) {
      scope.container.dispose();
    }

    this.resultScopes.clear();
    super.dispose();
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
