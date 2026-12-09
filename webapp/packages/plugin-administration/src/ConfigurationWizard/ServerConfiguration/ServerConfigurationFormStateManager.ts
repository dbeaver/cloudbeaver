/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { makeObservable, observable } from 'mobx';

import type { IFormState } from '@cloudbeaver/core-ui';

import type { ServerConfigurationFormState } from './ServerConfigurationFormState.js';

export class ServerConfigurationFormStateManager {
  formState: ServerConfigurationFormState | null;

  constructor(private readonly createFormState: () => ServerConfigurationFormState) {
    this.formState = null;

    makeObservable(this, {
      formState: observable.ref,
    });
  }

  create(): IFormState<null> {
    if (this.formState) {
      return this.formState;
    }

    this.formState = this.createFormState();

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
