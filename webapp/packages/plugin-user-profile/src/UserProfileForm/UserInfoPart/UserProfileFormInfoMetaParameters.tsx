/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { readUserMetaParameters, UserInfoResource, userMetaParametersSnapshot } from '@cloudbeaver/core-authentication';
import { Container, ObjectPropertyInfoForm } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { SessionExpireService, SessionResource } from '@cloudbeaver/core-root';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { useAtomValue } from '@effect/atom-react';

import type { IUserProfileFormInfoState } from './IUserProfileFormInfoState.js';

interface Props {
  state: IUserProfileFormInfoState;
  tabSelected: boolean;
  disabled: boolean;
}

export const UserProfileFormInfoMetaParameters = observer<Props>(function UserProfileFormInfoMetaParameters({ state, tabSelected, disabled }) {
  const session = useEffectSession();
  const snapshot = useAtomValue(userMetaParametersSnapshot);
  const sessionResource = useService(SessionResource);
  const userInfoResource = useService(UserInfoResource);
  const sessionExpireService = useService(SessionExpireService);
  const localizationService = useService(LocalizationService);
  const parameters = readUserMetaParameters(session, snapshot, tabSelected, {
    sessionResource,
    userInfoResource,
    isExpired: () => sessionExpireService.expired,
    locale: () => localizationService.currentLanguage,
  });

  if (parameters.length === 0) {
    return null;
  }

  return (
    <Container wrap gap>
      <ObjectPropertyInfoForm state={state.metaParameters} properties={parameters} disabled={disabled} readOnly fill tiny />
    </Container>
  );
});
