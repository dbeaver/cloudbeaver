/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { FormPart, formSubmitContext, type IFormState } from '@cloudbeaver/core-ui';

import type { IExecutionContextProvider } from '@cloudbeaver/core-executor';
import { getObjectPropertyDefaultValue, type NetworkHandlerConfigInput } from '@cloudbeaver/core-sdk';
import { isNotNullDefined } from '@dbeaver/js-helpers';
import { getSSLDriverHandler } from './getSSLDriverHandler.js';
import { ConnectionInfoResource, type DriverCatalogBootstrap, isConnectionInfoParamEqual } from '@cloudbeaver/core-connections';
import { type INetworkHandlerConfig, type NetworkHandlerCatalogAccess } from '@cloudbeaver/plugin-network-handlers';
import { makeObservable, observable, toJS } from 'mobx';
import { ConnectionFormOptionsPart, PROPERTY_FEATURE_SECURED, type IConnectionFormState } from '@cloudbeaver/plugin-connections';
import { SSL_CODE_NAME } from './SSL_CODE_NAME.js';
import { getSSLDefaultConfig } from './getSSLDefaultConfig.js';

const getDefaultState = () =>
  ({
    id: SSL_CODE_NAME,
    enabled: false,
    properties: {},
    secureProperties: {},
  }) as INetworkHandlerConfig;

export class ConnectionFormSSLPart extends FormPart<INetworkHandlerConfig, IConnectionFormState> {
  private activeDriverId: string | undefined;
  constructor(
    formState: IFormState<IConnectionFormState>,
    private readonly driverCatalogBootstrap: DriverCatalogBootstrap,
    private readonly networkHandlerCatalog: NetworkHandlerCatalogAccess,
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly optionsPart: ConnectionFormOptionsPart,
  ) {
    super(formState, getDefaultState());

    this.activeDriverId = undefined;

    makeObservable<this, 'activeDriverId'>(this, {
      activeDriverId: observable,
    });
  }

  override isLoaded(): boolean {
    const driverId = this.optionsPart.state.driverId;
    const key = this.getConfiguredConnectionKey();

    return (
      super.isLoaded() &&
      this.activeDriverId === driverId &&
      (!driverId || (this.driverCatalogBootstrap.query({ driverId })?.complete === true && this.networkHandlerCatalog.loader.isLoaded())) &&
      (!key || this.connectionInfoResource.isLoaded(key))
    );
  }

  override isOutdated(): boolean {
    const driverId = this.optionsPart.state.driverId;
    const key = this.getConfiguredConnectionKey();

    return (
      super.isOutdated() ||
      (!!driverId && (!this.driverCatalogBootstrap.query({ driverId })?.fresh || this.networkHandlerCatalog.loader.isOutdated())) ||
      (!!key && this.connectionInfoResource.isOutdated(key))
    );
  }

  private getConfiguredConnectionKey() {
    const driverId = this.optionsPart.state.driverId;
    const driver = driverId && this.driverCatalogBootstrap.query({ driverId })?.drivers[0];

    return driver && getSSLDriverHandler(this.networkHandlerCatalog.values, driver.applicableNetworkHandlers) ? this.optionsPart.connectionKey : null;
  }

