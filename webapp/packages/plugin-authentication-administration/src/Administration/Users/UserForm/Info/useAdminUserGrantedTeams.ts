/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type AdminUserGrantedTeams, adminUserGrantedTeams } from '@cloudbeaver/core-authentication/Effect/state/adminUserGrantedTeams.js';
import { useAdminUserQuery } from '../useAdminUserQuery.js';

export function useAdminUserGrantedTeams(userId: string | null, selected: boolean): { readonly data: AdminUserGrantedTeams | undefined } {
  const result = useAdminUserQuery(selected ? userId : null, adminUserGrantedTeams);

  return { data: result?.owner.isCurrent() ? result.value : undefined };
}
