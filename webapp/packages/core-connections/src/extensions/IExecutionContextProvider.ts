/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createExtension, type IExtension, isExtension } from '@cloudbeaver/core-extensions';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';

import type { IConnectionExecutionContextInfo } from '../ConnectionExecutionContext/ExecutionContextInfo.js';

const EXECUTION_CONTEXT_PROVIDER_SYMBOL = Symbol('@extension/ExecutionContextProvider');

export type ExecutionContextSubscription = (session: EffectSession, listener: () => void) => () => void;

export type IExecutionContextProvider<T = never> = ((context: T) => IConnectionExecutionContextInfo | undefined) & {
  readonly observation?: (context: T) => ExecutionContextSubscription;
};

export function executionContextProvider<T>(
  provider: IExecutionContextProvider<T>,
  observation?: IExecutionContextProvider<T>['observation'],
): IExtension<T> {
  return createExtension<T>(observation ? Object.assign(provider, { observation }) : provider, EXECUTION_CONTEXT_PROVIDER_SYMBOL);
}

export function isExecutionContextProvider<T>(obj: IExtension<T>): obj is IExecutionContextProvider<T> & IExtension<T> {
  return isExtension(obj, EXECUTION_CONTEXT_PROVIDER_SYMBOL);
}
