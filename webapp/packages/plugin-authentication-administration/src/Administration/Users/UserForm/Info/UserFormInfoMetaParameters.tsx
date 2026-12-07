/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { readUserMetaParameters, UserInfoResource, userMetaParametersSnapshot } from '@cloudbeaver/core-authentication';
import { Group, GroupTitle, ObjectPropertyInfoForm, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { SessionExpireService, SessionResource } from '@cloudbeaver/core-root';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { useAtomValue } from '@effect/atom-react';

import type { UserFormProps } from '../AdministrationUserFormService.js';
import type { UserFormInfoPart } from './UserFormInfoPart.js';

interface Props extends UserFormProps {
  tabState: UserFormInfoPart;
  tabSelected: boolean;
  disabled: boolean;
}

export const UserFormInfoMetaParameters = observer<Props>(function UserFormInfoMetaParameters({ tabState, tabSelected, disabled }) {
  const translate = useTranslate();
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
    <Group small gap vertical overflow>
      <GroupTitle keepSize>{translate('authentication_user_meta_parameters')}</GroupTitle>
      <ObjectPropertyInfoForm state={tabState.state.metaParameters} properties={parameters} disabled={disabled} keepSize tiny />
    </Group>
  );
});
