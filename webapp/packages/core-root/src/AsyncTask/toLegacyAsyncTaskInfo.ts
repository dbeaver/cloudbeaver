/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { AsyncTaskInfo } from '@cloudbeaver/core-sdk';
import type { getAsyncTaskInfo } from '@cloudbeaver/core-sdk/effect/root';

export function toLegacyAsyncTaskInfo(info: getAsyncTaskInfo.Result['taskInfo']): AsyncTaskInfo {
  const error = info.error;

  return {
    ...info,
    name: info.name ?? undefined,
    status: info.status ?? undefined,
    error: error
      ? {
          message: error.message ?? undefined,
          errorCode: error.errorCode ?? undefined,
          errorType: error.errorType ?? undefined,
          stackTrace: error.stackTrace ?? undefined,
        }
      : undefined,
  };
}
