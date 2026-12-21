/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';

import { createActiveViewObservation } from './ActiveViewObservation.js';
import { ActiveViewOwner } from './ActiveViewOwner.js';
import type { IActiveView } from './IActiveView.js';
import type { IView } from './IView.js';

@injectable()
export class ViewService {
  /** Current view in focus */
  get primaryView(): IActiveView<any> | null {
    return this.observation.primaryView;
  }

  /** List of active views, the first element is primaryView */
  get activeViews(): IActiveView<any>[] {
    return this.observation.activeViews;
  }

  constructor(
    private readonly owner = ActiveViewOwner.unscoped(),
    private readonly observation = createActiveViewObservation(owner),
  ) {}

  setPrimaryView(view: IView<any>): void {
    this.owner.setPrimaryView(view);
  }

  blur(provider: IView<any>): void {
    this.owner.blur(provider);
  }

  addActiveView(view: IView<any>): void {
    this.owner.addActiveView(view);
  }

  removeActiveVew(view: IView<any>): void {
    this.owner.removeActiveVew(view);
  }
}
