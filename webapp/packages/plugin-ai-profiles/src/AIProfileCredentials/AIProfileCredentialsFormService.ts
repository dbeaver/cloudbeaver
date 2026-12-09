/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { NotificationService } from '@cloudbeaver/core-events';
import type { LocalizationService } from '@cloudbeaver/core-localization';
import { FormBaseService, FormMode, type FormState } from '@cloudbeaver/core-ui';

import type { IAIProfileCredentialsFormState } from './IAIProfileCredentialsFormState.js';

export class AIProfileCredentialsFormService extends FormBaseService<IAIProfileCredentialsFormState> {
  private formState: FormState<IAIProfileCredentialsFormState> | null = null;

  constructor(
    localizationService: LocalizationService,
    notificationService: NotificationService,
    private readonly createFormState: (form: AIProfileCredentialsFormService, data: IAIProfileCredentialsFormState) => FormState<IAIProfileCredentialsFormState>,
  ) {
    super(localizationService, notificationService, 'AIProfileCredentialsForm');
  }

  create(profileId: string): FormState<IAIProfileCredentialsFormState> | null {
    if (this.formState) {
      return null;
    }

    this.formState = this.createFormState(this, { profileId }).setMode(FormMode.Edit);
    this.formState.disposeTask.addHandler(() => {
      this.formState = null;
    });

    return this.formState;
  }
}
