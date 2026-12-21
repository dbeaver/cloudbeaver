/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import './module.js';
export * from './FEATURE_GROUP_CONNECTIONS_ID.js';
export * from './ConnectionExecutionContext/ConnectionExecutionContext.js';
export * from './ConnectionExecutionContext/ExecutionContextInfo.js';
export { ConnectionExecutionContexts } from './ConnectionExecutionContext/ConnectionExecutionContexts.js';
export * from './ConnectionExecutionContext/ConnectionExecutionContextService.js';
export * from './ConnectionExecutionContext/IConnectionExecutionContext.js';

export * from './DataContexts/DATA_CONTEXT_CONNECTION.js';

export * from './extensions/IObjectCatalogProvider.js';
export * from './extensions/IObjectCatalogSetter.js';
export * from './extensions/IObjectSchemaProvider.js';
export * from './extensions/IObjectSchemaSetter.js';
export * from './extensions/IObjectLoaderProvider.js';
export * from './extensions/IExecutionContextProvider.js';
export * from './NavTree/NavNodeExtensionsService.js';
export * from './NavTree/getConnectionFolderIdFromNodeId.js';
export * from './NavTree/getConnectionFolderId.js';
export * from './NavTree/getFolderPathWithProjectId.js';
export * from './NavTree/getFolderPath.js';
export * from './NavTree/getConnectionParentId.js';
export * from './NavTree/NAV_NODE_TYPE_CONNECTION.js';
export * from './NavTree/isConnectionNode.js';

export * from './extensions/IConnectionProvider.js';
export * from './extensions/IConnectionSetter.js';
export * from './extensions/IConnectionRequiredProvider.js';
export * from './ConnectionFolderEventHandler.js';
export { retainConnectionEvents } from './Effect/state/connectionReadDemand.js';
export * from './Effect/react/useSuspenseConnectionExactRead.js';
export * from './ConnectionsManagerService.js';
export { acquireConnectionCreationProjects } from './acquireConnectionCreationProjects.js';
export { acquireConnectionLifecycleActions, type IConnectionLifecycleActions } from './acquireConnectionLifecycle.js';
export { acquireConnectionRequirement } from './acquireConnectionRequirement.js';
export { acquireHasConnectedProjectConnections, acquireProjectConnectionList } from './acquireProjectConnectionInventory.js';
export { registerConnectionDisconnectHandler } from './ConnectionLifecycleEvents.js';
export * from './ConnectionFolder.js';
export { ConnectionFolderOperations } from './Effect/compatibility/ConnectionFolderOperations.js';
export type { ConnectionDialect } from './Effect/state/connectionDialectQuery.js';
export { useConnectionDialect, useConnectionDialectValue } from './Effect/react/useConnectionDialect.js';
export { formatConnectionScript } from './Effect/api/formatConnectionScript.js';
export * from './ConnectionInfoEventHandler.js';
export { ConnectionStateEventHandler } from './ConnectionStateEventHandler.js';
export * from './ConnectionInfoResource.js';
export { captureConnectionAdmission, readActiveConnection, readProjectConnectionRows } from './Effect/state/connectionInventory.js';
export {
  initializeDatabaseConnection,
  closeDatabaseConnection,
  deleteDatabaseConnection,
  updateDatabaseConnection,
  captureDatabasePasswordChange,
  createConnectionFromNode,
} from './Effect/state/connectionCommands.js';
export { connectionConfiguration, createDatabaseConnection, testDatabaseConnection } from './Effect/state/connectionConfiguration.js';
export { subscribeConnectionRemovals } from './Effect/state/ConnectionRows.js';
export { connectionAuthPropertiesQuery } from './Effect/state/connectionAuthPropertiesQuery.js';
export { connectionNetworkHandlers, type ConnectionNetworkHandler } from './Effect/state/connectionNetworkHandlersQuery.js';
export { ConnectionNavigatorSettings } from './Effect/compatibility/ConnectionNavigatorSettings.js';
export { useConnectionOriginDetails } from './Effect/react/useConnectionOriginDetails.js';
export { ConnectionAuthProperties } from './Effect/compatibility/ConnectionAuthProperties.js';
export { useConnectionAuthProperties } from './Effect/react/useConnectionAuthProperties.js';
export type { ConnectionInfoAuthProperties } from './Effect/state/connectionAuthPropertiesQuery.js';
export { useProjectConnectionAddresses, type ConnectionAddress } from './Effect/react/useProjectConnectionAddresses.js';
export { connectionCustomOptions, type ConnectionInfoCustomOptions } from './Effect/compatibility/readConnectionCustomOptions.js';
export { connectionDriverProperties, connectionProviderProperties } from './Effect/state/storedConnectionProperties.js';
export { readEffectiveDriverProperties } from './Effect/compatibility/readEffectiveDriverProperties.js';
export { useConnectionNetworkHandlers } from './Effect/react/useConnectionNetworkHandlers.js';
export * from './ConnectionInfoExternalNetworkHandlersService.js';
export * from './CONNECTIONS_SETTINGS_GROUP.js';
export * from './EConnectionFeature.js';
export * from './ConnectionsSettingsService.js';
export { ConnectionToolsMenu } from './Effect/compatibility/ConnectionToolsMenu.js';
export { useConnectionTools } from './Effect/react/useConnectionTools.js';
export type { ConnectionTools } from './Effect/state/connectionToolsQuery.js';
export * from './ConnectionContainer.js';
export { ConnectionContainers } from './Effect/compatibility/ConnectionContainers.js';
export { useConnectionContainers } from './Effect/react/useConnectionContainers.js';
export * from './ConnectionsLocaleService.js';
export * from './createConnectionFolderParam.js';
export { useDatabaseAuthModel, useDatabaseAuthModels } from './Effect/react/useDatabaseAuthModels.js';
export { readDatabaseAuthModel } from './Effect/state/databaseAuthModelsQuery.js';
export { useConnectionPublicSecrets } from './Effect/react/useConnectionPublicSecrets.js';
export type { PublicSecretInfo } from './Effect/state/connectionMetadataQueries.js';
export * from './DatabaseConnection.js';
export type {
  DBDriverCompatibility as DBDriver,
  DriverPropertyCompatibility as DriverPropertyInfo,
} from './Effect/compatibility/types/DriverCompatibility.js';
export { compareDrivers } from './compareDrivers.js';
export * from './CONNECTION_INFO_PARAM_SCHEMA.js';
export * from './isJDBCConnection.js';
export {
  cachedConnection,
  connectedConnectionKeys,
  captureConnectionRead,
  captureConnectionLifetime,
  subscribeConnectionClear,
  readConnectionEvidence,
  connectionReadFailure,
  captureInventoryContinuity,
  connectionMetadataSource,
  invalidateConnectionInventory,
} from './Effect/state/connectionInventory.js';
export * from './USER_NAME_PROPERTY_ID.js';
export { useDriverExpertProperties } from './Effect/react/useDriverExpertProperties.js';
export { useDriverSnapshot, useDriverSnapshots } from './Effect/react/useDriverSnapshot.js';
export {
  useDriverCatalogList,
  useDriverCatalogListForSession,
  useDriverCatalogNewFlags,
  useRequiredDriverCatalogList,
  useRequiredDriverCatalogListForSession,
} from './Effect/react/useDriverCatalogList.js';
export { useDriverCatalogEntry } from './Effect/react/useDriverCatalogEntry.js';
export { connectionKeyForNode, cachedNodeConnection } from './Effect/state/ConnectionRows.js';
export {
  useConnectionForNode,
  useConnectionsForNodes,
  useConnectionReadStatus,
  useConnectionSnapshot,
} from './Effect/react/useConnectionSnapshot.js';
export { useConnectionExactQuery, useConnectionExactRead } from './Effect/react/useConnectionExactRead.js';
export { useActiveProjectConnections, useProjectConnections } from './Effect/react/useProjectConnections.js';
export { ConnectionGrants, ConnectionGrantSaveFailed, directGrantIds, type GrantTarget } from './Effect/domain/ConnectionGrants.js';
export { globalGrantProject, initializeConnectionGrants, readConnectionGrants, saveConnectionGrants } from './Effect/state/connectionGrants.js';
export { readDriverExpertProperties } from './Effect/state/driverExpertPropertiesQuery.js';

