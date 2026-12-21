/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type ContextType, type RefObject, useContext, useMemo } from 'react';

import { AUTH_PROVIDER_LOCAL_ID } from '@cloudbeaver/core-authentication';
import {
  Alert,
  Combobox,
  FieldCheckbox,
  Form,
  FormFieldDescription,
  InputField,
  Link,
  ObjectPropertyInfoForm,
  Placeholder,
  Radio,
  RadioGroup,
  useAdministrationSettings,
  type useServerConfig,
  useTranslate,
  useAuthenticationAction,
  useAutoLoadWith,
  Text,
  GroupTitle,
} from '@cloudbeaver/core-blocks';
import {
  type ConnectionInfoAuthProperties,
  type useConnectionOrigin,
  useDatabaseAuthModel,
  type DBDriver,
  compareDrivers,
  isLocalConnection,
  toCompatibleDriver,
  useDriverCatalogEntry,
  useDriverSnapshots,
} from '@cloudbeaver/core-connections';
import { DriverConfigurationType } from '@cloudbeaver/core-sdk';
import { TabsContext } from '@cloudbeaver/core-ui';
import { EMPTY_ARRAY } from '@cloudbeaver/core-utils';

import type { ConnectionSelectTranslationSource, ProjectSharingReader } from './useDefaultOptionsSelectTranslation.js';
import { ConnectionAuthModelCredentialsForm } from '../ConnectionAuthModelCredentials/ConnectionAuthModelCredentialsForm.js';
import { ConnectionAuthModelSelector } from '../ConnectionAuthModelCredentials/ConnectionAuthModelSelector.js';
import type { ConnectionFormService } from '../ConnectionFormService.js';
import { connectionDraft } from '../ConnectionFormState.js';
import { ConnectionSectionWrapper } from '../ConnectionSectionWrapper.js';
import { isConnectionFormReadOnly } from '../isConnectionFormReadOnly.js';
import { CONNECTION_FORM_SHARED_CREDENTIALS_TAB_ID } from '../SharedCredentials/CONNECTION_FORM_SHARED_CREDENTIALS_TAB_ID.js';
import { ParametersForm } from './ParametersForm.js';
import { getConnectionFormOptionsPart } from './getConnectionFormOptionsPart.js';
import type { IConnectionFormProps } from '../IConnectionFormState.js';

interface IDriverConfiguration {
  name: string;
  value: DriverConfigurationType;
  description?: string;
  icon?: string;
  isVisible: (driver: DBDriver) => boolean;
}

const driverConfiguration: IDriverConfiguration[] = [
  {
    name: 'Manual',
    value: DriverConfigurationType.Manual,
    isVisible: driver => driver.configurationTypes.includes(DriverConfigurationType.Manual),
  },
  {
    name: 'URL',
    value: DriverConfigurationType.Url,
    isVisible: driver => driver.configurationTypes.includes(DriverConfigurationType.Url),
  },
];

export interface IOptionsProps {
  formState: IConnectionFormProps['formState'];
  isAdmin: boolean;
  mainPropertiesContainer: ConnectionFormService['mainPropertiesContainer'];
  serverConfigResource: ReturnType<typeof useServerConfig>;
  projectSharingReader: ProjectSharingReader;
  authModelTranslation?: ConnectionSelectTranslationSource;
}

interface IOptionsFormContext {
  formState: IOptionsProps['formState'];
  translate: ReturnType<typeof useTranslate>;
  tabsState: ContextType<typeof TabsContext>;
  isSharedProject: boolean;
  optionsPart: ReturnType<typeof getConnectionFormOptionsPart>;
}

interface IOptionsAuthState {
  authProperties: ConnectionInfoAuthProperties | undefined;
  origin: NonNullable<ReturnType<typeof useConnectionOrigin>>['origin'] | undefined;
  configurationTypeLabel: string;
  readonly: boolean;
}

const optionsLoadOwner = { name: 'Options' };

export function useOptionsFormContext(formState: IOptionsProps['formState'], projectSharingReader: ProjectSharingReader): IOptionsFormContext {
  const translate = useTranslate();
  const tabsState = useContext(TabsContext);
  const isSharedProject = projectSharingReader.isProjectShared(formState.state.projectId);
  const optionsPart = getConnectionFormOptionsPart(formState);

  return { formState, translate, tabsState, isSharedProject, optionsPart };
}

