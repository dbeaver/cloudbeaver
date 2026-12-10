/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createService, type ServiceId } from '@cloudbeaver/core-di';
import type { IDatabaseDataAction } from './IDatabaseDataAction.js';
import type { IDatabaseDataResult } from './IDatabaseDataResult.js';

export interface IDatabaseDataActions<TOptions, TResult extends IDatabaseDataResult> {
  getConstructor<T extends IDatabaseDataAction<TOptions, TResult>>(service: ServiceId<T>): ServiceId<T>;
  tryGet<T>(result: TResult, action: ServiceId<T>): T | undefined;
  tryGet<T>(result: TResult, action: ServiceId<unknown>, implementation: ServiceId<T>): T | undefined;
  get<T>(result: TResult, action: ServiceId<T>): T;
  get<T>(result: TResult, action: ServiceId<unknown>, implementation: ServiceId<T>): T;

  updateResults(results: TResult[]): this;
  registerAction<T>(service: ServiceId<any>, implementation: ServiceId<T>): this;
  unregisterAction<T>(service: ServiceId<any>, implementation: ServiceId<T>): void;
}

export const IDatabaseDataActions = createService<IDatabaseDataActions<any, any>>('IDatabaseDataActions');
