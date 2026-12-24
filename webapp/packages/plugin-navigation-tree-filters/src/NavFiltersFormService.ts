/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { injectable, IServiceProvider } from '@cloudbeaver/core-di';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { LocalizationService } from '@cloudbeaver/core-localization';
import type { NavNode } from '@cloudbeaver/core-navigation-tree';
import { FormBaseService, FormMode, FormState, type IFormProps } from '@cloudbeaver/core-ui';

import type { IFilters } from './NavigationTreeFiltersDialog/useFilters.js';
import type { NavFilterScope } from './NavNodeFilters.js';

const NavigationTreeFiltersDialog = importLazyComponent(() =>
  import('./NavigationTreeFiltersDialog/NavigationTreeFiltersDialog.js').then(m => m.NavigationTreeFiltersDialog),
);

export interface INavFiltersFormState {
  readonly nodePath: string;
  readonly scope: NavFilterScope;
}

export interface INavFiltersFormProps extends IFormProps<INavFiltersFormState> {
  filtersByScope: Record<string, IFilters | undefined>;
}

@injectable(() => [LocalizationService, NotificationService, IServiceProvider, CommonDialogService])
export class NavFiltersFormService extends FormBaseService<INavFiltersFormState, INavFiltersFormProps> {
  constructor(
    localizationService: LocalizationService,
    notificationService: NotificationService,
    private readonly serviceProvider: IServiceProvider,
    private readonly commonDialogService: CommonDialogService,
  ) {
    super(localizationService, notificationService, 'NavFiltersForm');
  }

  create(nodePath: string, scope: NavFilterScope): FormState<INavFiltersFormState> {
    return new FormState<INavFiltersFormState>(this.serviceProvider, this, { nodePath, scope }).setMode(FormMode.Edit);
  }

  async open(node: NavNode): Promise<void> {
    const userFormState = this.create(node.uri, 'user');
    const allUsersFormState = this.create(node.uri, 'allUsers');

    try {
      const dialog = this.commonDialogService.open(
        NavigationTreeFiltersDialog,
        { node, userFormState, allUsersFormState, onClose: () => this.commonDialogService.rejectDialog(dialog) },
        { persistent: true },
      );

      await dialog;
    } finally {
      await Promise.all([userFormState.dispose(), allUsersFormState.dispose()]);
    }
  }
}
