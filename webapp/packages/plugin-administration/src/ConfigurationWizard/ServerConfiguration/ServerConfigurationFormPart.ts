/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationScreenService } from '@cloudbeaver/core-administration';
import {
  ADMIN_USERNAME_MIN_LENGTH,
  AUTH_PROVIDER_LOCAL_ID,
  AUTH_PROVIDER_LOCAL_V2_ID,
  AuthProvidersResource,
  isLocalAuthProvider,
  PasswordPolicyService,
} from '@cloudbeaver/core-authentication';
import { ExecutorInterrupter, type IExecutionContextProvider } from '@cloudbeaver/core-executor';
import { CachedMapAllKey } from '@cloudbeaver/core-resource';
import {
  DefaultNavigatorSettingsResource,
  PasswordPolicyResource,
  ProductInfoResource,
  ServerConfigResource,
  ServerSettingsService,
  DEFAULT_NAVIGATOR_VIEW_SETTINGS,
} from '@cloudbeaver/core-root';
import { FormPart, formValidationContext, type IFormState } from '@cloudbeaver/core-ui';
import { isIp, isObjectsEqual, isValuesEqual } from '@cloudbeaver/core-utils';
import { LocalizationService } from '@cloudbeaver/core-localization';

import { MIN_SESSION_EXPIRE_TIME } from './Form/MIN_SESSION_EXPIRE_TIME.js';
import { ServerConfigStateSchema, type IServerConfigurationFormPartState } from './IServerConfigurationFormPartState.js';

function DEFAULT_STATE_GETTER(): IServerConfigurationFormPartState {
  return {
    serverConfig: {
      adminCredentialsSaveEnabled: false,
      anonymousAccessEnabled: false,
      authenticationEnabled: false,
      customConnectionsEnabled: false,
      disabledDrivers: [],
      enabledAuthProviders: [],
      enabledFeatures: [],
      publicCredentialsSaveEnabled: false,
      dbUserPasswordChangeEnabled: false,
      resourceManagerEnabled: false,
      secretManagerEnabled: false,
      serverName: '',
      sessionExpireTime: MIN_SESSION_EXPIRE_TIME * 1000 * 60,
      forceHttps: true,
      supportedHosts: '',
    },
    navigatorConfig: { ...DEFAULT_NAVIGATOR_VIEW_SETTINGS },
  };
}

const SUPPORTED_HOSTS_SPLITTER = '\n';

export class ServerConfigurationFormPart extends FormPart<IServerConfigurationFormPartState> {
  constructor(
    formState: IFormState<null>,
    private readonly administrationScreenService: AdministrationScreenService,
    private readonly serverConfigResource: ServerConfigResource,
    private readonly productInfoResource: ProductInfoResource,
    private readonly defaultNavigatorSettingsResource: DefaultNavigatorSettingsResource,
    private readonly authProvidersResource: AuthProvidersResource,
    private readonly passwordPolicyResource: PasswordPolicyResource,
    private readonly passwordPolicyService: PasswordPolicyService,
    private readonly localizationService: LocalizationService,
    private readonly serverSettingsService: ServerSettingsService,
  ) {
    super(formState, DEFAULT_STATE_GETTER(), ServerConfigStateSchema);
  }

  override isOutdated(): boolean {
    return super.isOutdated() || this.serverConfigResource.isOutdated() || this.defaultNavigatorSettingsResource.isOutdated();
  }

  override isLoaded(): boolean {
    return super.isLoaded() && this.serverConfigResource.isLoaded() && this.defaultNavigatorSettingsResource.isLoaded();
  }

