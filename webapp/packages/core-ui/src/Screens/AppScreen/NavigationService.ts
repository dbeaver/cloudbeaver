/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Disposable, injectable } from '@cloudbeaver/core-di';
import { Executor, type IExecutor } from '@cloudbeaver/core-executor';
import { RouterService } from '@cloudbeaver/core-routing';

@injectable(() => [RouterService])
export class NavigationService extends Disposable {
  readonly navigationTask: IExecutor<any>;
  private retired = false;

  get active(): boolean {
    return !this.retired && this.routerService.active;
  }

  constructor(private readonly routerService: RouterService) {
    super();
    this.navigationTask = new Executor();
    routerService.transitionTask.before(this.navigationTask);
  }

  protected override dispose(): void {
    if (!this.retired) {
      this.retired = true;
      this.routerService.transitionTask.removeBefore(this.navigationTask);
    }
  }
}
