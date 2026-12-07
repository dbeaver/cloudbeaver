/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createAtom } from 'mobx';
import type { Router, State, SubscribeFn } from 'router5';
import type { DoneFn } from 'router5/dist/types/base.js';

import { App, Bootstrap } from '@cloudbeaver/core-di';
import { ExecutionContext, Executor, ExecutorInterrupter, type IExecutionContextProvider, type IExecutor } from '@cloudbeaver/core-executor';
import { GlobalConstants } from '@cloudbeaver/core-utils';

import { type BorrowedBrowserRouter, BrowserRouterOwner } from './BrowserRouterOwner.js';

export type RouterState = State;

export interface RouterTransitionData {
  toState: RouterState;
  fromState: RouterState | null;
  done: DoneFn;
}

const emptyParams: Record<string, any> = {};

export class RouterService extends Bootstrap {
  get active(): boolean {
    return this.owner.active;
  }

  get state(): RouterState {
    this.routeChanges.reportObserved();

    return this.owner.getState();
  }

  get route(): string {
    return this.state?.name ?? '';
  }

  get params(): Record<string, any> {
    return this.state?.params ?? emptyParams;
  }

  readonly transitionTask: IExecutor<RouterTransitionData>;
  readonly router: Router;
  private readonly owner: BrowserRouterOwner;
  private readonly routeChanges = createAtom('Browser route');

  constructor(
    app: App,
    private readonly binding?: BorrowedBrowserRouter,
  ) {
    super();

    this.transitionTask = new Executor();
    this.owner = binding?.owner ?? new BrowserRouterOwner(GlobalConstants.rootURI, () => void app.restart());
    this.router = this.owner.router;
    this.owner.subscribe(() => this.routeChanges.reportChanged());
    this.owner.useMiddleware(async (toState, fromState, done) => {
      const contexts = await this.executeWhileActive(this.transitionTask, { toState, fromState, done });

      if (ExecutorInterrupter.isInterrupted(contexts)) {
        return Promise.reject();
      }
    });
  }

  start(): void {
    this.owner.start();
  }

  subscribe(subscriber: SubscribeFn): () => void {
    return this.owner.subscribe(subscriber);
  }

  readonly getRouteSnapshot = (): RouterState => this.owner.getState();
  readonly subscribeRoute = (listener: () => void): (() => void) => this.owner.subscribe(listener);

  override load(): void {
    this.start();
  }

  reload(): void {
    if (this.active) {
      this.owner.restart();
    }
  }

  protected override dispose(): void {
    if (!this.binding) {
      this.owner.retire();
    }
  }

  executeWhileActive<T>(executor: IExecutor<T>, data: T): Promise<IExecutionContextProvider<T>> {
    const owner = this.owner;
    const context = new ExecutionContext(data);
    context.addContextCreators([
      [
        ExecutorInterrupter.interruptContext,
        () => {
          let interrupted = false;
          return {
            get interrupted() {
              return interrupted || !owner.active;
            },
            interrupt: () => {
              interrupted = true;
            },
          };
        },
      ],
    ]);

    return executor.execute(data, context);
  }
}
