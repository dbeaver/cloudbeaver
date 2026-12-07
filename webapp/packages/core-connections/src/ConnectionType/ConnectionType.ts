/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { ConnectionType as ConnectionTypeFragment } from '@cloudbeaver/core-sdk';

export type ConnectionType = ConnectionTypeFragment;

export const NEW_CONNECTION_TYPE_SYMBOL = Symbol('new-connection-type');
export type NewConnectionType = ConnectionType & { [NEW_CONNECTION_TYPE_SYMBOL]: boolean; timestamp: number };

export function compareConnectionTypes(a: ConnectionType, b: ConnectionType): number {
  if (a.predefined !== b.predefined) {
    return a.predefined ? -1 : 1;
  }

  return a.name.localeCompare(b.name);
}

function isNewConnectionType(connection: ConnectionType | NewConnectionType): connection is NewConnectionType {
  return (connection as NewConnectionType)[NEW_CONNECTION_TYPE_SYMBOL];
}

export function compareNewConnectionTypes(a: ConnectionType, b: ConnectionType): number {
  if (isNewConnectionType(a) && isNewConnectionType(b)) {
    return b.timestamp - a.timestamp;
  }

  if (isNewConnectionType(b)) {
    return 1;
  }

  if (isNewConnectionType(a)) {
    return -1;
  }

  return 0;
}

export function mapColorValue(value: string): string {
  return `rgb(${value})`;
}

export function connectionTypeColor(type: ConnectionType | undefined, theme: string | undefined): string | undefined {
  const color = theme === 'dark' && type?.colorDark ? type.colorDark : type?.colorLight;

  return color && color !== PREDEFINED_UNSET_COLOR ? mapColorValue(color) : undefined;
}

export const PREDEFINED_UNSET_COLOR = '255,255,255';
export const MAPPED_PREDEFINED_UNSET_COLOR = `rgba(${PREDEFINED_UNSET_COLOR}, 0)`;
export const DEFAULT_TYPE_ID = 'dev';
