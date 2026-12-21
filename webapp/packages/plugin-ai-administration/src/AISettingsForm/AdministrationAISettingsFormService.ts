/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { FormBaseService, type IFormProps } from '@cloudbeaver/core-ui';
import { AISettingsResource } from '@cloudbeaver/plugin-ai';
import { AIProfilesResource } from '@cloudbeaver/plugin-ai-profiles';

export type AdministrationAISettingsFormProps = IFormProps<null>;

@injectable(() => [LocalizationService, NotificationService, AISettingsResource, AIProfilesResource])
export class AdministrationAISettingsFormService extends FormBaseService<null, AdministrationAISettingsFormProps> {
  constructor(
    localizationService: LocalizationService,
    notificationService: NotificationService,
    readonly aiSettingsResource: AISettingsResource,
    readonly aiProfilesResource: AIProfilesResource,
  ) {
    super(localizationService, notificationService, 'Administration AI Settings form');
  }
}
