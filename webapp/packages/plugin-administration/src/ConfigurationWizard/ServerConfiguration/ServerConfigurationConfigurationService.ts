/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { createElement } from 'react';

import { type IServerConfigurationFeatureGroupSource, ServerConfigurationFeatureGroupsService } from '@cloudbeaver/core-administration';
import { importLazyComponent, PlaceholderContainer } from '@cloudbeaver/core-blocks';
import { injectable } from '@cloudbeaver/core-di';
import type { ProductSession } from '@cloudbeaver/core-root/module';
import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { BaseFeatures, SessionExpireService } from '@cloudbeaver/core-root';

import { ServerConfigurationFormService, type ServerConfigurationFormProps } from './ServerConfigurationFormService.js';
import type { IConfigurationPlaceholderProps } from './ServerConfigurationService.js';

const ServerConfigurationConnectionFeatures = importLazyComponent(() =>
  import('./Features/ServerConfigurationConnectionFeatures.js').then(m => m.ServerConfigurationConnectionFeatures),
);

const ServerConfigurationUngroupedFeatures = importLazyComponent(() =>
  import('./Features/ServerConfigurationUngroupedFeatures.js').then(m => m.ServerConfigurationUngroupedFeatures),
);

@injectable(() => [ServerConfigurationFormService, BaseFeatures, ServerConfigurationFeatureGroupsService, SessionExpireService, LocalizationService])
export class ServerConfigurationConfigurationService {
  readonly settingsContainer = new PlaceholderContainer<IConfigurationPlaceholderProps>();
  readonly connectionsContainer = new PlaceholderContainer<IConfigurationPlaceholderProps>();
  readonly workspaceContainer = new PlaceholderContainer<IConfigurationPlaceholderProps>();

  constructor(
    private readonly serverConfigurationFormService: ServerConfigurationFormService,
    private readonly baseFeatures: BaseFeatures,
    private readonly serverConfigurationFeatureGroupsService: ServerConfigurationFeatureGroupsService,
    private readonly sessionExpireService: SessionExpireService,
    private readonly localizationService: LocalizationService,
  ) {}

  register(featureGroups?: {
    readonly application: ProductSession['Service']['application'];
    readonly source: IServerConfigurationFeatureGroupSource;
  }): void {
    const container = this.settingsContainer;
    const ServerConfigurationConfigurationPanel = importLazyComponent(() =>
      import('./ServerConfigurationConfigurationPanel.js').then(({ ServerConfigurationConfigurationPanel }) => {
        const features = {
          baseFeatures: this.baseFeatures,
          groups: this.serverConfigurationFeatureGroupsService,
          expiry: this.sessionExpireService,
          localization: this.localizationService,
        };

        if (!featureGroups) {
          return (props: ServerConfigurationFormProps) => createElement(ServerConfigurationConfigurationPanel, { ...props, container, features });
        }

        const { application, source } = featureGroups;
        const scopedFeatures = { ...features, groupSource: source };

        return function BoundConfigurationPanel(props: ServerConfigurationFormProps) {
          if (useEffectApplicationSessionOwner() !== application) {
            return null;
          }

          return createElement(ServerConfigurationConfigurationPanel, {
            ...props,
            container,
            features: scopedFeatures,
          });
        };
      }),
    );

    const ServerConfigurationConnectionsSection = importLazyComponent(() =>
      import('./Features/ServerConfigurationConnectionsSection.js').then(
        ({ ServerConfigurationConnectionsSection }) =>
          (props: IConfigurationPlaceholderProps) =>
            createElement(ServerConfigurationConnectionsSection, { ...props, container: this.connectionsContainer }),
      ),
    );

    const ServerConfigurationWorkspaceSection = importLazyComponent(() =>
      import('./Features/ServerConfigurationWorkspaceSection.js').then(
        ({ ServerConfigurationWorkspaceSection }) =>
          (props: IConfigurationPlaceholderProps) =>
            createElement(ServerConfigurationWorkspaceSection, { ...props, container: this.workspaceContainer }),
      ),
    );

    this.serverConfigurationFormService.parts.add({
      key: 'configuration',
      name: 'administration_configuration_wizard_configuration_plugins',
      order: 1,
      panel: () => ServerConfigurationConfigurationPanel,
    });

    this.settingsContainer.add(ServerConfigurationConnectionsSection, 0);
    this.settingsContainer.add(ServerConfigurationWorkspaceSection, 3);
    this.settingsContainer.add(ServerConfigurationUngroupedFeatures, 4);
    this.connectionsContainer.add(ServerConfigurationConnectionFeatures, 0);
  }
}
