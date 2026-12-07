/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { SettingsAdministrationService } from '@cloudbeaver/plugin-settings-administration';
import { ServerSettingsService } from '@cloudbeaver/core-root';
import { ServerConfigurationBootstrap } from '@cloudbeaver/core-root/ServerConfiguration/compatibility/ServerConfigurationBootstrap.js';
import { SettingsResolverService } from '@cloudbeaver/core-settings';
import { getServerConfigurationFormPart, ServerConfigurationFormStateManager } from '@cloudbeaver/plugin-administration';
import { Effect } from 'effect';

@injectable(() => [
  SettingsAdministrationService,
  ServerSettingsService,
  SettingsResolverService,
  ServerConfigurationBootstrap,
  ServerConfigurationFormStateManager,
])
export class SettingsDefaultAdministrationBootstrap extends Bootstrap {
  constructor(
    private readonly settingsAdministrationService: SettingsAdministrationService,
    private readonly serverSettingsService: ServerSettingsService,
    private readonly resolver: SettingsResolverService,
    private readonly configuration: ServerConfigurationBootstrap,
    private readonly forms: ServerConfigurationFormStateManager,
  ) {
    super();
  }

  override register(): void {
    this.settingsAdministrationService.tabsContainer.add({
      key: 'default',
      name: 'plugin_settings_default_administration_settings_tab_name',
      order: 0,
      options: {
        source: async ({ configurationWizard }) => {
          if (configurationWizard) {
            const form = await this.forms.create();
            const part = getServerConfigurationFormPart(form);
            await part.load();
            form.assertActive();

            if (part.exception) {
              throw part.exception;
            }

            const source = form.editor.products;
            const resolver = form.editor.settingsResolver(this.resolver);

            return {
              source,
              resolver,
              current: () => form.current,
              revision: () => source.revision,
              saving: () => form.isSaving,
              discard: () => form.editor.discardProducts(),
              restoreDefaults: () => form.editor.restoreProductDefaults(),
              dispose: () => resolver.dispose(),
            };
          }

          const session = this.configuration.capture();
          const acquired = await session.acquire(
            Effect.gen({ self: this }, function* acquireAdministrationSettings() {
              const source = yield* this.serverSettingsService.createStandaloneDraft(session);
              const resolver = yield* source.resolver(this.resolver);

              return { source, resolver };
            }),
          );

          return {
            ...acquired.value,
            current: () => acquired.value.source.active && session.active,
            revision: () => acquired.value.source.revision,
            saving: () => acquired.value.source.isSaving,
            retire: () => acquired.value.source.draft.retire(),
            dispose: acquired.close,
          };
        },
        accessor: ['server'],
      },
      panel: () => () => null,
    });
  }
}
