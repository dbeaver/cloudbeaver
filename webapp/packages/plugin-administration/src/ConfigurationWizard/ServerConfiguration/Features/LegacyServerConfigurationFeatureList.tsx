/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';

import { ServerConfigurationFeatureGroupsService } from '@cloudbeaver/core-administration';
import { useService } from '@cloudbeaver/core-di';
import { BaseFeatures } from '@cloudbeaver/core-root';
import { useServerFeatureCatalog } from '@cloudbeaver/core-root/Effect/react/useServerFeatureCatalog.js';

import type { ConfigurationEditor } from '../ConfigurationEditor.js';
import { ServerConfigurationFeatureListRenderer } from './ServerConfigurationFeatureListRenderer.js';

export const LegacyServerConfigurationFeatureList = observer<{ editor: ConfigurationEditor; groupId?: string }>(
  function LegacyServerConfigurationFeatureList({ editor, groupId }) {
    const baseFeatures = useService(BaseFeatures);
    const serverConfigurationFeatureGroupsService = useService(ServerConfigurationFeatureGroupsService);
    const readFeatures = useServerFeatureCatalog(true, editor);

    return (
      <ServerConfigurationFeatureListRenderer
        editor={editor}
        groupId={groupId}
        baseFeatures={baseFeatures}
        groups={serverConfigurationFeatureGroupsService}
        features={readFeatures()}
      />
    );
  },
);
