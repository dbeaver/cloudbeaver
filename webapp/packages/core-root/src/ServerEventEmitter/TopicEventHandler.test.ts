/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Subject, tap } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { SyncExecutor } from '@cloudbeaver/core-executor';
import { CachedDataResource } from '@cloudbeaver/core-resource';

import type { IBaseServerEvent } from './IServerEventEmitter.js';
import { TopicEventHandler } from './TopicEventHandler.js';

class TestResource extends CachedDataResource<number> {
  protected loader(): number {
    return this.data;
  }
}

class TestTopic extends TopicEventHandler<IBaseServerEvent, IBaseServerEvent> {
  protected map(event: IBaseServerEvent): IBaseServerEvent {
    return event;
  }
}

function createTopic() {
  const events = new Subject<IBaseServerEvent>();
  const subscribe = vi.fn();
  const unsubscribe = vi.fn();
  const topic = new TestTopic('test', {
    onInit: new SyncExecutor(),
    multiplex: vi.fn().mockReturnValue(events.pipe(tap({ subscribe, unsubscribe }))),
    on: vi.fn(),
    onEvent: vi.fn(),
    emit: vi.fn(),
  });

  return { topic, events, subscribe, unsubscribe };
}

describe('TopicEventHandler subscriptions', () => {
  it('holds an open topic across resource uses without starting the subscription early', () => {
    const { topic, subscribe, unsubscribe } = createTopic();
    const resource = new TestResource(() => 0);
    const stop = topic.on(vi.fn(), undefined, undefined, resource);
    const hold = topic.holdSubscription();
    expect(subscribe).not.toHaveBeenCalled();

    const first = resource.useTracker.use(undefined);
    resource.useTracker.free(undefined, first);
    expect(unsubscribe).not.toHaveBeenCalled();

    const second = resource.useTracker.use(undefined);
    hold.unsubscribe();
    hold.unsubscribe();
    expect(subscribe).toHaveBeenCalledOnce();
    expect(unsubscribe).not.toHaveBeenCalled();

    resource.useTracker.free(undefined, second);
    expect(unsubscribe).toHaveBeenCalledOnce();
    stop();
  });

  it('continues delivering events to an operation after the last resource is released', () => {
    const { topic, events, subscribe, unsubscribe } = createTopic();
    const resource = new TestResource(() => 0);
    const stop = topic.on(vi.fn(), undefined, undefined, resource);
    const id = resource.useTracker.use(undefined);
    const receive = vi.fn();
    const listen = topic.onEvent('update', receive);
    const operation = topic.acquireSubscription();

    resource.useTracker.free(undefined, id);
    stop();
    events.next({ id: 'update' });

    expect(receive).toHaveBeenCalledOnce();
    expect(subscribe).toHaveBeenCalledOnce();
    expect(unsubscribe).not.toHaveBeenCalled();
    operation.unsubscribe();
    expect(unsubscribe).toHaveBeenCalledOnce();
    listen();
  });

  it('keeps the active resource connected when an inactive resource is removed', () => {
    const { topic, events, unsubscribe } = createTopic();
    const active = new TestResource(() => 0);
    const inactive = new TestResource(() => 0);
    const receive = vi.fn();
    const stop = topic.on(receive, undefined, undefined, active);
    const stopInactive = topic.on(vi.fn(), undefined, undefined, inactive);
    const id = active.useTracker.use(undefined);

    stopInactive();
    events.next({ id: 'update' });

    expect(receive).toHaveBeenCalledOnce();
    expect(unsubscribe).not.toHaveBeenCalled();
    active.useTracker.free(undefined, id);
    expect(unsubscribe).toHaveBeenCalledOnce();
    stop();
  });

  it('shares one subscription across listeners registered on an already active resource', () => {
    const { topic, subscribe, unsubscribe } = createTopic();
    const resource = new TestResource(() => 0);
    const id = resource.useTracker.use(undefined);
    const first = topic.on(vi.fn(), undefined, undefined, resource);
    const second = topic.onEvent('update', vi.fn(), undefined, resource);

    expect(subscribe).toHaveBeenCalledOnce();
    first();
    expect(unsubscribe).not.toHaveBeenCalled();
    second();
    expect(unsubscribe).toHaveBeenCalledOnce();
    resource.useTracker.free(undefined, id);
  });
});
