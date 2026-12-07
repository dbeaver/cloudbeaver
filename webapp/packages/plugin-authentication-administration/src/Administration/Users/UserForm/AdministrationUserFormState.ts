/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IServiceProvider } from '@cloudbeaver/core-di';
import { FormState } from '@cloudbeaver/core-ui';

import type { AdministrationUserFormService, IUserFormState } from './AdministrationUserFormService.js';

export class AdministrationUserFormState extends FormState<IUserFormState> {
  private retiring = false;

  get disposed(): boolean {
    return this.retiring;
  }

  constructor(serviceProvider: IServiceProvider, administrationUserFormService: AdministrationUserFormService, config: IUserFormState) {
    super(serviceProvider, administrationUserFormService, config);
  }

  override dispose(): Promise<void> {
    this.retiring = true;
    return super.dispose();
  }
}
