/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement, memo } from 'react';

import { BoundTranslate } from './BoundTranslate.js';
import { type ITranslateProps, LegacyTranslate } from './LegacyTranslate.js';
import { useTranslationBinding } from './TranslationRenderContext.js';

export const Translate = memo(function Translate(props: ITranslateProps) {
  const binding = useTranslationBinding();

  if (!binding) {
    return createElement(LegacyTranslate, { input: props });
  }

  const { token, fallback, ...args } = props;
  delete args['children'];

  if (Object.values(args).some(value => (value !== null && typeof value === 'object') || typeof value === 'function')) {
    return createElement(LegacyTranslate, { input: props });
  }

  return createElement(BoundTranslate, { source: binding.source, token, fallback, args });
});
