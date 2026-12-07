/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Button, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import type { ScopedNavigationBranch } from '@cloudbeaver/core-navigation-tree';

export function AiScopeMoreNode({ listing }: { listing: ScopedNavigationBranch | undefined }): React.JSX.Element {
  const translate = useTranslate();
  const notificationService = useService(NotificationService);

  async function loadMore() {
    try {
      await listing?.loadMore();
    } catch (exception: any) {
      notificationService.logException(exception);
    }
  }

  return (
    <Button type="button" size="small" variant="ghost" loader onClick={loadMore}>
      {translate('ui_load_more')}
    </Button>
  );
}
