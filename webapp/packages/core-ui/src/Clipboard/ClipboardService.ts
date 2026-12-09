/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';
import { makeObservable, observable } from 'mobx';

import { ENotificationType, Notifications, type NotificationService } from '@cloudbeaver/core-events';
import { copyToClipboard } from '@cloudbeaver/core-utils';

export class ClipboardService {
  static readonly acquire = Effect.gen(function* acquireAppClipboard() {
    const notifications = yield* Notifications;
    const scope = yield* Effect.scope;

    return yield* Effect.cached(
      Effect.acquireRelease(
        Effect.map(notifications.service, service => new ClipboardService(service)),
        clipboard => Effect.sync(() => clipboard.lifetime.abort()),
      ).pipe(Scope.provide(scope)),
    );
  });

  private readonly lifetime = new AbortController();
  private readonly onPermissionChange = () => {
    this.permissionUpdate++;
  };
  private readPermission: PermissionStatus | null;
  private permissionUpdate: number;
  clipboardAvailable: boolean;
  clipboardValue: string | null;

  get state(): PermissionState {
    if (this.permissionUpdate > 0 && this.readPermission) {
      return this.readPermission.state;
    }

    return 'prompt';
  }

  constructor(private readonly notificationService: NotificationService) {
    this.permissionUpdate = 1;
    this.readPermission = null;
    this.clipboardValue = null;
    this.clipboardAvailable = false;

    makeObservable<ClipboardService, 'permissionUpdate'>(this, {
      clipboardValue: observable,
      permissionUpdate: observable,
    });
  }

  async read(): Promise<string | null> {
    if (!this.clipboardAvailable || this.state === 'denied') {
      return null;
    }

    try {
      const value = await navigator.clipboard.readText();
      this.clipboardValue = value;
    } catch (exception: any) {
      this.clipboardAvailable = false;
      this.clipboardValue = null;
      this.notificationService.logException(exception, 'Failed to read from clipboard', '', true);
      this.notificationService.logInfo({ title: 'ui_clipboard_access_denied_title', message: 'ui_clipboard_access_denied_message' });
    }

    return this.clipboardValue;
  }

  write(value: string, notify: boolean): void {
    try {
      copyToClipboard(value);

      if (notify) {
        this.notificationService.notify({ title: 'ui_copy_to_clipboard_copied' }, ENotificationType.Info);
      }
    } catch (exception: any) {
      this.notificationService.logException(exception, 'ui_copy_to_clipboard_failed_to_copy');
    }
  }

  async tryActivateClipboard(): Promise<void> {
    if (this.lifetime.signal.aborted) {
      return;
    }

    if (!navigator.clipboard) {
      this.clipboardAvailable = false;
      return;
    }

    this.clipboardAvailable = true;
    await this.updatePermissionStatus();

    this.readPermission?.addEventListener('change', this.onPermissionChange, { signal: this.lifetime.signal });
  }

  async updatePermissionStatus(): Promise<void> {
    try {
      const permission = await navigator.permissions.query({ name: 'clipboard-read' as any });

      if (!this.lifetime.signal.aborted) {
        this.readPermission = permission;
      }
    } catch (exception: any) {
      if (this.lifetime.signal.aborted) {
        return;
      }

      this.notificationService.logException(exception, 'Failed to get permission status', '', true);
      this.readPermission = null;
    }
  }
}

export class AppClipboard extends Context.Service<AppClipboard, { readonly service: Effect.Effect<ClipboardService> }>()(
  '@cloudbeaver/core-ui/AppClipboard',
) {
  static readonly layer = Layer.effect(AppClipboard, Effect.map(ClipboardService.acquire, service => AppClipboard.of({ service })));
}
