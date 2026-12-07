/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { AUTH_PROVIDER_LOCAL_ID } from '@cloudbeaver/core-authentication';
import {
  ColoredContainer,
  ExceptionMessage,
  Loader,
  ObjectPropertyInfoForm,
  Placeholder,
  s,
  TextPlaceholder,
  useAutoLoad,
  useActiveUser,
  usePublicAuthProviders,
  useS,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import {
  useConnectionAuthProperties,
  useConnectionExactQuery,
  useConnectionOriginDetails,
  useDatabaseAuthModel,
  useDriverCatalogEntry,
} from '@cloudbeaver/core-connections';
import { useService } from '@cloudbeaver/core-di';
import { type TabContainerPanelComponent, useTab } from '@cloudbeaver/core-ui';

import styles from './OriginInfo.module.css';
import { ConnectionSectionWrapper } from '../ConnectionSectionWrapper.js';
import { ConnectionFormService } from '../ConnectionFormService.js';
import type { IConnectionFormProps } from '../IConnectionFormState.js';

import { getConnectionFormOriginInfoFormPart } from './getConnectionFormOriginInfoFormPart.js';
import { getConnectionFormOptionsPart } from '../Options/getConnectionFormOptionsPart.js';

export const OriginInfo: TabContainerPanelComponent<IConnectionFormProps> = observer(function OriginInfo({ tabId, formState }) {
  const tab = useTab(tabId);
  const translate = useTranslate();
  const originInfoPart = getConnectionFormOriginInfoFormPart(formState);
  const style = useS(styles);
  const optionsPart = getConnectionFormOptionsPart(formState);
  const connectionFormService = useService(ConnectionFormService);

  const info = useConnectionAuthProperties(tab.selected ? optionsPart.connectionKey : null);

  const { driver } = useDriverCatalogEntry(tab.selected ? optionsPart.state.driverId : null);
  const authModelId = optionsPart.state.authModelId ?? info?.authModel ?? driver?.defaultAuthModel ?? null;

  const authModel = useDatabaseAuthModel(tab.selected ? authModelId : null);
  const providerId = authModel?.requiredAuth ?? info?.requiredAuth ?? AUTH_PROVIDER_LOCAL_ID;

  const providers = usePublicAuthProviders(tab.selected);

  const { user } = useActiveUser(tab.selected);
  const isAuthenticated = providerId === AUTH_PROVIDER_LOCAL_ID || user?.authTokens.some(token => token.authProvider === providerId) === true;

  const connection = useConnectionExactQuery(tab.selected && isAuthenticated ? optionsPart.connectionKey : null);

  useAutoLoad(OriginInfo, originInfoPart);

  const properties = useConnectionOriginDetails(
    !connection.loading && !connection.exception && connection.connection ? optionsPart.connectionKey : null,
  );

  if (connection.loading) {
    return (
      <ColoredContainer className={s(style, { coloredContainer: true })} surface>
        <Loader key="static" className={s(style, { loader: true })} />
      </ColoredContainer>
    );
  }

  if (connection.exception) {
    return (
      <ColoredContainer className={s(style, { coloredContainer: true })} surface>
        <ExceptionMessage exception={connection.exception} />
      </ColoredContainer>
    );
  }

  if (!isAuthenticated) {
    return (
      <ColoredContainer className={s(style, { coloredContainer: true })} parent surface>
        <TextPlaceholder>
          {translate('plugin_connections_connection_cloud_auth_required', undefined, {
            providerLabel: providers.readRows().find(provider => provider.id === providerId)?.label,
          })}
        </TextPlaceholder>
      </ColoredContainer>
    );
  }

  if (properties.length === 0 && connectionFormService.originInfoContainer.getDisplayed({ formState }).length === 0) {
    return (
      <ColoredContainer className={s(style, { coloredContainer: true })} parent surface>
        <TextPlaceholder>{translate('core_connections_connection_no_information')}</TextPlaceholder>
      </ColoredContainer>
    );
  }

  return (
    <ColoredContainer className={s(style, { coloredContainer: true })} surface>
      <ConnectionSectionWrapper className="tw:block! tw:space-y-4">
        <Placeholder container={connectionFormService.originInfoContainer} formState={formState} />
        <ObjectPropertyInfoForm properties={properties} readOnly small autoHide />
      </ConnectionSectionWrapper>
      <Loader key="overlay" className={s(style, { loader: true })} loading={connection.loading} overlay />
    </ColoredContainer>
  );
});
