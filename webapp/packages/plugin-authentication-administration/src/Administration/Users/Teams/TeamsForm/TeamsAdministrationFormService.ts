/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { NotificationService } from '@cloudbeaver/core-events';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { FormBaseService, type IFormProps } from '@cloudbeaver/core-ui';

export interface ITeamFormState {
  teamId: string | null;
}

export type TeamFormProps = IFormProps<ITeamFormState>;

export class TeamsAdministrationFormService extends FormBaseService<ITeamFormState, TeamFormProps> {
  static readonly inject = [LocalizationService, NotificationService] as const;

  constructor(localizationService: LocalizationService, notificationService: NotificationService) {
    super(localizationService, notificationService, 'Administration Team form');
  }
}
