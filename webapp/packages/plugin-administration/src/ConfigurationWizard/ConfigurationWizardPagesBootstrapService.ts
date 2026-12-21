/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { Context } from 'effect';
import { createElement } from 'react';

import {
  ADMINISTRATION_SERVER_CONFIGURATION_ITEM,
  AdministrationItemService,
  AdministrationItemType,
  ConfigurationWizardService,
} from '@cloudbeaver/core-administration';
import { ConfirmationDialog, importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import type { ProductSession } from '@cloudbeaver/core-root/module';
import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { ProductMetadataAccess, SessionExpireService } from '@cloudbeaver/core-root';
import { formValidationContext } from '@cloudbeaver/core-ui';
import { getFirstException } from '@cloudbeaver/core-utils';

import type { ConfigurationWizardCompletionBinding } from './ServerConfiguration/ConfigurationWizardCompletionBinding.js';
import { ServerConfigurationFormService } from './ServerConfiguration/ServerConfigurationFormService.js';
import { ServerConfigurationFormStateManager } from './ServerConfiguration/ServerConfigurationFormStateManager.js';
import { ServerConfigurationService } from './ServerConfiguration/ServerConfigurationService.js';

const FinishPage = importLazyComponent(() => import('./Finish/FinishPage.js').then(m => m.FinishPage));
const FinishPageDrawerItem = importLazyComponent(() => import('./Finish/FinishPageDrawerItem.js').then(m => m.FinishPageDrawerItem));
const ServerConfigurationDrawerItem = importLazyComponent(() =>
  import('./ServerConfiguration/ServerConfigurationDrawerItem.js').then(m => m.ServerConfigurationDrawerItem),
);

const WelcomeDrawerItem = importLazyComponent(() => import('./Welcome/WelcomeDrawerItem.js').then(m => m.WelcomeDrawerItem));
const WelcomePage = importLazyComponent(() => import('./Welcome/WelcomePage.js').then(m => m.WelcomePage));

export const WELCOME_WIZARD_PAGE_NAME = 'welcome';

@injectable(() => [
  AdministrationItemService,
  ConfigurationWizardService,
  ServerConfigurationFormStateManager,
  CommonDialogService,
  ServerConfigurationService,
  ProductMetadataAccess,
  ServerConfigurationFormService,
  NotificationService,
  SessionExpireService,
])
export class ConfigurationWizardPagesBootstrapService extends Bootstrap {
  constructor(
    private readonly administrationItemService: AdministrationItemService,
    private readonly configurationWizardService: ConfigurationWizardService,
    private readonly serverConfigurationFormStateManager: ServerConfigurationFormStateManager,
    private readonly commonDialogService: CommonDialogService,
    private readonly serverConfigurationService: ServerConfigurationService,
    private readonly productMetadata: ProductMetadataAccess,
    private readonly serverConfigurationFormService: ServerConfigurationFormService,
    private readonly notificationService: NotificationService,
    private readonly sessionExpireService: SessionExpireService,
  ) {
    super();
  }

  override register(): void {
    this.registerWithCompletion();
  }

  registerWithCompletion(
    application?: ProductSession['Service']['application'],
    completion?: Context.Service.Shape<typeof ConfigurationWizardCompletionBinding>,
  ): void {
    const ServerConfigurationPage = importLazyComponent(() =>
      import('./ServerConfiguration/ServerConfigurationPage.js').then(({ ServerConfigurationPage }) => {
        const bindings = {
          completion: this.serverConfigurationService,
          formParts: this.serverConfigurationFormService.parts,
          dialogs: this.commonDialogService,
          notifications: this.notificationService,
          formManager: this.serverConfigurationFormStateManager,
          wizard: this.configurationWizardService,
          sessionExpiry: this.sessionExpireService,
        };

        if (!application || !completion) {
          return ({ configurationWizard }: { configurationWizard: boolean }) =>
            createElement(ServerConfigurationPage, { configurationWizard, bindings });
        }

        const scopedBindings = { ...bindings, completion };

        return function BoundServerConfigurationPage({ configurationWizard }: { configurationWizard: boolean }) {
          if (useEffectApplicationSessionOwner() !== application) {
            return null;
          }

          return createElement(ServerConfigurationPage, {
            configurationWizard,
            bindings: scopedBindings,
          });
        };
      }),
    );

    this.administrationItemService.create({
      name: WELCOME_WIZARD_PAGE_NAME,
      type: AdministrationItemType.ConfigurationWizard,
      configurationWizardOptions: {
        description: 'administration_configuration_wizard_welcome_step_description',
      },
      order: 1,
      getContentComponent: () => WelcomePage,
      getDrawerComponent: () => WelcomeDrawerItem,
    });

    this.administrationItemService.create({
      name: ADMINISTRATION_SERVER_CONFIGURATION_ITEM,
      type: AdministrationItemType.Default,
      configurationWizardOptions: {
        description: 'administration_configuration_wizard_configuration_step_description',
        order: 1.5,
        isDone: completion?.readIsDone ?? (() => this.serverConfigurationService.isDone),
        onFinish: async () => {
          const state = this.serverConfigurationFormStateManager.formState;

          if (state) {
            const contexts = await state.validationTask.execute(state);
            const validation = contexts.getContext(formValidationContext);

            return validation.valid;
          }

          return true;
        },
        onConfigurationFinish: async () => {
          const state = this.serverConfigurationFormStateManager.formState;

          if (state) {
            const saved = await state.save();

            if (!saved) {
              const error = getFirstException(state.exception);

              if (error) {
                throw getFirstException(error);
              }

              throw new Error('Configuration submission did not complete');
            }

            state.assertActive();
            this.productMetadata.invalidate();
            await state.editor.refreshSession();
            state.assertActive();
            await this.serverConfigurationFormStateManager.destroy();
          }
        },
        onLoad: async () => {
          await this.serverConfigurationFormStateManager.create();
        },
      },
      order: 2,
      onLoad: async () => {
        await this.serverConfigurationFormStateManager.create();
      },
      onDeActivate: configurationWizard => {
        // so onFinish can be called with all required data from the form during easy config mode
        if (configurationWizard) {
          return;
        }

        const state = this.serverConfigurationFormStateManager.formState;

        if (state?.current && state.editor.hasUnresolvedReceipt()) {
          state.reset();
          return;
        }

        return this.serverConfigurationFormStateManager.destroy();
      },
      canDeActivate: async configurationWizard => {
        const state = this.serverConfigurationFormStateManager.formState;

        if (state && !state.current) {
          return true;
        }

        if (state?.isSaving) {
          return false;
        }

        if (!configurationWizard && state?.isChanged) {
          const revision = state.editor.revision;
          const { status } = await this.commonDialogService.open(ConfirmationDialog, {
            title: 'ui_discard_changes',
            message: 'ui_discard_changes_message',
            confirmActionText: 'ui_discard',
            cancelActionText: 'ui_keep_editing',
          });

          if (status === DialogueStateResult.Rejected) {
            return false;
          }

          if (
            this.serverConfigurationFormStateManager.formState !== state ||
            !state.current ||
            state.editor.revision !== revision ||
            state.isSaving
          ) {
            return false;
          }
        }

        return !state || (this.serverConfigurationFormStateManager.formState === state && state.current);
      },
      getContentComponent: () => ServerConfigurationPage,
      getDrawerComponent: () => ServerConfigurationDrawerItem,
    });

    const FinishContent = application
      ? importLazyComponent(() => import('./Finish/bindFinishPage.js').then(m => m.bindFinishPage(application, this.configurationWizardService)))
      : FinishPage;

    this.administrationItemService.create({
      name: 'finish',
      type: AdministrationItemType.ConfigurationWizard,
      configurationWizardOptions: {
        description: 'administration_configuration_wizard_finish_step_description',
        isDisabled: () => !this.configurationWizardService.canFinish,
      },
      canActivate: () => this.configurationWizardService.canFinish,
      getContentComponent: () => FinishContent,
      getDrawerComponent: () => FinishPageDrawerItem,
    });
  }
}
