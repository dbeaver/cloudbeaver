/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Placeholder } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';

import { AdministrationTopAppBarService } from './AdministrationTopAppBarService.js';

export function createAdministrationTopAppBar(
  useNavBarPlaceholder: () => AdministrationTopAppBarService['navBarPlaceholder'],
  BarPlaceholder: typeof Placeholder = Placeholder,
): React.FC {
  return function AdministrationTopAppBar() {
    const container = useNavBarPlaceholder();

    return <BarPlaceholder container={container} />;
  };
}

export const AdministrationTopAppBar = createAdministrationTopAppBar(function useLegacyNavBarPlaceholder() {
  return useService(AdministrationTopAppBarService).navBarPlaceholder;
});