export function getOptionsAuthState(
  { formState, translate }: IOptionsFormContext,
  authProperties: ConnectionInfoAuthProperties | undefined,
  origin: IOptionsAuthState['origin'],
): IOptionsAuthState {
  const configurationTypeLabel = translate('connections_connection_configuration');
  const readonly = isConnectionFormReadOnly(formState, authProperties?.authModel);

  return { authProperties, origin, configurationTypeLabel, readonly };
}

export function useOptionsForm(
  {
    isAdmin,
    mainPropertiesContainer,
    serverConfigResource,
    authModelTranslation,
  }: Pick<IOptionsProps, 'isAdmin' | 'mainPropertiesContainer' | 'serverConfigResource' | 'authModelTranslation'>,
  { formState, translate, tabsState, isSharedProject, optionsPart }: IOptionsFormContext,
  { authProperties, origin, configurationTypeLabel, readonly }: IOptionsAuthState,
  formRef: RefObject<HTMLFormElement | null>,
): React.ReactElement {
  const { credentialsSavingEnabled } = useAdministrationSettings();

  const { driver: snapshot, loading: loadingDriver } = useDriverCatalogEntry(optionsPart.state.driverId, {
    includeProviderProperties: true,
    includeMainProperties: true,
  });

  const driver = useMemo(() => (snapshot ? toCompatibleDriver(snapshot) : undefined), [snapshot]);
  const candidates = useDriverSnapshots(formState.state.availableDrivers);
  const configurationTypes = driverConfiguration.filter(configuration => driver && configuration.isVisible(driver));

  const applicableAuthModels = driver?.applicableAuthModels ?? [];

  const authModel = useDatabaseAuthModel(optionsPart.state.authModelId || authProperties?.authModel || driver?.defaultAuthModel);

  async function handleAuthModelSelect(authModelId: string | undefined) {
    await optionsPart.setAuthModelId(authModelId);
  }

  const authentication = useAuthenticationAction({
    providerId: authModel?.requiredAuth ?? authProperties?.requiredAuth ?? AUTH_PROVIDER_LOCAL_ID,
  });

  const edit = formState.mode === 'edit';
  const originLocal = !authProperties || (origin && isLocalConnection(origin));

  const drivers = candidates.filter(driver => driver.enabled && (edit || isAdmin || driver.driverInstalled)).sort(compareDrivers);

  let properties = authModel?.properties;

  if (authProperties?.authProperties.length && optionsPart.state.authModelId === authProperties.authModel) {
    properties = authProperties.authProperties;
  }

  const sharedCredentials = optionsPart.state.sharedCredentials && serverConfigResource.data?.distributed;
  const showAuth = !driver?.anonymousAccess;
  const showAuthDetails = authentication.authorized || !edit;

  function openCredentialsTab(event: React.MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    tabsState?.open(CONNECTION_FORM_SHARED_CREDENTIALS_TAB_ID);
  }

  async function setDriverIdHandler(driverId: string | undefined) {
    await optionsPart.setDriverId(driverId);
  }

  useAutoLoadWith(connectionDraft(formState).service.inputs.expiry, optionsLoadOwner, optionsPart);

  return (
    <Form ref={formRef} className="tw:flex tw:flex-1 tw:overflow-auto" disabled={loadingDriver}>
      <ConnectionSectionWrapper>
        <section className="tw:flex tw:min-w-0 tw:flex-col tw:gap-4">
          {isAdmin && !driver?.driverInstalled && (
            <Alert title={translate('core_connections_connection_driver_not_installed')}>
              <Text>{translate('plugin_connections_connection_driver_not_installed_message')}</Text>
            </Alert>
          )}
          <div className="tw:grid tw:grid-cols-1 tw:gap-4 tw:lg:grid-cols-2">
            <Combobox
              name="driverId"
              value={optionsPart.state.driverId}
              items={drivers}
              keySelector={driver => driver.id}
              valueSelector={driver => driver.name ?? ''}
              titleSelector={driver => driver.description ?? undefined}
              iconSelector={driver => driver.icon ?? undefined}
              readOnly={readonly || edit || drivers.length < 2}
              disabled={formState.isDisabled}
              loading={loadingDriver}
              tiny
              fill
              onSelect={setDriverIdHandler}
            >
              {translate('connections_connection_driver')}
            </Combobox>
            {configurationTypes.length > 1 && (
              <FormFieldDescription label={configurationTypeLabel} tiny>
                <RadioGroup aria-label={configurationTypeLabel} name="configurationType" state={optionsPart.state}>
                  {configurationTypes.map(conf => (
                    <Radio key={conf.value} id={conf.value} value={conf.value} disabled={readonly} small keepSize>
                      {conf.name}
                    </Radio>
                  ))}
                </RadioGroup>
              </FormFieldDescription>
            )}
          </div>
          {optionsPart.state.configurationType === DriverConfigurationType.Url && (
            <InputField type="text" name="url" state={optionsPart.state} readOnly={readonly || formState.isDisabled} fill>
              {translate('plugin_connections_connection_form_part_main_url_jdbc')}
            </InputField>
          )}
          {optionsPart.state.configurationType === DriverConfigurationType.Manual &&
            (driver?.useCustomPage ? (
              <ObjectPropertyInfoForm
                state={optionsPart.state.mainPropertyValues}
                properties={driver.mainProperties ?? EMPTY_ARRAY}
                disabled={formState.isDisabled}
                readOnly={readonly}
              />
            ) : (
              <ParametersForm
                config={optionsPart.state}
                embedded={driver?.embedded}
                requiresServerName={driver?.requiresServerName}
                disabled={formState.isDisabled}
                readOnly={readonly}
                originLocal={originLocal}
              />
            ))}
        </section>

        <Placeholder container={mainPropertiesContainer} formState={formState} />

        {showAuth && (
          <section className="theme-border-color-background tw:flex tw:min-w-0 tw:flex-col tw:gap-2 tw:border-t tw:py-6 tw:has-[>div>div:only-child:empty]:hidden">
            <GroupTitle>{translate('connections_connection_edit_authentication')}</GroupTitle>
            <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-4">
              {showAuthDetails && serverConfigResource.data?.distributed && isSharedProject && (
                <FieldCheckbox
                  id={optionsPart.state.connectionId + 'isShared'}
                  name="sharedCredentials"
                  title={translate('connections_connection_share_credentials_tooltip')}
                  state={optionsPart.state}
                  disabled={formState.isDisabled || readonly}
                  keepSize
                >
                  {translate('connections_connection_share_credentials')}
                </FieldCheckbox>
              )}
              <div className="tw:grid">
                <ConnectionAuthModelSelector
                  translationSource={authModelTranslation}
                  authModelCredentialsState={optionsPart.state}
                  applicableAuthModels={applicableAuthModels}
                  readonlyAuthModelId={!originLocal}
                  readonly={readonly}
                  disabled={formState.isDisabled}
                  onAuthModelChange={handleAuthModelSelect}
                />
              </div>
              {showAuthDetails &&
                (!sharedCredentials ? (
                  <>
                    {properties && (
                      <ConnectionAuthModelCredentialsForm
                        credentials={optionsPart.state.credentials}
                        properties={properties}
                        readonly={readonly}
                        disabled={formState.isDisabled}
                      />
                    )}
                  </>
                ) : (
                  <FormFieldDescription>
                    {translate('plugin_connections_connection_form_shared_credentials_manage_info')}
                    <Link inline onClick={openCredentialsTab}>
                      {translate('plugin_connections_connection_form_shared_credentials_manage_info_tab_link')}
                    </Link>
                  </FormFieldDescription>
                ))}
              {showAuthDetails && !sharedCredentials && authModel && credentialsSavingEnabled && (
                <FieldCheckbox
                  id={optionsPart.state.connectionId + 'authNeeded'}
                  name="saveCredentials"
                  state={optionsPart.state}
                  disabled={formState.isDisabled || readonly || optionsPart.state.sharedCredentials}
                  title={translate(
                    !isSharedProject || serverConfigResource.data?.distributed
                      ? 'connections_connection_authentication_save_credentials_for_user_tooltip'
                      : 'connections_connection_edit_save_credentials_shared_tooltip',
                  )}
                  keepSize
                >
                  {translate(
                    !isSharedProject || serverConfigResource.data?.distributed
                      ? 'connections_connection_authentication_save_credentials_for_user'
                      : 'connections_connection_edit_save_credentials_shared',
                  )}
                </FieldCheckbox>
              )}
            </div>
          </section>
        )}
      </ConnectionSectionWrapper>
    </Form>
  );
}
