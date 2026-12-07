/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useEffect } from 'react';

import { type LanguageSelectionSource, Select } from '@cloudbeaver/core-blocks';

export const LANGUAGE_SELECTOR_TITLE = 'plugin_localization_administration_language';

export type LanguageSelectProps = React.ComponentProps<typeof Select<string, LanguageSelectionSource['supportedLanguages'][number]>>;

interface Props {
  localizationService: LanguageSelectionSource;
  readTitle: () => string;
  renderSelect?: (props: LanguageSelectProps) => React.JSX.Element;
}

function renderLegacySelect(props: LanguageSelectProps): React.JSX.Element {
  return <Select {...props} />;
}

export const LanguageSelectorView = observer<Props>(function LanguageSelectorView({
  localizationService,
  readTitle,
  renderSelect = renderLegacySelect,
}) {
  const preferredLanguage = localizationService.preferredLanguage;

  useEffect(() => {
    localizationService.setLanguage(preferredLanguage);
  }, [localizationService, preferredLanguage]);

  return renderSelect({
    items: localizationService.supportedLanguages,
    value: localizationService.currentLanguage,
    keySelector: language => language.isoCode,
    valueSelector: language => language.nativeName ?? language.name,
    title: readTitle(),
    tiny: true,
    noGrow: true,
    portal: true,
    onSelect: language => localizationService.setLanguage(language),
  });
});
