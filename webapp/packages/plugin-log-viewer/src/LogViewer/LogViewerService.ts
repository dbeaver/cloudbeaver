/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { inject } from '@cloudbeaver/core-di';
import { computed, makeObservable } from 'mobx';

import { UserConfigurationStorage, UserDataService } from '@cloudbeaver/core-authentication';
import { BottomPanelService } from '@cloudbeaver/core-ui';
import { ToolsPanelService } from '@cloudbeaver/plugin-tools-panel';

import { LogViewerSettingsService } from './LogViewerSettingsService.js';

const logViewerSettingsKey = 'log-viewer';

export const LOG_VIEWER_TAB_ID = 'log-viewer-tab';

interface ISettings {
  active: boolean;
}

export class LogViewerService {
  private readonly userDataService = inject(UserDataService);
  private readonly toolsPanelService = inject(ToolsPanelService);
  private readonly logViewerSettingsService = inject(LogViewerSettingsService);
  private readonly bottomPanelService = inject(BottomPanelService);
  private readonly userConfigurationStorage = inject(UserConfigurationStorage);

  get settings() {
    return this.userDataService.withStorage(this.userConfigurationStorage).getUserData(logViewerSettingsKey, getLogViewerDefaultSettings);
  }

  get isActive(): boolean {
    return this.settings.active;
  }

  get disabled() {
    return this.toolsPanelService.disabled || this.logViewerSettingsService.disabled;
  }

  constructor() {
    makeObservable<LogViewerService>(this, {
      settings: computed,
      disabled: computed,
    });
  }

  toggle(): void {
    if (this.isActive) {
      this.settings.active = false;
    } else {
      this.settings.active = true;
    }
  }

  toggleTab(): void {
    if (this.disabled) {
      return;
    }

    this.toggle();

    if (this.isActive) {
      this.selectTab();
    }
  }

  selectTab(): void {
    this.bottomPanelService.tabsContainer.select(LOG_VIEWER_TAB_ID);
  }
}

function getLogViewerDefaultSettings(): ISettings {
  return {
    active: false,
  };
}
