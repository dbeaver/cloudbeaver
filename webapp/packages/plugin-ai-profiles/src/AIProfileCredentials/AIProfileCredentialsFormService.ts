/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Container } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { FormBaseService, FormMode, FormState } from '@cloudbeaver/core-ui';

import type { IAIProfileCredentialsFormState } from './IAIProfileCredentialsFormState.js';

export class AIProfileCredentialsFormService extends FormBaseService<IAIProfileCredentialsFormState> {
  static readonly inject = [LocalizationService, NotificationService, Container] as const;

  private formState: FormState<IAIProfileCredentialsFormState> | null = null;

  constructor(
    localizationService: LocalizationService,
    notificationService: NotificationService,
    private readonly serviceProvider: Container<any>,
  ) {
    super(localizationService, notificationService, 'AIProfileCredentialsForm');
  }

  create(profileId: string): FormState<IAIProfileCredentialsFormState> | null {
    if (this.formState) {
      return null;
    }

    this.formState = new FormState(this.serviceProvider, this, { profileId }).setMode(FormMode.Edit);
    this.formState.disposeTask.addHandler(() => {
      this.formState = null;
    });

    return this.formState;
  }
}
