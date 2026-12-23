/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { inject } from '@cloudbeaver/core-di';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { ServerConfigResource } from '@cloudbeaver/core-root';

export class ServerLocalizationService {
  private readonly serverConfigResource = inject(ServerConfigResource);
  private readonly localizationService = inject(LocalizationService);

  constructor() {
    this.serverConfigResource.onDataUpdate.addHandler(this.updateSupportedLocalization.bind(this));
  }

  private updateSupportedLocalization() {
    const supportedLanguages = this.serverConfigResource.data?.supportedLanguages;

    if (supportedLanguages) {
      this.localizationService.setSupportedLanguages(
        supportedLanguages.map(lang => ({
          isoCode: lang.isoCode,
          name: lang.displayName ?? lang.isoCode,
          nativeName: lang.nativeName,
        })),
      );
    }
  }
}
