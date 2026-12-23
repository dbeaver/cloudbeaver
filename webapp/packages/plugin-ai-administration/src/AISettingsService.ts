/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Container, inject } from '@cloudbeaver/core-di';
import { FormMode } from '@cloudbeaver/core-ui';

import { AdministrationAISettingsFormService } from './AISettingsForm/AdministrationAISettingsFormService.js';
import { AdministrationAISettingsFormState } from './AISettingsForm/AdministrationAISettingsFormState.js';

export class AISettingsService {
  private readonly administrationAISettingsFormService = inject(AdministrationAISettingsFormService);
  private readonly serviceProvider: Container<any> = inject(Container);

  formState: AdministrationAISettingsFormState | null;

  constructor() {
    this.formState = null;
  }

  create(): void {
    this.dispose();
    this.formState = new AdministrationAISettingsFormState(this.serviceProvider, this.administrationAISettingsFormService);
    this.formState.setMode(FormMode.Edit);
  }

  dispose(): void {
    this.formState?.dispose();
    this.formState = null;
  }
}
