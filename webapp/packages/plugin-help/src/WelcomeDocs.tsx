/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Cell, IconOrImage, useTranslate } from '@cloudbeaver/core-blocks';
import { WEBSITE_LINKS } from '@cloudbeaver/core-links';
import { GlobalConstants } from '@cloudbeaver/core-utils';
import { useServerConfigurationState } from '@cloudbeaver/core-root/ServerConfiguration/react/useServerConfigurationState.js';
import { useAtomValue } from '@effect/atom-react';

export function WelcomeDocs(): React.JSX.Element {
  const translate = useTranslate();
  const distributed = useAtomValue(useServerConfigurationState().distributed);

  return (
    <Cell
      render={<a href={WEBSITE_LINKS.getDocumentationPage(distributed, GlobalConstants.version)} target="_blank" rel="noreferrer" />}
      before={<IconOrImage icon="/icons/documentation_link.svg" />}
      description={translate('plugin_help_welcome_docs_description', undefined, {
        product: distributed ? translate('product_full_name') : 'CloudBeaver',
      })}
      className="tw:text-inherit! tw:no-underline! tw:cursor-pointer tw:rounded-sm tw:overflow-hidden"
      big
    >
      {translate('plugin_help_welcome_docs_label')}
    </Cell>
  );
}
