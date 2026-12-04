/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';
import type { PropsWithChildren, Ref } from 'react';

import { Card, Container, IconOrImage, InputField, Link, Switch, Textarea, useTranslate } from '@cloudbeaver/core-blocks';
import { WEBSITE_LINKS } from '@cloudbeaver/core-links';

import type { IServerConfig } from '../IServerConfigurationFormPartState.js';
import { MIN_SESSION_EXPIRE_TIME } from './MIN_SESSION_EXPIRE_TIME.js';
import styles from './ServerConfigurationInfoFields.module.css';

const EMPTY_SERVER_CONFIG: IServerConfig = { supportedHosts: '' };

interface Props extends PropsWithChildren {
  serverConfig?: IServerConfig;
  supportedHostsRef?: Ref<HTMLTextAreaElement>;
  supportedHostsExample?: string;
}

export const ServerConfigurationInfoFields = observer<Props>(function ServerConfigurationInfoFields({
  serverConfig: config,
  supportedHostsRef,
  supportedHostsExample,
  children,
}) {
  const translate = useTranslate();
  const loading = config === undefined;
  const serverConfig = config ?? EMPTY_SERVER_CONFIG;

  return (
    <Card aria-label={translate('administration_configuration_wizard_configuration_server_info')}>
      <Container className={loading ? styles['loading'] : undefined} gap parent>
        <InputField type="text" name="serverName" state={serverConfig} disabled={loading} required medium>
          {translate('administration_configuration_wizard_configuration_server_name')}
        </InputField>
        <Textarea
          ref={supportedHostsRef}
          title={translate('administration_configuration_wizard_configuration_server_url_description')}
          name="supportedHosts"
          rows={3}
          state={serverConfig}
          disabled={loading}
          description={translate('administration_configuration_wizard_configuration_supported_hosts_description')}
          placeholder={supportedHostsExample}
        >
          {translate('administration_configuration_wizard_configuration_supported_hosts')}
        </Textarea>
        <InputField
          title={translate('administration_configuration_wizard_configuration_server_session_lifetime_description')}
          type="number"
          name="sessionExpireTime"
          state={serverConfig}
          disabled={loading}
          min={MIN_SESSION_EXPIRE_TIME}
          mapState={(v: number | undefined) => String((v === 0 ? 60000 : (v ?? 1800000)) / 1000 / 60)}
          mapValue={(v?: string) => (v === undefined ? 30 : Number(v) || 1) * 1000 * 60}
          required
          tiny
        >
          {translate('administration_configuration_wizard_configuration_server_session_lifetime')}
        </InputField>
        <Switch
          name="forceHttps"
          state={serverConfig}
          disabled={loading}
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
        >
          <div className="tw:flex tw:items-center tw:gap-1.5">
            {translate('administration_configuration_wizard_configuration_secure_cookies')}
            {(loading || !serverConfig.forceHttps) && (
              <IconOrImage
                title={translate('administration_configuration_wizard_configuration_secure_cookies_warning')}
                icon="/icons/preload/warning_icon.svg"
                width={24}
              />
            )}
          </div>
        </Switch>
        {children}
      </Container>
    </Card>
  );
});
