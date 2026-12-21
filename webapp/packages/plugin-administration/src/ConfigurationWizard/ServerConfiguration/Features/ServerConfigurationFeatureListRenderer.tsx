/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';
import { useCallback, useSyncExternalStore } from 'react';

import type { IServerConfigurationFeatureGroupSource, ServerConfigurationFeatureGroupsService } from '@cloudbeaver/core-administration';
import type { BaseFeatures } from '@cloudbeaver/core-root';
import type { ApplicationFeature } from '@cloudbeaver/core-root/Effect/state/serverFeatureCatalog.js';

import type { ConfigurationEditor } from '../ConfigurationEditor.js';
import { ServerConfigurationFeature } from './ServerConfigurationFeature.js';

interface IServerConfigurationFeatureListRendererProps {
  editor: ConfigurationEditor;
  groupId?: string;
  baseFeatures: BaseFeatures;
  groups: ServerConfigurationFeatureGroupsService | IServerConfigurationFeatureGroupSource;
  features: readonly ApplicationFeature[];
}

const subscribeToNoGroups = () => () => {};
const getEmptyGroupRevision = () => 0;

export const ServerConfigurationFeatureListRenderer = observer(function ServerConfigurationFeatureListRenderer({
  editor,
  groupId,
  baseFeatures,
  groups,
  features,
}: IServerConfigurationFeatureListRendererProps) {
  const subscribe = useCallback(
    (listener: () => void) => (editor.isActive ? editor.registry.subscribe(editor.snapshot, listener) : () => {}),
    [editor],
  );

  const getSnapshot = useCallback(() => (editor.isActive ? editor.current.draft.serverConfig.enabledFeatures : undefined), [editor]);
  const enabledFeatures = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const canRender = features.length > 0 && editor.isActive;
  const scopedGroups = 'getRevision' in groups;
  const groupRevision = canRender && scopedGroups ? groups.getRevision : getEmptyGroupRevision;
  useSyncExternalStore(canRender && scopedGroups ? groups.subscribe : subscribeToNoGroups, groupRevision, groupRevision);

  if (!canRender) {
    return null;
  }

  return (
    <>
      {features
        .slice()
        .sort((a, b) => a.label.localeCompare(b.label))
        .filter(feature => (scopedGroups ? groups.getGroup(feature.id) : groups.featureGroups.get(feature.id)) === groupId)
        .map(feature => (
          <ServerConfigurationFeature
            key={feature.id}
            checked={enabledFeatures?.includes(feature.id) ?? false}
            name="enabledFeatures"
            value={feature.id}
            disabled={baseFeatures.has(feature.id)}
            description={feature.description}
            onChange={value => {
              if (editor.isActive) {
                editor.toggleServerValue('enabledFeatures', feature.id, value);
              }
            }}
          >
            {feature.label}
          </ServerConfigurationFeature>
        ))}
    </>
  );
});
