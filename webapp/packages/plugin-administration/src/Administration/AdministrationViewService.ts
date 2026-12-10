/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AdministrationScreenService, type IAdministrationItemRoute } from '@cloudbeaver/core-administration';
import { type IActiveView, View } from '@cloudbeaver/core-view';

export class AdministrationViewService extends View<IAdministrationItemRoute | null> {
  static readonly inject = [AdministrationScreenService] as const;

  constructor(private readonly administrationScreenService: AdministrationScreenService) {
    super();
    this.getView = this.getView.bind(this);
  }

  getView(): IActiveView<IAdministrationItemRoute | null> | null {
    return {
      context: this.administrationScreenService.activeScreen,
      extensions: [],
    };
  }
}
