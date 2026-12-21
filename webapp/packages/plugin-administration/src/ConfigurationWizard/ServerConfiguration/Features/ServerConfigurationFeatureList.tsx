/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';

import type { IServerConfigurationFeatureGroupSource, ServerConfigurationFeatureGroupsService } from '@cloudbeaver/core-administration';
import type { BaseFeatures } from '@cloudbeaver/core-root';
import { type IServerFeatureCatalogBinding, useBoundServerFeatureCatalog } from '@cloudbeaver/core-root/Effect/react/useServerFeatureCatalog.js';

import type { IConfigurationPlaceholderProps } from '../ServerConfigurationService.js';
import { LegacyServerConfigurationFeatureList } from './LegacyServerConfigurationFeatureList.js';
import { ServerConfigurationFeatureListRenderer } from './ServerConfigurationFeatureListRenderer.js';

export interface IServerConfigurationFeatureBinding extends IServerFeatureCatalogBinding {
  readonly baseFeatures: BaseFeatures;
  readonly groups: ServerConfigurationFeatureGroupsService;
  readonly groupSource?: IServerConfigurationFeatureGroupSource;
}

export interface IServerConfigurationFeatureListProps extends IConfigurationPlaceholderProps {
  groupId?: string;
}

export const ServerConfigurationFeatureList = observer<IServerConfigurationFeatureListProps>(function ServerConfigurationFeatureList({
  groupId,
  editor,
  configurationWizard,
  features,
}) {
  const readFeatures = useBoundServerFeatureCatalog(configurationWizard ? undefined : features, editor);

  if (configurationWizard) {
    return null;
  }

  if (!features) {
    return <LegacyServerConfigurationFeatureList editor={editor} groupId={groupId} />;
  }

  return (
    <ServerConfigurationFeatureListRenderer
      editor={editor}
      groupId={groupId}
      baseFeatures={features.baseFeatures}
      groups={features.groupSource ?? features.groups}
      features={readFeatures()}
    />
  );
});
