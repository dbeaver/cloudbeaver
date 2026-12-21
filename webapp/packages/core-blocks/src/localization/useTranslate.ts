/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useSyncExternalStore } from 'react';
import type { TranslateFn } from '@cloudbeaver/core-localization';
import { useTranslationBinding } from './TranslationRenderContext.js';

const identity: TranslateFn = (token, fallback) => fallback ?? token;
const subscribeEmpty = () => () => {};
const noRevision = () => 0;

export function useTranslate(): TranslateFn {
  const source = useTranslationBinding()?.source;
  const read = source?.getTranslationRevision ?? noRevision;
  useSyncExternalStore(source?.subscribeTranslation ?? subscribeEmpty, read, read);

  return source?.translate ?? identity;
}
