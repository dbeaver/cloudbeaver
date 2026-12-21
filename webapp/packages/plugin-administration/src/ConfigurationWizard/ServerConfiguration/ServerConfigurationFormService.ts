/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { FormBaseService, type IFormProps } from '@cloudbeaver/core-ui';
import { AdministrationScreenService } from '@cloudbeaver/core-administration';
import { PublicAuthProviderAccess } from '@cloudbeaver/core-authentication';
import { ProductMetadataAccess, ServerConfigResource, ServerSettingsService, DEFAULT_NAVIGATOR_VIEW_SETTINGS } from '@cloudbeaver/core-root';
import { ServerConfigurationBootstrap } from '@cloudbeaver/core-root/ServerConfiguration/compatibility/ServerConfigurationBootstrap.js';
import type { ConfigurationSession } from '@cloudbeaver/core-root/ServerConfiguration/compatibility/ConfigurationSession.js';
import { NavigatorDefaultsBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/NavigatorDefaultsBootstrap.js';
import { ServerConfigurationFormPart } from './ServerConfigurationFormPart.js';
import { ServerConfigurationFormState } from './ServerConfigurationFormState.js';
import { ConfigurationEditing } from './ConfigurationEditor.js';
import { ConfigurationFormPresentation } from './ConfigurationFormPresentation.js';
import { Effect } from 'effect';
import { MIN_SESSION_EXPIRE_TIME } from './Form/MIN_SESSION_EXPIRE_TIME.js';

export type ServerConfigurationFormProps = IFormProps<null> & {
  configurationWizard: boolean;
};

@injectable(() => [
  LocalizationService,
  NotificationService,
  AdministrationScreenService,
  ServerConfigResource,
  ProductMetadataAccess,
  NavigatorDefaultsBootstrap,
  PublicAuthProviderAccess,
  ServerSettingsService,
  ServerConfigurationBootstrap,
])
export class ServerConfigurationFormService extends FormBaseService<null, ServerConfigurationFormProps> {
  private readonly translate: LocalizationService['translate'];

  constructor(
    localizationService: LocalizationService,
    notificationService: NotificationService,
    private readonly administrationScreenService: AdministrationScreenService,
    private readonly serverConfigResource: ServerConfigResource,
    private readonly product: ProductMetadataAccess,
    private readonly navigator: NavigatorDefaultsBootstrap,
    private readonly providers: PublicAuthProviderAccess,
    private readonly serverSettingsService: ServerSettingsService,
    private readonly configuration: ServerConfigurationBootstrap,
  ) {
    super(localizationService, notificationService, 'Server Configuration form');
    this.translate = localizationService.translate;
  }

  captureSession(): ConfigurationSession {
    return this.configuration.capture();
  }

  async createForm(configuration = this.captureSession(), isAcquisitionCurrent: () => boolean = () => true): Promise<ServerConfigurationFormState> {
    const assertAcquisitionCurrent = () => {
      configuration.assertActive();

      if (!isAcquisitionCurrent()) {
        throw new Error('Configuration form creation has been superseded');
      }
    };

    const { effectSession } = configuration;
    const baseline = this.serverConfigResource.capture(configuration);
    const acquired = await configuration.acquire(
      Effect.gen({ self: this }, function* acquireConfigurationEditing() {
        const editing = yield* ConfigurationEditing;
        assertAcquisitionCurrent();
        const presentation = yield* ConfigurationFormPresentation.make;

        const editor = yield* editing.open(
          {
            serverConfig: { supportedHosts: '', sessionExpireTime: MIN_SESSION_EXPIRE_TIME * 1000 * 60 },
            navigatorConfig: { ...DEFAULT_NAVIGATOR_VIEW_SETTINGS },
          },
          this.administrationScreenService.isConfigurationMode,
        );

        return { editor, presentation };
      }).pipe(Effect.provide(ConfigurationEditing.layer(configuration, this.serverSettingsService))),
    );

    let state: ServerConfigurationFormState | undefined;

    try {
      assertAcquisitionCurrent();

      const { editor, presentation } = acquired.value;
      const createPrimaryPart = (form: ServerConfigurationFormState) => {
        const admitted = () => form.current;

        return new ServerConfigurationFormPart(
          form,
          this.administrationScreenService,
          baseline,
          this.product.capture(effectSession, admitted),
          this.navigator.capture(effectSession, admitted),
          this.providers.capture(effectSession, admitted),
          signal => configuration.readPasswordPolicy(signal),
          this.translate,
          editor,
        );
      };

      state = new ServerConfigurationFormState(this, configuration, editor, acquired.close, createPrimaryPart, presentation);

      assertAcquisitionCurrent();

      return state;
    } catch (cause) {
      try {
        if (state) {
          await state.dispose();
        } else {
          await acquired.close();
        }
      } catch (cleanup) {
        throw new AggregateError([cause, cleanup], 'Configuration form acquisition failed');
      }

      throw cause;
    }
  }
}
