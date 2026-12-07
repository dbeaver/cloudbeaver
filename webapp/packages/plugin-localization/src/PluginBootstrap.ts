/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IReactionDisposer } from 'mobx';

import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { LocalizationService } from '@cloudbeaver/core-localization';

import { loadSchemaLocale, observeSchemaLocale } from './schemaLocaleRegistration.js';

@injectable(() => [LocalizationService])
export class PluginBootstrap extends Bootstrap {
  private reactionDisposer: IReactionDisposer | null;
  constructor(private readonly localizationService: LocalizationService) {
    super();
    this.reactionDisposer = null;
  }

  override register(): void {
    this.reactionDisposer = observeSchemaLocale(this.localizationService);
    this.localizationService.addProvider(loadSchemaLocale);
  }

  override dispose(): void {
    this.reactionDisposer?.();
  }
}
