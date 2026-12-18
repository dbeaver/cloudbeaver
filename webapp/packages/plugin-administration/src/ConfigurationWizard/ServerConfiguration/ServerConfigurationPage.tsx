/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import {
  AdministrationPageContent,
  AdministrationPageLayout,
  AdministrationPageNavigation,
  AdministrationTabList,
  type AdministrationItemContentComponent,
  ConfigurationWizardService,
} from '@cloudbeaver/core-administration';
import { ConfirmationDialog, Form, Loader, useFocus, useForm, useFormValidator, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { getFirstException } from '@cloudbeaver/core-utils';
import { TabsState } from '@cloudbeaver/core-ui';

import { getServerConfigurationFormPart } from './getServerConfigurationFormPart.js';
import { ServerConfigurationFormService } from './ServerConfigurationFormService.js';
import { ServerConfigurationFormStateManager } from './ServerConfigurationFormStateManager.js';
import { ServerConfigurationInfoSkeleton } from './ServerConfigurationInfoSkeleton.js';
import { ServerConfigurationPanels } from './ServerConfigurationPanels.js';
import { ServerConfigurationPageHeader } from './ServerConfigurationPageHeader.js';
import { ServerConfigurationPageSkeleton } from './ServerConfigurationPageSkeleton.js';
import { ServerConfigurationService } from './ServerConfigurationService.js';

export const ServerConfigurationPage: AdministrationItemContentComponent = observer(function ServerConfigurationPage({ configurationWizard }) {
  const translate = useTranslate();
  const [focusedRef, ref] = useFocus<HTMLFormElement>({ focusFirstChild: true });
  const serverConfigurationService = useService(ServerConfigurationService);
  const serverConfigurationFormService = useService(ServerConfigurationFormService);
  const commonDialogService = useService(CommonDialogService);
  const notificationService = useService(NotificationService);
  const serverConfigurationFormStateManager = useService(ServerConfigurationFormStateManager);
  const configurationWizardService = useService(ConfigurationWizardService);

  const formState = serverConfigurationFormStateManager.formState;
  const part = formState ? getServerConfigurationFormPart(formState) : null;

  useFormValidator(formState?.validationTask, ref.reference);

  function handleChange() {
    if (configurationWizard) {
      serverConfigurationService.setDone(false);
    }

    if (part && !part.state.serverConfig.adminCredentialsSaveEnabled) {
      part.state.serverConfig.publicCredentialsSaveEnabled = false;
    }
  }

  const changed = formState?.isChanged ?? false;

  async function save() {
    if (!formState || !part) {
      return;
    }

    if (configurationWizard) {
      configurationWizardService.next();
      return;
    }

    if (changed) {
      const { status } = await commonDialogService.open(ConfirmationDialog, {
        title: 'administration_server_configuration_save_confirmation_title',
        message: 'administration_server_configuration_save_confirmation_message',
      });

      if (status === DialogueStateResult.Rejected) {
        return;
      }
    }

    const saved = await serverConfigurationFormStateManager.save();

    if (!saved) {
      const error = getFirstException(part.exception);

      if (error) {
        notificationService.logException(error, 'administration_configuration_wizard_configuration_save_error');
        return;
      }

      notificationService.logError({ title: 'administration_configuration_wizard_configuration_save_error' });
    }
  }

  const form = useForm({
    onSubmit: save,
  });

  if (!formState || !part) {
    return <ServerConfigurationPageSkeleton configurationWizard={configurationWizard} />;
  }

  return (
    <AdministrationPageLayout>
      <ServerConfigurationPageHeader
        configurationWizard={configurationWizard}
        disabled={!changed}
        onCancel={() => formState.reset()}
        onSave={() => form.submit()}
      />
      <Form ref={focusedRef} context={form} name="server_config" contents onChange={handleChange}>
        <TabsState container={serverConfigurationFormService.parts} formState={formState} configurationWizard={configurationWizard}>
          <AdministrationPageNavigation>
            <AdministrationTabList aria-label={translate('administration_configuration_wizard_configuration')} />
          </AdministrationPageNavigation>
          <AdministrationPageContent>
            <Loader suspense fallback={<ServerConfigurationInfoSkeleton />}>
              <ServerConfigurationPanels part={part} />
            </Loader>
          </AdministrationPageContent>
        </TabsState>
      </Form>
    </AdministrationPageLayout>
  );
});
