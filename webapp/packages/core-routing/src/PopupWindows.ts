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
  resolve: () => void;
  onClose?: () => void;
}

function createPopupWindows() {
  const windows = new Map<string, IWindowInfo>();
  const retiredWindows = new WeakSet<Window>();
  let interval: ReturnType<typeof setInterval> | undefined;
  let active = true;

  function stopTracking(): void {
    if (interval !== undefined) {
      clearInterval(interval);
      interval = undefined;
    }
  }

  function pollClosedWindows(): void {
    if (!active) {
      return;
    }

    const closedWindows = Array.from(windows.values()).filter(info => info.window.closed);

    for (const info of closedWindows) {
      if (!active) {
        return;
      }

      const { onClose } = info;
      info.resolve();
      onClose?.();
      windows.delete(info.id);
    }

    if (windows.size === 0) {
      stopTracking();
    }
  }

  function open(id: string, options: IWindowOptions, onClose?: () => void): Window | null {
    if (!active) {
      return null;
    }

    const current = windows.get(id);

    if (current) {
      return current.window;
    }

    const window = openCenteredPopup(options);

    if (window) {
      if (!active) {
        retiredWindows.add(window);
        return window;
      }

      let resolve!: () => void;
      const promise = new Promise<void>(complete => {
        resolve = complete;
      });

      windows.set(id, { id, window, promise, resolve, onClose });
      interval ??= setInterval(pollClosedWindows, 100);
    }

    return window;
  }

  function close(window: Window): void {
    const current = Array.from(windows.values()).find(info => info.window === window);

    if (current || (retiredWindows.has(window) && !window.closed)) {
      window.close();
    }
  }

  async function waitWindowsClose(window: Window): Promise<void> {
    const current = Array.from(windows.values()).find(info => info.window === window);

    await current?.promise;
  }

  function retire(): void {
    active = false;
    stopTracking();

    for (const info of windows.values()) {
      retiredWindows.add(info.window);
      info.resolve();
    }

    windows.clear();
  }

  return { operations: { open, close, waitWindowsClose }, retire };
}

export class PopupWindows extends Context.Service<PopupWindows>()('cloudbeaver/PopupWindows', {
  make: Effect.acquireRelease(Effect.sync(createPopupWindows), owner => Effect.sync(owner.retire)).pipe(Effect.map(owner => owner.operations)),
}) {
  static readonly layer = Layer.effect(this, this.make);
  static readonly unscoped = (): Context.Service.Shape<typeof PopupWindows> => createPopupWindows().operations;
}
