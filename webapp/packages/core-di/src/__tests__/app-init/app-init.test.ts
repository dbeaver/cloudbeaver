/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { expect, test, vi } from 'vitest';

import { App } from '../../App.js';
import { Bootstrap } from '../../Bootstrap.js';
import { LegacyServices } from '../../LegacyServices.js';
import { TestBootstrap } from './TestBootstrap.js';
import { TestService } from './TestService.js';
import testModule from './module.js';

test('App Initialization', async () => {
  const app = new App([testModule]);

  await (app as any).registerServices();
  const serviceProvider = app.getServiceProvider()!;

  const service = serviceProvider.getService(TestService);
  const bootstrap = serviceProvider.getService(TestBootstrap);

  expect(service).toBeInstanceOf(TestService);
  expect(service.sum(1, 2)).toBe(3);

  expect(bootstrap.loaded).toBe(false);
  expect(bootstrap.sum).toBe(0);
  expect(bootstrap.registered).toBe(false);

  await (app as any).initializeServices();
  expect(bootstrap.loaded).toBe(false);
  expect(bootstrap.registered).toBe(true);

  await (app as any).loadServices();
  expect(bootstrap.loaded).toBe(true);
  expect(bootstrap.sum).toBe(3);
});

const RootService = Context.Service<{ readonly id: number }>('core-di/tests/RootService');
const SharedService = Context.Service<{ readonly id: number }>('core-di/tests/SharedService');

test('allows an Effect service to call an existing app service without creating a second instance', async () => {
  const LegacyTestService = Context.Service<{ readonly get: Effect.Effect<TestService> }>('core-di/tests/LegacyTestService');
  const app = new App([
    testModule,
    {
      name: 'test-legacy-bridge',
      configure() {},
      effectLayer: Layer.effect(
        LegacyTestService,
        Effect.map(LegacyServices, legacy => ({ get: Effect.sync(() => legacy.getService(TestService)) })),
      ),
    },
  ]);

  try {
    await app.start();
    const service = app.getEffectService(LegacyTestService);

    expect(app.getEffectRuntime().runSync(service.get)).toBe(app.getServiceProvider()?.getService(TestService));
  } finally {
    await app.unload();
  }
});

test('shares module layers and awaits root scope disposal before restarting', async () => {
  const releaseStarted = Promise.withResolvers<void>();
  const finishRelease = Promise.withResolvers<void>();
  const phases: string[] = [];
  let acquisitions = 0;

  const rootLayer = Layer.effect(
    RootService,
    Effect.acquireRelease(
      Effect.sync(() => ({ id: ++acquisitions })),
      ({ id }) =>
        Effect.promise(async () => {
          if (id === 1) {
            releaseStarted.resolve();
            await finishRelease.promise;
          }
        }),
    ),
  );

  const app = new App([
    testModule,
    { name: 'test-root-layer', configure() {}, effectLayer: rootLayer },
    { name: 'test-shared-layer', configure() {}, effectLayer: Layer.effect(SharedService, RootService).pipe(Layer.provide(rootLayer)) },
  ]);

  app.onStart.addHandler(({ preload }) => {
    phases.push(preload ? 'preload' : 'load');
  });

  try {
    await app.start();
    expect(phases).toEqual(['preload', 'load']);
    expect(app.getEffectService(SharedService)).toBe(app.getEffectService(RootService));
    expect(acquisitions).toBe(1);

    const restarted = app.restart();

    try {
      await Promise.race([releaseStarted.promise, restarted]);
      expect(app.getServiceProvider()).toBeNull();
      expect(acquisitions).toBe(1);
    } finally {
      finishRelease.resolve();
      await restarted;
    }

    expect(phases).toEqual(['preload', 'load', 'preload', 'load']);
    expect(app.getEffectService(RootService).id).toBe(2);
  } finally {
    await app.unload();
  }
});

test('cleans up an acquired layer when a dependent layer fails during startup', async () => {
  const release = vi.fn();
  const rootLayer = Layer.effect(
    RootService,
    Effect.acquireRelease(Effect.succeed({ id: 1 }), () => Effect.sync(release)),
  );

  const brokenLayer = Layer.effectDiscard(RootService.pipe(Effect.andThen(Effect.fail(new Error('test startup failure'))))).pipe(
    Layer.provide(rootLayer),
  );

  const app = new App([testModule, { name: 'test-broken-layer', configure() {}, effectLayer: brokenLayer }]);

  await expect(app.start()).rejects.toThrow('test startup failure');
  expect(release).toHaveBeenCalledOnce();
  expect(app.getServiceProvider()).toBeNull();
  expect(() => app.getEffectRuntime()).toThrow('not initialized');
});

test('disposes the app runtime when a legacy bootstrap fails', async () => {
  const release = vi.fn();

  class FailingBootstrap extends Bootstrap {
    override load(): never {
      throw new Error('test bootstrap failure');
    }
  }

  const app = new App([
    testModule,
    {
      name: 'test-failing-bootstrap',
      effectLayer: Layer.effect(
        RootService,
        Effect.acquireRelease(Effect.succeed({ id: 1 }), () => Effect.sync(release)),
      ),
      configure(services) {
        services.addSingleton(Bootstrap, new FailingBootstrap());
      },
    },
  ]);

  await expect(app.start()).rejects.toThrow('test bootstrap failure');
  expect(release).toHaveBeenCalledOnce();
  expect(app.getServiceProvider()).toBeNull();
  expect(() => app.getEffectRuntime()).toThrow('not initialized');
});
