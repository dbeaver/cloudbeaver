/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * You may obtain a copy of the License at the project root.
 */
import { observer } from 'mobx-react-lite';
import { useTranslate } from '@cloudbeaver/core-blocks';
import { useDataContext } from '@cloudbeaver/core-data-context';
import { useService } from '@cloudbeaver/core-di';
import { ActionService, type IAction } from '@cloudbeaver/core-view';

import { SkipNavButton } from './SkipNavButton.js';

export const SkipNavAction = observer(function SkipNavAction({ action }: { action: IAction }) {
  const translate = useTranslate();
  const context = useDataContext();
  const item = useService(ActionService).getAction(context, action);

  if (!item || item.isHidden()) {
    return null;
  }

  return (
    <SkipNavButton disabled={item.isDisabled() || item.isLoading()} onClick={() => item.activate()}>
      {translate(item.actionInfo.label)}
    </SkipNavButton>
  );
});
