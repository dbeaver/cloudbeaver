/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createExtension, type IExtension, isExtension } from '@cloudbeaver/core-extensions';

import type { IConnectionInfoParams } from '../CONNECTION_INFO_PARAM_SCHEMA.js';

const connectionProviderSymbol = Symbol('@extension/ConnectionProvider');

interface IConnectionProviderObservation<T> {
  getSnapshot: (context: T) => unknown;
  subscribe: (context: T, listener: () => void) => () => void;
}

export type IConnectionProvider<T = never> = ((context: T) => IConnectionInfoParams | undefined) & {
  readonly observation?: IConnectionProviderObservation<T>;
};

export function connectionProvider<T>(provider: IConnectionProvider<T>, observation?: IConnectionProviderObservation<T>): IExtension<T> {
  return createExtension<T>(observation ? Object.assign(provider, { observation }) : provider, connectionProviderSymbol);
}

export function isConnectionProvider<T>(obj: IExtension<T>): obj is IConnectionProvider<T> & IExtension<T> {
  return isExtension(obj, connectionProviderSymbol);
}
