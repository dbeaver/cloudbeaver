/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { beforeEach, describe, expect, it, vitest } from 'vitest';
import { renderHook } from '@testing-library/react';

import { Layer } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import * as coreUtils from '@cloudbeaver/core-utils';
import { createLayerWrapper } from '@cloudbeaver/tests-runner';

import { useClipboard } from './useClipboard.js';

vitest.mock('@cloudbeaver/core-utils', async importOriginal => {
  const actual = await importOriginal<typeof import('@cloudbeaver/core-utils')>();
  return {
    ...actual,
    copyToClipboard: vitest.fn(),
  };
});

const getMocks = () => {
  const copyToClipboardMock = vitest.fn();
  const notificationServiceMock = {
    logSuccess: vitest.fn(),
    logException: vitest.fn(),
  };

  vitest.spyOn(coreUtils, 'copyToClipboard').mockImplementation(copyToClipboardMock);

  const wrapper = createLayerWrapper(Layer.mock(NotificationService, notificationServiceMock));

  return {
    copyToClipboardMock,
    notificationServiceMock,
    wrapper,
  };
};

describe('useClipboard', () => {
  const VALUE_TO_COPY = 'test';

  beforeEach(() => {
    vitest.clearAllMocks();
  });

  it('should copy without notification', () => {
    const { notificationServiceMock, copyToClipboardMock, wrapper } = getMocks();

    const { result } = renderHook(() => useClipboard(), { wrapper });

    result.current(VALUE_TO_COPY);
    expect(copyToClipboardMock).toHaveBeenCalledWith(VALUE_TO_COPY);

    result.current(VALUE_TO_COPY, false);

    expect(copyToClipboardMock).toHaveBeenCalledWith(VALUE_TO_COPY);
    expect(copyToClipboardMock).toHaveBeenCalledTimes(2);

    expect(notificationServiceMock.logSuccess).not.toHaveBeenCalled();
    expect(notificationServiceMock.logException).not.toHaveBeenCalled();
  });

  it('should copy with notification', () => {
    const { notificationServiceMock, copyToClipboardMock, wrapper } = getMocks();

    const { result } = renderHook(() => useClipboard(), { wrapper });

    result.current(VALUE_TO_COPY, true);

    expect(copyToClipboardMock).toHaveBeenCalledWith(VALUE_TO_COPY);
    expect(notificationServiceMock.logSuccess).toHaveBeenCalledWith({ title: 'ui_copy_to_clipboard_copied' });
    expect(notificationServiceMock.logException).not.toHaveBeenCalled();
  });

  it('should handle exception while trying to copy', () => {
    const { notificationServiceMock, copyToClipboardMock, wrapper } = getMocks();

    const { result } = renderHook(() => useClipboard(), { wrapper });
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
