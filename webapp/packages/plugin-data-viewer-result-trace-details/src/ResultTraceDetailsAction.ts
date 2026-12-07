/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, makeObservable, observable, runInAction } from 'mobx';

import { injectable } from '@cloudbeaver/core-di';
import type { DynamicTraceProperty } from '@cloudbeaver/core-sdk';
import {
  DatabaseDataAction,
  type IDatabaseDataCacheAction,
  IDatabaseDataResult,
  IDatabaseDataSource,
  type IDatabaseResultSet,
  type IGridDataKey,
  isResultSetDataSource,
} from '@cloudbeaver/plugin-data-viewer';

import { DVResultTraceDetailsService } from './DVResultTraceDetailsService.js';

const RESULT_TRACE_DETAILS_CACHE_KEY = Symbol('@cache/ResultTraceDetails');
const FAKE_ELEMENT_KEY: IGridDataKey = {
  column: { index: Number.MAX_SAFE_INTEGER },
  row: { index: Number.MAX_SAFE_INTEGER, subIndex: Number.MAX_SAFE_INTEGER },
};

@injectable(() => [IDatabaseDataSource, IDatabaseDataResult, DVResultTraceDetailsService])
export class ResultTraceDetailsAction extends DatabaseDataAction<unknown, IDatabaseDataResult> {
  promise: Promise<void> | null = null;
  exception: Error | null = null;
  private revision = 0;
  private active = true;

  constructor(
    source: IDatabaseDataSource<unknown, IDatabaseDataResult>,
    result: IDatabaseDataResult,
    private readonly dvResultTraceDetailsService: DVResultTraceDetailsService,
  ) {
    super(source, result);
    makeObservable(this, {
      promise: observable.ref,
      exception: observable.ref,
      load: action,
    });
  }

  getTrace(cache: IDatabaseDataCacheAction | undefined): DynamicTraceProperty[] | undefined {
    return cache?.get(FAKE_ELEMENT_KEY, RESULT_TRACE_DETAILS_CACHE_KEY);
  }

  override afterResultUpdate(): void {
    this.revision++;
    runInAction(() => {
      this.exception = null;
    });
  }

  override dispose(): void {
    this.active = false;
    super.dispose();
  }

  load(result: IDatabaseResultSet, cache: IDatabaseDataCacheAction | undefined): Promise<void> {
    if (this.promise || !this.active || this.result !== result || !isResultSetDataSource(this.source)) {
      return this.promise ?? Promise.resolve();
    }

    const revision = this.revision;
    const owner = this.source.captureResultRead(result);
    const read =
      owner &&
      this.dvResultTraceDetailsService.captureRead(
        owner.variables,
        () => this.active && this.revision === revision && this.result === result && owner.isCurrent(),
      );

    if (!read?.isCurrent()) {
      this.exception = new Error('Result is not found');
      return Promise.resolve();
    }

    this.exception = null;
    const pending = Promise.resolve()
      .then(() => read.read())
      .then(({ trace }) => {
        if (read.isCurrent()) {
          cache?.set<DynamicTraceProperty[]>(
            FAKE_ELEMENT_KEY,
            RESULT_TRACE_DETAILS_CACHE_KEY,
            trace.map(({ name, value, description }) => ({ name, value: value ?? undefined, description: description ?? undefined })),
          );
        }
      })
      .catch(error => {
        if (read.isCurrent()) {
          runInAction(() => {
            this.exception = error instanceof Error ? error : new Error('Trace read failed', { cause: error });
          });
        }
      })
      .finally(() => {
        runInAction(() => {
          this.promise = null;
        });
      });

    this.promise = pending;

    return pending;
  }
}
