/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
/// <reference types="vite/client" />
/// <reference lib="WebWorker" />
import { Workbox, type WorkboxLifecycleEvent, type WorkboxMessageEvent } from 'workbox-window';

import { Disposable, injectable } from '@cloudbeaver/core-di';
import { Executor, type IExecutor } from '@cloudbeaver/core-executor';
import { GlobalConstants } from '@cloudbeaver/core-utils';

export interface IUpdateData {
  type: 'updating' | 'finished' | 'installing';
  progress?: number;
}

@injectable()
export class ServiceWorkerService extends Disposable {
  readonly onUpdate: IExecutor<IUpdateData>;

  private readonly workerURL: string;
  private readonly lifetime = new AbortController();
  private startupSignal?: AbortSignal;
  private workbox: Workbox | null;
  private updateIntervalId: ReturnType<typeof setInterval> | null;
  private isUpdating: boolean;
  private registration: ServiceWorkerRegistration | null;
  private registering?: Promise<void>;
  private loading?: Promise<void>;

  constructor() {
    super();
    this.onUpdate = new Executor();
    this.workerURL = GlobalConstants.absoluteRootUrl('service-worker.js');
    this.workbox = null;
    this.updateIntervalId = null;
    this.registration = null;
    this.isUpdating = false;
    this.handleMessage = this.handleMessage.bind(this);
    this.handleControlling = this.handleControlling.bind(this);
  }

  register(signal?: AbortSignal): Promise<void> {
    this.startupSignal ??= signal;
    return (this.registering ??= this.registerWorker(signal));
  }

  private async registerWorker(signal?: AbortSignal): Promise<void> {
    const isRetired = () => this.lifetime.signal.aborted || signal?.aborted;

    if (isRetired() || !('serviceWorker' in navigator)) {
      return;
    }

    try {
      if (import.meta.env.DEV) {
        const registration = await this.waitForWorkerStep(navigator.serviceWorker.getRegistration(this.workerURL), signal);

        if (!isRetired()) {
          registration?.unregister();
        }
      } else {
        const workbox = new Workbox(this.workerURL);
        const registration = await this.waitForWorkerStep(workbox.register(), signal);

        if (isRetired()) {
          return;
        }

        this.workbox = workbox;
        this.registration = registration ?? null;
        // should be after registration
        this.registerEventListeners();

        if (this.registration?.active) {
          this.isUpdating = true;
        }
      }
    } catch (exception: any) {
      console.error(exception);
    }
  }

  load(signal?: AbortSignal): Promise<void> {
    this.startupSignal ??= signal;
    return (this.loading ??= this.loadWorker(signal));
  }

  private async loadWorker(signal?: AbortSignal): Promise<void> {
    const lifetime = this.lifetime.signal;
    const isRetired = () => lifetime.aborted || signal?.aborted;

    if (isRetired()) {
      return;
    }

    try {
      if (this.registration?.installing || this.registration?.waiting) {
        this.onUpdate.execute({
          type: this.isUpdating ? 'updating' : 'installing',
        });
      }

      if (this.workbox) {
        await this.waitForWorkerStep(this.workbox.update(), signal);
      }

      if (isRetired()) {
        return;
      }

      if (this.registration?.active) {
        // wait for update only for active service worker
        if (this.registration.installing || this.registration.waiting) {
          // handled by refresh at 'controlling' event
          await new Promise<void>(resolve => {
            const done = () => {
              lifetime.removeEventListener('abort', done);
              signal?.removeEventListener('abort', done);
              resolve();
            };

            lifetime.addEventListener('abort', done, { once: true });
            signal?.addEventListener('abort', done, { once: true });
          });

          return;
        }
      }

      this.updateIntervalId = setInterval(
        () => {
          if (!this.isAbandoned()) {
            void this.workbox?.update();
          }
        },
        1000 * 60 * 60 * 24,
      );
    } catch (exception: any) {
      console.error(exception);
    }
  }

  private waitForWorkerStep<T>(step: Promise<T>, signal?: AbortSignal): Promise<T | undefined> {
    const lifetime = this.lifetime.signal;

    return new Promise((resolve, reject) => {
      const removeListeners = () => {
        lifetime.removeEventListener('abort', onAbort);
        signal?.removeEventListener('abort', onAbort);
      };

      const onAbort = () => {
        removeListeners();
        resolve(undefined);
      };

      lifetime.addEventListener('abort', onAbort, { once: true });
      signal?.addEventListener('abort', onAbort, { once: true });
      void step.then(
        value => {
          removeListeners();
          resolve(value);
        },
        error => {
          removeListeners();
          reject(error);
        },
      );

      if (lifetime.aborted || signal?.aborted) {
        onAbort();
      }
    });
  }

  override dispose(): void {
    this.lifetime.abort();

    if (this.updateIntervalId) {
      clearInterval(this.updateIntervalId);
    }

    this.workbox?.removeEventListener('message', this.handleMessage);
    this.workbox?.removeEventListener('controlling', this.handleControlling);
  }

  private registerEventListeners(): void {
    this.workbox?.addEventListener('message', this.handleMessage);
    this.workbox?.addEventListener('controlling', this.handleControlling);
  }

  private isAbandoned(): boolean {
    return this.lifetime.signal.aborted || this.startupSignal?.aborted === true;
  }

  private handleMessage({ data }: WorkboxMessageEvent) {
    if (this.isAbandoned()) {
      return;
    }

    switch (data.type) {
      case 'mode':
        {
          this.onUpdate.execute({
            type: this.isUpdating || data.isUpdate ? 'updating' : 'installing',
          });
        }

        break;
      case 'progress':
        {
          const progress = Math.min(1, Math.max(0, data.progress));

          this.onUpdate.execute({
            type: this.isUpdating || data.isUpdate ? 'updating' : 'installing',
            progress,
          });
        }

        break;
    }
  }

  private async handleControlling(event: WorkboxLifecycleEvent) {
    if (this.isAbandoned()) {
      return;
    }

    this.isUpdating = false;
    await this.onUpdate.execute({
      type: 'finished',
    });

    if (!event.isUpdate || this.isAbandoned()) {
      return;
    }

    window.location.reload();
  }
}
