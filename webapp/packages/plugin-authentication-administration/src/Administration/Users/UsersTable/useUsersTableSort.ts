/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, observable } from 'mobx';

import { useObservableRef } from '@cloudbeaver/core-blocks';
import { AdminUserOrderField } from '@cloudbeaver/core-sdk';

export interface IUsersTableSort {
  field: AdminUserOrderField;
  order: 'asc' | 'desc';
  setSort(field: AdminUserOrderField, order: 'asc' | 'desc' | null): void;
}

export function useUsersTableSort(): IUsersTableSort {
  return useObservableRef<IUsersTableSort>(
    () => ({
      field: AdminUserOrderField.UserId,
      order: 'asc',
      setSort(field, order) {
        this.field = order === null ? AdminUserOrderField.UserId : field;
        this.order = order ?? 'asc';
      },
    }),
    {
      field: observable.ref,
      order: observable.ref,
      setSort: action.bound,
    },
    false,
  );
}
