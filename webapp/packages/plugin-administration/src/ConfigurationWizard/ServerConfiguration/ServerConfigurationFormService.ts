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

export type ServerConfigurationFormProps = IFormProps<null> & {
  configurationWizard: boolean;
};

@injectable(() => [LocalizationService, NotificationService])
export class ServerConfigurationFormService extends FormBaseService<null, ServerConfigurationFormProps, { getLoadingSlot: () => React.ReactNode }> {
  constructor(localizationService: LocalizationService, notificationService: NotificationService) {
    super(localizationService, notificationService, 'Server Configuration form');
  }
}
