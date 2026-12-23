/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement } from 'react';
import { importLazyComponent, PlaceholderContainer } from '@cloudbeaver/core-blocks';
import { injectable } from '@cloudbeaver/core-di';
import type { IAction } from '@cloudbeaver/core-view';

import { AppScreenService } from './AppScreenService.js';

const SkipNavLinks = importLazyComponent(() => import('./SkipNavLinks.js').then(m => m.SkipNavLinks));
const SkipNavAction = importLazyComponent(() => import('./SkipNavAction.js').then(m => m.SkipNavAction));

@injectable(() => [AppScreenService])
export class SkipNavService {
  readonly extraLinks: PlaceholderContainer;

  constructor(private readonly appScreenService: AppScreenService) {
    this.extraLinks = new PlaceholderContainer();
  }

  /** Contribute a global action alongside custom skip links, in the same tab order. */
  addAction(action: IAction, order?: number): void {
    this.extraLinks.add(() => createElement(SkipNavAction, { action }), order);
  }

  registerLinks(): void {
    this.appScreenService.placeholder.add(SkipNavLinks, 0);
  }
}
