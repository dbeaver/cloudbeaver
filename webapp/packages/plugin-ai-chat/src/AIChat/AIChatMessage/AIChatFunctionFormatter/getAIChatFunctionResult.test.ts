/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { describe, expect, it } from 'vitest';

import { getAIChatFunctionResult } from './getAIChatFunctionResult.js';

describe('getAIChatFunctionResult', () => {
  it('uses readable server text for structured tool output', () => {
    const value = { content: [{ type: 'text', text: 'Found rows' }], structuredContent: { count: 2 }, isError: false };
    const text = 'Found rows\n{\n  "count": 2\n}';
    expect(getAIChatFunctionResult(value, text)).toEqual({ text, isError: false });
  });

  it('retains the error status of tool output', () => {
    expect(getAIChatFunctionResult({ content: [], isError: true }, 'Tool failed')).toEqual({ text: 'Tool failed', isError: true });
  });

  it('keeps an empty successful result empty', () => {
    expect(getAIChatFunctionResult({ content: [], isError: false }, '')).toEqual({ text: '', isError: false });
  });

  it('preserves legacy text', () => {
    expect(getAIChatFunctionResult('First\nSecond', 'Old display')).toEqual({ text: 'First\nSecond', isError: false });
  });

  it('pretty prints ordinary JSON values', () => {
    expect(getAIChatFunctionResult({ rows: [1, 2] }, '')).toEqual({ text: '{\n  "rows": [\n    1,\n    2\n  ]\n}', isError: false });
  });

  it('does not treat arbitrary content properties as tool output', () => {
    expect(getAIChatFunctionResult({ content: 'hello' }, '')).toEqual({ text: '{\n  "content": "hello"\n}', isError: false });
  });
});
