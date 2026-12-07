/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import './module.js';
export { toLegacyDatabaseObject, toLegacyNavigationNodeInfo } from './Navigation/compatibility/toLegacyNavigationNodeInfo.js';
export type { NavigationListingDirectory } from './Navigation/compatibility/NavigationListingDirectory.js';
export { openNavigationObjectWindow, type ScopedNavigationBranch } from './Navigation/compatibility/ScopedNavigationBranch.js';
export { ScopedNavigationNode } from './Navigation/compatibility/ScopedNavigationNode.js';
export { toLegacyNavigationEntity } from './Navigation/compatibility/toLegacyNavigationEntity.js';
export { navigationParentPaths } from './Navigation/compatibility/navigationParentPaths.js';
export * from './NAVIGATION_TREE_SETTINGS_GROUP.js';
export * from './NavTreeSettingsService.js';

export * from './Navigation/api/NavigationApi.js';
export type { NavigationFilterEditor, NavigationFilterSubmission } from './Navigation/compatibility/NavigationFilterSubmission.js';
export * from './Navigation/domain/NavigationChanges.js';
export * from './Navigation/domain/NavigationCommandImpact.js';
export * from './Navigation/domain/NavigationCommands.js';
export * from './Navigation/domain/NavigationWriteLanes.js';
export type {
  NavigationNodeRef,
  NavigationPartitionKey,
  NavigationIdentityRead,
  NavigationIdentityResolution,
  NavigationIdentityProof,
} from './Navigation/domain/NavigationIdentity.js';
export * from './Navigation/domain/NavigationRead.js';
export { initializeNavigation } from './Navigation/composition/initializeNavigation.js';
export { NavigationCommandScope } from './Navigation/domain/NavigationCommandScope.js';
export { navigationChangesLayer } from './Navigation/composition/navigationChangesLayer.js';
export { navigationBindings, type NavigationBindings } from './Navigation/state/navigationBindings.js';
export * from './Navigation/state/navigationPresentation.js';
export { navigationWritePending } from './Navigation/state/navigationWriteActivity.js';
export * from './Navigation/domain/errors/NavigationCommandIndeterminate.js';
export * from './Navigation/domain/errors/NavigationCommandRejected.js';
export * from './Navigation/domain/errors/NavigationDeleteFailed.js';
export * from './Navigation/domain/errors/NavigationIncompleteSelection.js';
export * from './Navigation/domain/errors/NavigationInvalidCommand.js';
export * from './Navigation/domain/errors/NavigationInvalidNodeResponse.js';
export * from './Navigation/domain/errors/NavigationInvalidPage.js';
export * from './Navigation/domain/errors/NavigationSynchronizationFailed.js';
export { createNavigationState } from './Navigation/state/createNavigationState.js';
export type {
  NavigationState,
  NavigationOwnedWork,
  NavigationStateOptions,
  NavigationInvalidation,
  NavigationReadView,
  NavigationQueryError,
  NavigationQueryLease,
} from './Navigation/state/createNavigationState.js';
export type { NavigationQueryKey } from './Navigation/state/NavigationKey.js';
export { navigationNode, navigationPartition } from './Navigation/state/NavigationKey.js';
export type {
  NavigationEntity,
  NavigationField,
  NavigationPage,
  NavigationReadRecord,
  NavigationSnapshot,
} from './Navigation/state/NavigationSnapshot.js';
export { NavigationStateError } from './Navigation/state/errors/NavigationStateError.js';
export { NavigationReadDenied } from './Navigation/state/errors/NavigationReadDenied.js';
export type { NavigationChildrenWindow } from './Navigation/state/navigationChildrenWindow.js';
export type { NavigationWindow, NavigationWindowView } from './Navigation/state/NavigationWindow.js';

export * from './NodesManager/extensions/IObjectNavNodeProvider.js';
export * from './NodesManager/DATA_CONTEXT_ACTIVE_NODE.js';
export * from './NodesManager/DATA_CONTEXT_NAV_NODE.js';
export * from './NodesManager/DATA_CONTEXT_NAV_NODE_ID.js';
export * from './NodesManager/DATA_CONTEXT_NAV_NODES.js';
export * from './NodesManager/navigationNodeLabels.js';
export * from './NodesManager/NavNodeManagerService.js';
export * from './NodesManager/NavTreeResource.js';
export * from './NodesManager/NodeManagerUtils.js';
export * from './NodesManager/navNodeMoveContext.js';
export * from './NodesManager/getNodesFromContext.js';
export * from './NodesManager/NAV_NODE_TYPE_FOLDER.js';
export * from './NodesManager/NAV_NODE_TYPE_ROOT.js';
export * from './NodesManager/isConnectionFolder.js';
export * from './NodesManager/isProjectNode.js';

export * from './NodesManager/ENodeFeature.js';
export * from './NodesManager/EObjectFeature.js';
export * from './NodesManager/INodeActions.js';

export * from './NodesManager/NodeManagerUtils.js';
export * from './NodesManager/EntityTypes.js';
export * from './NodesManager/ProjectsNavNodeService.js';
