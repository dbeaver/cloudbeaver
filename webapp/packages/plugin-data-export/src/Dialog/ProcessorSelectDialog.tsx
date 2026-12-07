/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { CommonDialogBody, CommonDialogHeader, CommonDialogWrapper, s, useS } from '@cloudbeaver/core-blocks';
import type { IExportContext } from '../IExportContext.js';
import { type TransferProcessor, useTransferProcessors } from '../Processors/useTransferProcessors.js';
import { ExportProcessorList } from './ExportProcessorList/ExportProcessorList.js';
import style from './ProcessorSelectDialog.module.css';

interface Props {
  context: IExportContext;
  onSelect: (processor: TransferProcessor) => void;
  onClose: () => void;
}

export function ProcessorSelectDialog({ context, onSelect, onClose }: Props): React.JSX.Element {
  const styles = useS(style);
  const processors = useTransferProcessors('export').slice().sort(sortProcessors);

  return (
    <CommonDialogWrapper size="large" fixedSize>
      <CommonDialogHeader title="data_transfer_dialog_title" subTitle={context.name} onReject={onClose} />
      <CommonDialogBody noBodyPadding noOverflow>
        {context.query && (
          <div className={s(styles, { exportObject: true })}>
            <pre className={s(styles, { pre: true })} title={context.query}>
              {context.query}
            </pre>
          </div>
        )}
        <ExportProcessorList className={s(styles, { exportProcessorList: true })} processors={processors} onSelect={onSelect} />
      </CommonDialogBody>
    </CommonDialogWrapper>
  );
}

function sortProcessors(processorA: TransferProcessor, processorB: TransferProcessor): number {
  if (processorA.order === processorB.order) {
    return (processorA.name || '').localeCompare(processorB.name || '');
  }

  return processorA.order - processorB.order;
}