export * from './ConnectionType/ConnectionType.js';
export { connectionTypeCatalogFor } from './ConnectionType/connectionTypeCatalogFor.js';
export { type ConnectionTypeCatalog } from './ConnectionType/ConnectionTypeCatalog.js';
export * from './ConnectionType/useConnectionTypes.js';
export * from './ConnectionType/useConnectionTypeColor.js';
export * from './ConnectionType/useConnectionTypeLoader.js';
export * from './Effect/index.js';
export * from './Effect/api/ConnectionApi.js';
export * from './Effect/domain/ConnectionDirectory.js';
export { ConnectionNavigatorView } from './Effect/domain/ConnectionNavigatorView.js';
export { initializeConnectionNavigatorView } from './Effect/compatibility/connectionNavigatorSettingsTransport.js';
export { connectionNavigatorSettingsEntry } from './Effect/state/ConnectionNavigatorSettingsEntry.js';
export { makeConnectionMetadataQuery } from './Effect/state/makeConnectionMetadataQuery.js';
export { initializeConnectionDirectory, searchDatabases } from './Effect/state/connectionDirectoryReads.js';
export * from './Effect/api/DriverCatalogApi.js';
export * from './Effect/domain/DriverCatalog.js';
export * from './Effect/compatibility/DriverCatalogBootstrap.js';
export { driverCatalogLoader } from './Effect/compatibility/driverCatalogLoader.js';
export * from './Effect/compatibility/errors/DriverCatalogCompatibilityError.js';
export * from './Effect/compatibility/errors/DriverLibraryUploadSynchronizationFailed.js';
export * from './Effect/compatibility/types/DriverCompatibility.js';
export * from './Effect/compatibility/toCompatibleDriver.js';
export * from './Effect/composition/initializeDriverCatalog.js';
export * from './Effect/composition/initializeDriverCatalogUpload.js';
export * from './Effect/state/createDriverCatalogState.js';
export * from './Effect/state/driverCatalogState.js';
export * from './Effect/state/DriverCatalogSnapshot.js';
export * from './Effect/state/DriverCatalogInputs.js';
export * from './Effect/state/errors/DriverCatalogStateError.js';
export { ConnectionOrigins } from './Effect/compatibility/ConnectionOrigins.js';
export { useConnectionOrigin } from './Effect/react/useConnectionOrigin.js';
export { useProjectConnectionOrigins } from './Effect/react/useProjectConnectionOrigins.js';
