/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Executor, type IExecutor } from '@cloudbeaver/core-executor';
import { Context } from 'effect';

import { Bootstrap } from './Bootstrap.js';
import { Dependency } from './Dependency.js';
import { IServiceProvider } from './IServiceProvider.js';
import { all, ModuleRegistry, ServiceContainerBuilder, type IModule } from '@wroud/di';
import { IPreloadService } from './IPreloadService.js';

export interface IStartData {
  restart: boolean;
  preload: boolean;
}

type DisposeApplication = () => void | Promise<void>;
type ApplicationPreload = readonly (IPreloadService & { preloadId: string })[];
type ApplicationBootstrap = Pick<Bootstrap, 'register' | 'load'>;
export type ApplicationServices = Context.Context<never>;
type ResolveBootstrap = (services: ApplicationServices) => ApplicationBootstrap;
type RunPlugins = (plugins: readonly ApplicationBootstrap[], phase: 'register' | 'load', startup?: AbortSignal) => Promise<void>;
type ApplicationStartup =
  | void
  | ApplicationPreload
  | {
      preload: ApplicationPreload | undefined;
      bootstrapTail: ResolveBootstrap | undefined;
      runPlugins?: RunPlugins;
      services?: Context.Context<never>;
    };

type ApplicationRegistration = () => undefined;
export type RegisterAfterBootstrap = (activate: ApplicationRegistration) => void;
export type RegisterBootstrapSlot = (resolve: ResolveBootstrap) => void;

interface IBootstrapSlot {
  readonly legacyCount: number;
  readonly resolve: () => ApplicationBootstrap;
}

interface IStartupModule extends IModule {
  configure(
    serviceCollection: Parameters<IModule['configure']>[0],
    registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: Context.Context<never>,
  ): ReturnType<IModule['configure']>;
}

export class App {
  readonly onStart: IExecutor<IStartData>;
  private readonly modules: IStartupModule[];

  private builder: ServiceContainerBuilder | null;
  private serviceProvider: IServiceProvider | null;
  private disposeComposition?: DisposeApplication;
  private retireComposition?: DisposeApplication;
  private preloadSequence?: readonly IPreloadService[];
  private resolveBootstrapTail?: () => ApplicationBootstrap;
  private runPlugins?: RunPlugins;
  private pluginSequence?: readonly ApplicationBootstrap[];
  private bootstrapSlots: readonly IBootstrapSlot[] = [];
  private postRegisterSequence?: readonly ApplicationRegistration[];
  private startup?: AbortController;
  private readonly pendingStartups = new Set<AbortController>();
  private lifecycle = Promise.resolve();

  constructor(
    plugins: IModule[] = [],
    private readonly composition?: {
      readonly orderedRegistrations?: 'native';
      configure(
        builder: ServiceContainerBuilder,
        own: (dispose: DisposeApplication, retire?: DisposeApplication) => void,
        signal?: AbortSignal,
      ): ApplicationStartup | Promise<ApplicationStartup>;
    },
  ) {
    this.modules = plugins;
    this.onStart = new Executor<IStartData>(undefined, () => true);
    this.serviceProvider = null;
    this.builder = null;

    this.onStart.addHandler(async ({ restart, preload }) => {
      if (preload && restart) {
        await this.unloadGeneration();
      }

      this.startup?.signal.throwIfAborted();
      await this.registerServices();
      this.startup?.signal.throwIfAborted();
      await this.initializeServices(preload);
      this.startup?.signal.throwIfAborted();
      await this.loadServices(preload);
      this.startup?.signal.throwIfAborted();
    });
  }

  start(restart = false): Promise<void> {
    if (restart) {
      this.cancelStartups();
    }

    const startup = new AbortController();
    this.pendingStartups.add(startup);

    return this.scheduleLifecycle(async () => {
      if (startup.signal.aborted) {
        this.pendingStartups.delete(startup);
        return;
      }

      this.startup = startup;

      try {
        await this.onStart.execute({ preload: true, restart });
        startup.signal.throwIfAborted();
        await this.onStart.execute({ preload: false, restart });
        startup.signal.throwIfAborted();
      } catch (error) {
        try {
          await this.unloadGeneration();
        } catch (cleanupError) {
          throw new AggregateError([error, cleanupError], 'Application startup and cleanup failed');
        }

        throw error;
      } finally {
        this.pendingStartups.delete(startup);
        this.startup = undefined;
      }
    });
  }

