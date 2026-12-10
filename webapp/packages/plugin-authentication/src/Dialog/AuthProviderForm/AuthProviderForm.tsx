/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { AUTH_PROVIDER_LOCAL_ID, type AuthProvider, type AuthProviderConfiguration, type IAuthCredentials } from '@cloudbeaver/core-authentication';
import { Select, Group, InputField, useFocus } from '@cloudbeaver/core-blocks';

interface Props {
  provider: AuthProvider;
  configuration: AuthProviderConfiguration | null;
  credentials: IAuthCredentials;
  authenticate: boolean;
}

const LOCAL_CREDENTIAL_AUTOCOMPLETE: Record<string, string> = {
  user: 'username',
  password: 'current-password',
};

function getCredentialAutoComplete(providerId: string, parameterId: string): string {
  if (providerId !== AUTH_PROVIDER_LOCAL_ID) {
    return 'on';
  }

  return LOCAL_CREDENTIAL_AUTOCOMPLETE[parameterId] ?? 'on';
}

export const AuthProviderForm = observer<Props>(function AuthProviderForm({ provider, configuration, credentials, authenticate }) {
  const [elementRef] = useFocus<HTMLDivElement>({ focusFirstChild: true });

  function handleProfileSelect() {
    credentials.credentials = {};
  }

  const profile = provider.credentialProfiles[credentials.profile as any as number]!;

  return (
    <Group ref={elementRef} gap small center>
      {provider.credentialProfiles.length > 1 && (
        <Select
          name="profile"
          state={credentials}
          items={provider.credentialProfiles}
          keySelector={(value, index) => index + ''}
          valueSelector={value => value.label!}
          titleSelector={value => value.description}
          defaultValue="0"
          disabled={authenticate}
          onSelect={handleProfileSelect}
        />
      )}
      {profile.credentialParameters.map(
        parameter =>
          parameter.user && (
            <InputField
              key={`${provider.id}${configuration?.id ?? ''}${parameter.id}`}
              required={provider.required}
              title={parameter.description}
              type={parameter.encryption === 'none' ? 'text' : 'password'}
              name={parameter.id}
              state={credentials.credentials}
              readOnly={authenticate}
              canShowPassword={false}
              autoComplete={getCredentialAutoComplete(provider.id, parameter.id)}
            >
              {parameter.displayName}
            </InputField>
          ),
      )}
    </Group>
  );
});
