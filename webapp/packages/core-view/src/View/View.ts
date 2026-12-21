/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observable } from 'mobx';

import type { IAction } from '../Action/IAction.js';
import type { IActiveView } from './IActiveView.js';
import type { IView } from './IView.js';

export interface IViewActionMembership {
  readonly actions: IAction[];
  append(...actions: IAction[]): void;
}

export abstract class View<T> implements IView<T> {
  readonly parent: IView<T> | null;
  readonly actions: IAction[];

  constructor(parent: IView<T> | null = null, actionMembership?: IViewActionMembership) {
    this.parent = parent;
    this.actions = actionMembership?.actions ?? observable([], { deep: false });

    if (actionMembership) {
      this.registerAction = (...actions) => {
        actionMembership.append(...actions);
        return this;
      };
    }
  }

  registerAction(...actions: IAction[]): this {
    this.actions.push(...actions);
    return this;
  }

  abstract getView(): IActiveView<T> | null;
}
