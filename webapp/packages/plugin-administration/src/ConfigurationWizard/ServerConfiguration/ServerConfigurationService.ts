/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { Context } from 'effect';

import { PlaceholderContainer } from '@cloudbeaver/core-blocks';
import { injectable } from '@cloudbeaver/core-di';
import type { IFormState } from '@cloudbeaver/core-ui';

import type { IServerConfigurationFormPartState } from './IServerConfigurationFormPartState.js';
import { ServerConfigurationFormService } from './ServerConfigurationFormService.js';
import type { ConfigurationEditor } from './ConfigurationEditor.js';
import { ConfigurationWizardCompletionBinding } from './ConfigurationWizardCompletionBinding.js';
import type { IServerConfigurationFeatureBinding } from './Features/ServerConfigurationFeatureList.js';

export interface IConfigurationPlaceholderProps {
  configurationWizard: boolean;
  state: IServerConfigurationFormPartState;
  editor: ConfigurationEditor;
  features?: IServerConfigurationFeatureBinding;
}

export interface IServerInfoPlaceholderProps extends IConfigurationPlaceholderProps {
  formState: IFormState<null>;
}

@injectable(() => [ServerConfigurationFormService])
export class ServerConfigurationService {
  private readonly completion: Context.Service.Shape<typeof ConfigurationWizardCompletionBinding>;

  readonly securitySettingsContainer: PlaceholderContainer<IConfigurationPlaceholderProps>;
  readonly serverInfoContainer: PlaceholderContainer<IServerInfoPlaceholderProps>;

  constructor(
    serverConfigurationFormService: ServerConfigurationFormService,
    completion?: Context.Service.Shape<typeof ConfigurationWizardCompletionBinding>,
  ) {
    this.securitySettingsContainer = new PlaceholderContainer();
    this.serverInfoContainer = new PlaceholderContainer();

    this.completion = completion ?? ConfigurationWizardCompletionBinding.unscoped(serverConfigurationFormService.onValidate);
  }

  setDone(value: boolean): void {
    this.completion.setDone(value);
  }

  get isDone(): boolean {
    return this.completion.readIsDone();
  }
}
