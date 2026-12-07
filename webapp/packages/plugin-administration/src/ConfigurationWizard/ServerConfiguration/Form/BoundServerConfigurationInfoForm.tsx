/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import {
  Card,
  Container,
  Link,
  IconOrImage,
  InputField,
  Placeholder,
  type PlaceholderContainer,
  Switch,
  Textarea,
  useTranslate,
  useFormCustomInputValidation,
} from '@cloudbeaver/core-blocks';
import type { IFormState } from '@cloudbeaver/core-ui';

import type { ConfigurationEditor } from '../ConfigurationEditor.js';
import { useConfigurationEditor } from '../useConfigurationEditor.js';
import type { IServerInfoPlaceholderProps } from '../ServerConfigurationService.js';
import { MIN_SESSION_EXPIRE_TIME } from './MIN_SESSION_EXPIRE_TIME.js';
import { WEBSITE_LINKS } from '@cloudbeaver/core-links';
import { isIp } from '@cloudbeaver/core-utils';

export interface IBoundServerConfigurationInfoFormProps {
  editor: ConfigurationEditor;
  formState: IFormState<null>;
  configurationWizard: boolean;
  distributed: boolean;
  container: PlaceholderContainer<IServerInfoPlaceholderProps>;
}

export const BoundServerConfigurationInfoForm = observer(function BoundServerConfigurationInfoForm({
  editor,
  formState,
  configurationWizard,
  distributed,
  container,
}: IBoundServerConfigurationInfoFormProps) {
  const { draft: state } = useConfigurationEditor(editor);
  const translate = useTranslate();
  const { ref: validation } = useFormCustomInputValidation<string, HTMLTextAreaElement>(value => {
    const currentHost = window.location.host;

    if (!isIp(window.location.hostname) && value.trim() && !value.includes(currentHost)) {
      return translate('administration_configuration_wizard_configuration_supported_hosts_warning', undefined, { host: currentHost });
    }

    return null;
  });

  function constructSupportedHostsExample() {
    const exampleWithPort = distributed ? 'localhost' : 'localhost:5000';

    return `example.com\n${exampleWithPort}`;
  }

  return (
    <Card aria-label={translate('administration_configuration_wizard_configuration_server_info')}>
      <Container gap parent>
        <InputField
          type="text"
          name="serverName"
          value={state.serverConfig.serverName ?? ''}
          required
          medium
          onChange={value => editor.setServer('serverName', value)}
        >
          {translate('administration_configuration_wizard_configuration_server_name')}
        </InputField>
        <Textarea
          ref={validation}
          title={translate('administration_configuration_wizard_configuration_server_url_description')}
          name="supportedHosts"
          rows={3}
          value={state.serverConfig.supportedHosts}
          description={translate('administration_configuration_wizard_configuration_supported_hosts_description')}
          placeholder={constructSupportedHostsExample()}
          onChange={value => editor.setServer('supportedHosts', value)}
        >
          {translate('administration_configuration_wizard_configuration_supported_hosts')}
        </Textarea>
        <InputField
          title={translate('administration_configuration_wizard_configuration_server_session_lifetime_description')}
          type="number"
          name="sessionExpireTime"
          value={String((state.serverConfig.sessionExpireTime === 0 ? 60000 : (state.serverConfig.sessionExpireTime ?? 1800000)) / 1000 / 60)}
          min={MIN_SESSION_EXPIRE_TIME}
          required
          tiny
          onChange={value => editor.setServer('sessionExpireTime', (value === undefined ? 30 : Number(value) || 1) * 1000 * 60)}
        >
          {translate('administration_configuration_wizard_configuration_server_session_lifetime')}
        </InputField>
        <Switch
          name="forceHttps"
          checked={state.serverConfig.forceHttps ?? false}
          description={
            <div className="tw:flex-col tw:gap-1 tw:flex tw:items-start">
              <span>{translate('administration_configuration_wizard_configuration_secure_cookies_description')}</span>
              <Link
                className="tw:flex tw:items-center tw:gap-2 tw:text-balance"
                href={WEBSITE_LINKS.PROXY_CONFIGURATION_DOCUMENTATION_PAGE}
                target="_blank"
                rel="noreferrer"
              >
                <div className="tw:flex tw:items-center tw:gap-1">
                  <IconOrImage width={16} icon="/icons/documentation_link_sm.svg" />{' '}
                  {translate('administration_configuration_wizard_configuration_secure_cookies_docs')}
                </div>
              </Link>
            </div>
          }
          mod={['primary']}
          small
          onChange={value => editor.setServer('forceHttps', value)}
        >
          <div className="tw:flex tw:items-center tw:gap-1.5">
            {translate('administration_configuration_wizard_configuration_secure_cookies')}
            {!state.serverConfig.forceHttps && (
              <IconOrImage
                title={translate('administration_configuration_wizard_configuration_secure_cookies_warning')}
                icon="/icons/preload/warning_icon.svg"
                width={24}
              />
            )}
          </div>
        </Switch>
        <Placeholder container={container} configurationWizard={configurationWizard} state={state} editor={editor} formState={formState} />
      </Container>
    </Card>
  );
});
