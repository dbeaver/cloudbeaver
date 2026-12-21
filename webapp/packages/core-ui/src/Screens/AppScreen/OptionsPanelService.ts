/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AtomRef } from 'effect/reactivity';
import { createAtom, runInAction } from 'mobx';

import { Disposable, injectable } from '@cloudbeaver/core-di';
import { Executor, ExecutorInterrupter, type IExecutionContext, type IExecutor, type IExecutorHandler } from '@cloudbeaver/core-executor';

import { NavigationService } from './NavigationService.js';

export type OptionsPanelCloseEventData = 'before' | 'after';

interface IOptionsPanelSnapshot {
  readonly active: boolean;
  readonly panelComponent: (() => React.FC) | null;
}

interface IOptionsPanelState extends IOptionsPanelSnapshot {
  readonly basePanelComponent: (() => React.FC) | null;
}

const emptyPanel: IOptionsPanelState = Object.freeze({ active: false, panelComponent: null, basePanelComponent: null });

@injectable(() => [NavigationService])
export class OptionsPanelService extends Disposable {
  readonly closeTask: IExecutor<OptionsPanelCloseEventData>;

  private readonly state = AtomRef.make<IOptionsPanelState>(emptyPanel);
  private readonly activeObservation = createAtom('Options panel active');
  private readonly componentObservation = createAtom('Options panel component');
  private retired = false;
  private revision = 0;

  constructor(private readonly navigationService: NavigationService) {
    super();
    this.closeTask = new Executor();
    this.navigationService.navigationTask.addHandler(this.navigationHandler);
  }

  readonly getSnapshot = (): IOptionsPanelSnapshot => this.state.value;

  readonly subscribe = (listener: () => void): (() => void) => this.state.subscribe(listener);

  get active(): boolean {
    this.activeObservation.reportObserved();
    return this.state.value.active;
  }

  set active(active: boolean) {
    const current = this.state.value;

    if (this.isCurrent() && current.active !== active) {
      this.publish({ ...current, active });
    }
  }

  get panelComponent(): IOptionsPanelSnapshot['panelComponent'] {
    this.componentObservation.reportObserved();
    return this.state.value.panelComponent;
  }

  set panelComponent(panelComponent: IOptionsPanelSnapshot['panelComponent']) {
    const current = this.state.value;

    if (this.isCurrent() && current.panelComponent !== panelComponent) {
      this.publish({ ...current, panelComponent });
    }
  }

  isOpen(component: () => React.FC): boolean {
    return this.state.value.basePanelComponent === component;
  }

  getPanelComponent(): React.FC {
    if (this.panelComponent === null) {
      return () => null;
    }

    return this.panelComponent();
  }

  async open(component: () => React.FC, setContext?: () => void): Promise<boolean> {
    const revision = this.revision;

    if (!this.isCurrent() || !(await this.close()) || !this.isCurrent() || revision !== this.revision) {
      return false;
    }

    return runInAction(() => {
      setContext?.();

      if (!this.isCurrent() || revision !== this.revision) {
        return false;
      }

      this.publish({ active: true, panelComponent: component, basePanelComponent: component });

      return true;
    });
  }

  async close(context?: IExecutionContext<any>): Promise<boolean> {
    const revision = this.revision;

    if (!this.isCurrent()) {
      return false;
    }

    if (this.state.value.panelComponent === null) {
      return true;
    }

    const contexts = await this.closeTask.execute('before', context);

    const interrupted = contexts.getContext(ExecutorInterrupter.interruptContext);

    if (interrupted.interrupted || !this.isCurrent() || revision !== this.revision) {
      return false;
    }

    await this.closeTask.execute('after', context);

    if (!this.isCurrent() || revision !== this.revision) {
      return false;
    }

    this.publish(emptyPanel);

    return true;
  }

  // Session retirement cannot wait for, or be vetoed by, a discard dialog.
  invalidate(component: () => React.FC): void {
    this.revision++;

    if (this.isOpen(component)) {
      this.publish(emptyPanel);
    }
  }

  protected override dispose(): void {
    if (!this.retired) {
      this.retired = true;
      this.navigationService.navigationTask.removeHandler(this.navigationHandler);
      this.publish(emptyPanel);
    }
  }

  private isCurrent(): boolean {
    return !this.retired && this.navigationService.active;
  }

  private publish(snapshot: IOptionsPanelState): void {
    const previous = this.state.value;

    try {
      this.state.set(Object.freeze(snapshot));
    } finally {
      runInAction(() => {
        if (previous.active !== snapshot.active) {
          this.activeObservation.reportChanged();
        }

        if (previous.panelComponent !== snapshot.panelComponent) {
          this.componentObservation.reportChanged();
        }
      });
    }
  }

  private readonly navigationHandler: IExecutorHandler<any> = async (data, contexts) => {
    const state = await this.close();

    if (!state) {
      ExecutorInterrupter.interrupt(contexts);
    }
  };
}
