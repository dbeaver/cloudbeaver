/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { CommonDialogBody, CommonDialogHeader, CommonDialogWrapper, Loader } from '@cloudbeaver/core-blocks';
import type { DialogComponent } from '@cloudbeaver/core-dialogs';
import { useNavigationNodeQuery } from '@cloudbeaver/plugin-navigation-tree';

import { AiScopeDialogContent } from './AiScopeDialogContent.js';
import type { IAiScopeDialogPayload } from './IAiScopeDialogPayload.js';

export const AiScopeDialog: DialogComponent<IAiScopeDialogPayload, string[]> = function AiScopeDialog(props) {
  const { node, loader } = useNavigationNodeQuery(props.payload.rootId, 'Ancestry');

  return (
    <CommonDialogWrapper size="large">
      <CommonDialogHeader title={props.payload.title} onReject={props.rejectDialog} />
      {node && !loader.exception ? (
        <AiScopeDialogContent {...props} />
      ) : (
        <CommonDialogBody>
          <Loader loader={false} state={loader} />
        </CommonDialogBody>
      )}
    </CommonDialogWrapper>
  );
};
