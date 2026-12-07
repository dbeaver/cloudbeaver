/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { AdministrationScreenService } from '@cloudbeaver/core-administration';
import {
  ADMIN_USERNAME_MIN_LENGTH,
  AUTH_PROVIDER_LOCAL_ID,
  type PublicAuthProviderAccess,
  type PasswordPolicyService,
} from '@cloudbeaver/core-authentication';
import { executionExceptionContext, ExecutorInterrupter, type IExecutionContextProvider, type IExecutorHandler } from '@cloudbeaver/core-executor';
import type { PasswordPolicy, ProductMetadataAccess, ServerConfigResource } from '@cloudbeaver/core-root';
import type { NavigatorDefaultsBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/NavigatorDefaultsBootstrap.js';
import type { ConfigurationSession } from '@cloudbeaver/core-root/ServerConfiguration/compatibility/ConfigurationSession.js';
import { formValidationContext, type IFormPart, type IFormState } from '@cloudbeaver/core-ui';
import { isIp, isValuesEqual } from '@cloudbeaver/core-utils';
import type { LocalizationService } from '@cloudbeaver/core-localization';
import { Effect } from 'effect';
import { AtomRef } from 'effect/reactivity';
import { createAtom } from 'mobx';

import { MIN_SESSION_EXPIRE_TIME } from './Form/MIN_SESSION_EXPIRE_TIME.js';
import { ServerConfigStateSchema, type IServerConfigurationFormPartState } from './IServerConfigurationFormPartState.js';
import type { ServerConfigurationFormState } from './ServerConfigurationFormState.js';
import type { ConfigurationEditor } from './ConfigurationEditor.js';

export class ServerConfigurationFormPart implements IFormPart<IServerConfigurationFormPartState> {
  private readonly editorObservation = createAtom('Server configuration editor');
  private readonly loadObservation = createAtom('Server configuration form part');
  private readonly loadState = AtomRef.make({
    loading: false,
    failure: null as Error | null,
    promise: null as Promise<void> | null,
    isReadOnly: false,
  });
  private readonly release: Array<() => void>;

  constructor(
    private readonly formState: ServerConfigurationFormState,
    private readonly administrationScreenService: AdministrationScreenService,
    private readonly configuration: ReturnType<ServerConfigResource['capture']>,
    private readonly productMetadata: ReturnType<ProductMetadataAccess['capture']>,
    private readonly navigatorDefaults: ReturnType<NavigatorDefaultsBootstrap['capture']>,
    private readonly authProviders: ReturnType<PublicAuthProviderAccess['capture']>,
    private readonly readPasswordPolicy: (signal: AbortSignal) => Promise<PasswordPolicy>,
    private readonly passwordPolicyService: PasswordPolicyService,
    private readonly localizationService: LocalizationService,
    readonly editor: ConfigurationEditor,
  ) {
    const format = () => editor.format();
    const prepare = () => editor.prepare();
    const validate: IExecutorHandler<IFormState<null>> = (_, contexts) => this.validate(contexts);
    const accept: IExecutorHandler<IFormState<null>> = (_, contexts) => {
      const validation = contexts.getContext(formValidationContext);
      const { exception } = contexts.getContext(executionExceptionContext);

      try {
        editor.acceptValidation(validation.valid && exception === null && !ExecutorInterrupter.isInterrupted(contexts));
      } catch (cause) {
        validation.error(cause instanceof Error ? cause.message : String(cause));
      }
    };

    const submit: IExecutorHandler<IFormState<null>> = async (_, contexts) => {
      if (ExecutorInterrupter.isInterrupted(contexts) || !contexts.getContext(formValidationContext).valid) {
        return;
      }

      await editor.submit();

      if (editor.hasUnacknowledgedEdits) {
        ExecutorInterrupter.interrupt(contexts);
      }
    };

    this.release = [editor.observe(() => this.editorObservation.reportChanged())];

    try {
      this.release.push(() => formState.formatTask.removeHandler(format));
      formState.formatTask.addHandler(format);
      this.release.push(() => formState.prepareTask.removePostHandler(prepare));
      formState.prepareTask.addPostHandler(prepare);
      this.release.push(() => formState.validationTask.removeHandler(validate));
      formState.validationTask.addHandler(validate);
      this.release.push(() => formState.validationTask.removePostHandler(accept));
      formState.validationTask.addPostHandler(accept);
      this.release.push(() => formState.submitTask.removeHandler(submit));
      formState.submitTask.addHandler(submit);
    } catch (cause) {
      try {
        this.dispose();
      } catch (cleanup) {
        throw new AggregateError([cause, cleanup], 'Configuration part installation failed');
      }

      throw cause;
    }
  }

  private get presentation() {
    this.editorObservation.reportObserved();
    return this.editor.current;
  }

  private get loadSnapshot() {
    this.loadObservation.reportObserved();
    return this.loadState.value;
  }

  private updateLoadState(patch: Partial<ServerConfigurationFormPart['loadSnapshot']>): void {
    this.loadState.set({ ...this.loadState.value, ...patch });
    this.loadObservation.reportChanged();
  }

  get promise(): Promise<void> | null {
    return this.loadSnapshot.promise;
  }

  get isReadOnly(): boolean {
    return this.loadSnapshot.isReadOnly;
  }

  set isReadOnly(value: boolean) {
    if (this.loadState.value.isReadOnly !== value) {
      this.updateLoadState({ isReadOnly: value });
    }
  }

  get state(): IServerConfigurationFormPartState {
    return this.presentation.draft;
  }
  get configurationSession(): ConfigurationSession {
    return this.formState.configuration;
  }
  get initialState(): IServerConfigurationFormPartState {
    return this.presentation.baseline;
  }
  get isSaving(): boolean {
    return this.presentation.saving;
  }
  get isValidated(): boolean {
    this.editorObservation.reportObserved();
    return this.formState.current && this.editor.isValidated;
  }
  get exception(): Error | null {
    return this.presentation.exception ?? this.loadSnapshot.failure;
  }
  get isDisabled(): boolean {
    return this.isSaving || this.isLoading() || !this.formState.current;
  }
  get isChanged(): boolean {
    this.editorObservation.reportObserved();
    return this.editor.isChanged;
  }
  isLoading(): boolean {
    return this.loadSnapshot.loading;
  }
  isError(): boolean {
    return this.exception !== null;
  }
  isLoadable(): boolean {
    return this.formState.current && !this.formState.savingPromise;
  }
  isOutdated(): boolean {
    return (
      !this.presentation.loaded ||
      this.configuration.isOutdated() ||
      this.productMetadata.isOutdated() ||
      this.navigatorDefaults.isOutdated() ||
      (this.administrationScreenService.isConfigurationMode && !this.authProviders.snapshot.fresh)
    );
  }
  isLoaded(): boolean {
    return (
      this.presentation.loaded &&
      this.configuration.isLoaded() &&
      this.productMetadata.isLoaded() &&
      this.navigatorDefaults.isLoaded() &&
      (!this.administrationScreenService.isConfigurationMode || this.authProviders.snapshot.loaded)
    );
  }

  load(): Promise<void> {
    const existing = this.loadState.value.promise;

    if (existing) {
      return existing;
    }

    if (!this.isLoadable()) {
      return Promise.resolve();
    }

    const pending = this.formState
      .runOperation(async () => {
        this.updateLoadState({ loading: true, failure: null });

        await this.loader();
        await this.formState.loadedTask.execute(this.formState);
      })
      .catch(cause => {
        if (!this.formState.current) {
          throw cause;
        }

        this.updateLoadState({ failure: cause instanceof Error ? cause : new Error(String(cause), { cause }) });
      })
      .finally(() => {
        if (this.loadState.value.promise === pending) {
          this.updateLoadState({ loading: false, promise: null });
        }
      });

    this.updateLoadState({ promise: pending });

    return pending;
  }

  reload(): Promise<void> {
    return this.load();
  }
  reset(): void {
    this.editor.discard();
  }
  dispose(): void {
    const failures: unknown[] = [];

    for (const release of this.release.splice(0).reverse()) {
      try {
        release();
      } catch (cause) {
        failures.push(cause);
      }
    }

    if (failures.length) {
      throw new AggregateError(failures, 'Configuration part cleanup failed');
    }
  }

  private async validate(contexts: IExecutionContextProvider<IFormState<null>>): Promise<void> {
    this.formState.assertActive();
    const validation = contexts.getContext(formValidationContext);

    try {
      this.editor.validate();
      const { serverConfig } = this.editor.validationDraft;
      const currentHost = window.location.host;

      if (!isIp(window.location.hostname) && serverConfig.supportedHosts.trim() && !serverConfig.supportedHosts.includes(currentHost)) {
        validation.error(
          this.localizationService.translate('administration_configuration_wizard_configuration_supported_hosts_warning', undefined, {
            host: currentHost,
          }),
        );
      }

      if (this.administrationScreenService.isConfigurationMode) {
        const providers = await this.readAuthProviders();
        this.formState.assertActive();

        if (providers.some(provider => provider.id === AUTH_PROVIDER_LOCAL_ID)) {
          const policy = await this.readPasswordPolicy(this.formState.readSignal);
          this.formState.assertActive();
          const isNameValid = serverConfig.adminName && serverConfig.adminName.length >= ADMIN_USERNAME_MIN_LENGTH;
          const isPasswordValid = this.passwordPolicyService.validatePassword(serverConfig.adminPassword ?? '', policy);
          const isPasswordRepeated = isValuesEqual(serverConfig.adminPassword, serverConfig.adminPasswordRepeat, null);

          if (!isNameValid || !isPasswordValid.isValid || !isPasswordRepeated) {
            ExecutorInterrupter.interrupt(contexts);
          }
        }
      }
    } catch (cause) {
      if (this.formState.current) {
        validation.error(cause instanceof Error ? cause.message : String(cause));
      } else {
        ExecutorInterrupter.interrupt(contexts);
      }
    }
  }

  private async loader(): Promise<void> {
    while (this.formState.current) {
      const inputs = await this.readInitialInputs();

      this.formState.assertActive();
      const setup = this.administrationScreenService.isConfigurationMode;
      const providers = setup ? await this.readAuthProviders() : undefined;

      this.formState.assertActive();

      if (this.editor.current.loaded) {
        return;
      }

      const [config, productInfo, navigator] = inputs;
      const providerSnapshot = setup ? this.authProviders.snapshot : undefined;

      if (
        setup === this.administrationScreenService.isConfigurationMode &&
        this.configuration.accepts(config) &&
        this.productMetadata.accepts(productInfo) &&
        this.navigatorDefaults.accepts(navigator) &&
        (!providerSnapshot || (providerSnapshot.fresh && providerSnapshot.rows === providers))
      ) {
        this.initialize(config, productInfo, navigator, providers?.some(provider => provider.id === AUTH_PROVIDER_LOCAL_ID) ?? false);
        return;
      }
    }

    this.formState.assertActive();
  }

  private readAuthProviders() {
    const signal = this.formState.readSignal;
    return waitForSharedRead(signal, () => this.authProviders.read(false, signal));
  }

  private async readInitialInputs() {
    const batch = new AbortController();
    const signal = AbortSignal.any([batch.signal, this.formState.readSignal]);
    const reads = [
      Promise.resolve().then(() => this.configuration.read(signal)),
      Promise.resolve().then(() => waitForSharedRead(signal, () => this.productMetadata.read(signal))),
      Promise.resolve().then(() => this.navigatorDefaults.read(signal)),
    ] as const;

    try {
      return await Promise.all(reads);
    } catch (cause) {
      batch.abort();
      await Promise.allSettled(reads);
      throw cause;
    }
  }

  private initialize(
    config: Awaited<ReturnType<ReturnType<ServerConfigResource['capture']>['read']>>,
    productInfo: Awaited<ReturnType<ReturnType<ProductMetadataAccess['capture']>['read']>>,
    navigator: Awaited<ReturnType<ReturnType<NavigatorDefaultsBootstrap['capture']>['read']>>,
    localProvider: boolean,
  ): void {
    this.editor.initialize({
      serverConfig: {
        ...this.editor.current.baseline.serverConfig,
        adminName: localProvider ? 'cbadmin' : undefined,
        adminPassword: localProvider ? '' : undefined,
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
        supportedHosts: config?.supportedHosts.join('\n') ?? '',
        forceHttps: config?.forceHttps ?? true,
        bindSessionToIp: config?.bindSessionToIp,
      },
      navigatorConfig: ServerConfigStateSchema.shape.navigatorConfig.parse({ ...this.editor.current.draft.navigatorConfig, ...navigator }),
    });
  }
}

function waitForSharedRead<A>(signal: AbortSignal, read: () => Promise<A>): Promise<A> {
  return Effect.runPromise(
    Effect.tryPromise({
      try: () => {
        signal.throwIfAborted();
        return read();
      },
      catch: cause => cause,
    }),
    { signal },
  );
}
