/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createDataContext } from '@cloudbeaver/core-data-context';
import type { IFormState } from '@cloudbeaver/core-ui';
import type { AIProfileFormService } from '../AIProfileFormService.js';
import type { IAIProfileFormState } from '../IAIProfileFormState.js';
import { AIProfileFormPart } from './AIProfileFormPart.js';

const DATA_CONTEXT_AI_PROFILE_FORM_PART = createDataContext<AIProfileFormPart>('ai-profile-form-part');

export function getAIProfileFormPart(formState: IFormState<IAIProfileFormState>): AIProfileFormPart {
  return formState.getPart(DATA_CONTEXT_AI_PROFILE_FORM_PART, () => {
    const { aiProfilesResource, aiProfileCredentialsService, aiEngineDescriptorAccess } = formState.service as AIProfileFormService;

    return new AIProfileFormPart(formState, aiProfilesResource, aiProfileCredentialsService, aiEngineDescriptorAccess);
  });
}
