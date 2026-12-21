/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { action, observable } from 'mobx';

import { useSessionNotifications, useSessionDialogs, ConfirmationDialogDelete, useObservableRef, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { type CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { CachedMapAllKey } from '@cloudbeaver/core-resource';
import { AIProfilesResource } from '@cloudbeaver/plugin-ai-profiles';
import type { ITableSelection } from '@cloudbeaver/plugin-data-grid';

interface State {
  processing: boolean;
  aiProfilesResource: AIProfilesResource;
  notificationService: ReturnType<typeof useSessionNotifications>;
  dialogService: Pick<CommonDialogService, 'open'>;
  selection: ITableSelection;
  refresh: () => Promise<void>;
  clone: (profileId: string) => Promise<void>;
  delete: (profileId?: string) => Promise<void>;
}

export function useAIProfilesTable(selection: ITableSelection): Readonly<State> {
  const notificationService = useSessionNotifications();
  const commonDialogService = useSessionDialogs();
  const aiProfilesResource = useService(AIProfilesResource);
  const translate = useTranslate();

  return useObservableRef<State>(
    () => ({
      processing: false,
      async refresh() {
        if (this.processing) {
          return;
        }

        try {
          this.processing = true;
          await this.aiProfilesResource.refresh(CachedMapAllKey);
          this.notificationService.logSuccess({ title: 'plugin_ai_administration_profiles_refresh_success' });
        } catch (exception: any) {
          this.notificationService.logException(exception, 'plugin_ai_administration_profiles_refresh_error');
        } finally {
          this.processing = false;
        }
      },
      async clone(profileId) {
        if (this.processing) {
          return;
        }

        try {
          this.processing = true;
          const profile = await this.aiProfilesResource.copyProfile(profileId);
          this.notificationService.logSuccess({ title: 'plugin_ai_administration_profile_clone_success', message: profile.name });
        } catch (exception: any) {
          this.notificationService.logException(exception, 'plugin_ai_administration_profile_clone_error');
        } finally {
          this.processing = false;
        }
      },
      async delete(profileId) {
        if (this.processing) {
          return;
        }

        const deletionList = profileId === undefined ? this.selection.selected : [profileId];

        if (deletionList.length === 0) {
          return;
        }

        const names = deletionList.map(id => `"${this.aiProfilesResource.get(id)?.name ?? id}"`).join(', ');
        const shouldDeleteUserCredentials = deletionList.some(id => this.aiProfilesResource.get(id)?.global === false);
        const credentialsWarning = shouldDeleteUserCredentials
          ? `\n\n${translate('plugin_ai_administration_profile_delete_user_credentials_warning')}`
          : '';

        const message = `${translate('plugin_ai_administration_profile_delete_confirmation')}${names}.${credentialsWarning}\n\n${translate('ui_are_you_sure')}`;

        const { status } = await this.dialogService.open(ConfirmationDialogDelete, {
          title: 'ui_data_delete_confirmation',
          message,
          confirmActionText: 'ui_delete',
        });

        if (status === DialogueStateResult.Rejected) {
          return;
        }

        try {
          this.processing = true;
          const results = await Promise.allSettled(deletionList.map(profileId => this.aiProfilesResource.deleteProfile(profileId)));
          const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');

          if (failed.length === 0) {
            this.notificationService.logSuccess({ title: 'plugin_ai_administration_profile_delete_success' });
          } else {
            this.notificationService.logError({
              title: 'plugin_ai_administration_profile_delete_error',
              message: Array.from(new Set(failed.map(f => (f.reason instanceof Error ? f.reason.message : String(f.reason))))).join('\n'),
            });
          }

          if (profileId === undefined) {
            this.selection.clear();
          } else if (failed.length === 0 && this.selection.list.includes(profileId)) {
            this.selection.select(profileId);
          }
        } finally {
          this.processing = false;
        }
      },
    }),
    {
      processing: observable.ref,
      selection: observable.ref,
      refresh: action.bound,
      clone: action.bound,
      delete: action.bound,
    },
    { aiProfilesResource, selection, notificationService, dialogService: commonDialogService },
  );
}
