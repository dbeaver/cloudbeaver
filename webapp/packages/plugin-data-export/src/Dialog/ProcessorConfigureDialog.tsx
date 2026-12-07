/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useState } from 'react';

import {
  CommonDialogBody,
  CommonDialogFooter,
  CommonDialogHeader,
  CommonDialogWrapper,
  ErrorMessage,
  PropertiesTable,
  s,
  useErrorDetails,
  useS,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import { type ITabData, Tab, TabList, TabsState, TabTitle } from '@cloudbeaver/core-ui';

import { OutputOptionsForm } from './OutputOptionsForm.js';
import style from './ProcessorConfigureDialog.module.css';
import { ProcessorConfigureDialogFooter } from './ProcessorConfigureDialogFooter.js';
import type { IExportDraftEditor } from './useDataExportDialog.js';

interface Props {
  editor: IExportDraftEditor;
  onClose: () => void;
}

enum SETTINGS_TABS {
  EXTRACTION = 'EXTRACTION',
  OUTPUT = 'OUTPUT',
}

export function ProcessorConfigureDialog({ editor, onClose }: Props): React.JSX.Element {
  const translate = useTranslate();
  const styles = useS(style);
  const { draft, exception: error } = editor;
  const { processor, outputSettings } = draft;
  const properties = draft.properties.map(property => ({ ...property }));
  const processorProperties = { ...draft.processorProperties };

  const title = `${translate('data_transfer_dialog_configuration_title')} (${processor.name})`;
  const [currentTabId, setCurrentTabId] = useState(SETTINGS_TABS.EXTRACTION);
  const errorDetails = useErrorDetails(error);

  function handleTabChange(tab: ITabData) {
    setCurrentTabId(tab.tabId as SETTINGS_TABS);
  }

  function handleNextClick() {
    setCurrentTabId(SETTINGS_TABS.OUTPUT);
  }

  function handleBackClick() {
    if (currentTabId === SETTINGS_TABS.OUTPUT) {
      setCurrentTabId(SETTINGS_TABS.EXTRACTION);
    } else {
      editor.back();
    }
  }

  return (
    <CommonDialogWrapper className={s(styles, { container: true })} size="large" fixedSize>
      <CommonDialogHeader title={title} onReject={onClose} />
      <CommonDialogBody noOverflow noBodyPadding>
        {!processor.isBinary ? (
          <TabsState currentTabId={currentTabId} onChange={handleTabChange}>
            <TabList className={s(styles, { tabList: true })} aria-label={translate('data_transfer_dialog_configuration_title')} underline>
              <Tab tabId={SETTINGS_TABS.EXTRACTION}>
                <TabTitle>{translate('data_transfer_format_settings')}</TabTitle>
              </Tab>
              <Tab tabId={SETTINGS_TABS.OUTPUT}>
                <TabTitle>{translate('data_transfer_output_settings')}</TabTitle>
              </Tab>
            </TabList>
          </TabsState>
        ) : null}
        {currentTabId === SETTINGS_TABS.EXTRACTION ? (
          <PropertiesTable
            className={s(styles, { propertiesTable: true })}
            properties={properties}
            propertiesState={processorProperties}
            onChange={editor.editProperties}
            onKeyChange={(_, newKey, id) => editor.renameProperty(id, newKey, processorProperties)}
            onRemove={() => editor.editProperties(processorProperties)}
          />
        ) : (
          <OutputOptionsForm outputSettings={outputSettings} onChange={editor.editOutput} />
        )}

        {error && (
          <ErrorMessage
            className={s(styles, { errorMessage: true })}
            text={errorDetails.message ?? translate('core_blocks_exception_message_error_message')}
            hasDetails={errorDetails.hasDetails}
            onShowDetails={errorDetails.open}
          />
        )}
      </CommonDialogBody>
      <CommonDialogFooter>
        <ProcessorConfigureDialogFooter
          isExporting={editor.processing}
          isFinalStep={currentTabId === SETTINGS_TABS.OUTPUT || !!processor.isBinary}
          onExport={editor.export}
          onBack={handleBackClick}
          onCancel={onClose}
          onNext={handleNextClick}
        />
      </CommonDialogFooter>
    </CommonDialogWrapper>
  );
}
