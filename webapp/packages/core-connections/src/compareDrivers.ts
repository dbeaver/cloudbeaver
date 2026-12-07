/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
interface IDriverOrder {
  readonly promotedScore?: number | null;
  readonly name?: string | null;
}

export function compareDrivers(a: IDriverOrder, b: IDriverOrder): number {
  if (a.promotedScore === b.promotedScore) {
    return (a.name || '').localeCompare(b.name || '');
  }

  return (b.promotedScore || 0) - (a.promotedScore || 0);
}
