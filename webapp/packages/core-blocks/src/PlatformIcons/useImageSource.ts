/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type RefCallback, use, useCallback } from 'react';

import { AppContext } from '@cloudbeaver/core-di';
import { GlobalConstants, isValidUrl } from '@cloudbeaver/core-utils';

import { type IconElement, PlatformIconService } from './PlatformIconService.js';

interface ImageSource {
  ref?: RefCallback<IconElement>;
  url?: string;
}

function usePlatformIconService(icon?: string): PlatformIconService | undefined {
  const provider = use(AppContext)?.getServiceProvider();
  return icon?.startsWith('platform:') ? provider?.getService(PlatformIconService) : undefined;
}

export function useImageSource(icon?: string): ImageSource {
  const service = usePlatformIconService(icon);
  const url = icon && !isValidUrl(icon) ? GlobalConstants.absoluteUrl(icon) : icon;
  const ref = useCallback(
    (image: IconElement | null) => {
      if (image && service && url) {
        service.setIcon(image, url);
        return () => {
          service.clearIcon(image);
        };
      }

      return undefined;
    },
    [service, url],
  );

  return service ? { ref } : { url };
}
