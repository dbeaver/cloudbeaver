/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';
import { makeObservable, observable, runInAction } from 'mobx';

import { Executor, ExecutorInterrupter, type IExecutionContext, type IExecutor, type IExecutorHandler } from '@cloudbeaver/core-executor';

import { AppNavigation, type NavigationService } from './NavigationService.js';

export type OptionsPanelCloseEventData = 'before' | 'after';

export class OptionsPanelService {
  static readonly acquire = Effect.gen(function* acquireAppOptionsPanel() {
    const navigation = yield* AppNavigation;
    const scope = yield* Effect.scope;

    return yield* Effect.cached(
      Effect.flatMap(navigation.service, service =>
        Effect.acquireRelease(
          Effect.sync(() => new OptionsPanelService(service)),
          panel => Effect.sync(() => service.navigationTask.removeHandler(panel.navigationHandler)),
        ),
      ).pipe(Scope.provide(scope)),
    );
  });

  active: boolean;
  readonly closeTask: IExecutor<OptionsPanelCloseEventData>;

  panelComponent: (() => React.FC) | null;
  private basePanelComponent: (() => React.FC) | null;

  constructor(private readonly navigationService: NavigationService) {
    this.active = false;
    this.panelComponent = null;
    this.basePanelComponent = null;
    this.closeTask = new Executor();
    this.navigationService.navigationTask.addHandler(this.navigationHandler);

    makeObservable(this, {
      active: observable,
      panelComponent: observable,
    });
  }

  isOpen(component: () => React.FC): boolean {
    return this.basePanelComponent === component;
  }

  getPanelComponent(): React.FC {
    if (this.panelComponent === null) {
      return () => null;
    }

    return this.panelComponent();
  }

  async open(component: () => React.FC, setContext?: () => void): Promise<boolean> {
    if (!(await this.close())) {
      return false;
    }

    runInAction(() => {
      setContext?.();
      this.panelComponent = component;
      this.basePanelComponent = component;
      this.active = true;
    });

    return true;
  }

  async close(context?: IExecutionContext<any>): Promise<boolean> {
    if (this.panelComponent === null) {
      return true;
    }

    const contexts = await this.closeTask.execute('before', context);

    const interrupted = contexts.getContext(ExecutorInterrupter.interruptContext);

    if (interrupted.interrupted) {
      return false;
    }

    await this.closeTask.execute('after', context);

    this.panelComponent = null;
    this.basePanelComponent = null;
    this.active = false;

    return true;
  }

  private readonly navigationHandler: IExecutorHandler<any> = async (data, contexts) => {
    const state = await this.close();

    if (!state) {
      ExecutorInterrupter.interrupt(contexts);
    }
  };
}

export class AppOptionsPanel extends Context.Service<AppOptionsPanel, { readonly service: Effect.Effect<OptionsPanelService> }>()(
  '@cloudbeaver/core-ui/AppOptionsPanel',
) {
  static readonly layer = Layer.effect(AppOptionsPanel, Effect.map(OptionsPanelService.acquire, service => AppOptionsPanel.of({ service })));
}
