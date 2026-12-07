/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Disposable } from '@cloudbeaver/core-di';
import { CachedMapAllKey, resourceKeyList } from '@cloudbeaver/core-resource';
import type { AIDefaultProfileService, AIProfilesResource, AIProfile } from '@cloudbeaver/plugin-ai-profiles';

import {
  type AIChatConversationsService,
  type AIChatConversationsResource,
  conversationConfigContext,
  conversationIntentIsCurrent,
  type AIChatConversationInfo,
} from '@cloudbeaver/plugin-ai-chat';

export class AIChatConversationProfileService extends Disposable {
  private releaseContributions?: () => void;
  private retired = false;

  constructor(
    private readonly aiChatConversationsService: AIChatConversationsService,
    private readonly aiChatConversationsResource: AIChatConversationsResource,
    private readonly aiDefaultProfileService: AIDefaultProfileService,
    private readonly aiProfilesResource: AIProfilesResource,
  ) {
    super();
  }

  register(): void {
    if (this.retired || this.releaseContributions) {
      return;
    }

    const { aiChatConversationsService, aiChatConversationsResource, aiProfilesResource } = this;
    const preloadProfiles = async () => {
      if (!this.retired) {
        await aiProfilesResource.load(CachedMapAllKey);
      }
    };

    const invalidateConversations = (key: string | typeof CachedMapAllKey) => {
      if (this.retired) {
        return;
      }

      aiChatConversationsResource.markOutdated(
        resourceKeyList(
          aiChatConversationsResource.values
            .filter(conversation => conversation.profile && (typeof key !== 'string' || conversation.profile === key))
            .map(conversation => conversation.id),
        ),
      );
    };

    let releaseWorkspace: (() => void) | undefined;
    const updateDemand = (retained: boolean) => {
      if (this.retired) {
        return;
      }

      if (!retained) {
        const release = releaseWorkspace;
        releaseWorkspace = undefined;
        release?.();
      } else if (!releaseWorkspace) {
        const release = aiProfilesResource.retainWorkspace();

        if (this.retired || !aiChatConversationsResource.hasDemand || releaseWorkspace) {
          release();
        } else {
          releaseWorkspace = release;
        }
      }
    };

    const { onCreateConversation, onNewConversation } = aiChatConversationsService;
    const applyDefaultOnCreate: Parameters<typeof onCreateConversation.addHandler>[0] = async ({ stage }, contexts) => {
      if (this.retired || stage !== 'before') {
        return;
      }

      const current = contexts.getContext(conversationIntentIsCurrent);
      const config = contexts.getContext(conversationConfigContext);

      if (!current() || config.settings?.profile) {
        return;
      }

      const profile = await this.aiDefaultProfileService.restoreDefaultProfile();

      if (!this.retired && current() && profile) {
        config.settings = { ...config.settings, profile: profile.id };
      }
    };

    const applyDefaultOnNew: Parameters<typeof onNewConversation.addHandler>[0] = async ({ stage, data }, contexts) => {
      if (this.retired || stage !== 'after') {
        return;
      }

      const intentIsCurrent = contexts.getContext(conversationIntentIsCurrent);

      if (!intentIsCurrent()) {
        return;
      }

      const ownsSession = this.aiChatConversationsResource.captureOwner();
      const current = () => !this.retired && intentIsCurrent() && ownsSession() && this.aiChatConversationsResource.isCurrentRow(data);
      const profile = await this.aiDefaultProfileService.restoreDefaultProfile();

      if (current() && profile && data.profile !== profile.id) {
        await this.aiChatConversationsResource.updateConversation(data.id, { settings: { profile: profile.id } }, current);
      }
    };

    this.releaseContributions = () => {
      onCreateConversation.removeHandler(applyDefaultOnCreate);
      onNewConversation.removeHandler(applyDefaultOnNew);
      aiChatConversationsResource.beforeLoad.removeHandler(preloadProfiles);
      aiProfilesResource.onDataOutdated.removeHandler(invalidateConversations);
      aiChatConversationsResource.onDemandChanged.removeHandler(updateDemand);
      releaseWorkspace?.();
      releaseWorkspace = undefined;
    };

    aiChatConversationsResource.beforeLoad.addHandler(preloadProfiles);
    aiProfilesResource.onDataOutdated.addHandler(invalidateConversations);
    aiChatConversationsResource.onDemandChanged.addHandler(updateDemand);
    updateDemand(aiChatConversationsResource.hasDemand);

    if (!this.retired) {
      onCreateConversation.addHandler(applyDefaultOnCreate);
      onNewConversation.addHandler(applyDefaultOnNew);
    }
  }

  async restoreConversationProfile(conversationId: string, current = () => true): Promise<AIProfile | undefined> {
    if (this.retired || !current()) {
      return;
    }

    const ownsSession = this.aiChatConversationsResource.captureOwner();
    const isCurrent = () => !this.retired && ownsSession() && current();
    const conversation = await this.aiChatConversationsResource.load(conversationId);

    if (!isCurrent()) {
      return;
    }

    const defaultProfile = await this.aiDefaultProfileService.restoreDefaultProfile();

    if (!isCurrent()) {
      return;
    }

    const profile = conversation.profile ? this.aiProfilesResource.get(conversation.profile) : undefined;

    if (profile) {
      return profile;
    }

    if (defaultProfile) {
      await this.aiChatConversationsResource.updateConversation(conversationId, { settings: { profile: defaultProfile.id } }, isCurrent);
    }

    return isCurrent() ? defaultProfile : undefined;
  }

  async updateConversationProfile(conversationId: string, profileId: string): Promise<AIChatConversationInfo> {
    if (this.retired) {
      throw new Error('The conversation profile service is no longer current');
    }

    const ownsSession = this.aiChatConversationsResource.captureOwner();
    const current = () => !this.retired && ownsSession();
    const conversation = await this.aiChatConversationsResource.updateConversation(conversationId, { settings: { profile: profileId } }, current);

    if (current()) {
      await this.aiDefaultProfileService.setDefaultProfile(profileId);
    }

    return conversation;
  }

  protected override dispose(): void {
    if (this.retired) {
      return;
    }

    this.retired = true;
    const release = this.releaseContributions;
    this.releaseContributions = undefined;
    release?.();
  }
}
