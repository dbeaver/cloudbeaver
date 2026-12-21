/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { injectable } from '@cloudbeaver/core-di';
import { AIEngineCatalogAccess } from '@cloudbeaver/plugin-ai';
import { AIProfilesResource } from '../AIProfilesResource.js';
import { bindCredentialsInputs } from './getAIProfileCredentialsFormPart.js';
import { NotificationService } from '@cloudbeaver/core-events';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { FormBaseService, FormMode, FormState } from '@cloudbeaver/core-ui';

import type { IAIProfileCredentialsFormState } from './IAIProfileCredentialsFormState.js';

@injectable(() => [LocalizationService, NotificationService, AIProfilesResource, AIEngineCatalogAccess])
export class AIProfileCredentialsFormService extends FormBaseService<IAIProfileCredentialsFormState> {
  private formState: FormState<IAIProfileCredentialsFormState> | null = null;

  constructor(
    localizationService: LocalizationService,
    notificationService: NotificationService,
    private readonly aiProfilesResource: AIProfilesResource,
    private readonly engines: AIEngineCatalogAccess,
  ) {
    super(localizationService, notificationService, 'AIProfileCredentialsForm');
  }

  create(profileId: string): FormState<IAIProfileCredentialsFormState> | null {
    if (this.formState) {
      return null;
    }

    this.formState = new FormState(this, { profileId }).setMode(FormMode.Edit);
    bindCredentialsInputs(this.formState, this.aiProfilesResource, this.engines);
    this.formState.disposeTask.addHandler(() => {
      this.formState = null;
    });

    return this.formState;
  }
}
