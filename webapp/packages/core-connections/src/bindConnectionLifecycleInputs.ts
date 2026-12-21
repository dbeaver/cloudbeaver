/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { Context } from 'effect';

import { ProcessSnackbar } from '@cloudbeaver/core-blocks';
import type { NotificationService } from '@cloudbeaver/core-events';
import type { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';

import { type Connection, ConnectionInfoActiveProjectKey, type ConnectionInfoResource, createConnectionParam } from './ConnectionInfoResource.js';
import type { ConnectionLifecycleInputs } from './ConnectionLifecycleEvents.js';

export function listProjectConnections(info: ConnectionInfoResource): Connection[] {
  return info.get(ConnectionInfoActiveProjectKey).filter(connection => connection !== undefined);
}

export function bindConnectionLifecycleInputs(
  info: ConnectionInfoResource,
  notifications: NotificationService,
  effects: EffectCompatibilityBootstrap,
): Context.Service.Shape<typeof ConnectionLifecycleInputs> {
  return {
    onConnectionClose: info.onConnectionClose,
    captureSession: () => effects.applicationIfInitialized?.current,
    listProjectConnectionKeys: () => listProjectConnections(info).map(connection => createConnectionParam(connection)),
    beginDisconnectProgress() {
      const { controller, notification } = notifications.processNotification(() => ProcessSnackbar, {}, { title: 'Disconnecting...' });

      return {
        close: () => notification.close(),
        reject: error => controller.reject(error as Error),
      };
    },
  };
}
