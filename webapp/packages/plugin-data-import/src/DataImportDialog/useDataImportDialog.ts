/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useState } from 'react';

import type { IProperty } from '@cloudbeaver/core-blocks';
import type { DataTransferImportSettings } from '@cloudbeaver/core-sdk';
import type { DriverConfiguration } from '@cloudbeaver/core-sdk/effect/connections';
import { getTransferProcessorProperties, type TransferProcessor } from '@cloudbeaver/plugin-data-export';

import { EDataImportDialogStep } from './EDataImportDialogStep.js';
import { EDataImportDialogTab } from './EDataImportDialogTab.js';
import type { IDataImportDialogState } from './IDataImportDialogState.js';

type ProcessorProperties = Record<string, string | null>;

interface IImportDraft extends IDataImportDialogState {
  readonly properties: readonly IProperty[];
  readonly tab: EDataImportDialogTab;
  readonly processorProperties: ProcessorProperties;
}

interface IImportDialog {
  readonly draft: IImportDraft;
  selectTab(tab: EDataImportDialogTab): void;
  stepForward(configuration: DriverConfiguration | null): void;
  stepBack(): void;
  selectProcessor(processor: TransferProcessor): void;
  selectFile(file: File | null): void;
  editProperties(values: ProcessorProperties): void;
  renameProperty(id: string, key: string, values: ProcessorProperties): void;
  editSettings(settings: DataTransferImportSettings): void;
}

function createDraft(initial?: IDataImportDialogState): IImportDraft {
  const settings = { ...initial?.settings };

  return {
    step: initial?.step ?? EDataImportDialogStep.Processor,
    tab: EDataImportDialogTab.File,
    file: initial?.file ?? null,
    selectedProcessor: initial?.selectedProcessor ?? null,
    properties: initial?.selectedProcessor ? getTransferProcessorProperties(initial.selectedProcessor) : [],
    settings: initial?.step === EDataImportDialogStep.Settings ? normalizeSettings(settings) : settings,
    processorProperties: { ...initial?.processorProperties },
  };
}

function defaultSettings(configuration: DriverConfiguration): DataTransferImportSettings {
  const settings: DataTransferImportSettings = { openNewConnection: true };

  if (configuration.supportsTransactions) {
    settings.useTransactions = true;
  }

  if (configuration.supportsBulkLoad) {
    settings.useBulkLoad = false;
  }

  return settings;
}

function normalizeSettings(settings: DataTransferImportSettings): DataTransferImportSettings {
  return settings.useBulkLoad && settings.onDuplicateKeyMethod !== undefined ? { ...settings, onDuplicateKeyMethod: undefined } : settings;
}

export function useDataImportDialog(initialState?: IDataImportDialogState): IImportDialog {
  const [draft, setDraft] = useState(() => createDraft(initialState));

  return {
    draft,
    selectTab: tab => setDraft(current => ({ ...current, tab })),
    stepForward(configuration) {
      setDraft(current => {
        if (current.tab === EDataImportDialogTab.File && current.properties.length > 0) {
          return { ...current, tab: EDataImportDialogTab.Format };
        }

        const settings = configuration ? normalizeSettings({ ...defaultSettings(configuration), ...current.settings }) : current.settings;

        return { ...current, step: EDataImportDialogStep.Settings, settings };
      });
    },
    stepBack() {
      setDraft(current => {
        if (current.step === EDataImportDialogStep.Settings) {
          const tab = current.properties.length > 0 ? EDataImportDialogTab.Format : EDataImportDialogTab.File;

          return { ...current, step: EDataImportDialogStep.File, tab };
        }

        if (current.step !== EDataImportDialogStep.File) {
          return current;
        }

        return current.tab === EDataImportDialogTab.Format
          ? { ...current, tab: EDataImportDialogTab.File }
          : { ...current, step: EDataImportDialogStep.Processor };
      });
    },
    selectProcessor(processor) {
      setDraft(current => {
        const next = current.selectedProcessor && current.selectedProcessor.id !== processor.id ? createDraft() : current;
        const properties = next.selectedProcessor === processor ? next.properties : getTransferProcessorProperties(processor);

        return { ...next, step: EDataImportDialogStep.File, tab: EDataImportDialogTab.File, selectedProcessor: processor, properties };
      });
    },
    selectFile: file => setDraft(current => ({ ...current, file })),
    editProperties(values) {
      const processorProperties = { ...values };
      setDraft(current => ({ ...current, processorProperties }));
    },
    renameProperty(id, key, values) {
      const processorProperties = { ...values };
      setDraft(current => ({
        ...current,
        properties: current.properties.map(property => (property.id === id ? { ...property, key } : property)),
        processorProperties,
      }));
    },
    editSettings(settings) {
      setDraft(current => ({ ...current, settings: normalizeSettings({ ...current.settings, ...settings }) }));
    },
  };
}
