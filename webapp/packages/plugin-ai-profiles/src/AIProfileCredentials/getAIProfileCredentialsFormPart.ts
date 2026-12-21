/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { createDataContext } from '@cloudbeaver/core-data-context';
import type { IFormState } from '@cloudbeaver/core-ui';
import { AIEngineCatalogAccess } from '@cloudbeaver/plugin-ai';

import { AIProfilesResource } from '../AIProfilesResource.js';
import { AIProfileCredentialsFormPart } from './AIProfileCredentialsFormPart.js';
import type { IAIProfileCredentialsFormState } from './IAIProfileCredentialsFormState.js';

const DATA_CONTEXT_AI_PROFILE_CREDENTIALS_FORM_PART = createDataContext<AIProfileCredentialsFormPart>('ai-profile-credentials-form-part');

const credentialsInputs = createDataContext<{ profiles: AIProfilesResource; engines: AIEngineCatalogAccess }>('ai-profile-credentials-inputs');

export function bindCredentialsInputs(
  formState: IFormState<IAIProfileCredentialsFormState>,
  profiles: AIProfilesResource,
  engines: AIEngineCatalogAccess,
): void {
  formState.dataContext.set(credentialsInputs, { profiles, engines }, formState.id);
}

export function getAIProfileCredentialsFormPart(formState: IFormState<IAIProfileCredentialsFormState>): AIProfileCredentialsFormPart {
  return formState.getPart(DATA_CONTEXT_AI_PROFILE_CREDENTIALS_FORM_PART, context => {
    const { profiles, engines } = context.get(credentialsInputs)!;
    return new AIProfileCredentialsFormPart(formState, profiles, engines);
  });
}
