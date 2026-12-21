/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import type { SubscribeState } from 'router5';

import { Executor, ExecutorInterrupter, type IExecutionContextProvider } from '@cloudbeaver/core-executor';

import type { RouterService, RouterTransitionData } from '../RouterService.js';
import type { IScreen, ScreenRoute } from './IScreen.js';

export class ScreenRouteEvents extends Context.Service<
  ScreenRouteEvents,
  Pick<RouterService, 'active' | 'subscribe' | 'transitionTask' | 'executeWhileActive'>
>()('cloudbeaver/ScreenRouteEvents') {}

function createScreenRegistry() {
  const screens = new Map<string, IScreen<any>>();
  const routeScreenMap = new Map<string, string>();
  const routeChange = new Executor();
  let active = true;

  function addRoutes(screen: string, routes: ScreenRoute[], addRoute: (route: ScreenRoute) => void): void {
    if (!active) {
      return;
    }

    for (const route of routes) {
      addRoute(route);
      routeScreenMap.set(route.name, screen);
    }
  }

  return {
    routeChange,
    get active() {
      return active;
    },
    register<T extends Record<string, any>>(screen: IScreen<T>): boolean {
      if (!active || screens.has(screen.name)) {
        return false;
      }

      screens.set(screen.name, screen);

      return true;
    },
    addRoutes,
    getRootScreen: () => Array.from(screens.values()).find(screen => screen.root),
    getScreenByRoute(route: string): IScreen<any> | undefined {
      const screen = routeScreenMap.get(route);

      return screen ? screens.get(screen) : undefined;
    },
    retire(release: () => void): void {
      active = false;

      try {
        release();
      } finally {
        screens.clear();
        routeScreenMap.clear();
      }
    },
  };
}

function attachScreenListeners(
  routing: Context.Service.Shape<typeof ScreenRouteEvents>,
  registry: ReturnType<typeof createScreenRegistry>,
  getScreenByRoute = registry.getScreenByRoute,
): () => void {
  async function routeTransition(data: RouterTransitionData, contexts: IExecutionContextProvider<RouterTransitionData>): Promise<void> {
    if (!registry.active || !routing.active || !data.fromState) {
      return;
    }

    const screen = getScreenByRoute(data.fromState.name);

    if (screen?.canDeActivate) {
      const canDeactivate = await screen.canDeActivate(data.fromState, data.toState);

      if (!canDeactivate || !registry.active || !routing.active) {
        ExecutorInterrupter.interrupt(contexts);
      }
    }
  }

  async function onRouteChange(state: SubscribeState): Promise<void> {
    await routing.executeWhileActive(registry.routeChange, undefined);

    if (!registry.active || !routing.active) {
      return;
    }

    if (state.previousRoute) {
      await getScreenByRoute(state.previousRoute.name)?.onDeactivate?.(state.previousRoute, state.route);
    }

    if (registry.active && routing.active) {
      await getScreenByRoute(state.route.name)?.onActivate?.(state.route, state.previousRoute);
    }
  }

  const unsubscribe = routing.subscribe(onRouteChange);
  const release = () => {
    try {
      unsubscribe();
    } finally {
      routing.transitionTask.removeHandler(routeTransition);
    }
  };

  try {
    routing.transitionTask.addHandler(routeTransition);
  } catch (error) {
    registry.retire(release);
    throw error;
  }

  return release;
}

export class ScreenRegistry extends Context.Service<ScreenRegistry>()('cloudbeaver/ScreenRegistry', {
  make: Effect.gen(function* makeScreenRegistry() {
    const routing = yield* ScreenRouteEvents;
    const registry = createScreenRegistry();

    yield* Effect.acquireRelease(
      Effect.sync(() => attachScreenListeners(routing, registry)),
      release => Effect.sync(() => registry.retire(release)),
    );

    return registry;
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
  static readonly unscoped = createScreenRegistry;
  static readonly attachUnscoped = attachScreenListeners;
}
