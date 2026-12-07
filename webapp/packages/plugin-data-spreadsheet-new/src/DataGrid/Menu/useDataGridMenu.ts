/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action } from 'mobx';
import { useId } from 'react';

import { useContextMenuPosition, useObservableRef, type IContextMenuPosition } from '@cloudbeaver/core-blocks';
import type { IDataContext } from '@cloudbeaver/core-data-context';
import { DATA_CONTEXT_DV_RESULT_KEY, type IGridDataKey } from '@cloudbeaver/plugin-data-viewer';

export interface IDataGridMenu {
  context: IDataContext;
  position: IContextMenuPosition;
  id: string;
  openMenu(activeCell: IGridDataKey, event: React.MouseEvent | React.KeyboardEvent): void;
  closeMenu(): void;
}

interface IDataGridMenuOptions {
  context: IDataContext;
}

export function useDataGridMenu(options: IDataGridMenuOptions): Readonly<IDataGridMenu> {
  const id = useId();
  const position = useContextMenuPosition();

  const state = useObservableRef<IDataGridMenu>(
    () => ({
      openMenu(activeCell: IGridDataKey, event: React.MouseEvent | React.KeyboardEvent) {
        this.context.deleteForId(this.id);
        this.context.set(DATA_CONTEXT_DV_RESULT_KEY, activeCell, this.id);

        this.position.open(event);
      },
      closeMenu() {
        this.context.deleteForId(this.id);
        this.position.close();
      },
    }),
    {
      openMenu: action.bound,
      closeMenu: action.bound,
    },
    { context: options.context, id, position },
  );

  return state;
}
