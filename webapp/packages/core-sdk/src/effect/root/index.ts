/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
export * from './schema.generated.js';
export { setSubjectPermissions, SetSubjectPermissionsGraphQLGroup } from './operations/setSubjectPermissions.gql.js';
export { asyncTaskCancel } from '../authentication/operations/asyncTaskCancel.gql.js';
export { getAsyncTaskInfo } from '../authentication/operations/getAsyncTaskInfo.gql.js';
export { AllNavigatorSettings } from './fragments/AllNavigatorSettings.gql.js';
export { Condition } from './fragments/Condition.gql.js';
export { ObjectPropertyInfo } from './fragments/ObjectPropertyInfo.gql.js';
export { DefaultNavigatorSettings } from './fragments/DefaultNavigatorSettings.gql.js';
export { PasswordPolicy } from './fragments/PasswordPolicy.gql.js';
export { ProductInfo } from './fragments/ProductInfo.gql.js';
export { ResourceQuotas } from './fragments/ResourceQuotas.gql.js';
export { ServerLicenseStatus } from './fragments/ServerLicenseStatus.gql.js';
export { getDefaultNavigatorSettings, GetDefaultNavigatorSettingsGraphQLGroup } from './operations/getDefaultNavigatorSettings.gql.js';
export { getPasswordPolicy, GetPasswordPolicyGraphQLGroup } from './operations/getPasswordPolicy.gql.js';
export { getPermissionsList, GetPermissionsListGraphQLGroup } from './operations/getPermissionsList.gql.js';
export { getProductInfo, GetProductInfoGraphQLGroup } from './operations/getProductInfo.gql.js';
export { getProductSettings, GetProductSettingsGraphQLGroup } from './operations/getProductSettings.gql.js';
export { getServerLicenseStatus, GetServerLicenseStatusGraphQLGroup } from './operations/getServerLicenseStatus.gql.js';
export { getServerResourceQuotas, GetServerResourceQuotasGraphQLGroup } from './operations/getServerResourceQuotas.gql.js';
export { getSystemInfo, GetSystemInfoGraphQLGroup } from './operations/getSystemInfo.gql.js';
export { listFeatureSets, ListFeatureSetsGraphQLGroup } from './operations/listFeatureSets.gql.js';
export { setDefaultNavigatorSettings, SetDefaultNavigatorSettingsGraphQLGroup } from './operations/setDefaultNavigatorSettings.gql.js';
