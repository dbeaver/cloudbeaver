/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement, memo, useContext } from 'react';

import { useCurrentServiceProvider } from '@cloudbeaver/core-di';

import { BoundTranslate } from './BoundTranslate.js';
import { type ITranslateProps, LegacyTranslate } from './LegacyTranslate.js';
import { TranslationRenderContext } from './TranslationRenderContext.js';

export const Translate = memo(function Translate(props: ITranslateProps) {
  const binding = useContext(TranslationRenderContext);
  const provider = useCurrentServiceProvider();

  if (!binding || binding.provider !== provider) {
    return createElement(LegacyTranslate, { input: props });
  }

  const { token, fallback, ...args } = props;
  delete args['children'];

  if (Object.values(args).some(value => (value !== null && typeof value === 'object') || typeof value === 'function')) {
    return createElement(LegacyTranslate, { input: props });
  }

  return createElement(BoundTranslate, { source: binding.source, token, fallback, args });
});
