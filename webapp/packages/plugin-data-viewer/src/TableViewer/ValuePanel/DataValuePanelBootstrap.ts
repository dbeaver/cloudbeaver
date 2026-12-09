/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import React from 'react';

import { Bootstrap } from '@cloudbeaver/core-di';

import { DataPresentations, type DataPresentationService, DataPresentationType } from '../../DataPresentationService.js';
import { DataValuePanel, type DataValuePanelService } from './DataValuePanelService.js';
import { IDatabaseDataResultAction } from '../../DatabaseDataModel/Actions/IDatabaseDataResultAction.js';

export const ValuePanel = React.lazy(async () => {
  const { ValuePanel } = await import('./ValuePanel.js');
  return { default: ValuePanel };
});

export class DataValuePanelBootstrap extends Bootstrap {
  constructor(
    private readonly dataPresentationService: DataPresentationService,
    private readonly dataValuePanelService: DataValuePanelService,
  ) {
    super();
  }

  override register(): void | Promise<void> {
    this.dataPresentationService.add({
      id: 'value-text-presentation',
      type: DataPresentationType.toolsPanel,
      title: 'data_viewer_presentation_value_title',
      icon: 'value-panel',
      hidden: (dataFormat, model, resultIndex) => {
        if (!model.source.hasResult(resultIndex)) {
          return true;
        }

        const data = model.source.tryGetAction(resultIndex, IDatabaseDataResultAction);

        return data?.empty || this.dataValuePanelService.getDisplayed({ model, resultIndex, dataFormat }).length === 0;
      },
      getPresentationComponent: () => ValuePanel,
    });
  }
}

export class DataValuePanelStartup extends Context.Service<DataValuePanelStartup, DataValuePanelBootstrap>()(
  '@cloudbeaver/plugin-data-viewer/DataValuePanelStartup',
) {
  static readonly layer = Layer.effect(
    DataValuePanelStartup,
    Effect.gen(function* makeDataValuePanelStartup() {
      const presentations = yield* DataPresentations;
      const panel = yield* DataValuePanel;

      return new DataValuePanelBootstrap(presentations, panel);
    }),
  );
}
