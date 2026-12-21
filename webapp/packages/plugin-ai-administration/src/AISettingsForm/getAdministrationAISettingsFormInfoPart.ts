/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createDataContext } from '@cloudbeaver/core-data-context';
import type { IFormState } from '@cloudbeaver/core-ui';
import type { AdministrationAISettingsFormState } from './AdministrationAISettingsFormState.js';

import { AdministrationAISettingsInfoPart } from './AdministrationAISettingsInfoPart.js';

const DATA_CONTEXT_ADMINISTRATION_AI_SETTINGS_FORM_INFO_PART = createDataContext<AdministrationAISettingsInfoPart>(
  'Administration AI Settings Info Part',
);

export function getAdministrationAISettingsFormInfoPart(formState: IFormState<null>): AdministrationAISettingsInfoPart {
  return formState.getPart(DATA_CONTEXT_ADMINISTRATION_AI_SETTINGS_FORM_INFO_PART, () => {
    const { aiSettingsResource, aiProfilesResource } = (formState as AdministrationAISettingsFormState).administrationAISettingsFormService;

    return new AdministrationAISettingsInfoPart(formState, aiSettingsResource, aiProfilesResource);
  });
}
