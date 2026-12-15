/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { describe, expect, it, vi } from 'vitest';

import { App } from '../../App.js';
import { Bootstrap, DIError, Disposable, Layer, PreloadBootstrap, createContainer, startContainer, type Inject, type Scope } from '../index.js';

describe('2-stage CloudBeaver Lifecycle, DAG-parallel load, and restart()', () => {
  it('keeps synchronous registrations through both stages of App.start()', async () => {
    const events: string[] = [];
    class Preload extends PreloadBootstrap {
      override register(): void {
        events.push('preload:register');
      }
      override load(): void {
        events.push('preload:load');
      }
    }
    class Main extends Bootstrap {
      override register(): void {
        events.push('main:register');
      }
      override load(): void {
        events.push('main:load');
      }
    }

    const app = new App([Layer.module(Preload, Main)]);
    app.ensureContainer().registerSync();
    expect(events).toEqual(['preload:register', 'main:register']);
    await app.start();
    expect(events).toEqual(['preload:register', 'main:register', 'preload:load', 'main:load']);
    app.unload();
  });

  it('completes all PreloadBootstrap phases before starting main Bootstrap phases and disposes LIFO', async () => {
    const events: string[] = [];

    class ConfigPreload extends PreloadBootstrap {
      config = '';

      override register(scope: Scope): void {
        events.push('preload:register');
        scope.onDispose(() => events.push('preload:scope-dispose'));
      }

      override async load(): Promise<void> {
        events.push('preload:load:start');
        await Promise.resolve();
        this.config = 'loaded-config';
        events.push('preload:load:end');
      }

      override dispose(): void {
        events.push('preload:dispose');
        super.dispose();
      }
    }

    class CoreBootstrap extends Bootstrap {
      static readonly deps = { preload: ConfigPreload } as const;
      constructor(readonly deps: Inject<typeof CoreBootstrap.deps>) {
        super();
      }

      override register(scope: Scope): void {
        // Preload stage already completely loaded!
        expect(this.deps.preload.config).toBe('loaded-config');
        events.push('main:register');
        scope.onDispose(() => events.push('main:scope-dispose'));
      }

      override load(): void {
        events.push('main:load');
      }

      override dispose(): void {
        events.push('main:dispose');
        super.dispose();
      }
    }

    const AppLayer = Layer.wire(Layer.fromClass(ConfigPreload), Layer.auto(CoreBootstrap));
    const container = await startContainer(AppLayer);

    expect(container.lifecycleStatus).toBe('ready');
    await container.disposeAsync();

    expect(events).toEqual([
      'preload:register',
      'preload:load:start',
      'preload:load:end',
      'main:register',
      'main:load',
      'main:scope-dispose',
      'preload:scope-dispose',
      'main:dispose',
      'preload:dispose',
    ]);
  });

  it('executes load() DAG-parallel by default: independent branches run concurrently while dependents await direct deps', async () => {
    const events: string[] = [];
    let resolveAuth!: () => void;
    let resolvePluginA!: () => void;
    let resolvePluginB!: () => void;

    class AuthBootstrap extends Bootstrap {
      override load(): Promise<void> {
        events.push('load:start:Auth');
        return new Promise(resolve => {
          resolveAuth = () => {
            events.push('load:end:Auth');
            resolve();
          };
        });
      }
    }

    class PluginABootstrap extends Bootstrap {
      static readonly deps = { auth: AuthBootstrap } as const;
      constructor(readonly deps: Inject<typeof PluginABootstrap.deps>) {
        super();
      }
      override load(): Promise<void> {
        events.push('load:start:PluginA');
        return new Promise(resolve => {
          resolvePluginA = () => {
            events.push('load:end:PluginA');
            resolve();
          };
        });
      }
    }

    class PluginBBootstrap extends Bootstrap {
      static readonly deps = { auth: AuthBootstrap } as const;
      constructor(readonly deps: Inject<typeof PluginBBootstrap.deps>) {
        super();
      }
      override load(): Promise<void> {
        events.push('load:start:PluginB');
        return new Promise(resolve => {
          resolvePluginB = () => {
            events.push('load:end:PluginB');
            resolve();
          };
        });
      }
    }

    class FeatureCBootstrap extends Bootstrap {
      static readonly deps = { pluginA: PluginABootstrap } as const;
      constructor(readonly deps: Inject<typeof FeatureCBootstrap.deps>) {
        super();
      }
      override load(): void {
        events.push('load:FeatureC');
      }
    }

    const AppLayer = Layer.wire(
      Layer.fromClass(AuthBootstrap),
      Layer.auto(PluginABootstrap),
      Layer.auto(PluginBBootstrap),
      Layer.auto(FeatureCBootstrap),
    );

    const container = createContainer(AppLayer);
    const startPromise = container.start(); // default loadStrategy: 'dag'

    // Flush microtasks for register phase
    await Promise.resolve();
    await Promise.resolve();

    // Only Auth should be loading right now
    expect(events).toEqual(['load:start:Auth']);

    // Finish Auth -> BOTH PluginA and PluginB start concurrently!
    resolveAuth();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(events).toEqual(['load:start:Auth', 'load:end:Auth', 'load:start:PluginA', 'load:start:PluginB']);

    // Finish PluginA (while PluginB is STILL pending!) -> FeatureC runs immediately!
    resolvePluginA();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(events).toContain('load:FeatureC');
    expect(events).not.toContain('load:end:PluginB');

    // Finish PluginB -> container becomes ready
    resolvePluginB();
    await startPromise;
    expect(container.lifecycleStatus).toBe('ready');
  });

  it('supports container.restart() rebuilding fresh service instances and re-running lifecycle', async () => {
    let instanceCounter = 0;
    const disposedIds: number[] = [];

    class SessionService extends Bootstrap {
      readonly id: number;
      loaded = false;

      constructor() {
        super();
        instanceCounter += 1;
        this.id = instanceCounter;
      }

      override load(): void {
        this.loaded = true;
      }

      override dispose(): void {
        disposedIds.push(this.id);
        super.dispose();
      }
    }

    const container = await startContainer(Layer.fromClass(SessionService));
    const first = container.get(SessionService);
    expect(first.id).toBe(1);
    expect(first.loaded).toBe(true);
    expect(container.generation).toBe(0);

    await container.restart();
    const second = container.get(SessionService);
    expect(second).not.toBe(first);
    expect(second.id).toBe(2);
    expect(second.loaded).toBe(true);
    expect(container.generation).toBe(1);
    expect(disposedIds).toEqual([1]);

    await container.disposeAsync();
    expect(disposedIds).toEqual([1, 2]);
  });

  it('rolls back acquired services on load() failure and rejects async registerSync()', async () => {
    const disposed = vi.fn();

    class Healthy extends Disposable {
      constructor() {
        super();
        this.addDisposer(disposed);
      }
    }

    class Failing extends Bootstrap {
      static readonly deps = { healthy: Healthy } as const;
      constructor(readonly deps: Inject<typeof Failing.deps>) {
        super();
      }
      override load(): Promise<void> {
        return Promise.reject(new Error('startup failed'));
      }
    }

    const container = createContainer(Layer.wire(Layer.fromClass(Healthy), Layer.auto(Failing)));
    await expect(container.start()).rejects.toThrow('startup failed');
    expect(container.lifecycleStatus).toBe('failed');
    expect(container.isDisposed).toBe(true);
    expect(disposed).toHaveBeenCalledTimes(1);

    class AsyncReg extends Bootstrap {
      override async register(): Promise<void> {
        await Promise.resolve();
      }
    }

    const syncContainer = createContainer(Layer.fromClass(AsyncReg));
    expect(() => syncContainer.registerSync()).toThrow(DIError);
  });

  it('supports isolated dynamic plugin lifecycle via child containers', async () => {
    const events: string[] = [];

    class Core extends Bootstrap {
      override register(): void {
        events.push('core:reg');
      }
      override dispose(): void {
        events.push('core:dispose');
      }
    }

    class LazyPlugin extends Bootstrap {
      static readonly deps = { core: Core } as const;
      constructor(readonly deps: Inject<typeof LazyPlugin.deps>) {
        super();
      }
      override register(): void {
        events.push('plugin:reg');
      }
      override load(): void {
        events.push('plugin:load');
      }
      override dispose(): void {
        events.push('plugin:dispose');
      }
    }

    const root = await startContainer(Layer.fromClass(Core));
    const child = root.createChild(Layer.auto(LazyPlugin));
    await child.start();
    await child.disposeAsync();

    expect(root.isDisposed).toBe(false);
    await root.disposeAsync();

    expect(events).toEqual(['core:reg', 'plugin:reg', 'plugin:load', 'plugin:dispose', 'core:dispose']);
  });
});
