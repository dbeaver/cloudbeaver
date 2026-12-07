/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ConnectionMetadataReader } from '@cloudbeaver/core-connections';
import { createDataContext } from '@cloudbeaver/core-data-context';
import type { IServiceProvider } from '@cloudbeaver/core-di';
import type { LocalizationService } from '@cloudbeaver/core-localization';
import type { ProjectInfoResource } from '@cloudbeaver/core-projects';

import type { ConnectionFormService } from '../ConnectionForm/ConnectionFormService.js';
import type { IConnectionFormRenderServices } from '../ConnectionForm/ConnectionFormView.js';
import type { DriverPropertiesReader } from '../ConnectionForm/DriverProperties/useDriverProperties.js';

export type ProjectSharingReader = Pick<ProjectInfoResource, 'isProjectShared'>;
export type ConnectionSelectTranslationSource = Pick<LocalizationService, 'translate' | 'subscribeTranslation'>;

interface IPublicConnectionFormRenderBinding {
  readonly provider: IServiceProvider;
  readonly services: IConnectionFormRenderServices;
  readonly providerPropertiesContainer: ConnectionFormService['providerPropertiesContainer'];
  readonly connectionContainer: ConnectionFormService['connectionContainer'];
  readonly selectLabelTranslation?: ConnectionSelectTranslationSource;
  readonly optionsPresentationContainer: ConnectionFormService['optionsPresentationContainer'];
  readonly optionsAutoLoadExpiry?: { readonly expired: boolean };
  readonly mainPropertiesContainer: ConnectionFormService['mainPropertiesContainer'];
  readonly projectSharingReader: ProjectSharingReader | undefined;
  readonly connectionMetadataReader: ConnectionMetadataReader;
  readonly driverPropertiesReader: DriverPropertiesReader;
}

export const DATA_CONTEXT_PUBLIC_CONNECTION_FORM_RENDER_BINDING = createDataContext<IPublicConnectionFormRenderBinding>(
  'Public Connection Form Render Binding',
);
