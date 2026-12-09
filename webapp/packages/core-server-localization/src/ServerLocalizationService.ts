/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { LocalizationService } from '@cloudbeaver/core-localization';
import type { ServerConfigResource } from '@cloudbeaver/core-root';

export class ServerLocalizationService {
  private readonly onConfigurationChanged = this.updateSupportedLocalization.bind(this);

  constructor(
    private readonly serverConfigResource: ServerConfigResource,
    private readonly localizationService: LocalizationService,
  ) {
    this.serverConfigResource.onDataUpdate.addHandler(this.onConfigurationChanged);
  }

  releaseListeners(): void {
    this.serverConfigResource.onDataUpdate.removeHandler(this.onConfigurationChanged);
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
