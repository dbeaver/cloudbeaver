/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { SessionExpireService } from '@cloudbeaver/core-root';
import { ProductInfoService } from '@cloudbeaver/plugin-product-information-administration';

@injectable(() => [ProductInfoService, SessionExpireService])
export class SystemInformationBootstrap extends Bootstrap {
  constructor(
    private readonly productInfoService: ProductInfoService,
    private readonly sessionExpireService: SessionExpireService,
  ) {
    super();
  }

  override register(): void {
    const isExpired = () => this.sessionExpireService.expired;
    const SystemInformation = importLazyComponent(() => import('./SystemInformation.js').then(m => m.createSystemInformation(isExpired)));

    this.productInfoService.addSubItem({
      key: 'system-information',
      name: 'plugin_system_information_administration_tab_title',
      panel: () => SystemInformation,
      order: 2,
    });
  }
}
