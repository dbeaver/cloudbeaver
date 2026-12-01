/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

export function getAIChatFunctionResult(value: unknown, displayMessage: string): { text: string; isError: boolean } {
  if (
    typeof value === 'object' &&
    value !== null &&
    'content' in value &&
    Array.isArray(value.content) &&
    'isError' in value &&
    typeof value.isError === 'boolean'
  ) {
    return { text: displayMessage, isError: value.isError };
  }

  return { text: typeof value === 'string' ? value : (JSON.stringify(value, null, 2) ?? ''), isError: false };
}
