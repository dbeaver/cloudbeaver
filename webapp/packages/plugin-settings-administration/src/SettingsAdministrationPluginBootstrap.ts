/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationItemService, AdministrationItemType, type AdministrationItemContentProps } from '@cloudbeaver/core-administration';
import { ConfirmationDialog, importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { SessionExpireService } from '@cloudbeaver/core-root';
import { SettingsManagerService, SettingsProviderService, SettingsResolverService } from '@cloudbeaver/core-settings';
import { createElement } from 'react';

import { SettingsAdministrationService } from './SettingsAdministrationService.js';

const SettingsDrawerItem = importLazyComponent(() => import('./SettingsDrawerItem.js').then(module => module.SettingsDrawerItem));

@injectable(() => [
  AdministrationItemService,
  SettingsAdministrationService,
  CommonDialogService,
  SettingsResolverService,
  NotificationService,
  SettingsManagerService,
  SettingsProviderService,
  SessionExpireService,
])
export class SettingsAdministrationPluginBootstrap extends Bootstrap {
  constructor(
    private readonly administrationItemService: AdministrationItemService,
    private readonly settingsAdministrationService: SettingsAdministrationService,
    private readonly commonDialogService: CommonDialogService,
    private readonly settingsResolverService: SettingsResolverService,
    private readonly notificationService: NotificationService,
    private readonly settingsManagerService: SettingsManagerService,
    private readonly settingsProviderService: SettingsProviderService,
    private readonly sessionExpireService: SessionExpireService,
  ) {
    super();
  }

  override register(): void | Promise<void> {
    const settingsCatalog = {
      loaderSource: this.settingsManagerService,
      schemaSource: this.settingsProviderService,
      sessionExpiry: this.sessionExpireService,
    };

    const SettingsAdministration = importLazyComponent(() =>
      import('./SettingsAdministration.js').then(
        ({ SettingsAdministration }) =>
          (props: AdministrationItemContentProps) =>
            createElement(SettingsAdministration, {
              ...props,
              settingsAdministrationService: this.settingsAdministrationService,
              settingsResolver: this.settingsResolverService,
              settingsCatalog,
              notificationService: this.notificationService,
            }),
      ),
    );

    this.administrationItemService.create({
      name: 'settings',
      type: AdministrationItemType.Default,
      order: 3,
      onActivate: async configurationWizard => {
        await this.settingsAdministrationService.open(configurationWizard);
      },
      configurationWizardOptions: {
        description: 'plugin_settings_administration_drawer_item_title',
      },
      canDeActivate: async configurationWizard => {
        const page = this.settingsAdministrationService.page;

        if (page?.saving) {
          return false;
        }

        if (configurationWizard) {
          return true;
        }

        const revision = page?.revision;
        const edited = page?.edited;

        if (edited) {
          const { status } = await this.commonDialogService.open(ConfirmationDialog, {
            title: 'ui_discard_changes',
            message: 'ui_discard_changes_message',
            confirmActionText: 'ui_discard',
            cancelActionText: 'ui_keep_editing',
          });

          if (status === DialogueStateResult.Rejected) {
            return false;
          }
        }

        return !page || (!page.saving && page.revision === revision && this.settingsAdministrationService.page === page);
      },
      onDeActivate: () => this.settingsAdministrationService.close(this.settingsAdministrationService.page),
      getContentComponent: () => SettingsAdministration,
      getDrawerComponent: () => SettingsDrawerItem,
    });
  }
}
