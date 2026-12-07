/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import {
  Button,
  CommonDialogBody,
  CommonDialogFooter,
  CommonDialogHeader,
  CommonDialogWrapper,
  PropertiesTable,
  s,
  useS,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import type { IConnectionInfoParams } from '@cloudbeaver/core-connections';
import type { DialogComponent } from '@cloudbeaver/core-dialogs';
import type { DataTransferImportSettings } from '@cloudbeaver/core-sdk';
import { Tab, TabList, TabsState, TabTitle } from '@cloudbeaver/core-ui';

import classes from './DataImportDialog.module.css';
import { DataImportFileSelector } from './DataImportFileSelector.js';
import { EDataImportDialogStep } from './EDataImportDialogStep.js';
import { EDataImportDialogTab } from './EDataImportDialogTab.js';
import type { IDataImportDialogState } from './IDataImportDialogState.js';
import { ImportProcessorList } from './ImportProcessorList.js';
import { ImportSettingsForm } from './ImportSettingsForm.js';
import { useDataImportDialog } from './useDataImportDialog.js';
import { useImportDriverConfiguration } from './useImportDriverConfiguration.js';

export interface IDataImportDialogResult {
  file: File;
  processorId: string;
  settings: DataTransferImportSettings;
  processorProperties?: Record<string, string | null>;
}

export interface IDataImportDialogPayload {
  tableName: string;
  connectionKey: IConnectionInfoParams;
  initialState?: IDataImportDialogState;
}

export const DataImportDialog: DialogComponent<IDataImportDialogPayload, IDataImportDialogResult> = function DataImportDialog({
  payload,
  resolveDialog,
  rejectDialog,
}) {
  const translate = useTranslate();
  const styles = useS(classes);
  const dialog = useDataImportDialog(payload.initialState);
  const { draft } = dialog;
  const { configuration: driverConfiguration, loading: loadingConfiguration } = useImportDriverConfiguration(payload.connectionKey);
  const isSettingsStep = draft.step === EDataImportDialogStep.Settings;
  const hasFormatSettings = draft.properties.length > 0;
  const processorProperties = { ...draft.processorProperties };

  let title = translate('plugin_data_import_title');
  let icon = '/icons/data-import.svg';

  if (draft.step !== EDataImportDialogStep.Processor && draft.selectedProcessor) {
    title += ` (${draft.selectedProcessor.name ?? draft.selectedProcessor.id})`;
    icon = draft.selectedProcessor.icon ?? icon;
  }

  function importData() {
    if (draft.file && draft.selectedProcessor) {
      resolveDialog({
        file: draft.file,
        processorId: draft.selectedProcessor.id,
        settings: draft.settings,
        processorProperties: draft.processorProperties,
      });
    }
  }

  function handleNext() {
    if (isSettingsStep) {
      importData();
    } else {
      dialog.stepForward(driverConfiguration);
    }
  }

  return (
    <CommonDialogWrapper className={s(styles, { container: true })} size="large" fixedSize>
      <CommonDialogHeader title={title} subTitle={payload.tableName} icon={icon} onReject={rejectDialog} />
      <CommonDialogBody noOverflow={draft.step === EDataImportDialogStep.File} noBodyPadding>
        {draft.step === EDataImportDialogStep.Processor && <ImportProcessorList onSelect={dialog.selectProcessor} />}
        {draft.step === EDataImportDialogStep.File &&
          (hasFormatSettings ? (
            <>
              <TabsState currentTabId={draft.tab} onChange={tab => dialog.selectTab(tab.tabId as EDataImportDialogTab)}>
                <TabList className={s(styles, { tabList: true })} aria-label={translate('plugin_data_import_title')} underline>
                  <Tab tabId={EDataImportDialogTab.File}>
                    <TabTitle>{translate('plugin_data_import_file')}</TabTitle>
                  </Tab>
                  <Tab tabId={EDataImportDialogTab.Format}>
                    <TabTitle>{translate('plugin_data_import_format_settings')}</TabTitle>
                  </Tab>
                </TabList>
              </TabsState>
              {draft.tab === EDataImportDialogTab.File ? (
                <DataImportFileSelector file={draft.file} fileExtension={draft.selectedProcessor?.fileExtension} onChange={dialog.selectFile} />
              ) : (
                <PropertiesTable
                  className={s(styles, { propertiesTable: true })}
                  properties={draft.properties.map(property => ({ ...property }))}
                  propertiesState={processorProperties}
                  onChange={dialog.editProperties}
                  onKeyChange={(_, key, id) => dialog.renameProperty(id, key, processorProperties)}
                  onRemove={() => dialog.editProperties(processorProperties)}
                />
              )}
            </>
          ) : (
            <DataImportFileSelector file={draft.file} fileExtension={draft.selectedProcessor?.fileExtension} onChange={dialog.selectFile} />
          ))}
        {isSettingsStep && driverConfiguration && (
          <ImportSettingsForm settings={draft.settings} driverConfiguration={driverConfiguration} onChange={dialog.editSettings} />
        )}
      </CommonDialogBody>

      <CommonDialogFooter>
        <Button type="button" variant="secondary" onClick={() => rejectDialog()}>
          {translate('ui_processing_cancel')}
        </Button>
        {draft.step !== EDataImportDialogStep.Processor && (
          <div className="tw:flex tw:ml-auto tw:gap-2">
            <Button type="button" variant="secondary" onClick={dialog.stepBack}>
              {translate('ui_stepper_back')}
            </Button>
            <Button type="button" loading={loadingConfiguration} disabled={!draft.file || !draft.selectedProcessor} onClick={handleNext}>
              {translate(isSettingsStep ? 'ui_import' : 'ui_stepper_next')}
            </Button>
          </div>
        )}
      </CommonDialogFooter>
    </CommonDialogWrapper>
  );
};
