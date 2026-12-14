/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { describe, expect, test, vi } from 'vitest';

import { TaskScheduler } from '@cloudbeaver/core-executor';
import { AsyncTask } from '@cloudbeaver/core-root';
import type { SqlExecuteInfo } from '@cloudbeaver/core-sdk';

import { SqlQueryExecution } from './SqlQueryExecution.js';

const emptyResult: SqlExecuteInfo = { duration: 0, results: [] };

function startQuery() {
  const cancel = vi.fn<(id: string) => Promise<void>>().mockResolvedValue(undefined);
  const task = new AsyncTask(() => Promise.resolve({ id: 'query', running: true }), cancel);
  const scheduler = new TaskScheduler();
  const result = Promise.withResolvers<SqlExecuteInfo>();
  const scheduled = scheduler.schedule(undefined, async () => {
    await task.run();
    await task.promise;

    return result.promise;
  });

  const query = new SqlQueryExecution(task, scheduled);
  const finish = () => task.updateInfoAsync(() => Promise.resolve({ id: 'query', running: false }));

  return { query, task, cancel, finish, result, scheduler };
}

describe('SqlQueryExecution', () => {
  test('keeps cancellation visible to the script and waits for the final result', async () => {
    const { query, task, cancel, finish, result, scheduler } = startQuery();
    const closed = vi.fn();
    const closing = query.cancelAndWait().then(closed);
    await task.run();
    await vi.waitFor(() => expect(cancel).toHaveBeenCalledWith('query'));
    await finish();
    expect(closed).not.toHaveBeenCalled();
    result.resolve(emptyResult);
    await closing;
    expect(query.cancelled).toBe(true);
    expect(await query.result).toBeNull();
    expect(scheduler.executing).toBe(false);
  });

  test('retries a rejected cancellation without losing the running task', async () => {
    const { query, cancel, finish, result } = startQuery();
    cancel.mockRejectedValueOnce(new Error('offline'));
    await expect(query.cancelAndWait()).rejects.toThrow('offline');
    expect(query.cancelled).toBe(false);
    await query.cancel();
    expect(cancel).toHaveBeenCalledTimes(2);
    await finish();
    result.resolve(emptyResult);
    expect(await query.result).toBeNull();
  });

  test('stops the script without cancelling a finished server task during result fetch', async () => {
    const { query, task, cancel, finish, result } = startQuery();
    await task.run();
    await finish();
    const closing = query.cancelAndWait();
    result.resolve(emptyResult);
    await closing;
    expect(cancel).not.toHaveBeenCalled();
    expect(query.cancelled).toBe(true);
  });

  test('keeps an ordinary empty result distinct from a cancelled refresh', async () => {
    const { query, task, finish, result } = startQuery();
    await task.run();
    await finish();
    result.resolve(emptyResult);
    expect(await query.result).toBe(emptyResult);
    expect(query.cancelled).toBe(false);
  });

  test('cancels a queued query without cancelling the preceding operation', async () => {
    const scheduler = new TaskScheduler(() => true);
    const previous = Promise.withResolvers<void>();
    const running = scheduler.schedule(undefined, () => previous.promise);
    const execute = vi.fn(() => Promise.resolve(emptyResult));
    const task = new AsyncTask(() => Promise.resolve({ id: 'queued', running: true }), vi.fn());
    const query = new SqlQueryExecution(task, scheduler.schedule(undefined, execute));
    await query.cancelAndWait();
    expect(query.cancelled).toBe(true);
    expect(running.cancelled).toBe(false);
    previous.resolve();
    await running;
    expect(execute).not.toHaveBeenCalled();
  });

  test('propagates genuine failures when cancellation races with execution', async () => {
    const { query, finish, result } = startQuery();
    await query.cancel();
    await finish();
    result.reject(new Error('execution failed'));
    await expect(query.result).rejects.toThrow('execution failed');
  });
});