  async restart(): Promise<void> {
    await this.start(true);
  }

  unload(): Promise<void> {
    this.cancelStartups();
    return this.scheduleLifecycle(() => this.unloadGeneration());
  }

  private cancelStartups(): void {
    for (const startup of this.pendingStartups) {
      startup.abort();
    }
  }

  private scheduleLifecycle(work: () => Promise<void>): Promise<void> {
    const result = this.lifecycle.then(work);
    this.lifecycle = result.catch(() => {});

    return result;
  }

  private async unloadGeneration(): Promise<void> {
    const serviceProvider = this.serviceProvider;
    const dispose = this.disposeComposition;
    const retire = this.retireComposition;
    this.serviceProvider = null;
    this.builder = null;
    this.disposeComposition = undefined;
    this.retireComposition = undefined;
    this.preloadSequence = undefined;
    this.resolveBootstrapTail = undefined;
    this.runPlugins = undefined;
    this.pluginSequence = undefined;
    this.bootstrapSlots = [];
    this.postRegisterSequence = undefined;
    const failures: unknown[] = [];

    try {
      await retire?.();
    } catch (error) {
      failures.push(error);
    }

    try {
      await serviceProvider?.[Symbol.asyncDispose]?.();
    } catch (error) {
      failures.push(error);
    }

    try {
      await dispose?.();
    } catch (error) {
      failures.push(error);
    }

    if (failures.length === 1) {
      throw failures[0];
    }

    if (failures.length > 1) {
      throw new AggregateError(failures, 'Application cleanup failed');
    }
  }

  addModule(module: IModule): void {
    this.modules.push(module);
  }

  getServiceProvider(): IServiceProvider | null {
    return this.serviceProvider;
  }

  // first phase register all dependencies
  private async registerServices(): Promise<void> {
    if (!this.builder) {
      this.builder = new ServiceContainerBuilder();
      this.builder.addSingleton(App, this);
      const startup = await this.composition?.configure(
        this.builder,
        (dispose, retire) => {
          this.disposeComposition = dispose;
          this.retireComposition = retire;
        },
        this.startup?.signal,
      );

      this.startup?.signal.throwIfAborted();
      let modulesToLoad = [...this.modules];
      const requiredModules = new Set(ModuleRegistry);
      const postRegister: ApplicationRegistration[] | undefined = this.composition?.orderedRegistrations === 'native' ? [] : undefined;
      const bootstrapSlots: IBootstrapSlot[] = [];
      const services = startup && 'bootstrapTail' in startup ? startup.services : undefined;
      const inputs = services ?? Context.empty();

      if (this.modules.length === 0) {
        modulesToLoad = [...requiredModules];
      }

      for (const module of modulesToLoad) {
        if (postRegister) {
          const builder = this.builder;
          await module.configure(
            builder,
            activate => {
              postRegister.push(activate);
            },
            resolve => {
              let resolved: ApplicationBootstrap | undefined;
              bootstrapSlots.push({
                legacyCount: builder.getDescriptors(Bootstrap).length,
                resolve: () => (resolved ??= resolve(inputs)),
              });
            },
            services,
          );
        } else {
          await module.configure(this.builder);
        }

        requiredModules.delete(module);
      }

      if (requiredModules.size > 0) {
        console.warn(
          'Some required modules were not added to the application: ',
          [...requiredModules].map(m => m.name).sort((a, b) => a.localeCompare(b)),
        );
      }

      this.startup?.signal.throwIfAborted();

      if (startup) {
        if ('bootstrapTail' in startup) {
          const { bootstrapTail } = startup;
          this.runPlugins = startup.runPlugins;
          let resolved: ApplicationBootstrap | undefined;

          if (bootstrapTail) {
            this.resolveBootstrapTail = () => (resolved ??= bootstrapTail(inputs));
          }

          if (startup.preload) {
            this.preloadSequence = this.validatePreloadSequence(startup.preload);
          }
        } else {
          this.preloadSequence = this.validatePreloadSequence(startup);
        }
      }

      if (postRegister && this.builder.getDescriptors(Dependency).length) {
        throw new Error('Legacy eager dependencies are not supported with native ordered registrations');
      }

      await this.builder.validate();
      this.serviceProvider = this.builder.build();
      this.bootstrapSlots = bootstrapSlots.slice();
      this.postRegisterSequence = postRegister?.slice();
    }
  }

