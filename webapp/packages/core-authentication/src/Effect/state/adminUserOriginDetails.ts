/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type IObjectPropertyInfo, ObjectPropertyLength } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission } from '@cloudbeaver/core-sdk/effect';
import { GetAdminUserOriginDetailsGraphQLGroup } from '@cloudbeaver/core-sdk/effect/authentication';
import { Effect } from 'effect';
import { GraphQLClient } from 'effect/graphql';

import { userSelection } from './adminUserDetails.js';

export type AdminUserOriginDetails = readonly (readonly IObjectPropertyInfo[])[];
const client = GraphQLClient.make(GetAdminUserOriginDetailsGraphQLGroup);
const lengths = {
  LONG: ObjectPropertyLength.Long,
  MEDIUM: ObjectPropertyLength.Medium,
  MULTILINE: ObjectPropertyLength.Multiline,
  SHORT: ObjectPropertyLength.Short,
  TINY: ObjectPropertyLength.Tiny,
};

export const adminUserOriginDetails = userSelection((userId, owner) =>
  client.pipe(
    Effect.flatMap(api => api.getAdminUserOriginDetails({ userId })),
    Effect.provideService(GraphQLRequestAdmission, { enter: owner.enter }),
    Effect.provide(owner.transport.protocolLayer),
    Effect.map(({ user }): AdminUserOriginDetails =>
      user.origins.length !== owner.user.origins.length
        ? []
        : user.origins.map(({ details }) =>
            (details ?? []).map((property): IObjectPropertyInfo => ({
              ...property,
              length: lengths[property.length],
              features: [...property.features],
              validValues: property.validValues && [...property.validValues],
            })),
          ),
    ),
  ),
);
