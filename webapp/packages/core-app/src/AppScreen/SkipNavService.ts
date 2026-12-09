/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { importLazyComponent, PlaceholderContainer } from '@cloudbeaver/core-blocks';

import { AppScreenAreas, type AppScreenService } from './AppScreenService.js';

const SkipNavLinks = importLazyComponent(() => import('./SkipNavLinks.js').then(m => m.SkipNavLinks));

export class SkipNavService {
  readonly extraLinks: PlaceholderContainer;

  constructor(private readonly appScreenService: AppScreenService) {
    this.extraLinks = new PlaceholderContainer();
  }

  registerLinks(): void {
    this.appScreenService.placeholder.add(SkipNavLinks, 0);
  }
}

export class SkipNavigation extends Context.Service<SkipNavigation, SkipNavService>()('@cloudbeaver/core-app/SkipNavigation') {
  static readonly layer = Layer.effect(SkipNavigation, Effect.map(AppScreenAreas, areas => new SkipNavService(areas)));
}
