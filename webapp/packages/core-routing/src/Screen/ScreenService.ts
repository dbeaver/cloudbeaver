/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { computed, makeObservable } from 'mobx';
import type { Context } from 'effect';

import { injectable } from '@cloudbeaver/core-di';
import type { IExecutor } from '@cloudbeaver/core-executor';

import { RouterService } from '../RouterService.js';
import type { IScreen, ScreenRoute } from './IScreen.js';
import { ScreenRegistry } from './ScreenRegistry.js';

@injectable(() => [RouterService])
export class ScreenService {
  get screen(): IScreen<any> | undefined {
    return this.getScreenByRoute(this.routerService.route);
  }

  readonly routeChange: IExecutor;
  private readonly registry: Context.Service.Shape<typeof ScreenRegistry>;

  constructor(
    readonly routerService: RouterService,
    registry?: Context.Service.Shape<typeof ScreenRegistry>,
  ) {
    this.registry = registry ?? ScreenRegistry.unscoped();
    this.routeChange = this.registry.routeChange;

    if (!registry) {
      ScreenRegistry.attachUnscoped(routerService, this.registry, route => this.getScreenByRoute(route));
    }

    this.navigateToRoot = this.navigateToRoot.bind(this);

    makeObservable(this, {
      screen: computed,
    });
  }

  navigateToRoot(): void {
    const screen = this.registry.getRootScreen();

    if (screen) {
      this.routerService.router.navigate(screen.name);
    }
  }

  navigateToScreen(screen: string, item?: string, sub?: string, param?: string): void {
    this.routerService.router.navigate(screen, { item, sub, param });
  }

  navigate(screen: string, params?: Record<string, any>) {
    this.routerService.router.navigate(screen, params as any);
  }

  create<T extends Record<string, any>>(screen: IScreen<T>): void {
    if (this.registry.register(screen)) {
      this.addRoutes(screen.name, screen.routes);
    }
  }

  addRoutes(screen: string, routes: ScreenRoute[]): void {
    this.registry.addRoutes(screen, routes, route => this.routerService.router.add(route));
  }

  isActive(name: string): boolean;
  isActive(routeName: string, name: string): boolean;
  isActive(routeName: string, name?: string): boolean {
    if (name === undefined) {
      name = routeName;
      routeName = this.routerService.route;
    }

    const screen = this.getScreenByRoute(routeName);

    return screen?.name === name;
  }

  buildUrl(screen: string, params?: Record<string, any>): string {
    return this.routerService.router.buildUrl(screen, params);
  }

  getScreenByRoute(route: string): IScreen<any> | undefined {
    return this.registry.getScreenByRoute(route);
  }
}
