/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { UserInfo } from '@cloudbeaver/core-sdk';
import { Option } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

export interface IActiveUserRecord {
  readonly result: AsyncResult.AsyncResult<UserInfo | null, unknown>;
  readonly revision: number;
  readonly settled: number;
  readonly writing: boolean;
  readonly configurationReceipt: object | null;
}

export const emptyActiveUserRecord: IActiveUserRecord = {
  result: AsyncResult.initial(),
  revision: 0,
  settled: -1,
  writing: false,
  configurationReceipt: null,
};

export const activeUserRecord = Atom.make(emptyActiveUserRecord).pipe(Atom.keepAlive);
export const activeUserMetadataRevision = Atom.make(0).pipe(Atom.keepAlive);
export const activeIdentityRevision = Atom.make(0).pipe(Atom.keepAlive);
export const activeUserSnapshot = Atom.make(get => {
  const state = get(activeUserRecord);
  const value = AsyncResult.value(state.result);

  return {
    user: Option.getOrNull(value),
    loaded: Option.isSome(value),
    fresh: state.settled === state.revision && state.result._tag === 'Success' && !state.result.waiting,
    failed: state.settled === state.revision && state.result._tag === 'Failure' && !state.result.waiting,
    loading: state.result.waiting || state.writing,
    result: state.result,
  };
}).pipe(Atom.keepAlive);
