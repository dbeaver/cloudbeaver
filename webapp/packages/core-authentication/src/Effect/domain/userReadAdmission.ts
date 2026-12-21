/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
type UserReadAuthority = { readonly sessionRevision: number; readonly permissionRevision: number };

export function acceptsUserRead(
  captured: UserReadAuthority,
  current: UserReadAuthority & {
    readonly administrator: boolean;
    readonly outdated: boolean;
    readonly synchronizationRequired: boolean;
  },
): boolean {
  return (
    current.administrator &&
    !current.outdated &&
    !current.synchronizationRequired &&
    current.permissionRevision === captured.permissionRevision &&
    current.sessionRevision === captured.sessionRevision
  );
}
