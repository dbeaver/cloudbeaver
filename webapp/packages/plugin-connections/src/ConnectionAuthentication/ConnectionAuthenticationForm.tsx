/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import {
  Container,
  FieldCheckbox,
  Group,
  GroupTitle,
  ObjectPropertyInfoForm,
  TextPlaceholder,
  useServerConfig,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import { useDatabaseAuthModel } from '@cloudbeaver/core-connections';
import { useService } from '@cloudbeaver/core-di';
import { ProjectInfoResource } from '@cloudbeaver/core-projects';
import type { IObjectPropertyInfo } from '@cloudbeaver/core-sdk';

import type { IConnectionAuthenticationConfig } from './IConnectionAuthenticationConfig.js';
import { NetworkHandlers } from './NetworkHandlers.js';

export interface ConnectionAuthenticationFormProps {
  config: Partial<IConnectionAuthenticationConfig>;
  authModelId: string | null;
  authProperties?: IObjectPropertyInfo[];
  networkHandlers?: string[];
  formId?: string;
  allowSaveCredentials?: boolean;
  disabled?: boolean;
  className?: string;
  hideFeatures?: string[];
  projectId: string | null;
}

export const ConnectionAuthenticationForm = observer<ConnectionAuthenticationFormProps>(function ConnectionAuthenticationForm({
  config,
  networkHandlers,
  authProperties,
  authModelId,
  formId,
  projectId,
  allowSaveCredentials,
  disabled,
  className,
  hideFeatures,
}) {
  const translate = useTranslate();
  const authModel = useDatabaseAuthModel(authProperties ? null : authModelId);
  const serverConfigResource = useServerConfig();
  const distributed = Boolean(serverConfigResource?.data?.distributed);
  const projectInfoResource = useService(ProjectInfoResource);
  const isSharedProject = projectInfoResource.isProjectShared(projectId);

  let properties = authProperties ?? authModel?.properties;

  if (properties && hideFeatures?.length) {
    properties = properties.filter(property => !property.features.some(feature => hideFeatures.includes(feature)));
  }

  return (
    <Container className={className}>
      {authModelId && (
        <Group gap small>
          {properties ? (
            <>
              {!!networkHandlers?.length && <GroupTitle>{translate('connections_database_authentication')}</GroupTitle>}
              <ObjectPropertyInfoForm
                autocompleteSectionName="section-db-auth"
                properties={properties}
                state={config.credentials}
                disabled={disabled}
                canShowPassword={false}
              />
              {allowSaveCredentials && (
                <FieldCheckbox
                  id={formId || 'DBAuthSaveCredentials'}
                  name="saveCredentials"
                  label={translate(
                    !isSharedProject || distributed
                      ? 'connections_connection_authentication_save_credentials_for_user'
                      : 'connections_connection_authentication_save_credentials_for_session',
                  )}
                  title={translate(
                    !isSharedProject || distributed
                      ? 'connections_connection_authentication_save_credentials_for_user_tooltip'
                      : 'connections_connection_authentication_save_credentials_for_session_tooltip',
                  )}
                  disabled={disabled}
                  state={config}
                />
              )}
            </>
          ) : (
            <TextPlaceholder>Authentication data is not avaliable</TextPlaceholder>
          )}
        </Group>
      )}
      {networkHandlers && config.networkHandlersConfig && (
        <NetworkHandlers
          projectId={projectId}
          networkHandlers={networkHandlers}
          networkHandlersConfig={config.networkHandlersConfig}
          allowSaveCredentials={allowSaveCredentials}
          disabled={disabled}
        />
      )}
    </Container>
  );
});
