/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { importLazyComponent, PlaceholderContainer } from '@cloudbeaver/core-blocks';
import type { SessionExpireService } from '@cloudbeaver/core-root';
import { FormBaseService, type IFormState } from '@cloudbeaver/core-ui';

import type { IConnectionFormProps, IConnectionFormState } from './IConnectionFormState.js';
import type { IConnectionFormOptionsDependencies } from './Options/connectionFormOptionsPartFactory.js';
import type { NetworkHandlerCatalogAccess } from '@cloudbeaver/plugin-network-handlers';

export interface IConnectionFormInputs extends IConnectionFormOptionsDependencies {
  readonly expiry: SessionExpireService;
  readonly network: NetworkHandlerCatalogAccess;
}

const ConnectionFormBaseActionsLoader = importLazyComponent(() => import('./ConnectionFormBaseActions.js').then(m => m.ConnectionFormBaseActions));

export type ConnectionFormContainerProps = {
  formState: IFormState<IConnectionFormState>;
};

export class ConnectionFormService extends FormBaseService<IConnectionFormState, IConnectionFormProps> {
  readonly mainPropertiesContainer: PlaceholderContainer<ConnectionFormContainerProps>;
  readonly providerPropertiesContainer: PlaceholderContainer<ConnectionFormContainerProps>;
  readonly connectionContainer: PlaceholderContainer<ConnectionFormContainerProps>;
  readonly optionsPresentationContainer: PlaceholderContainer<ConnectionFormContainerProps>;
  readonly originInfoContainer: PlaceholderContainer<ConnectionFormContainerProps>;

  constructor(readonly inputs: IConnectionFormInputs) {
    super(inputs.localizationService, inputs.notificationService, 'Connection form');
    this.mainPropertiesContainer = new PlaceholderContainer<ConnectionFormContainerProps>();
    this.providerPropertiesContainer = new PlaceholderContainer<ConnectionFormContainerProps>();
    this.connectionContainer = new PlaceholderContainer<ConnectionFormContainerProps>();
    this.optionsPresentationContainer = new PlaceholderContainer<ConnectionFormContainerProps>();
    this.originInfoContainer = new PlaceholderContainer<ConnectionFormContainerProps>();
    this.actionsContainer.add(ConnectionFormBaseActionsLoader);
  }
}
