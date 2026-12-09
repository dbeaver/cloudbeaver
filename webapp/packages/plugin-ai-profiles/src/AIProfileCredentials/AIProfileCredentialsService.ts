/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { CommonDialogService, DialogResult } from '@cloudbeaver/core-dialogs';
import type { NotificationService } from '@cloudbeaver/core-events';

import { AIProfileCredentialsDialog } from './AIProfileCredentialsDialogLazy.js';
import type { AIProfileCredentialsFormService } from './AIProfileCredentialsFormService.js';
import type { AIProfile, AIProfilesResource } from '../AIProfilesResource.js';

export class AIProfileCredentialsService {
  constructor(
    private readonly commonDialogService: CommonDialogService,
    private readonly notificationService: NotificationService,
    private readonly aiProfilesResource: AIProfilesResource,
    private readonly aiProfileCredentialsFormService: AIProfileCredentialsFormService,
  ) {}

  async open(profileId: string, onSuccess?: () => void | Promise<void>): Promise<DialogResult<void> | undefined> {
    const profile = await this.aiProfilesResource.load(profileId);

    if (!profile) {
      this.notificationService.logError({ title: 'plugin_ai_credentials_profile_not_found' });
      return;
    }

    const formState = this.aiProfileCredentialsFormService.create(profile.id);

    if (!formState) {
      return;
    }

    try {
      return await this.commonDialogService.open(AIProfileCredentialsDialog, { formState, onSuccess }, { persistent: true });
    } finally {
      await formState.dispose();
    }
  }

  isSupported(properties: ReadonlyArray<{ id?: string; features: readonly string[] }>): boolean {
    return properties.some(property => property.id === 'token' && property.features.includes('password'));
  }

  isRequired(profile: Pick<AIProfile, 'global' | 'credentialsSaved'>): boolean {
    return !profile.global && !profile.credentialsSaved;
  }
}
