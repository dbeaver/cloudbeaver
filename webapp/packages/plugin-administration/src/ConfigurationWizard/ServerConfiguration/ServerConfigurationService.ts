/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { makeObservable, observable } from 'mobx';

import { PlaceholderContainer } from '@cloudbeaver/core-blocks';
import { formValidationContext, type IFormState } from '@cloudbeaver/core-ui';

import type { IServerConfigurationFormPartState } from './IServerConfigurationFormPartState.js';
import type { ServerConfigurationFormService } from './ServerConfigurationFormService.js';

export interface IConfigurationPlaceholderProps {
  configurationWizard: boolean;
  state: IServerConfigurationFormPartState;
}

export interface IServerInfoPlaceholderProps extends IConfigurationPlaceholderProps {
  formState: IFormState<null>;
}

export class ServerConfigurationService {
  isDone: boolean;

  readonly securitySettingsContainer: PlaceholderContainer<IConfigurationPlaceholderProps>;
  readonly serverInfoContainer: PlaceholderContainer<IServerInfoPlaceholderProps>;
  private readonly onValidate: Parameters<ServerConfigurationFormService['onValidate']['addHandler']>[0] = (_, contexts) => {
    const validation = contexts.getContext(formValidationContext);
    this.setDone(validation.valid);
  };

  constructor(private readonly serverConfigurationFormService: ServerConfigurationFormService) {
    this.isDone = false;
    this.securitySettingsContainer = new PlaceholderContainer();
    this.serverInfoContainer = new PlaceholderContainer();

    this.serverConfigurationFormService.onValidate.addHandler(this.onValidate);

    makeObservable(this, {
      isDone: observable.ref,
    });
  }

  releaseListeners(): void {
    this.serverConfigurationFormService.onValidate.removeHandler(this.onValidate);
  }

  setDone(value: boolean): void {
    this.isDone = value;
  }
}
