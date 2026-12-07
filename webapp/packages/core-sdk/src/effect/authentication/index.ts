/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
export * from './schema.generated.js';
export { AsyncTaskInfo } from './fragments/AsyncTaskInfo.gql.js';
export { AuthProviderConfigurationInfo } from './fragments/AuthProviderConfigurationInfo.gql.js';
export { AuthProviderInfo } from './fragments/AuthProviderInfo.gql.js';
export { AuthToken } from './fragments/AuthToken.gql.js';
export { ObjectOriginInfo } from './fragments/ObjectOriginInfo.gql.js';
export { SessionState } from './fragments/SessionState.gql.js';
export { asyncTaskCancel, AsyncTaskCancelGraphQLGroup } from './operations/asyncTaskCancel.gql.js';
export { authChangeLocalPassword, AuthChangeLocalPasswordGraphQLGroup } from './operations/authChangeLocalPassword.gql.js';
export { authLogin, AuthLoginGraphQLGroup } from './operations/authLogin.gql.js';
export { authLogout, AuthLogoutGraphQLGroup } from './operations/authLogout.gql.js';
export { authSetUserConfiguration, AuthSetUserConfigurationGraphQLGroup } from './operations/authSetUserConfiguration.gql.js';
export { deleteAuthProviderConfiguration, DeleteAuthProviderConfigurationGraphQLGroup } from './operations/deleteAuthProviderConfiguration.gql.js';
export { changeSessionLanguage, ChangeSessionLanguageGraphQLGroup } from './operations/changeSessionLanguage.gql.js';
export { federatedLogin, FederatedLoginGraphQLGroup } from './operations/federatedLogin.gql.js';
export { getActiveUser, GetActiveUserGraphQLGroup } from './operations/getActiveUser.gql.js';
export { getActiveUserMetaParameters, GetActiveUserMetaParametersGraphQLGroup } from './operations/getActiveUserMetaParameters.gql.js';
export { getAdminTeamMetaParameters, GetAdminTeamMetaParametersGraphQLGroup } from './operations/getAdminTeamMetaParameters.gql.js';
export { getAdminUserMetaParameters, GetAdminUserMetaParametersGraphQLGroup } from './operations/getAdminUserMetaParameters.gql.js';
export { getAdminUserOriginDetails, GetAdminUserOriginDetailsGraphQLGroup } from './operations/getAdminUserOriginDetails.gql.js';
export {
  getAuthProviderConfigurationParameters,
  GetAuthProviderConfigurationParametersGraphQLGroup,
} from './operations/getAuthProviderConfigurationParameters.gql.js';
export { getAsyncTaskInfo, GetAsyncTaskInfoGraphQLGroup } from './operations/getAsyncTaskInfo.gql.js';
export { getAuthProviderConfigurations, GetAuthProviderConfigurationsGraphQLGroup } from './operations/getAuthProviderConfigurations.gql.js';
export { getAuthProviders, GetAuthProvidersGraphQLGroup } from './operations/getAuthProviders.gql.js';
export { getAuthRoles } from './operations/getAuthRoles.gql.js';
export { getAuthStatus, GetAuthStatusGraphQLGroup } from './operations/getAuthStatus.gql.js';
export { getUserConfiguration, GetUserConfigurationGraphQLGroup } from './operations/getUserConfiguration.gql.js';
export { getUserGrantedTeams, GetUserGrantedTeamsGraphQLGroup } from './operations/getUserGrantedTeams.gql.js';
export { getUserProfileProperties, GetUserProfilePropertiesGraphQLGroup } from './operations/getUserProfileProperties.gql.js';
export { deleteUserMetaParameter, DeleteUserMetaParameterGraphQLGroup } from './operations/deleteUserMetaParameter.gql.js';
export { setUserMetaParameter, SetUserMetaParameterGraphQLGroup } from './operations/setUserMetaParameter.gql.js';
export { getTeamMetaParameters, GetTeamMetaParametersGraphQLGroup } from './operations/getTeamMetaParameters.gql.js';
export { getTeamRoles } from './operations/getTeamRoles.gql.js';
export { saveAuthProviderConfiguration, SaveAuthProviderConfigurationGraphQLGroup } from './operations/saveAuthProviderConfiguration.gql.js';
export { saveTeamMetaParameters, SaveTeamMetaParametersGraphQLGroup } from './operations/saveTeamMetaParameters.gql.js';
export { saveUserMetaParameters, SaveUserMetaParametersGraphQLGroup } from './operations/saveUserMetaParameters.gql.js';
export { openSession, OpenSessionGraphQLGroup } from './operations/openSession.gql.js';
export { readSessionLog, ReadSessionLogGraphQLGroup } from './operations/readSessionLog.gql.js';
export { sessionPermissions, SessionPermissionsGraphQLGroup } from './operations/sessionPermissions.gql.js';
export { sessionState, SessionStateGraphQLGroup } from './operations/sessionState.gql.js';
export { setUserConfigurationParameter, SetUserConfigurationParameterGraphQLGroup } from './operations/setUserConfigurationParameter.gql.js';
export { touchSession, TouchSessionGraphQLGroup } from './operations/touchSession.gql.js';
export { updateSession, UpdateSessionGraphQLGroup } from './operations/updateSession.gql.js';
export { updateUserTeamRole } from './operations/updateUserTeamRole.gql.js';
export { updateUserPreferences, UpdateUserPreferencesGraphQLGroup } from './operations/updateUserPreferences.gql.js';
export { createTeam, CreateTeamGraphQLGroup } from './operations/createTeam.gql.js';
export { createUser, CreateUserGraphQLGroup } from './operations/createUser.gql.js';
export { deleteTeam, DeleteTeamGraphQLGroup } from './operations/deleteTeam.gql.js';
export { deleteUser, DeleteUserGraphQLGroup } from './operations/deleteUser.gql.js';
export { deleteUserCredentials, DeleteUserCredentialsGraphQLGroup } from './operations/deleteUserCredentials.gql.js';
export { enableUser, EnableUserGraphQLGroup } from './operations/enableUser.gql.js';
export { getAdminUserInfo, GetUserByIdGraphQLGroup as GetAdminUserInfoGraphQLGroup } from './operations/getUserById.gql.js';
export { getTeamGrantedUsers, GetTeamGrantedUsersGraphQLGroup } from './operations/getTeamGrantedUsers.gql.js';
export { getTeamsList, GetTeamsListGraphQLGroup } from './operations/getTeamsList.gql.js';
export {
  getUserGrantedConnections,
  GetUsersConnectionsGraphQLGroup as GetUserGrantedConnectionsGraphQLGroup,
} from './operations/getUsersConnections.gql.js';
export { getUsersList, GetUsersListGraphQLGroup } from './operations/getUsersList.gql.js';
export { grantUserTeam, GrantUserTeamGraphQLGroup } from './operations/grantUserTeam.gql.js';
export { revokeUserTeam, RevokeUserTeamGraphQLGroup } from './operations/revokeUserTeam.gql.js';
export { setUserAuthRole, SetUserAuthRoleGraphQLGroup } from './operations/setUserAuthRole.gql.js';
export { setUserCredentials, SetUserCredentialsGraphQLGroup } from './operations/setUserCredentials.gql.js';
export { updateTeam, UpdateTeamGraphQLGroup } from './operations/updateTeam.gql.js';