  protected override async loader(): Promise<void> {
    const driverId = this.optionsPart.state.driverId;
    const key = this.optionsPart.connectionKey;
    this.activeDriverId = driverId;

    if (!driverId) {
      this.setInitialState(getDefaultState());
      return;
    }

    const read = this.driverCatalogBootstrap.captureDriver(driverId);
    const catalog = this.networkHandlerCatalog.capture();
    const isCurrent = () => {
      const current = this.optionsPart.connectionKey;

      return (
        read.isCurrent() &&
        this.optionsPart.state.driverId === driverId &&
        (key === current || (!!key && !!current && isConnectionInfoParamEqual(key, current)))
      );
    };

    const [driver, handlers] = await Promise.all([read.run(), catalog.load()]);
    catalog.assertCurrent();

    if (!isCurrent()) {
      return;
    }

    const handler = getSSLDriverHandler(handlers, driver?.applicableNetworkHandlers ?? []);

    if (!handler) {
      this.setInitialState(getDefaultState());
      return;
    }

    const configuredHandlers = key ? await this.connectionInfoResource.readNetworkHandlers(key) : [];
    catalog.assertCurrent();

    if (!isCurrent()) {
      return;
    }

    const initialConfig = configuredHandlers.find(h => h.id === handler.id);

    if (!this.optionsPart.state.networkHandlersConfig?.some(state => state.id === handler.id)) {
      const config: NetworkHandlerConfigInput = initialConfig ? toJS(initialConfig) : getSSLDefaultConfig(handler.id);

      if (config.secureProperties) {
        config.properties = { ...config.properties, ...config.secureProperties };
      }

      this.setInitialState(config);

      return;
    }

    this.setInitialState(initialConfig ?? getDefaultState());
  }

  protected override async prepare(
    data: IFormState<IConnectionFormState>,
    contexts: IExecutionContextProvider<IFormState<IConnectionFormState>>,
  ): Promise<void> {
    if (!this.optionsPart.state.driverId) {
      return;
    }

    const catalog = this.networkHandlerCatalog.capture();
    const handlers = await catalog.load();
    catalog.assertCurrent();
    const descriptor = handlers.find(h => h.id === this.state?.id);

    const handlerConfig: NetworkHandlerConfigInput = toJS(this.state);
    handlerConfig.savePassword = this.state.savePassword || this.optionsPart.state.sharedCredentials;

    if (descriptor) {
      for (const descriptorProperty of descriptor.properties) {
        if (!descriptorProperty.id) {
          continue;
        }

        const key = descriptorProperty.id;
        const isDefault = isNotNullDefined(descriptorProperty.defaultValue);

        if (!(key in handlerConfig.properties) && isDefault) {
          handlerConfig.properties[key] = getObjectPropertyDefaultValue(descriptorProperty);
        }

        const secured = descriptorProperty.features.includes(PROPERTY_FEATURE_SECURED);

        if (secured) {
          const value = handlerConfig.properties[key];
          const propertyChanged = this.initialState?.secureProperties?.[key] !== value;

          if (propertyChanged) {
            handlerConfig.secureProperties[key] = toJS(value);
          } else {
            delete handlerConfig.secureProperties[key];
          }

          delete handlerConfig.properties[key];
        }
      }

      const submitInfo = contexts.getContext(formSubmitContext);

      if (submitInfo.type === 'submit') {
        if (Object.keys(handlerConfig.secureProperties).length === 0) {
          delete handlerConfig.secureProperties;
        }

        if (Object.keys(handlerConfig.properties).length === 0) {
          delete handlerConfig.properties;
        }
      }
    }

    const shouldRequire = descriptor && descriptor.properties.length > 0;

    if (shouldRequire && this.state.enabled && !this.state.savePassword) {
      this.formState.state.requiredNetworkHandlersIds.push(this.state.id);
    } else if (!this.state.enabled) {
      this.formState.state.requiredNetworkHandlersIds = this.formState.state.requiredNetworkHandlersIds.filter(id => id !== this.state.id);
    }

    this.optionsPart.state.networkHandlersConfig!.push(handlerConfig);
  }

  protected override async format(): Promise<void> {
    const properties = this.state.properties;

    if (!properties) {
      return;
    }

    const catalog = this.networkHandlerCatalog.capture();
    const handlers = await catalog.load();
    catalog.assertCurrent();
    const descriptor = handlers.find(handler => handler.id === this.state.id);

    for (const property of descriptor?.properties ?? []) {
      if (property.id && property.features.includes(PROPERTY_FEATURE_SECURED) && typeof properties[property.id] === 'string') {
        properties[property.id] = properties[property.id].trim();
      }
    }
  }

  protected override async saveChanges(
    data: IFormState<IConnectionFormState>,
    contexts: IExecutionContextProvider<IFormState<IConnectionFormState>>,
  ): Promise<void> {}
}
