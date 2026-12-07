/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { FormMode, FormPart, formSubmitContext, formValidationContext, type IFormState } from '@cloudbeaver/core-ui';
import {
  DriverConfigurationType,
  getObjectPropertyDefaultValue,
  getObjectPropertyValue,
  type ConnectionConfigInput,
  type IObjectPropertyInfo,
  type TestConnectionMutation,
} from '@cloudbeaver/core-sdk';
import { Executor, ExecutorInterrupter, type IExecutionContextProvider, type IExecutor } from '@cloudbeaver/core-executor';
import {
  ConnectionAuthProperties,
  ConnectionInfoProjectKey,
  ConnectionInfoResource,
  createConnectionParam,
  isConnectionInfoParamEqual,
  DriverCatalogBootstrap,
  type ConnectionInfoAuthProperties,
  type DBDriver,
  readDatabaseAuthModel,
  readDriverExpertProperties,
  toCompatibleDriver,
  type DriverCatalogListRequest,
} from '@cloudbeaver/core-connections';
import type { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { ProjectInfoResource } from '@cloudbeaver/core-projects';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { NotificationService } from '@cloudbeaver/core-events';
import { action, computed, makeObservable, observable, reaction, toJS } from 'mobx';
import { getUniqueName } from '@cloudbeaver/core-utils';
import { getObjectPropertyDefaults } from '@cloudbeaver/core-blocks';
import { isNotNullDefined } from '@dbeaver/js-helpers';
import { parseJdbcUri } from '@dbeaver/jdbc-uri-parser';

import { getDefaultConfigurationType } from './getDefaultConfigurationType.js';
import { getConnectionName } from './getConnectionName.js';
import type { IConnectionFormOptionsState } from './IConnectionFormOptionsState.js';
import type { IConnectionFormState } from '../IConnectionFormState.js';
import { ConnectionAuthenticationDialogLoader } from '../../ConnectionAuthentication/ConnectionAuthenticationDialogLoader.js';

const MAIN_PROPERTY_DATABASE_KEY = 'database';
const MAIN_PROPERTY_HOST_KEY = 'host';
const MAIN_PROPERTY_PORT_KEY = 'port';
const MAIN_PROPERTY_SERVER_KEY = 'server';

const defaultStateGetter = (connectionId?: string) =>
  ({
    connectionId,
    configurationType: DriverConfigurationType.Manual,
    credentials: {},
    mainPropertyValues: {},
    expertSettingsValues: {},
    networkHandlersConfig: [],
    providerProperties: {},
    connectionType: 'dev',
  }) as IConnectionFormOptionsState;

export class ConnectionFormOptionsPart extends FormPart<IConnectionFormOptionsState, IConnectionFormState> {
  private disposeReaction: () => void;
  private authSelection = 0;

  readonly onDriverIdChange: IExecutor<string | undefined>;

  constructor(
    formState: IFormState<IConnectionFormState>,
    private readonly driverCatalogBootstrap: DriverCatalogBootstrap,
    private readonly projectInfoResource: ProjectInfoResource,
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly connectionAuthProperties: ConnectionAuthProperties,
    private readonly localizationService: LocalizationService,
    private readonly commonDialogService: CommonDialogService,
    private readonly notificationService: NotificationService,
  ) {
    super(formState, defaultStateGetter(formState.state.connectionId));

    this.onDriverIdChange = new Executor();

    this.disposeReaction = reaction(
      () => this.getNameTemplate(),
      (value, prev) => {
        if (this.formState.mode === 'edit') {
          return;
        }

        if (!this.state.name || prev === this.state.name) {
          this.state.name = value;
        }
      },
    );

    makeObservable<this, 'askCredentials'>(this, {
      setAuthModelId: action.bound,
      setDriverId: action.bound,
      connectionKey: computed,
      askCredentials: action.bound,
    });
  }

  private async askCredentials(state: IConnectionFormOptionsState): Promise<IConnectionFormOptionsState | null> {
    const driver = this.driverSnapshot(this.state.driverId);
    const isCredentialsRequired = !state.saveCredentials || this.formState.state.requiredNetworkHandlersIds.length;

    if (!isCredentialsRequired || driver?.anonymousAccess) {
      return state;
    }

    const stateToRestore: IConnectionFormOptionsState = {};

    // does not show credentials in dialog if they are already saved
    if (state.saveCredentials) {
      if (state.authModelId) {
        stateToRestore.authModelId = state.authModelId;
        delete state.authModelId;
      }

      if (state.credentials) {
        stateToRestore.credentials = toJS(state.credentials);
        delete state.credentials;
      }
    }

    // does not show network handlers in dialog if they are not required
    if (!this.formState.state.requiredNetworkHandlersIds.length && state.networkHandlersConfig) {
      stateToRestore.networkHandlersConfig = toJS(state.networkHandlersConfig);
      delete state.networkHandlersConfig;
    }

    const { status } = await this.commonDialogService.open(ConnectionAuthenticationDialogLoader, {
      config: state,
      authModelId: state.authModelId ?? null,
      networkHandlers: this.formState.state.requiredNetworkHandlersIds,
      projectId: this.formState.state.projectId,
    });

    if (status === DialogueStateResult.Rejected) {
      return null;
    }

    for (const key of Object.keys(stateToRestore)) {
      state[key as keyof IConnectionFormOptionsState] = observable(stateToRestore[key as keyof IConnectionFormOptionsState] as any);
    }

    return state;
  }

  get connectionKey() {
    if (!this.initialState.connectionId || !this.formState.state.projectId) {
      return null;
    }

    return createConnectionParam(this.formState.state.projectId, this.initialState.connectionId);
  }

  // do not check outdated of userInfoResource cause it synced with projectInfoResource which is handled in optionsPart outdated method
  // otherwise you would get an infinite loading of the form
  override isOutdated(): boolean {
    if (!this.formState.state.projectId) {
      return false;
    }

    if (this.formState.mode === 'create') {
      const driverId = this.state.driverId;

      return super.isOutdated() || (!!driverId && !this.driverCatalogBootstrap.query({ driverId, includeMainProperties: true })?.fresh);
    }

    const key = this.connectionKey;

    return super.isOutdated() || (!!key && (this.connectionInfoResource.isOutdated(key) || this.connectionAuthProperties.isOutdated(key)));
  }

  override isLoaded(): boolean {
    if (!super.isLoaded()) {
      return false;
    }

    if (this.formState.mode === 'create') {
      const driverId = this.state.driverId;

      return !driverId || this.driverCatalogBootstrap.query({ driverId, includeMainProperties: true })?.complete === true;
    }

    const key = this.connectionKey;

    return !key || (this.connectionInfoResource.isLoaded(key) && this.connectionAuthProperties.isLoaded(key));
  }

  protected override async loader(): Promise<void> {
    if (this.formState.mode === 'create') {
      const capture = this.driverCatalogBootstrap.captureRead();
      const { driverId, authModelId } = this.state;
      const config = await this.getDefaults();

      if (capture.isCurrent() && this.formState.mode === 'create' && driverId === this.state.driverId && authModelId === this.state.authModelId) {
        this.setInitialState(config);
      }

      return;
    }

    const session = this.effects.application.current;
    const key = this.connectionKey;

    if (!key) {
      console.error('Connection connection key should be defined');
      return;
    }

    const [authPropertiesInfo, customOptionsInfo, providerProperties, connection] = await Promise.all([
      this.connectionAuthProperties.load(key),
      this.connectionInfoResource.readCustomOptions(key),
      this.connectionInfoResource.readProviderProperties(key),
      this.connectionInfoResource.load(key),
    ]);

    const currentKey = this.connectionKey;

    if (!session?.active || !currentKey || !isConnectionInfoParamEqual(key, currentKey)) {
      return;
    }

    const config: ConnectionConfigInput = defaultStateGetter();

    config.connectionId = customOptionsInfo.id;
    config.configurationType = customOptionsInfo.configurationType;

    config.name = customOptionsInfo.name;
    config.description = customOptionsInfo.description;
    config.driverId = customOptionsInfo.driverId;

    config.host = customOptionsInfo.host || customOptionsInfo.mainPropertyValues?.[MAIN_PROPERTY_HOST_KEY];
    config.port = customOptionsInfo.port || customOptionsInfo.mainPropertyValues?.[MAIN_PROPERTY_PORT_KEY];
    config.serverName = customOptionsInfo.serverName || customOptionsInfo.mainPropertyValues?.[MAIN_PROPERTY_SERVER_KEY];
    config.databaseName = customOptionsInfo.databaseName || customOptionsInfo.mainPropertyValues?.[MAIN_PROPERTY_DATABASE_KEY];

    config.url = customOptionsInfo.url;
    config.folder = customOptionsInfo.folder;

    config.connectionType = connection.connectionType;

    config.authModelId = authPropertiesInfo.authModel;
    config.saveCredentials = authPropertiesInfo.credentialsSaved;
    config.sharedCredentials = authPropertiesInfo.sharedCredentials;

    if (authPropertiesInfo.authProperties) {
      for (const property of authPropertiesInfo.authProperties) {
        if (!property.features.includes('password')) {
          config.credentials[property.id!] = getObjectPropertyValue(property);
        }
      }
    }

    if (providerProperties) {
      config.providerProperties = providerProperties;
    }

    if (customOptionsInfo.mainPropertyValues) {
      config.mainPropertyValues = { ...toJS(customOptionsInfo.mainPropertyValues) };
    }

    if (customOptionsInfo.expertSettingsValues) {
      config.expertSettingsValues = toJS(customOptionsInfo.expertSettingsValues);
    }

    this.formState.state.availableDrivers = [customOptionsInfo.driverId];

    this.setInitialState(config);
  }

  private driverSnapshot(driverId: string | undefined) {
    return driverId ? this.driverCatalogBootstrap.query({ driverId })?.drivers[0] : undefined;
  }

  private async readDriver(driverId: string, selection: Omit<DriverCatalogListRequest, 'driverId'> = {}): Promise<DBDriver> {
    const driver = await this.driverCatalogBootstrap.captureDriver(driverId, selection).run();

    return toCompatibleDriver(driver);
  }

  private getNameTemplate() {
    const driver = this.driverSnapshot(this.state.driverId);

    if (this.state.configurationType === DriverConfigurationType.Url) {
      const parsedJdbcUri = parseJdbcUri(this.state.url ?? '');
      return getConnectionName({
        driverName: driver?.name || 'New connection',
        host: parsedJdbcUri.host,
        port: parsedJdbcUri.port,
        defaultPort: driver?.defaultPort,
      });
    }

    return getConnectionName({
      driverName: driver?.name || 'New connection',
      host: this.state.host,
      port: this.state.port,
      defaultPort: driver?.defaultPort,
    });
  }

  async setDriverId(driverId: string | undefined): Promise<void> {
    if (this.formState.mode === 'edit') {
      return;
    }

    const session = this.effects.application.current;
    const lifetime = this.driverCatalogBootstrap.captureRead();
    let driver: DBDriver | undefined;
    let prevDriver: DBDriver | undefined;
    const prevDriverId = this.state.driverId;
    this.state.driverId = driverId;

    if (driverId) {
      driver = await this.readDriver(driverId, { includeProviderProperties: true });
    }

    if (!driver || !lifetime.isCurrent() || this.state.driverId !== driverId) {
      return;
    }

    if (prevDriverId) {
      prevDriver = await this.readDriver(prevDriverId, { includeProviderProperties: true });
    }

    if (!session?.active || !lifetime.isCurrent() || this.state.driverId !== driverId) {
      return;
    }

    applyDriverDefaults(this.state, driver, prevDriver);

    if (driver?.id !== prevDriver?.id) {
      this.state.credentials = {};
      this.state.providerProperties = {};
      this.state.expertSettingsValues = {};

      await this.applyAuthModelId(session, driver.defaultAuthModel);

      if (session.active && lifetime.isCurrent() && this.state.driverId === driverId) {
        await this.onDriverIdChange.execute(driverId);
      }
    }
  }

  async setAuthModelId(modelId: string | undefined): Promise<void> {
    await this.applyAuthModelId(this.effects.application.current, modelId);
  }

  private async applyAuthModelId(session: EffectSession | undefined, modelId: string | undefined): Promise<void> {
    if (!session?.active) {
      return;
    }

    const selection = ++this.authSelection;
    const driverId = this.state.driverId;

    if (modelId === this.initialState.authModelId) {
      this.state.credentials = { ...this.initialState.credentials };
    } else if (modelId !== this.state.authModelId) {
      const properties = modelId ? await this.getConnectionAuthModelProperties(session, modelId) : [];

      if (!session.active || this.state.driverId !== driverId || selection !== this.authSelection) {
        return;
      }

      this.state.credentials = getObjectPropertyDefaults(properties);
    }

    this.state.authModelId = modelId;
  }

  private async getDefaults() {
    const session = this.effects.application.current;
    const config = defaultStateGetter(this.initialState.connectionId ?? this.formState.state.connectionId);

    const driverId = this.state.driverId;
    const authModelId = this.state.authModelId;

    if (driverId) {
      const driver = await this.readDriver(driverId, { includeMainProperties: true });
      config.driverId = driverId;

      applyDriverDefaults(config, driver);

      config.name = this.state.name ?? this.getNameTemplate();
      config.authModelId = authModelId ?? driver.defaultAuthModel;

      if (config.mainPropertyValues) {
        for (const property of driver.mainProperties ?? []) {
          // We don't use getObjectPropertyDefaults because, in this case, the backend returns default values in the value field.
          const value = getObjectPropertyDefaultValue(property) || getObjectPropertyValue(property);

          if (property.id) {
            config.mainPropertyValues[property.id] = value;
          }
        }
      }
    }

    if (config.authModelId) {
      const authProperties = await this.getConnectionAuthModelProperties(session, config.authModelId);
      config.credentials = getObjectPropertyDefaults(authProperties);
    }

    return config;
  }

  protected override async prepare(
    data: IFormState<IConnectionFormState>,
    contexts: IExecutionContextProvider<IFormState<IConnectionFormState>>,
  ): Promise<void> {
    if (!this.state.driverId || !this.formState.state.projectId) {
      return;
    }

    const session = this.effects.application.current;
    const lifetime = this.driverCatalogBootstrap.captureRead();
    const driverId = this.state.driverId;
    const [driver, expertSettings] = await Promise.all([
      this.readDriver(driverId, { includeProviderProperties: true, includeMainProperties: true }),
      readDriverExpertProperties(session, driverId),
    ]);

    if (!session?.active || !lifetime.isCurrent() || this.state.driverId !== driverId) {
      ExecutorInterrupter.interrupt(contexts);

      return;
    }

    this.formState.state.requiredNetworkHandlersIds = observable([]);
    this.state.networkHandlersConfig = observable([]);

    if (!this.state.folder) {
      delete this.state.folder;
    }

    if (this.state.configurationType !== DriverConfigurationType.Url) {
      // if manual type configuration set, it helps to keep host, port, etc. properties (not saved on backend)
      delete this.state.url;
    }

    // databaseName, host, port, serverName only saves on backend like this
    if (this.state.configurationType === DriverConfigurationType.Manual && !driver.useCustomPage) {
      this.state.mainPropertyValues![MAIN_PROPERTY_DATABASE_KEY] = this.state.databaseName;

      if (!driver.embedded) {
        this.state.mainPropertyValues![MAIN_PROPERTY_HOST_KEY] = this.state.host;
        this.state.mainPropertyValues![MAIN_PROPERTY_PORT_KEY] = this.state.port;
      }

      if (driver.requiresServerName) {
        this.state.mainPropertyValues![MAIN_PROPERTY_SERVER_KEY] = this.state.serverName;
      }
    }

    if ((this.state.authModelId || driver.defaultAuthModel) && !driver.anonymousAccess) {
      this.state.authModelId = this.state.authModelId || driver.defaultAuthModel;
      this.state.saveCredentials = this.state.saveCredentials || this.state.sharedCredentials;
      const authPropertiesInfo = this.connectionKey ? await this.connectionAuthProperties.load(this.connectionKey) : undefined;

      const properties = await this.getConnectionAuthModelProperties(session, this.state.authModelId, authPropertiesInfo);
      const passwordProperties = properties.filter(property => property.features.includes('password'));

      if (isCredentialsChanged(properties, this.state.credentials!)) {
        this.state.credentials = prepareDynamicProperties(properties, toJS(this.state.credentials!));
      }

      if (passwordProperties.length > 0) {
        for (const passwordProperty of passwordProperties) {
          if (!passwordProperty.id) {
            continue;
          }

          if (
            this.state.credentials?.[passwordProperty.id] === getObjectPropertyDefaultValue(passwordProperty) ||
            (!passwordProperty.features.includes('file') && !this.state.credentials?.[passwordProperty.id])
          ) {
            delete this.state.credentials?.[passwordProperty.id];
          }
        }
      }
    }

    if (driver.providerProperties?.length) {
      this.state.providerProperties = prepareDynamicProperties(
        driver.providerProperties,
        toJS(this.state.providerProperties!),
        this.state.configurationType,
      );
    }

    if (driver.useCustomPage && driver.mainProperties?.length) {
      this.state.mainPropertyValues = prepareDynamicProperties(driver.mainProperties, this.state.mainPropertyValues!, this.state.configurationType);
    }

    if (expertSettings.length > 0) {
      this.state.expertSettingsValues = prepareDynamicProperties(expertSettings, this.state.expertSettingsValues!);
    }
  }

  protected override format(): void {
    this.state.name = this.state.name?.trim();
    this.state.description = this.state.description?.trim();
    this.state.url = this.state.url?.trim();
    this.state.host = this.state.host?.trim();
    this.state.port = this.state.port?.trim();
    this.state.databaseName = this.state.databaseName?.trim();
    this.state.serverName = this.state.serverName?.trim();

    for (const properties of [
      this.state.credentials,
      this.state.providerProperties,
      this.state.mainPropertyValues,
      this.state.expertSettingsValues,
    ]) {
      if (!properties) {
        continue;
      }

      for (const key of Object.keys(properties)) {
        if (typeof properties[key] === 'string') {
          properties[key] = properties[key].trim();
        }
      }
    }
  }

  private async getConnectionAuthModelProperties(
    session: EffectSession | undefined,
    authModelId: string,
    connectionInfo?: ConnectionInfoAuthProperties,
  ): Promise<IObjectPropertyInfo[]> {
    const authModel = await readDatabaseAuthModel(session, authModelId);

    return connectionInfo?.authProperties.length ? structuredClone(toJS(connectionInfo.authProperties)) : authModel.properties;
  }

  private getTestMessageInfo(testContext: TestConnectionMutation['connection']) {
    let message = '';

    if (testContext.clientVersion) {
      message += this.localizationService.translate('plugin_connections_connection_client_version', undefined, {
        version: testContext.clientVersion,
      });
    }

    if (testContext.serverVersion) {
      message += this.localizationService.translate('plugin_connections_connection_server_version', undefined, {
        version: testContext.serverVersion,
      });
    }

    if (testContext.connectTime) {
      message += this.localizationService.translate('plugin_connections_connection_connection_time', undefined, {
        time: testContext.connectTime,
      });
    }

    return message;
  }

  protected override async validate(
    data: IFormState<IConnectionFormState>,
    contexts: IExecutionContextProvider<IFormState<IConnectionFormState>>,
  ): Promise<void> {
    const validation = contexts.getContext(formValidationContext);

    if (this.state.configurationType === DriverConfigurationType.Manual && this.state.host?.length === 0 && this.state.driverId) {
      const driver = await this.readDriver(this.state.driverId);

      if (!driver.embedded) {
        validation.error('plugin_connections_connection_form_host_invalid');
      }
    }

    if (!this.state.name?.length) {
      validation.error('plugin_connections_connection_form_name_invalid');
    }

    if (this.state.driverId && this.state.configurationType) {
      const driver = await this.readDriver(this.state.driverId, { includeProviderProperties: true });

      if (!driver.configurationTypes.includes(this.state.configurationType)) {
        validation.error('plugin_connections_connection_form_host_configuration_invalid');
      }
    }

    if (this.formState.state.projectId !== null && this.formState.mode === 'create') {
      const project = this.projectInfoResource.get(this.formState.state.projectId);

      if (!project?.canEditDataSources) {
        validation.error('plugin_connections_connection_form_project_invalid');
      }
    }
  }

  protected override async saveChanges(
    data: IFormState<IConnectionFormState>,
    contexts: IExecutionContextProvider<IFormState<IConnectionFormState>>,
  ): Promise<void> {
    if (!this.formState.state.projectId) {
      return;
    }

    const submitType = contexts.getContext(formSubmitContext);

    if (submitType.type === 'submit') {
      if (this.formState.mode === 'edit') {
        await this.connectionInfoResource.update(this.connectionKey!, this.state);
      } else {
        const connections = await this.connectionInfoResource.load(ConnectionInfoProjectKey(this.formState.state.projectId));
        const connectionNames = connections.map(connection => connection.name);

        const uniqueName = getUniqueName(this.state.name || '', connectionNames);
        const connection = await this.connectionInfoResource.create(this.formState.state.projectId, { ...this.state, name: uniqueName });

        this.state.name = uniqueName;
        this.state.connectionId = connection.id;
        this.initialState.connectionId = connection.id;
        this.formState.setMode(FormMode.Edit);
      }
    } else {
      try {
        const stateCopy = await this.askCredentials(observable(toJS(this.state)));

        if (!stateCopy) {
          return;
        }

        const info = await this.connectionInfoResource.test(this.formState.state.projectId, stateCopy);

        this.notificationService.logSuccess({
          title: 'plugin_connections_connection_established',
          message: this.getTestMessageInfo(info),
        });
      } catch (error) {
        this.notificationService.logException(error as Error, 'connections_connection_test_fail');
      } finally {
        // to prevent form from resetting the state after saving
        ExecutorInterrupter.interrupt(contexts);
      }
    }
  }

  override dispose(): void {
    this.authSelection++;
    this.disposeReaction();
  }
}

function prepareDynamicProperties(
  propertiesInfo: IObjectPropertyInfo[],
  properties: Record<string, any>,
  configurationType?: DriverConfigurationType,
) {
  const result: Record<string, any> = { ...properties };

  for (const propertyInfo of propertiesInfo) {
    if (!propertyInfo.id) {
      continue;
    }

    const supported = configurationType === undefined || propertyInfo.supportedConfigurationTypes?.some(type => type === configurationType);

    if (!supported) {
      delete result[propertyInfo.id];
    } else {
      const isDefault = isNotNullDefined(propertyInfo.defaultValue);

      if (!(propertyInfo.id in result) && isDefault) {
        result[propertyInfo.id] = getObjectPropertyDefaultValue(propertyInfo);
      }
    }
  }

  return result;
}

function applyDriverDefaults(config: IConnectionFormOptionsState, driver: DBDriver, prevDriver?: DBDriver): void {
  if (!config.configurationType || !driver.configurationTypes.includes(config.configurationType)) {
    config.configurationType = getDefaultConfigurationType(driver);
  }

  if ((!prevDriver && config.host === undefined) || config.host === prevDriver?.defaultServer) {
    config.host = driver.defaultServer || 'localhost';
  }

  if ((!prevDriver && config.port === undefined) || config.port === prevDriver?.defaultPort) {
    config.port = driver.defaultPort;
  }

  if ((!prevDriver && config.databaseName === undefined) || config.databaseName === prevDriver?.defaultDatabase) {
    config.databaseName = driver.defaultDatabase;
  }

  if ((!prevDriver && config.url === undefined) || config.url === prevDriver?.sampleURL) {
    config.url = driver.sampleURL;
  }
}

function isCredentialsChanged(authProperties: IObjectPropertyInfo[], credentials: Record<string, any>) {
  for (const property of authProperties) {
    const value = credentials[property.id!];

    if (property.features.includes('password')) {
      if (value !== undefined) {
        return property.features.includes('file') ? true : !!value;
      }
    } else if (value !== getObjectPropertyValue(property)) {
      return true;
    }
  }

  return false;
}
