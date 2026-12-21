/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { expect, test } from 'vitest';
import { Context } from 'effect';

import { App, type RegisterBootstrapSlot } from '../../App.js';
import { value } from '../../injectable.js';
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
  await app.unload();
});

test('ordered startup uses one plugin instance per generation and retires before release', async () => {
  const events: string[] = [];
  let generation = 0;
  const app = new App([testModule], {
    orderedRegistrations: 'native',
    configure(_builder, own) {
      const id = ++generation;
      own(
        () => {
          events.push(`close:${id}`);
        },
        () => {
          events.push(`retire:${id}`);
        },
      );

      return {
        preload: [
          {
            preloadId: 'environment',
            register: () => {
              events.push(`preload:${id}`);
            },
            load: () => {
              events.push(`ready:${id}`);
            },
          },
        ],
        bootstrapTail: () => {
          events.push(`resolve:${id}`);
          let registered = false;

          return {
            register() {
              registered = true;
              events.push(`register:${id}`);
            },
            load() {
              expect(registered).toBe(true);
              events.push(`load:${id}`);
            },
          };
        },
        async runPlugins(plugins, phase) {
          for (const plugin of plugins) {
            await plugin[phase]();
          }
        },
      };
    },
  });

  await app.start();
  await app.restart();
  await app.unload();
  await app.unload();
  expect(events).toEqual([1, 2].flatMap(id => ['preload', 'ready', 'resolve', 'register', 'load', 'retire', 'close'].map(step => `${step}:${id}`)));
  expect(app.getServiceProvider()).toBeNull();
});

test('a plugin borrows the composed instance and leaves cleanup to its owner across restarts', async () => {
  const released: number[] = [];

  class Owned {
    constructor(readonly generation: number) {}
    [Symbol.dispose](): void {
      released.push(this.generation);
    }
  }

  const instances: Owned[] = [];
  const module = {
    ...testModule,
    configure(services: Parameters<typeof testModule.configure>[0]) {
      expect(services.getDescriptors(Owned)).toHaveLength(1);
      return testModule.configure(services);
    },
  };

  const app = new App([module], {
    configure(builder, own) {
      const instance = new Owned(instances.length);
      instances.push(instance);
      builder.addTransient(Owned, value(instance));
      own(() => instance[Symbol.dispose]());
    },
  });

  await app.start();
  expect(app.getServiceProvider()?.getService(Owned)).toBe(instances[0]);
  expect(app.getServiceProvider()?.getService(Owned)).toBe(instances[0]);
  await app.restart();
  expect(released).toEqual([0]);
  expect(app.getServiceProvider()?.getService(Owned)).toBe(instances[1]);
  await app.unload();
  expect(released).toEqual([0, 1]);
});

test('module configuration failure closes the acquired composition before a provider exists', async () => {
  const events: string[] = [];
  const app = new App(
    [
      {
        ...testModule,
        configure() {
          throw new Error('module failed');
        },
      },
    ],
    {
      configure(_builder, own) {
        events.push('acquire');
        own(
          () => {
            events.push('dispose');
          },
          () => {
            events.push('retire');
          },
        );
      },
    },
  );

  await expect(app.start()).rejects.toThrow('module failed');
  await app.unload();
  expect(events).toEqual(['acquire', 'retire', 'dispose']);
});

test('ordered modules receive the current Effect context at configuration and resolution on every restart', async () => {
  const generation = Context.Service<number>('test/product-generation');
  const events: string[] = [];
  let next = 0;
  const module = {
    ...testModule,
    configure(
      builder: Parameters<typeof testModule.configure>[0],
      _after?: unknown,
      slot?: RegisterBootstrapSlot,
      services?: Context.Context<never>,
    ) {
      const current = services && Context.getOrUndefined(services, generation);
      events.push(`configure:${current}`);
      slot?.(inputs => {
        expect(inputs).toBe(services);
        return {
          register() {
            events.push(`register:${current}`);
          },
          load() {
            events.push(`load:${current}`);
          },
        };
      });

      return testModule.configure(builder);
    },
  };

  const app = new App([module], {
    orderedRegistrations: 'native',
    configure() {
      return { preload: [], bootstrapTail: undefined, services: Context.make(generation, ++next) };
    },
  });

  await app.start();
  await app.restart();
  await app.unload();
  expect(events).toEqual(['configure:1', 'register:1', 'load:1', 'configure:2', 'register:2', 'load:2']);
});

test('failed plugin loading releases the generation and allows a clean restart', async () => {
  const events: string[] = [];
  let failed = false;
  const app = new App([testModule], {
    orderedRegistrations: 'native',
    configure(_builder, own) {
      own(
        () => {
          events.push('close');
        },
        () => {
          events.push('retire');
        },
      );

      return {
        preload: [],
        bootstrapTail: () => ({
          register() {},
          load() {
            if (!failed) {
              failed = true;
              throw new Error('plugin failed');
            }
          },
        }),
        async runPlugins(plugins, phase) {
          for (const plugin of plugins) {
            await plugin[phase]();
          }
        },
      };
    },
  });

  await expect(app.start()).rejects.toThrow('plugin failed');
  expect(app.getServiceProvider()).toBeNull();
  expect(events).toEqual(['retire', 'close']);
  await app.restart();
  await app.unload();
  expect(events).toEqual(['retire', 'close', 'retire', 'close']);
});
