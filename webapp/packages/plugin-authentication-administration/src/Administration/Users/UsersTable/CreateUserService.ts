/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { SubjectCreationPanel } from '../SubjectCreationPanel.js';

import { importLazyComponent, PlaceholderContainer } from '@cloudbeaver/core-blocks';
import { injectable } from '@cloudbeaver/core-di';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { OptionsPanelService } from '@cloudbeaver/core-ui';

import { AdministrationUserFormService } from '../UserForm/AdministrationUserFormService.js';
import { AdministrationUserFormState } from '../UserForm/AdministrationUserFormState.js';

const CreateUser = importLazyComponent(() => import('./CreateUser.js').then(m => m.CreateUser));
const panelGetter = () => CreateUser;

export interface IToolsContainerProps {
  param: string | null | undefined;
}

@injectable(() => [AdministrationUserFormService, OptionsPanelService, CommonDialogService])
export class CreateUserService extends SubjectCreationPanel<AdministrationUserFormState> {
  readonly toolsContainer = new PlaceholderContainer<IToolsContainerProps>();
  constructor(
    administrationUserFormService: AdministrationUserFormService,
    optionsPanelService: OptionsPanelService,
    commonDialogService: CommonDialogService,
  ) {
    super(
      optionsPanelService,
      commonDialogService,
      administrationUserFormService.effects,
      panelGetter,
      () => new AdministrationUserFormState(administrationUserFormService, { userId: null }),
    );
  }
}
