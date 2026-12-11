/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useLingui } from '@lingui/react';
import type { PropsWithChildren, ReactElement } from 'react';

import { TranslateContext } from '@dbeaver/react-translate';
import type { LocalizationService } from '@cloudbeaver/core-localization';

export function WidgetTranslationProvider({ localization, children }: PropsWithChildren<{ localization: LocalizationService }>): ReactElement {
  // Widgets subscribe to TranslateContext, including consumers that memoize labels by translator identity.
  useLingui();

  return (
    <TranslateContext.Provider value={{ translate: (token, fallback, args) => localization.translate(token, fallback, args) }}>
      {children}
    </TranslateContext.Provider>
  );
}
