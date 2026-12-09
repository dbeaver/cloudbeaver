/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { type IWindowOptions, openCenteredPopup } from '@cloudbeaver/core-utils';

interface IWindowInfo {
  id: string;
  window: Window;
  promise: Promise<void>;
  resolveClosed: () => void;
  onClose?: () => void;
}

export class WindowsService {
  static readonly acquire = Effect.acquireRelease(
    Effect.sync(() => new WindowsService()),
    service => Effect.sync(() => service.releaseWindows()),
  );

  private readonly windows: Map<string, IWindowInfo>;
  private trackWindowClose?: ReturnType<typeof setInterval>;
  private released = false;

  constructor() {
    this.windows = new Map();
  }

  open(id: string, options: IWindowOptions, onClose?: () => void): Window | null {
    if (this.released) {
      return null;
    }

    const current = this.windows.get(id);

    if (current) {
      return current.window;
    }

    const window = openCenteredPopup(options);

    if (window) {
      let resolveClosed!: () => void;
      const promise = new Promise<void>(resolve => {
        resolveClosed = resolve;
      });

      this.windows.set(id, {
        id,
        window,
        promise,
        resolveClosed,
        onClose,
      });

      this.track();

      return window;
    }

    return null;
  }

  close(window: Window) {
    const current = Array.from(this.windows.values()).find(info => info.window === window);

    current?.window.close();
  }

  /** Wait until the popup closes or the service stops tracking it on shutdown. */
  async waitWindowsClose(window: Window): Promise<void> {
    const current = Array.from(this.windows.values()).find(info => info.window === window);

    await current?.promise;
  }

  private track() {
    if (this.trackWindowClose !== undefined) {
      return;
    }

    this.trackWindowClose = setInterval(() => {
      const closedWindows = Array.from(this.windows.values()).filter(info => info.window.closed);

      for (const info of closedWindows) {
        info.resolveClosed();
        info.onClose?.();
        this.windows.delete(info.id);
      }

      if (this.windows.size === 0) {
        this.stopTracking();
      }
    }, 100);
  }

  private stopTracking(): void {
    if (this.trackWindowClose !== undefined) {
      clearInterval(this.trackWindowClose);
      this.trackWindowClose = undefined;
    }
  }

  private releaseWindows(): void {
    this.released = true;
    this.stopTracking();

    // Shutdown stops tracking, but does not close external windows or call app callbacks.
    for (const info of this.windows.values()) {
      info.resolveClosed();
    }

    this.windows.clear();
  }
}

export class ApplicationWindows extends Context.Service<ApplicationWindows, WindowsService>()('@cloudbeaver/core-routing/ApplicationWindows') {
  static readonly layer = Layer.effect(ApplicationWindows, WindowsService.acquire);
}