  protected override async validate(
    data: IFormState<IServerConfigurationFormPartState>,
    contexts: IExecutionContextProvider<IFormState<IServerConfigurationFormPartState>>,
  ) {
    const validation = contexts.getContext(formValidationContext);

    const supportedHosts = this.state.serverConfig.supportedHosts;
    const currentHost = window.location.host;

    if (!isIp(window.location.hostname) && supportedHosts.trim() && !supportedHosts.includes(currentHost)) {
      validation.error(
        this.localizationService.translate('administration_configuration_wizard_configuration_supported_hosts_warning', undefined, {
          host: currentHost,
        }),
      );
    }

    if (this.administrationScreenService.isConfigurationMode && this.state.serverConfig.enabledAuthProviders?.some(isLocalAuthProvider)) {
      await this.passwordPolicyResource.load();

      const isNameValid = this.state.serverConfig.adminName && this.state.serverConfig.adminName.length >= ADMIN_USERNAME_MIN_LENGTH;
      const isPasswordValid = this.passwordPolicyService.validatePassword(this.state.serverConfig.adminPassword ?? '');
      const isPasswordRepeated = isValuesEqual(this.state.serverConfig.adminPassword, this.state.serverConfig.adminPasswordRepeat, null);

      if (!isNameValid || !isPasswordValid.isValid || !isPasswordRepeated) {
        ExecutorInterrupter.interrupt(contexts);
      }
    }
  }

  override get isChanged(): boolean {
    if (this.loaded && this.administrationScreenService.isConfigurationMode) {
      return true;
    }

    return super.isChanged;
  }

  protected override async saveChanges() {
    const shouldSaveProductConfiguration = this.administrationScreenService.isConfigurationMode && this.serverSettingsService.isEdited();
    const productConfiguration = shouldSaveProductConfiguration ? this.serverSettingsService.getChanges() : undefined;

    if (!isObjectsEqual(this.state.navigatorConfig, this.initialState.navigatorConfig)) {
      await this.defaultNavigatorSettingsResource.save(this.state.navigatorConfig);
    }

    const { adminName, adminPassword, adminPasswordRepeat, ...serverConfigToSave } = this.state.serverConfig;
    const credentials =
      this.administrationScreenService.isConfigurationMode && serverConfigToSave.enabledAuthProviders?.some(isLocalAuthProvider)
        ? { adminName, adminPassword }
        : undefined;

    await this.serverConfigResource.save({
      ...serverConfigToSave,
      ...credentials,
      productConfiguration,
      supportedHosts: Array.from(
        new Set(
          this.state.serverConfig.supportedHosts
            .split(SUPPORTED_HOSTS_SPLITTER)
            .map(host => host.trim())
            .filter(Boolean),
        ),
      ),
    });
  }

  protected override async loader() {
    const [config, productInfo, defaultNavigatorSettings] = await Promise.all([
      this.serverConfigResource.load(),
      this.productInfoResource.load(),
      this.defaultNavigatorSettingsResource.load(),
    ]);

    let adminName: string | undefined;
    let adminPassword: string | undefined;

    if (this.administrationScreenService.isConfigurationMode) {
      await this.authProvidersResource.load(CachedMapAllKey);

      if (this.authProvidersResource.has(AUTH_PROVIDER_LOCAL_ID) || this.authProvidersResource.has(AUTH_PROVIDER_LOCAL_V2_ID)) {
        adminName = 'cbadmin';
        adminPassword = '';
      }
    }

    this.setInitialState({
      serverConfig: {
        adminName,
        adminPassword,
        serverName: config?.name || productInfo?.name,
        sessionExpireTime: config?.sessionExpireTime ?? MIN_SESSION_EXPIRE_TIME * 1000 * 60,
        adminCredentialsSaveEnabled: config?.adminCredentialsSaveEnabled ?? false,
        publicCredentialsSaveEnabled: config?.publicCredentialsSaveEnabled ?? false,
        dbUserPasswordChangeEnabled: config?.dbUserPasswordChangeEnabled ?? false,
        customConnectionsEnabled: config?.supportsCustomConnections ?? false,
        disabledDrivers: config?.disabledDrivers ? [...config.disabledDrivers] : [],
        enabledAuthProviders: config?.enabledAuthProviders ? [...config.enabledAuthProviders] : [],
        anonymousAccessEnabled: config?.anonymousAccessEnabled ?? false,
        enabledFeatures: config?.enabledFeatures ? [...config.enabledFeatures] : [],
        resourceManagerEnabled: config?.resourceManagerEnabled ?? false,
        secretManagerEnabled: config?.secretManagerEnabled ?? false,
        supportedHosts: config?.supportedHosts.join(SUPPORTED_HOSTS_SPLITTER) ?? '',
        forceHttps: config?.forceHttps ?? true,
        bindSessionToIp: config?.bindSessionToIp,
      },
      navigatorConfig: { ...this.state.navigatorConfig, ...defaultNavigatorSettings },
    });
  }
}
