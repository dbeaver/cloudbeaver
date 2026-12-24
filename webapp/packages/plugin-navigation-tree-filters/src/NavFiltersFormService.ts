/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable, IServiceProvider } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { FormBaseService, FormMode, FormState, type IFormProps } from '@cloudbeaver/core-ui';

import type { IFilterEditor } from './NavigationTreeFiltersDialog/useFilterEditor.js';
import type { NavFilterScope } from './NavNodeFilters.js';

export interface INavFiltersFormState {
  nodePath: string;
  scope: NavFilterScope;
}

export interface INavFiltersFormProps extends IFormProps<INavFiltersFormState> {
  editors: Record<string, IFilterEditor | undefined>;
}

@injectable(() => [LocalizationService, NotificationService, IServiceProvider])
export class NavFiltersFormService extends FormBaseService<INavFiltersFormState, INavFiltersFormProps> {
  constructor(
    localizationService: LocalizationService,
    notificationService: NotificationService,
    private readonly serviceProvider: IServiceProvider,
  ) {
    super(localizationService, notificationService, 'NavFiltersForm');
  }

  create(nodePath: string): FormState<INavFiltersFormState> {
    return new FormState<INavFiltersFormState>(this.serviceProvider, this, { nodePath, scope: 'user' }).setMode(FormMode.Edit);
  }
}
