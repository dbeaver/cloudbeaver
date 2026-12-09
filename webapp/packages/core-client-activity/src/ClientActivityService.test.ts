/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Exit, Layer, ManagedRuntime, Scope } from 'effect';
import { TestClock } from 'effect/testing';
import { describe, expect, it, vi } from 'vitest';

import { ClientActivity, INACTIVE_PERIOD_TIME } from './ClientActivity.js';
import { ClientActivityService } from './ClientActivityService.js';

const halfPeriod = INACTIVE_PERIOD_TIME / 2;

describe('ClientActivity', () => {
  it('stays active until a full period passes after the latest activity', () =>
    Effect.runPromise(
      Effect.gen(function* checkLatestActivity() {
        const activity = yield* ClientActivity;
        const onChange = vi.fn();
        yield* activity.subscribe(active => Effect.sync(() => onChange(active)));

        expect(yield* activity.isActive).toBe(false);
        yield* activity.updateActivity();
        expect(yield* activity.isActive).toBe(true);

        yield* TestClock.adjust(halfPeriod);
        yield* activity.updateActivity();
        yield* TestClock.adjust(halfPeriod);
        expect(yield* activity.isActive).toBe(true);

        yield* TestClock.adjust(halfPeriod);
        expect(yield* activity.isActive).toBe(false);
        expect(onChange.mock.calls.map(([active]) => active)).toEqual([true, true, false]);
      }).pipe(Effect.scoped, Effect.provide(ClientActivity.layer), Effect.provide(TestClock.layer())),
    ));

  it('cancels the countdown on manual reset without emitting a second inactive event', () =>
    Effect.runPromise(
      Effect.gen(function* checkManualReset() {
        const activity = yield* ClientActivity;
        const onChange = vi.fn();
        yield* activity.subscribe(active => Effect.sync(() => onChange(active)));

        yield* activity.updateActivity();
        yield* activity.resetActivity();
        expect(yield* activity.isActive).toBe(false);

        yield* TestClock.adjust(INACTIVE_PERIOD_TIME);
        expect(onChange.mock.calls.map(([active]) => active)).toEqual([true, false]);
      }).pipe(Effect.scoped, Effect.provide(ClientActivity.layer), Effect.provide(TestClock.layer())),
    ));

  it('does not let the old countdown fire after closing its scope and starting a replacement', () =>
    Effect.runPromise(
      Effect.gen(function* checkScopeCleanup() {
        const parentScope = yield* Effect.scope;
        const oldScope = yield* Scope.fork(parentScope);
        const oldActivity = Context.get(yield* Layer.buildWithScope(ClientActivity.layer, oldScope), ClientActivity);
        yield* oldActivity.updateActivity();

        yield* TestClock.adjust(halfPeriod);
        yield* Scope.close(oldScope, Exit.void);

        const newActivity = Context.get(yield* Layer.build(ClientActivity.layer), ClientActivity);
        expect(yield* newActivity.isActive).toBe(false);
        yield* newActivity.updateActivity();

        yield* TestClock.adjust(halfPeriod);
        expect(yield* oldActivity.isActive).toBe(true);
        expect(yield* newActivity.isActive).toBe(true);

        yield* TestClock.adjust(halfPeriod);
        expect(yield* newActivity.isActive).toBe(false);
      }).pipe(Effect.scoped, Effect.provide(TestClock.layer())),
    ));
});

describe('ClientActivityService adapter', () => {
  it('projects a substituted Effect service into the synchronous API', async () => {
    const listeners = new Set<(active: boolean) => Effect.Effect<void>>();
    const updateActivity = vi.fn(() => Effect.forEach(listeners, listener => listener(true), { discard: true }));

    const fakeActivity = Layer.succeed(ClientActivity, {
      isActive: Effect.succeed(false),
      updateActivity,
      resetActivity: () => Effect.void,
      subscribe: listener =>
        Effect.acquireRelease(
          Effect.sync(() => {
            listeners.add(listener);
          }),
          () =>
            Effect.sync(() => {
              listeners.delete(listener);
            }),
        ),
    });

    await using runtime = ManagedRuntime.make(fakeActivity);
    const adapter = new ClientActivityService(runtime, runtime.runSync(ClientActivity));
    const onChange = vi.spyOn(adapter.onActiveStateChange, 'execute');

    expect(adapter.isActive).toBe(false);
    adapter.updateActivity();
    expect(adapter.isActive).toBe(true);
    expect(onChange).toHaveBeenCalledExactlyOnceWith(true);

    adapter[Symbol.dispose]();
    await runtime.dispose();
    expect(listeners.size).toBe(0);
    adapter.updateActivity();
    expect(updateActivity).toHaveBeenCalledTimes(1);
  });
});
