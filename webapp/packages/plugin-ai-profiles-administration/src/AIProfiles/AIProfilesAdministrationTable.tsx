/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';

import { useService } from '@cloudbeaver/core-di';
import { IconOrImage, useTranslate } from '@cloudbeaver/core-blocks';
import { AIProfilesTable, type AIProfile } from '@cloudbeaver/plugin-ai-profiles';

import { AIProfileFormService } from './AIProfileForm/AIProfileFormService.js';

interface Props {
  profiles: AIProfile[];
  deletionDisabled: boolean;
  processing: boolean;
  onClone: (profileId: string) => void;
  onDelete: (profileId: string) => void;
  isDefaultProfile: (profileId: string) => boolean;
}

export const AI_PROFILE_SCOPE_COLUMN = { key: 'scope', minWidth: 120, label: 'plugin_ai_profiles_scope' };

export const AIProfilesAdministrationTable = observer<Props>(function AIProfilesAdministrationTable({
  profiles,
  deletionDisabled,
  processing,
  onClone,
  onDelete,
  isDefaultProfile,
}) {
  const translate = useTranslate();
  const aiProfileFormService = useService(AIProfileFormService);

  return (
    <AIProfilesTable
      profiles={profiles}
      nameLabel="plugin_ai_administration_profile_column_name"
      engineLabel="plugin_ai_administration_profile_column_engine"
      emptyPlaceholder="plugin_ai_administration_profiles_table_empty_placeholder"
      additionalColumns={[
        {
          ...AI_PROFILE_SCOPE_COLUMN,
          compare: (a, b) =>
            translate(a.global ? 'plugin_ai_profiles_scope_global' : 'plugin_ai_profiles_scope_user').localeCompare(
              translate(b.global ? 'plugin_ai_profiles_scope_global' : 'plugin_ai_profiles_scope_user'),
            ),
          render: profile => (
            <div className="tw:flex tw:items-center tw:gap-2">
              {profile.global && <IconOrImage icon="document-global" width={16} />}
              <span>{translate(profile.global ? 'plugin_ai_profiles_scope_global' : 'plugin_ai_profiles_scope_user')}</span>
            </div>
          ),
        },
      ]}
      selectionDisabled={deletionDisabled}
      processing={processing}
      isProfileSelectable={profile => !isDefaultProfile(profile.id)}
      isProfileDeletable={profile => !deletionDisabled && !isDefaultProfile(profile.id)}
      getSelectionTitle={profile => (isDefaultProfile(profile.id) ? translate('plugin_ai_administration_profile_default_delete_info') : undefined)}
      getProfileBadge={profile =>
        isDefaultProfile(profile.id) ? (
          <span className="tw:text-xs tw:opacity-60 tw:whitespace-nowrap">{translate('plugin_ai_administration_profile_default_badge')}</span>
        ) : null
      }
      onClone={onClone}
      onDelete={onDelete}
      onProfileClick={profile => aiProfileFormService.open(profile.id, profile.name)}
    />
  );
});
