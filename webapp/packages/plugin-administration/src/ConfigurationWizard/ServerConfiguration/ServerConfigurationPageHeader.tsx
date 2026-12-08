/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';

import { AdministrationPageDescription, AdministrationPageHeader, AdministrationPageTitle } from '@cloudbeaver/core-administration';
import { Alert, Button, useTranslate } from '@cloudbeaver/core-blocks';
import { WEBSITE_LINKS } from '@cloudbeaver/core-links';

interface Props {
  configurationWizard?: boolean;
  disabled?: boolean;
  onCancel?: VoidFunction;
  onSave?: VoidFunction;
}

export const ServerConfigurationPageHeader = observer<Props>(function ServerConfigurationPageHeader({
  configurationWizard = false,
  disabled = true,
  onCancel,
  onSave,
}) {
  const translate = useTranslate();

  if (!configurationWizard) {
    return (
      <AdministrationPageHeader
        className="tw:gap-x-3!"
        actionsSlot={
          <>
            <Button
              type="button"
              variant="secondary"
              title={translate('administration_configuration_tools_cancel_tooltip')}
              disabled={disabled}
              onClick={onCancel}
            >
              {translate('ui_processing_cancel')}
            </Button>
            <Button
              type="button"
              variant="primary"
              title={translate('administration_configuration_tools_save_tooltip')}
              disabled={disabled}
              onClick={onSave}
            >
              {translate('ui_processing_save')}
            </Button>
          </>
        }
      >
        <AdministrationPageTitle docLink={WEBSITE_LINKS.SERVER_CONFIGURATION_DOCUMENTATION_PAGE}>
          {translate('administration_configuration_wizard_configuration')}
        </AdministrationPageTitle>
      </AdministrationPageHeader>
    );
  }

  return (
    <AdministrationPageHeader>
      <div className="tw:flex tw:flex-1 tw:min-w-0 tw:flex-col tw:gap-6">
        <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-2">
          <AdministrationPageTitle docLink={WEBSITE_LINKS.SERVER_CONFIGURATION_DOCUMENTATION_PAGE}>
            {translate('administration_configuration_wizard_configuration')}
          </AdministrationPageTitle>
          <AdministrationPageDescription>{translate('administration_configuration_wizard_configuration_description')}</AdministrationPageDescription>
        </div>
        <Alert
          variant="info"
          title={translate('administration_configuration_wizard_configuration_password_warning')}
          className="tw:w-full tw:lg:w-3/4"
        />
      </div>
    </AdministrationPageHeader>
  );
});