  private async initializeServices(preload: boolean): Promise<void> {
    if (!this.serviceProvider) {
      throw new Error('Service provider is not initialized');
    }

    if (preload) {
      for (const service of this.preloadServices(this.serviceProvider)) {
        this.startup?.signal.throwIfAborted();
        await service.register?.(this.startup?.signal);
      }
    } else {
      await this.runPluginPhase(this.serviceProvider, 'register');

      this.startup?.signal.throwIfAborted();

      if (!this.postRegisterSequence) {
        this.serviceProvider.getServices(Dependency);
        return;
      }

      for (const activate of this.postRegisterSequence) {
        this.startup?.signal.throwIfAborted();
        activate();
      }

      this.postRegisterSequence = [];
    }
  }

  private async loadServices(preload: boolean): Promise<void> {
    if (!this.serviceProvider) {
      throw new Error('Service provider is not initialized');
    }

    if (preload) {
      for (const service of this.preloadServices(this.serviceProvider)) {
        this.startup?.signal.throwIfAborted();
        await service.load?.(this.startup?.signal);
      }
    } else {
      await this.runPluginPhase(this.serviceProvider, 'load');
    }
  }

  private async runPluginPhase(provider: IServiceProvider, phase: 'register' | 'load'): Promise<void> {
    if (this.runPlugins) {
      this.pluginSequence ??= this.bootstrapServices(provider);
      await this.runPlugins(this.pluginSequence, phase, this.startup?.signal);

      return;
    }

    for (const service of this.bootstrapServices(provider)) {
      this.startup?.signal.throwIfAborted();
      await service[phase]();
    }
  }

  private bootstrapServices(provider: IServiceProvider): readonly ApplicationBootstrap[] {
    const services = this.bootstrapSlots.length > 0 ? this.resolveOrderedBootstrap(provider) : provider.getServices(Bootstrap);

    return this.resolveBootstrapTail ? [...services, this.resolveBootstrapTail()] : services;
  }

  private resolveOrderedBootstrap(provider: IServiceProvider): readonly ApplicationBootstrap[] {
    const slots = this.bootstrapSlots;

    if (this.builder?.getDescriptors(Bootstrap).length === 0) {
      return slots.map(slot => slot.resolve());
    }

    const resolver = all(Bootstrap);

    function* resolve(
      ...[collection, , resolveLegacy, requestedBy, path, mode, context]: Parameters<typeof resolver.resolve>
    ): Generator<Promise<unknown>, ApplicationBootstrap[], unknown> {
      const descriptors = collection.getDescriptors(Bootstrap);
      const ordered: ApplicationBootstrap[] = [];
      let nextSlot = 0;

      for (let legacyCount = 0; legacyCount <= descriptors.length; legacyCount++) {
        let slot = slots[nextSlot];

        while (slot?.legacyCount === legacyCount) {
          ordered.push(slot.resolve());
          slot = slots[++nextSlot];
        }

        if (legacyCount < descriptors.length) {
          ordered.push(yield* resolveLegacy(descriptors[legacyCount]!, requestedBy, path, mode, context));
        }
      }

      if (nextSlot !== slots.length) {
        throw new Error('Normal startup slot is outside the configured legacy collection');
      }

      return ordered;
    }

    const orderedResolver: Omit<typeof resolver, 'resolve'> & { resolve: typeof resolve } = Object.assign(Object.create(resolver), { resolve });

    return provider.getService(orderedResolver);
  }

  private preloadServices(provider: IServiceProvider): readonly IPreloadService[] {
    if (this.preloadSequence) {
      return this.preloadSequence;
    }

    return (this.preloadSequence = this.validatePreloadSequence([...provider.getServices(IPreloadService)]));
  }

  private validatePreloadSequence(selected: readonly IPreloadService[]): readonly IPreloadService[] {
    const registered = new Set<string>();

    for (const phase of selected) {
      if (phase.preloadId === undefined) {
        continue;
      }

      if (registered.has(phase.preloadId)) {
        throw new Error(`Duplicate registered preload slot: ${phase.preloadId}`);
      }

      registered.add(phase.preloadId);
    }

    return selected;
  }
}
