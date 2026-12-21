/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createPlaceholderWithExpiry } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import type { ProductSession } from '@cloudbeaver/core-root/module';
import type { SessionExpireService } from '@cloudbeaver/core-root';
import { AdministrationTopAppBarService } from '@cloudbeaver/plugin-administration';
import { TopNavBar } from '@cloudbeaver/plugin-top-app-bar';
import { bindPublicTopNavBar } from '@cloudbeaver/plugin-top-app-bar/bind-top-nav-bar';

interface Props {
  className?: string;
}

export const AdminTopNavBar: React.FC<Props> = function AdminTopNavBar({ className }) {
  const administrationTopAppBarService = useService(AdministrationTopAppBarService);
  return <TopNavBar className={className} container={administrationTopAppBarService.placeholder} />;
};

export function bindAdminTopNavBar(
  application: ProductSession['Service']['application'],
  container: AdministrationTopAppBarService['placeholder'],
  expiry: Pick<SessionExpireService, 'expired'>,
): typeof AdminTopNavBar {
  return bindPublicTopNavBar(application, container, createPlaceholderWithExpiry(expiry));
}
