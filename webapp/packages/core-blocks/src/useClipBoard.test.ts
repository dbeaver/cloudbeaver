/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { mock, renderHookInApp } from '@cloudbeaver/core-di/testing';
import { NotificationService } from '@cloudbeaver/core-events';
import * as coreUtils from '@cloudbeaver/core-utils';

import { useClipboard } from './useClipboard.js';

function setup() {
  const copyToClipboardMock = vi.spyOn(coreUtils, 'copyToClipboard').mockImplementation(() => {});
  const notificationServiceMock = { logSuccess: vi.fn(), logException: vi.fn() };
  const { result } = renderHookInApp(useClipboard, mock(NotificationService, notificationServiceMock));

  return { result, copyToClipboardMock, notificationServiceMock };
}

describe('useClipboard', () => {
  const VALUE_TO_COPY = 'test';

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should copy without notification', () => {
    const { result, notificationServiceMock, copyToClipboardMock } = setup();

    result.current(VALUE_TO_COPY);
    expect(copyToClipboardMock).toHaveBeenCalledWith(VALUE_TO_COPY);

    result.current(VALUE_TO_COPY, false);

    expect(copyToClipboardMock).toHaveBeenCalledWith(VALUE_TO_COPY);
    expect(copyToClipboardMock).toHaveBeenCalledTimes(2);

    expect(notificationServiceMock.logSuccess).not.toHaveBeenCalled();
    expect(notificationServiceMock.logException).not.toHaveBeenCalled();
  });

  it('should copy with notification', () => {
    const { result, notificationServiceMock, copyToClipboardMock } = setup();

    result.current(VALUE_TO_COPY, true);

    expect(copyToClipboardMock).toHaveBeenCalledWith(VALUE_TO_COPY);
    expect(notificationServiceMock.logSuccess).toHaveBeenCalledWith({ title: 'ui_copy_to_clipboard_copied' });
    expect(notificationServiceMock.logException).not.toHaveBeenCalled();
  });

  it('should handle exception while trying to copy', () => {
    const { result, notificationServiceMock, copyToClipboardMock } = setup();
    const exception = new Error('test');

    copyToClipboardMock.mockImplementation(() => {
      throw exception;
    });

    result.current(VALUE_TO_COPY, true);

    expect(copyToClipboardMock).toHaveBeenCalledWith(VALUE_TO_COPY);
    expect(notificationServiceMock.logSuccess).not.toHaveBeenCalled();
    expect(notificationServiceMock.logException).toHaveBeenCalledWith(exception, 'ui_copy_to_clipboard_failed_to_copy');
  });
});
