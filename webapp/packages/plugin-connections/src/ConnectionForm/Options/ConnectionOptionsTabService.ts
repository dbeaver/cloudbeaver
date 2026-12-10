/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import React from 'react';

import { Bootstrap } from '@cloudbeaver/core-di';

import { ConnectionFormService } from '../ConnectionFormService.js';
import type { OptionsPanel } from './OptionsPanel.js';

export const Options: React.LazyExoticComponent<typeof OptionsPanel> = React.lazy(async () => {
  const { OptionsPanel } = await import('./OptionsPanel.js');
  return { default: OptionsPanel };
});

export class ConnectionOptionsTabService extends Bootstrap {
  static readonly inject = [ConnectionFormService] as const;

  constructor(private readonly connectionFormService: ConnectionFormService) {
    super();
  }

  override register(): void {
    this.connectionFormService.parts.add({
      key: 'options',
      name: 'plugin_connections_connection_form_part_main',
      title: 'plugin_connections_connection_form_part_main',
      icon: '/icons/core_blocks_plug.svg',
      order: 1,
      panel: () => Options,
    });
  }
}
