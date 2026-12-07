/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { IconOrImage, useTranslate } from '@cloudbeaver/core-blocks';
import { useProductMetadata } from '@cloudbeaver/core-root/Effect/react/useProductMetadata.js';
import type { FC } from 'react';

export function createSSLDescription(useProductInfo: typeof useProductMetadata): FC {
  return function SSLDescription() {
    const translate = useTranslate();
    const readProductInfo = useProductInfo();
    const productName = readProductInfo()?.name || 'CloudBeaver';

    return (
      <>
        <div>{translate('plugin_connection_network_handlers_connection_ssl_optional')}</div>
        <div className="tw:text-balance">{translate('plugin_connection_network_handlers_connection_ssl_description')}</div>
        <div className="tw:flex tw:items-center tw:gap-4 tw:mt-2 tw:text-balance">
          <IconOrImage icon="/icons/preload/info_icon_sm.svg" />{' '}
          {translate('plugin_connection_network_handlers_connection_ssl_note', undefined, { productName })}
        </div>
      </>
    );
  };
}

export const SSLDescription = createSSLDescription(useProductMetadata);
