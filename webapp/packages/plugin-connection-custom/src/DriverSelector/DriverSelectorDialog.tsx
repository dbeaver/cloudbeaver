/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import {
  CommonDialogBody,
  CommonDialogHeader,
  CommonDialogWrapper,
  s,
  SLIDE_PANEL_CLOSE_BUTTON_ID,
  useS,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import type { DialogComponent } from '@cloudbeaver/core-dialogs';
import { useProjectDirectory } from '@cloudbeaver/core-projects';

import { DriverSelector } from './DriverSelector.js';
import styles from './DriverSelectorDialog.module.css';
import { type IDriverSelectorDialogDependencies, useDriverSelectorDialog } from './useDriverSelectorDialog.js';

type Payload = {
  projectId?: string;
  folderPath?: string;
  dependencies: IDriverSelectorDialogDependencies;
};

export const DriverSelectorDialog: DialogComponent<Payload> = observer(function DriverSelectorDialog({ rejectDialog, payload }) {
  const translate = useTranslate();
  const style = useS(styles);
  useProjectDirectory().readDisplayProjects();
  const dialog = useDriverSelectorDialog({
    projectId: payload.projectId,
    folderPath: payload.folderPath,
    onSelect: rejectDialog,
    dependencies: payload.dependencies,
  });

  return (
    <CommonDialogWrapper
      size="large"
      autoFocusOnHide={() => {
        const finalFocus = document.getElementById(SLIDE_PANEL_CLOSE_BUTTON_ID);
        finalFocus?.focus();

        return false;
      }}
      fixedSize
    >
      <CommonDialogHeader title={translate('plugin_connections_new_connection_dialog_title')} />
      <CommonDialogBody noBodyPadding noOverflow>
        <DriverSelector className={s(style, { driverSelector: true })} drivers={dialog.drivers} onSelect={dialog.select} />
      </CommonDialogBody>
    </CommonDialogWrapper>
  );
});
