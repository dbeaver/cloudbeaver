/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { useCallback, useMemo, useSyncExternalStore } from 'react';

import { BoundSelect, useTranslationBinding } from '@cloudbeaver/core-blocks';

import { LANGUAGE_SELECTOR_TITLE, type LanguageSelectProps, LanguageSelectorView } from './LanguageSelectorView.js';

const subscribeEmpty = () => () => {};

export function LanguageSelector(): React.JSX.Element | null {
  const scopedBinding = useTranslationBinding();
  const localizationService = scopedBinding?.languageSelection;
  const source = localizationService ? scopedBinding?.source : undefined;
  const getSnapshot = useCallback(() => source?.translate(LANGUAGE_SELECTOR_TITLE) ?? '', [source]);
  const title = useSyncExternalStore(source?.subscribeTranslation ?? subscribeEmpty, getSnapshot, getSnapshot);
  const readTitle = useCallback(() => title, [title]);
  const renderSelect = useMemo(
    () => (source ? (props: LanguageSelectProps) => <BoundSelect {...props} translationSource={source} /> : undefined),
    [source],
  );

  if (!localizationService || !renderSelect) {
    return null;
  }

  return <LanguageSelectorView localizationService={localizationService} readTitle={readTitle} renderSelect={renderSelect} />;
}
