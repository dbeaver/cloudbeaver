/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AtomRef } from 'effect/reactivity';
import { createAtom } from 'mobx';

import { PlaceholderContainer } from '@cloudbeaver/core-blocks';
import { injectable } from '@cloudbeaver/core-di';
import { executionExceptionContext, ExecutorInterrupter } from '@cloudbeaver/core-executor';
import { formValidationContext, type IFormState } from '@cloudbeaver/core-ui';

import type { IServerConfigurationFormPartState } from './IServerConfigurationFormPartState.js';
import { ServerConfigurationFormService } from './ServerConfigurationFormService.js';
import type { ConfigurationEditor } from './ConfigurationEditor.js';
import { getServerConfigurationFormPart } from './getServerConfigurationFormPart.js';
import type { ServerConfigurationFormPart } from './ServerConfigurationFormPart.js';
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
  private readonly completion = AtomRef.make<ServerConfigurationFormPart | null>(null);
  private readonly completionObservation = createAtom('Configuration wizard completion');

  readonly securitySettingsContainer: PlaceholderContainer<IConfigurationPlaceholderProps>;
  readonly serverInfoContainer: PlaceholderContainer<IServerInfoPlaceholderProps>;

  constructor(private readonly serverConfigurationFormService: ServerConfigurationFormService) {
    this.securitySettingsContainer = new PlaceholderContainer();
    this.serverInfoContainer = new PlaceholderContainer();

    this.serverConfigurationFormService.onValidate.addPostHandler((data, contexts) => {
      const validation = contexts.getContext(formValidationContext);
      const { exception } = contexts.getContext(executionExceptionContext);
      const accepted = validation.valid && exception === null && !ExecutorInterrupter.isInterrupted(contexts);

      this.selectCompletion(accepted ? getServerConfigurationFormPart(data) : null);
    });
  }

  setDone(value: boolean): void {
    if (!value) {
      this.selectCompletion(null);
    }
  }

  get isDone(): boolean {
    this.completionObservation.reportObserved();
    return this.completion.value?.isValidated ?? false;
  }

  private selectCompletion(part: ServerConfigurationFormPart | null): void {
    if (this.completion.value !== part) {
      this.completion.set(part);
      this.completionObservation.reportChanged();
    }
  }
}
