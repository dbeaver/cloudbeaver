/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useAtomValue } from '@effect/atom-react';

import {
  AdministrationPageContent,
  AdministrationPageHeader,
  AdministrationPageLayout,
  AdministrationPageNavigation,
  AdministrationTabList,
  type ConfigurationWizardService,
} from '@cloudbeaver/core-administration';
import { Button, ConfirmationDialog, Form, useFocus, useForm, useFormValidator, useTranslate } from '@cloudbeaver/core-blocks';
import { type CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import type { NotificationService } from '@cloudbeaver/core-events';
import { getFirstException } from '@cloudbeaver/core-utils';
import { TabPanelList, TabsState } from '@cloudbeaver/core-ui';

import type { ServerConfigurationFormPart } from './ServerConfigurationFormPart.js';
import type { ServerConfigurationFormService } from './ServerConfigurationFormService.js';
import type { ServerConfigurationFormState } from './ServerConfigurationFormState.js';
import type { ServerConfigurationFormStateManager } from './ServerConfigurationFormStateManager.js';
import { ServerConfigurationPageHeader } from './ServerConfigurationPageHeader.js';
import type { ServerConfigurationService } from './ServerConfigurationService.js';
import { ServerConfigurationStatus } from './ServerConfigurationStatus.js';

export interface IServerConfigurationPageBindings {
  completion: Pick<ServerConfigurationService, 'setDone'>;
  formParts: ServerConfigurationFormService['parts'];
  dialogs: Pick<CommonDialogService, 'open'>;
  notifications: Pick<NotificationService, 'logException' | 'logError'>;
  formManager: Pick<ServerConfigurationFormStateManager, 'formState' | 'getSnapshot' | 'subscribe'>;
  wizard: Pick<ConfigurationWizardService, 'next'>;
}

interface IServerConfigurationPageContentProps {
  configurationWizard: boolean;
  bindings: IServerConfigurationPageBindings;
  formState: ServerConfigurationFormState;
  part: ServerConfigurationFormPart;
}

export const ServerConfigurationPageContent = observer(function ServerConfigurationPageContent({
  configurationWizard,
  bindings,
  formState,
  part,
}: IServerConfigurationPageContentProps) {
  const translate = useTranslate();
  const [focusedRef, ref] = useFocus<HTMLFormElement>({ focusFirstChild: true });
  const { completion, formParts, dialogs, notifications, formManager, wizard } = bindings;
  const { isChanged: changed, isSaving } = useAtomValue(formState.actions);

  useFormValidator(formState.validationTask, ref.reference);

  function handleChange() {
    if (!formState.current || formManager.formState !== formState) {
      return;
    }

    if (configurationWizard) {
      completion.setDone(false);
    }

    if (formState.current && formManager.formState === formState) {
      part.editor.normalizeCredentialSaving();
    }
  }

  async function save() {
    if (!formState.current || formManager.formState !== formState) {
      return;
    }

    if (configurationWizard) {
      wizard.next();
      return;
    }

    if (formState.isChanged) {
      const revision = part.editor.revision;
      const { status } = await dialogs.open(ConfirmationDialog, {
        title: 'administration_server_configuration_save_confirmation_title',
        message: 'administration_server_configuration_save_confirmation_message',
      });

      if (status === DialogueStateResult.Rejected) {
        return;
      }

      if (!formState.current || formManager.formState !== formState || revision !== part.editor.revision) {
        return;
      }
    }

    if (!formState.current || formManager.formState !== formState) {
      return;
    }

    const saved = await formState.save();

    if (!formState.current) {
      return;
    }

    if (!saved) {
      const error = getFirstException(part.exception);

      if (error) {
        notifications.logException(error, 'administration_configuration_wizard_configuration_save_error');
        return;
      }

      notifications.logError({ title: 'administration_configuration_wizard_configuration_save_error' });
    }
  }

  const form = useForm({
    onSubmit: save,
  });

  async function retryPending() {
    if (!formState.current || formManager.formState !== formState) {
      return;
    }

    try {
      await formState.runOperation(() => part.editor.retryPending());
    } catch (error) {
      if (!formState.current || formManager.formState !== formState) {
        return;
      }

      notifications.logException(
        error instanceof Error ? error : new Error(String(error), { cause: error }),
        'administration_configuration_wizard_configuration_save_error',
      );
    }
  }

  return (
    <AdministrationPageLayout>
      <AdministrationPageHeader
        actionsSlot={
          !configurationWizard && (
            <>
              <Button
                type="button"
                variant="secondary"
                title={translate('administration_configuration_tools_cancel_tooltip')}
                disabled={!changed || isSaving}
                onClick={() => formState.reset()}
              >
                {translate('ui_processing_cancel')}
              </Button>
              <Button
                type="button"
                variant="primary"
                title={translate('administration_configuration_tools_save_tooltip')}
                disabled={!changed || isSaving}
                onClick={() => form.submit()}
              >
                {translate('ui_processing_save')}
              </Button>
            </>
          )
        }
      >
        <ServerConfigurationPageHeader configurationWizard={configurationWizard} />
        <ServerConfigurationStatus form={formState} onRetry={() => void retryPending()} />
      </AdministrationPageHeader>
      <Form ref={focusedRef} context={form} name="server_config" contents onChange={handleChange}>
        <TabsState container={formParts} formState={formState} configurationWizard={configurationWizard}>
          <AdministrationPageNavigation>
            <AdministrationTabList aria-label={translate('administration_configuration_wizard_configuration')} />
          </AdministrationPageNavigation>
          <AdministrationPageContent>
            <TabPanelList contents />
          </AdministrationPageContent>
        </TabsState>
      </Form>
    </AdministrationPageLayout>
  );
});
