/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Executor, type IExecutor } from '@cloudbeaver/core-executor';
import { Context, Effect, Layer, ManagedRuntime, Option, type Scope } from 'effect';

import { Bootstrap } from './Bootstrap.js';
import { Dependency } from './Dependency.js';
import type { IServiceProvider } from './IServiceProvider.js';
import { ModuleRegistry, type IModule } from './injectable.js';
import { IPreloadService } from './IPreloadService.js';
import { LegacyServices } from './LegacyServices.js';
import { type EffectServiceProvider, ServiceBindings } from './ServiceBindings.js';

export interface IStartData {
  restart: boolean;
  preload: boolean;
}

export type AppEffectRuntime = Pick<ManagedRuntime.ManagedRuntime<never, unknown>, 'runSync' | 'runPromise'> & { readonly scope: Scope.Scope };

/** Use only at synchronous or Promise API boundaries, after the layers have been built. */
export class AppRuntime extends Context.Service<AppRuntime, AppEffectRuntime>()('@cloudbeaver/core-di/AppRuntime') {}

export class AppRestart extends Context.Service<AppRestart, { readonly restart: () => Promise<void> }>()('@cloudbeaver/core-di/AppRestart') {}

export class App {
  readonly onStart: IExecutor<IStartData>;
  private readonly modules: IModule[];

  private serviceProvider: EffectServiceProvider | null = null;
  private effectRuntime: ManagedRuntime.ManagedRuntime<never, unknown> | null = null;
  private unloading: Promise<void> | null = null;

  constructor(plugins: IModule[] = []) {
    this.modules = plugins;
    this.onStart = new Executor<IStartData>(undefined, () => true);
    this.onStart.addHandler(async ({ restart, preload }) => {
      if (preload && restart) {
        await this.unload();
      } else if (this.unloading) {
        await this.unloading;
      }

      await this.registerServices();
      await this.initializeServices(preload);
      await this.loadServices(preload);
    });
  }

  async start(restart = false): Promise<void> {
    try {
      await this.onStart.execute({ preload: true, restart });
      await this.onStart.execute({ preload: false, restart });
    } catch (error) {
      try {
        await this.unload();
      } catch (cleanupError) {
        throw new AggregateError([error, cleanupError], 'App startup and cleanup failed');
      }

      throw error;
    }
  }

  async restart(): Promise<void> {
    await this.start(true);
  }

  async unload(): Promise<void> {
    if (this.unloading) {
      return this.unloading;
    }

    const { serviceProvider, effectRuntime } = this;
    this.serviceProvider = null;
    this.effectRuntime = null;

    this.unloading = Promise.resolve().then(async () => {
      try {
        await serviceProvider?.close();
      } finally {
        await effectRuntime?.dispose();
      }
    });

    try {
      await this.unloading;
    } finally {
      this.unloading = null;
    }
  }

  addModule(module: IModule): void {
    this.modules.push(module);
  }

  getServiceProvider(): IServiceProvider | null {
    return this.serviceProvider;
  }

  /** Execution boundary for legacy adapters. App owns disposal of the runtime and scope. */
  getEffectRuntime(): AppEffectRuntime {
    if (!this.effectRuntime) {
      throw new Error('App Effect runtime is not initialized');
    }

    return this.effectRuntime;
  }

  getEffectService<I, S>(key: Context.Key<I, S>): S {
    return Option.getOrThrowWith(this.getEffectRuntime().runSync(Effect.serviceOption(key)), () => new Error(`Missing Effect service: ${key.key}`));
  }

  // first phase register all dependencies
  private async registerServices(): Promise<void> {
    if (this.serviceProvider) {
      return;
    }

    const builder = new ServiceBindings().addSingleton(App, this);
    const requiredModules = new Set(ModuleRegistry);
    const modulesToLoad: IModule[] = this.modules.length > 0 ? [...this.modules] : [...requiredModules];
    const layers: Layer.Layer<never, unknown, LegacyServices | AppRestart | AppRuntime>[] = [];

    for (const module of modulesToLoad) {
      await module.configure(builder);
      requiredModules.delete(module);

      if (module.effectLayer) {
        layers.push(module.effectLayer);
      }
    }

    if (requiredModules.size > 0) {
      console.warn(
        'Some required modules were not added to the application: ',
        [...requiredModules].map(m => m.name).sort((a, b) => a.localeCompare(b)),
      );
    }

    const serviceProvider = builder.build();
    this.serviceProvider = serviceProvider;

    const [firstLayer, ...otherLayers] = layers;

    if (firstLayer) {
      const legacyBridge = LegacyServices.of({ getService: serviceProvider.getService.bind(serviceProvider) });
      const appServices = Layer.merge(
        Layer.merge(Layer.succeed(LegacyServices, legacyBridge), Layer.succeed(AppRestart, { restart: () => this.restart() })),
        Layer.sync(AppRuntime, () => runtime),
      );
      const layer = Layer.mergeAll(firstLayer, ...otherLayers).pipe(Layer.provide(appServices));
      const runtime: ManagedRuntime.ManagedRuntime<never, unknown> = ManagedRuntime.make(layer);
      this.effectRuntime = runtime;
      await runtime.context();
    }
  }

  private async initializeServices(preload: boolean): Promise<void> {
    if (!this.serviceProvider) {
      throw new Error('Service provider is not initialized');
    }

    if (preload) {
      for (const service of this.serviceProvider.getServices(IPreloadService)) {
        await service.register?.();
      }
    } else {
      for (const service of this.serviceProvider.getServices(Bootstrap)) {
        await service.register();
      }

      this.serviceProvider.getServices(Dependency);
    }
  }

  private async loadServices(preload: boolean): Promise<void> {
    if (!this.serviceProvider) {
      throw new Error('Service provider is not initialized');
    }

    if (preload) {
      for (const service of this.serviceProvider.getServices(IPreloadService)) {
        await service.load?.();
      }
    } else {
      for (const service of this.serviceProvider.getServices(Bootstrap)) {
        await service.load();
      }
    }
  }
}
