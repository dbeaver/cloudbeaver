/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement, Fragment, useCallback, useSyncExternalStore } from 'react';

import type { TLocalizationToken } from '@cloudbeaver/core-localization';

import type { TranslationRenderSource } from './TranslationRenderContext.js';

interface Props {
  source: TranslationRenderSource;
  token: TLocalizationToken;
  fallback?: TLocalizationToken;
  args: Record<string, unknown>;
}

export function BoundTranslate({ source, token, fallback, args }: Props): React.JSX.Element {
  const getSnapshot = useCallback(() => source.translate(token, fallback, args), [source, token, fallback, args]);
  const translation = useSyncExternalStore(source.subscribeTranslation, getSnapshot, getSnapshot);

  return createElement(Fragment, null, translation);
}
