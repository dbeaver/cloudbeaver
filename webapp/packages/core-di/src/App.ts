/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Executor, type IExecutor } from '@cloudbeaver/core-executor';

import {
  Container,
  Layer,
  createContainer,
  type AnyLayer,
  type LoadStrategy,
  type ServiceId,
} from './layer-di/index.js';

export interface IStartData {
  restart: boolean;
  preload: boolean;
}

export interface IAppOptions {
  readonly loadStrategy?: LoadStrategy;
}

export class App {
  readonly onStart: IExecutor<IStartData>;
  private readonly layers: AnyLayer[];
  private readonly loadStrategy: LoadStrategy;
  private container: Container<any> | null;

  constructor(layers: readonly AnyLayer[] = [], options?: IAppOptions) {
    this.layers = [...layers];
    this.loadStrategy = options?.loadStrategy ?? 'dag';
    this.onStart = new Executor<IStartData>(undefined, () => true);
    this.container = null;

    this.onStart.addHandler(async ({ restart, preload }) => {
      if (preload && restart) {
        await this.unloadAsync();
      }

      const container = this.ensureContainer();

      if (preload) {
        await container.startStage('preload', {
          loadStrategy: this.loadStrategy,
          disposeOnError: false,
        });
      } else {
        await container.startStage('main', {
          loadStrategy: this.loadStrategy,
          disposeOnError: false,
        });
      }
    });
  }

  async start(restart = false): Promise<void> {
    await this.onStart.execute({ preload: true, restart });
    await this.onStart.execute({ preload: false, restart });
  }

  async restart(): Promise<void> {
    await this.start(true);
  }

  unload(): void {
    this.container?.dispose();
    this.container = null;
  }

  async unloadAsync(): Promise<void> {
    await this.container?.disposeAsync();
    this.container = null;
  }

  addLayer(layer: AnyLayer): void {
    this.layers.push(layer);
  }

  getContainer(): Container<any> | null {
    return this.container;
  }

  getService<T>(service: ServiceId<T>): T {
    if (!this.container) {
      throw new Error('Application container is not initialized');
    }

    return this.container.getUnsafe(service);
  }

  ensureContainer(): Container<any> {
    if (!this.container) {
      const rootLayer = Layer.wireAll([Layer.succeed(App, this), ...this.layers]);
      this.container = createContainer(rootLayer);
    }

    return this.container;
  }
}
