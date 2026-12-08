/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { createElement } from 'react';

import {
  Button,
  CommonDialogBody,
  CommonDialogFooter,
  CommonDialogHeader,
  CommonDialogWrapper,
  s,
  useS,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import type { DialogComponent } from '@cloudbeaver/core-dialogs';
import { RouterService } from '@cloudbeaver/core-routing';
import { ServerNodeChangedDialogStyles } from '@cloudbeaver/plugin-root';

export function createSessionExpiredDialog(useReload: () => () => void): DialogComponent<null, null> {
  return observer<Parameters<DialogComponent<null, null>>[0]>(function SessionExpiredDialog({ rejectDialog }) {
    const styles = useS(ServerNodeChangedDialogStyles);
    const reload = useReload();
    const translate = useTranslate();

    return createElement(
      CommonDialogWrapper,
      { size: 'small', fixedSize: true },
      createElement(CommonDialogHeader, { title: 'app_root_session_expired_title', onReject: rejectDialog }),
      createElement(
        CommonDialogBody,
        { noOverflow: true },
        createElement('p', { className: s(styles, { text: true }) }, translate('app_root_session_expired_message')),
      ),
      createElement(
        CommonDialogFooter,
        { className: s(styles, { footer: true }) },
        createElement(Button, { type: 'button', onClick: reload }, translate('ui_processing_reload')),
      ),
    );
  });
}

export const SessionExpiredDialog = createSessionExpiredDialog(function useLegacyReload() {
  const routerService = useService(RouterService);

  return () => routerService.reload();
});
