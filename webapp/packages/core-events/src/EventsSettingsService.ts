/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { SettingsManagerService, type SettingsProvider, SettingsProviderService } from '@cloudbeaver/core-settings';
import { schema } from '@cloudbeaver/core-utils';

const settingsSchema = schema.object({
  'plugin.notifications.notificationsPool': schema.coerce.number().default(20),
  'plugin.notifications.maxPersistentAllow': schema.coerce.number().default(5),
});

export type EventsSettingsSchema = typeof settingsSchema;
export type EventsSettings = schema.infer<EventsSettingsSchema>;

@injectable(() => [SettingsProviderService, SettingsManagerService])
export class EventsSettingsService extends Bootstrap {
  get maxPersistentAllow(): number {
    return this.settings.getValue('plugin.notifications.maxPersistentAllow');
  }
  get notificationsPool(): number {
    return this.settings.getValue('plugin.notifications.notificationsPool');
  }
  get settings(): SettingsProvider<EventsSettingsSchema> {
    if (this.retired && !this.provider) {
      throw new Error('Events settings have been disposed');
    }

    return (this.provider ??= this.settingsProviderService.createSettings(settingsSchema));
  }

  private provider?: SettingsProvider<EventsSettingsSchema>;
  private unregisterSettings?: () => void;
  private retired = false;

  constructor(
    private readonly settingsProviderService: SettingsProviderService,
    private readonly settingsManagerService: SettingsManagerService,
  ) {
    super();
  }

  override register(): void {
    if (this.retired || this.unregisterSettings) {
      return;
    }

    this.provider ??= this.settingsProviderService.createSettings(settingsSchema);
    this.unregisterSettings = this.settingsManagerService.registerSettings<EventsSettingsSchema>(() => [
      // {
      //   group: NOTIFICATIONS_SETTINGS_GROUP,
      //   key: 'plugin.notifications.maxPersistentAllow',
      //   access: {
      //     scope: ['client'],
      //   },
      //   name: 'Max persistent notifications count',
      //   type: ESettingsValueType.Input,
      // },
      // {
      //   group: NOTIFICATIONS_SETTINGS_GROUP,
      //   key: 'plugin.notifications.notificationsPool',
      //   access: {
      //     scope: ['client'],
      //   },
      //   name: 'core_events_notifications_settings_pool_size',
      //   description: 'core_events_notifications_settings_pool_size_description',
      //   type: ESettingsValueType.Input,
      // },
    ]);
  }

  protected override dispose(): void {
    if (this.retired) {
      return;
    }

    this.retired = true;
    const unregister = this.unregisterSettings;
    this.unregisterSettings = undefined;

    try {
      unregister?.();
    } finally {
      this.provider?.dispose();
    }
  }
}
