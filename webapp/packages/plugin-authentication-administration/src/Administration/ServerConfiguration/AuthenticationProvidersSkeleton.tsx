/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';

import { AUTH_PROVIDER_LOCAL_ID, AuthProvidersResource, AuthSettingsService } from '@cloudbeaver/core-authentication';
import { AdministrationLoadingStatus, AdministrationSkeleton } from '@cloudbeaver/core-administration/loading';
import { Card, CardHeader, CardSection, s, useS } from '@cloudbeaver/core-blocks';

import { useService } from '@cloudbeaver/core-di';

import styles from './AuthenticationProviders.module.css';

export const AuthenticationProvidersSkeleton = observer(function AuthenticationProvidersSkeleton() {
  const classes = useS(styles);
  const authProvidersResource = useService(AuthProvidersResource);
  const authSettingsService = useService(AuthSettingsService);
  const providers = authProvidersResource.values.filter(provider => !provider.private);
  const anonymous = !authSettingsService.disableAnonymousAccess && authProvidersResource.has(AUTH_PROVIDER_LOCAL_ID);
  const cards = providers.map(provider => provider.id);

  if (anonymous) {
    cards.unshift('anonymous-access');
  }

  return (
    <AdministrationLoadingStatus className={s(classes, { layout: true })}>
      <div className={s(classes, { toolbar: true })}>
        <AdministrationSkeleton className={`tw:h-8 ${s(classes, { search: true })}`} />
        <AdministrationSkeleton className="tw:h-10 tw:w-56" />
      </div>
      <div className={s(classes, { list: true })}>
        {cards.map(card => (
          <Card key={card}>
            <CardHeader>
              <div className="tw:flex tw:items-center tw:gap-3">
                <AdministrationSkeleton className="tw:size-8" />
                <AdministrationSkeleton className="tw:h-4 tw:w-28" />
              </div>
              <AdministrationSkeleton className="tw:h-5 tw:w-9 tw:rounded-full" />
            </CardHeader>
            <CardSection>
              <AdministrationSkeleton className="tw:h-3 tw:w-2/3" />
            </CardSection>
          </Card>
        ))}
      </div>
    </AdministrationLoadingStatus>
  );
});
