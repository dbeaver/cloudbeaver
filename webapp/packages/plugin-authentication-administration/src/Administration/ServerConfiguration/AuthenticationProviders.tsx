/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useContext } from 'react';

import { AUTH_PROVIDER_LOCAL_ID, AuthProviderService, AuthSettingsService } from '@cloudbeaver/core-authentication';
import { FormContext, type PlaceholderComponent, s, useExecutor, usePublicAuthProviders, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { type IConfigurationPlaceholderProps, useConfigurationEditor } from '@cloudbeaver/plugin-administration';
import { isObjectsEqual } from '@cloudbeaver/core-utils';

import { AnonymousAccessCard } from './AnonymousAccessCard.js';
import { AuthenticationProviderCard } from './AuthenticationProviderCard.js';
import { AuthenticationProviderFilters } from './AuthenticationProviderFilters.js';
import styles from './AuthenticationProviders.module.css';
import { ServerConfigurationAdminForm } from './ServerConfigurationAdminForm.js';
import { useAuthenticationProviderList } from './useAuthenticationProviderList.js';

export const AuthenticationProviders: PlaceholderComponent<IConfigurationPlaceholderProps> = observer(function AuthenticationProviders({
  editor,
  configurationWizard,
}) {
  const {
    draft: { serverConfig },
  } = useConfigurationEditor(editor);

  const authProviderService = useService(AuthProviderService);
  const { rows: providers } = usePublicAuthProviders();
  const translate = useTranslate();
  const formContext = useContext(FormContext);
  const authSettingsService = useService(AuthSettingsService);
  const classes = useS(styles);
  const list = useAuthenticationProviderList(providers, serverConfig, configurationWizard);

  if (formContext === null) {
    throw new Error('Form state should be provided');
  }

  const localProvider = providers.find(provider => provider.id === AUTH_PROVIDER_LOCAL_ID);
  const externalAuthentication = list.providerList.length === 0;
  const authenticationDisabled = serverConfig.enabledAuthProviders?.length === 0;
  const isAnonymousAccessDisabled = authSettingsService.disableAnonymousAccess;
  const showAnonymousAccess = !!localProvider && !isAnonymousAccessDisabled && serverConfig.anonymousAccessEnabled != null;

  useExecutor({
    executor: formContext.onChange,
    handlers: [
      function switchControls() {
        const serverConfig = editor.current.draft.serverConfig;

        if (serverConfig.enabledAuthProviders?.length === 0) {
          if (localProvider && !isAnonymousAccessDisabled) {
            if (!serverConfig.anonymousAccessEnabled) {
              editor.setServer('anonymousAccessEnabled', true);
            }
          }
        }

        if (serverConfig.enabledAuthProviders?.length) {
          const enabled = serverConfig.enabledAuthProviders.filter(providerId => {
            const provider = providers.find(provider => provider.id === providerId);
            return !provider?.requiredFeatures.some(feat => !serverConfig.enabledFeatures?.includes(feat));
          });

          if (!isObjectsEqual(enabled, serverConfig.enabledAuthProviders)) {
            editor.setServer('enabledAuthProviders', enabled);
          }
        }
      },
    ],
  });

  if (externalAuthentication) {
    return null;
  }

  return (
    <div className={s(classes, { layout: true })}>
      <AuthenticationProviderFilters list={list} />
      {(showAnonymousAccess || list.visibleProviders.length > 0) && (
        <div
          role="list"
          aria-label={translate('authentication_administration_server_configuration_authentication')}
          className={s(classes, { list: true })}
        >
          {showAnonymousAccess && <AnonymousAccessCard editor={editor} disabled={authenticationDisabled} />}
          {list.visibleProviders.map(provider => {
            const links = authProviderService.getServiceDescriptionLinks(provider);

            return (
              <AuthenticationProviderCard
                key={provider.id}
                provider={provider}
                editor={editor}
                actionsSlot={
                  links.length > 0
                    ? links.map(link => {
                        const Description = link.description();
                        return <Description key={link.id} configurationWizard={configurationWizard} />;
                      })
                    : undefined
                }
              />
            );
          })}
        </div>
      )}
      {configurationWizard && localProvider && <ServerConfigurationAdminForm editor={editor} />}
    </div>
  );
});
