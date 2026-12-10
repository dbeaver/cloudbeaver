/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap } from '@cloudbeaver/core-di';
import { ResultDataFormat } from '@cloudbeaver/core-sdk';
import { DataPresentationService, DataPresentationType, isResultSetDataSource, ResultSetDataSource } from '@cloudbeaver/plugin-data-viewer';

const DVResultTraceDetailsPresentation = importLazyComponent(() =>
  import('./DVResultTraceDetailsPresentation.js').then(module => module.DVResultTraceDetailsPresentation),
);

export class DVResultTraceDetailsBootstrap extends Bootstrap {
  static readonly inject = [DataPresentationService] as const;

  constructor(private readonly dataPresentationService: DataPresentationService) {
    super();
  }

  override register(): void {
    this.dataPresentationService.add({
      id: 'result-trace-details-presentation',
      type: DataPresentationType.toolsPanel,
      dataFormat: ResultDataFormat.Resultset,
      icon: '/icons/result_details_sm.svg',
      title: 'plugin_data_viewer_result_trace_details',
      hidden(dataFormat, model, resultIndex) {
        const source = model.source;

        if (!isResultSetDataSource(source)) {
          return true;
        }

        const result = (source as ResultSetDataSource).getResult(resultIndex);

        return !result?.data?.hasDynamicTrace;
      },
      getPresentationComponent: () => DVResultTraceDetailsPresentation,
    });
  }
}
