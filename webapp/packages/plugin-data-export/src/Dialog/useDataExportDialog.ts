/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useRef, useState } from 'react';

import type { IProperty } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { DataTransferOutputSettings } from '@cloudbeaver/core-sdk';

import { DataExportService } from '../DataExportService.js';
import type { IExportContext } from '../IExportContext.js';
import { getTransferProcessorProperties } from '../Processors/getTransferProcessorProperties.js';
import type { TransferProcessor } from '../Processors/useTransferProcessors.js';

type ProcessorProperties = Record<string, string | null>;

interface IExportDraft {
  readonly processor: TransferProcessor;
  readonly properties: readonly IProperty[];
  readonly processorProperties: ProcessorProperties;
  readonly outputSettings: Readonly<DataTransferOutputSettings>;
}

export interface IExportDraftEditor {
  readonly draft: IExportDraft;
  readonly processing: boolean;
  readonly exception: Error | null;
  back(): void;
  editProperties(values: ProcessorProperties): void;
  renameProperty(id: string, newKey: string, values: ProcessorProperties): void;
  editOutput(change: Partial<DataTransferOutputSettings>): void;
  export(): Promise<void>;
}

interface IExportDialog {
  readonly editor: IExportDraftEditor | null;
  selectProcessor(processor: TransferProcessor): void;
}

export function useDataExportDialog(
  context: IExportContext,
  defaultOutputSettings: Readonly<DataTransferOutputSettings>,
  onExport: () => void,
): IExportDialog {
  const session = useEffectSession();
  const dataExportService = useService(DataExportService);
  const [draft, setDraft] = useState<IExportDraft | null>(null);
  const [processing, setProcessing] = useState(false);
  const [exception, setException] = useState<Error | null>(null);
  const submitting = useRef(false);

  function selectProcessor(processor: TransferProcessor) {
    if (session?.active && !submitting.current) {
      setDraft({
        processor,
        properties: getTransferProcessorProperties(processor),
        processorProperties: {},
        outputSettings: { ...defaultOutputSettings },
      });

      setException(null);
    }
  }

  async function submit(draft: IExportDraft) {
    if (!session?.active || submitting.current) {
      return;
    }

    submitting.current = true;
    setProcessing(true);
    setException(null);

    try {
      await dataExportService.exportData(context, {
        processorId: draft.processor.id,
        processorProperties: draft.processorProperties,
        filter: context.filter,
        outputSettings: { ...draft.outputSettings, fileName: context.fileName },
      });

      if (session.active) {
        onExport();
      }
    } catch (cause) {
      if (session.active) {
        setException(cause instanceof Error ? cause : new Error(String(cause), { cause }));
      }
    } finally {
      submitting.current = false;
      setProcessing(false);
    }
  }

  return {
    selectProcessor,
    editor: draft && {
      draft,
      processing,
      exception,
      back: () => setDraft(null),
      editProperties(values) {
        const processorProperties = { ...values };
        setDraft(current => current && { ...current, processorProperties });
      },
      renameProperty(id, newKey, values) {
        const processorProperties = { ...values };
        setDraft(current => {
          if (!current) {
            return current;
          }

          const properties = current.properties.map(property => (property.id === id ? { ...property, key: newKey } : property));

          return { ...current, properties, processorProperties };
        });
      },
      editOutput(change) {
        setDraft(current => current && { ...current, outputSettings: { ...current.outputSettings, ...change } });
      },
      export: () => submit(draft),
    },
  };
}
