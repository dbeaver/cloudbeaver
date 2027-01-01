/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Subject, tap } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GraphQLService, type WsAsyncTaskInfo } from '@cloudbeaver/core-sdk';

import { ServerEventId, SessionEventSource } from '../SessionEventSource.js';
import { SessionExpireService } from '../SessionExpireService.js';
import { AsyncTaskInfoEventHandler } from './AsyncTaskInfoEventHandler.js';
import { AsyncTaskInfoService } from './AsyncTaskInfoService.js';

function createService() {
  const environment = { gqlEndpoint: 'http://localhost/api/gql', wsEndpoint: 'ws://localhost/api/ws' };
  const graphql = new GraphQLService(environment);
  const getInfo = vi
    .spyOn(graphql.sdk, 'getAsyncTaskInfo')
    .mockImplementation(({ taskId }) => Promise.resolve({ taskInfo: { id: taskId, running: false } }));

  const source = new SessionEventSource(new SessionExpireService(graphql), environment);
  const events = new Subject<WsAsyncTaskInfo>();
  const subscribe = vi.fn();
  const unsubscribe = vi.fn();
  vi.spyOn(source, 'multiplex').mockReturnValue(events.pipe(tap({ subscribe, unsubscribe })));

  const service = new AsyncTaskInfoService(graphql, new AsyncTaskInfoEventHandler(source));

  function finish(taskId: string) {
    events.next({ id: ServerEventId.CbSessionTaskInfoUpdated, taskId, running: false });
  }

  async function runTask(id: string) {
    const task = service.create(() => Promise.resolve({ id, running: true }));
    await task.run();
    finish(id);
    await task.promise;
    await service.remove(task.id);
  }

  return { service, events, finish, getInfo, runTask, subscribe, unsubscribe };
}

describe('AsyncTaskInfoService subscriptions', () => {
  let fixture: ReturnType<typeof createService>;

  beforeEach(() => {
    vi.stubGlobal('_ROOT_URI_', '{ROOT_URI}');
    fixture = createService();
  });

  afterEach(() => {
    fixture.service.dispose();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('keeps one subscription across a long sequence and reconnects for the next operation', async () => {
    const { service, subscribe, unsubscribe, runTask } = fixture;

    await service.runTaskSequence(async () => {
      expect(subscribe).not.toHaveBeenCalled();

      for (let i = 0; i < 3_980; i++) {
        await runTask(String(i));
      }

      expect(subscribe).toHaveBeenCalledOnce();
      expect(unsubscribe).not.toHaveBeenCalled();
    });

    expect(unsubscribe).toHaveBeenCalledOnce();

    await runTask('standalone');
    expect(subscribe).toHaveBeenCalledTimes(2);
    expect(unsubscribe).toHaveBeenCalledTimes(2);
  });

  it('keeps an overlapping sequence subscribed when the first sequence fails', async () => {
    const { service, runTask, subscribe, unsubscribe } = fixture;
    const first = service.runTaskSequence(async () => {
      await runTask('first');
      throw new Error('Interrupted');
    });

    await service.runTaskSequence(async () => {
      await expect(first).rejects.toThrow('Interrupted');
      expect(unsubscribe).not.toHaveBeenCalled();

      await runTask('second');
      expect(subscribe).toHaveBeenCalledOnce();
      expect(unsubscribe).not.toHaveBeenCalled();
    });

    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('continues receiving completion events for an unrelated task after the script ends', async () => {
    const { service, runTask, subscribe, unsubscribe, finish } = fixture;
    const other = service.create(() => Promise.resolve({ id: 'other', running: true }));
    await other.run();
    await service.runTaskSequence(() => runTask('script'));

    expect(unsubscribe).not.toHaveBeenCalled();
    finish('other');
    await expect(other.promise).resolves.toMatchObject({ id: 'other', running: false });
    await service.remove(other.id);
    expect(subscribe).toHaveBeenCalledOnce();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('handles an early completion while the next task is still initializing', async () => {
    vi.useFakeTimers();
    const { service, finish, runTask, getInfo } = fixture;

    await service.runTaskSequence(async () => {
      await runTask('first');
      const task = service.create(() => {
        finish('second');
        return Promise.resolve({ id: 'second', running: true });
      });

      const result = service.run(task);
      await vi.runAllTimersAsync();

      expect(getInfo).toHaveBeenCalledWith({ taskId: 'second', removeOnFinish: false });
      await expect(result).resolves.toMatchObject({ id: 'second', running: false });
      await service.remove(task.id);
    });
  });

  it.each(['before', 'after'])('discards unmatched events received %s the last task is removed', async timing => {
    const { service, events } = fixture;

    await service.runTaskSequence(async () => {
      const first = service.create(() => Promise.resolve({ id: 'first', running: false }));
      const progress = () => events.next({ id: ServerEventId.CbSessionTaskInfoUpdated, taskId: 'next', running: true, statusName: 'stale' });

      if (timing === 'before') {
        progress();
      }

      await service.run(first);
      await service.remove(first.id);

      if (timing === 'after') {
        progress();
      }

      const next = service.create(() => Promise.resolve({ id: 'next', running: false, status: 'done' }));
      await service.run(next);
      expect(next.info?.status).toBe('done');
      await service.remove(next.id);
    });
  });

  it('waits for a delayed completion without polling or resubmitting the task', async () => {
    vi.useFakeTimers();
    const { service, finish, getInfo } = fixture;

    const info = await service.runTaskSequence(async () => {
      const start = vi.fn().mockResolvedValue({ id: 'slow', running: true });
      const task = service.create(start);
      const result = service.run(task);

      await vi.advanceTimersByTimeAsync(60_000);
      expect(task.pending).toBe(true);
      expect(getInfo).not.toHaveBeenCalled();
      expect(start).toHaveBeenCalledOnce();

      finish('slow');
      const taskInfo = await result;
      expect(getInfo).toHaveBeenCalledOnce();
      await service.remove(task.id);

      return taskInfo;
    });

    expect(info).toMatchObject({ id: 'slow', running: false });
  });

  it('disconnects on disposal even if a script still holds the subscription', async () => {
    const { service, unsubscribe, runTask } = fixture;

    await service.runTaskSequence(async () => {
      await runTask('first');

      service.dispose();
      expect(unsubscribe).toHaveBeenCalledOnce();
    });

    expect(unsubscribe).toHaveBeenCalledOnce();
  });
});
