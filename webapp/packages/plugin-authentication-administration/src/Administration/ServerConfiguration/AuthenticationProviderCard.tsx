/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';
import { useId, type ReactNode } from 'react';

import { type AuthProvider, isLocalAuthProvider } from '@cloudbeaver/core-authentication';
import { IconOrImage, Switch, useTranslate } from '@cloudbeaver/core-blocks';
import type { IServerConfig } from '@cloudbeaver/plugin-administration';

import { AuthenticationOptionCard } from './AuthenticationOptionCard.js';
import { LocalAuthenticationProviderSwitch } from './LocalAuthenticationProviderSwitch.js';

interface Props {
  provider: AuthProvider;
  serverConfig: IServerConfig;
  readOnly?: boolean;
  actionsSlot?: ReactNode;
}

export const AuthenticationProviderCard = observer<Props>(function AuthenticationProviderCard({ provider, serverConfig, readOnly, actionsSlot }) {
  const translate = useTranslate();
  const id = useId();

  const labelId = `${id}-label`;
  const descriptionId = `${id}-description`;

  const missingFeatures = provider.requiredFeatures.filter(feature => !serverConfig.enabledFeatures?.includes(feature));
  const disabled = !!readOnly || missingFeatures.length > 0;

  const tooltip =
    missingFeatures.length > 0
      ? translate('authentication_administration_providers_required_features', undefined, {
          serverConfiguration: translate('administration_configuration_wizard_configuration'),
          featuresTab: translate('administration_configuration_wizard_configuration_plugins'),
          features: missingFeatures.join(', '),
        })
      : undefined;

  if (serverConfig.enabledAuthProviders == null) {
    return null;
  }

  const builtIn = isLocalAuthProvider(provider.id);
  const describedBy = provider.description ? descriptionId : undefined;

  return (
    <AuthenticationOptionCard
      controlId={id}
      label={provider.label}
      description={provider.description}
      disabled={disabled}
      title={tooltip}
      iconSlot={<IconOrImage icon={provider.icon ?? '/icons/user.svg'} width={24} />}
      typeSlot={builtIn ? translate('authentication_administration_providers_built_in') : provider.id}
      controlSlot={
        builtIn ? (
          <LocalAuthenticationProviderSwitch
            providerId={provider.id}
            controlId={id}
            serverConfig={serverConfig}
            describedBy={describedBy}
            disabled={disabled}
          />
        ) : (
          <Switch
            id={id}
            aria-labelledby={labelId}
            aria-describedby={describedBy}
            value={provider.id}
            name="enabledAuthProviders"
            state={serverConfig}
            disabled={disabled}
            small
            autoHide
          />
        )
      }
      actionsSlot={actionsSlot}
    />
  );
});
