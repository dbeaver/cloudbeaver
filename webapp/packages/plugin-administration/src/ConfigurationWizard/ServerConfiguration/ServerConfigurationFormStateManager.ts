/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { makeObservable, observable } from 'mobx';

import { Container, inject } from '@cloudbeaver/core-di';
import type { IFormState } from '@cloudbeaver/core-ui';

import { ServerConfigurationFormService } from './ServerConfigurationFormService.js';
import { ServerConfigurationFormState } from './ServerConfigurationFormState.js';

export class ServerConfigurationFormStateManager {
  private readonly serviceProvider: Container<any> = inject(Container);
  private readonly serverConfigurationFormService = inject(ServerConfigurationFormService);

  formState: ServerConfigurationFormState | null;

  constructor() {
    this.formState = null;

    makeObservable(this, {
      formState: observable.ref,
    });
  }

  create(): IFormState<null> {
    if (this.formState) {
      return this.formState;
    }

    this.formState = new ServerConfigurationFormState(this.serviceProvider, this.serverConfigurationFormService);

    return this.formState;
  }

  async save(): Promise<boolean> {
    if (!this.formState) {
      return false;
    }

    return await this.formState.save();
  }

  destroy(): void {
    if (this.formState) {
      this.formState?.dispose();
      this.formState = null;
    }
  }
}
