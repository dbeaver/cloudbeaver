/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createRouter, errorCodes, type Middleware, type Router, type State, type SubscribeFn } from 'router5';
import browserPlugin from 'router5-plugin-browser';
import type { Context } from 'effect';

import type { PopupWindows } from './PopupWindows.js';
import type { ScreenRegistry, ScreenRouteEvents } from './Screen/ScreenRegistry.js';

export class BrowserRouterOwner {
  readonly router: Router;
  private state: State;
  private retired = false;
  private readonly releases = new Set<() => void>();

  constructor(
    root: string,
    readonly restart: () => void,
  ) {
    this.router = createRouter();
    this.releases.add(
      this.router.usePlugin(
        (browserPlugin as unknown as typeof browserPlugin.default)({ useHash: true, base: root.endsWith('/') ? root : `${root}/` }),
      ),
    );

    this.state = this.router.getState();
    this.subscribe(({ route }) => {
      this.state = route;
    });

    const transition = this.router.transitionToState.bind(this.router);
    this.router.transitionToState = (to, from, options, done) => {
      if (!this.active) {
        done?.({ code: errorCodes.TRANSITION_CANCELLED });
        return;
      }

      return transition(to, from, options, done);
    };
  }

  get active(): boolean {
    return !this.retired;
  }

  readonly getState = (): State => this.state;

  start(): void {
    if (this.active && !this.router.isStarted()) {
      this.router.start();
    }
  }

  subscribe(subscriber: SubscribeFn): () => void {
    if (!this.active) {
      return () => {};
    }

    const subscription = this.router.subscribe(state => {
      if (this.active) {
        subscriber(state);
      }
    });

    const release = typeof subscription === 'function' ? subscription : subscription.unsubscribe;
    this.releases.add(release);

    return () => {
      if (this.releases.delete(release)) {
        release();
      }
    };
  }

  useMiddleware(middleware: Middleware): void {
    this.releases.add(this.router.useMiddleware(() => middleware));
  }

  retire(): void {
    if (this.retired) {
      return;
    }

    this.retired = true;
    const failures: unknown[] = [];

    for (const retire of [() => this.router.cancel(), () => this.router.stop(), ...this.releases]) {
      try {
        retire();
      } catch (error) {
        failures.push(error);
      }
    }

    this.releases.clear();

    if (failures.length) {
      throw new AggregateError(failures, 'Browser router retirement failed');
    }
  }
}

export class BorrowedBrowserRouter {
  constructor(
    readonly owner: BrowserRouterOwner,
    readonly acquireScreens?: (routing: Context.Service.Shape<typeof ScreenRouteEvents>) => Context.Service.Shape<typeof ScreenRegistry>,
    readonly acquirePopupWindows?: () => Context.Service.Shape<typeof PopupWindows>,
  ) {}
}
