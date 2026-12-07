/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { AppAuthService, UserInfoResource } from '@cloudbeaver/core-authentication';
import type {
  ConnectionDirectory,
  ConnectionFolderEventHandler,
  ConnectionIncarnations,
  ConnectionInfoResource,
  ConnectionRetirement,
  ConnectionStateEventHandler,
  DatasourceRecoveryTarget,
  IConnectionFolderEvent,
  IConnectionInfoEvent,
} from '@cloudbeaver/core-connections';
import type { NavTreeResource } from '@cloudbeaver/core-navigation-tree';
import type {
  ProjectDirectoryState,
  ProjectIncarnations,
  ProjectInfoEventHandler,
  ProjectRef,
  ProjectRetirement,
  ProjectsService,
} from '@cloudbeaver/core-projects';
import type { ObjectSettingsEventHandler, SessionEventSource, WorkspaceConfigEventHandler } from '@cloudbeaver/core-root';
import type { Cause, Context, Effect, Scope } from 'effect';

export { IdentityActivationInvalid } from './errors/IdentityActivationInvalid.js';

export type IdentityCompatibilitySources = {
  readonly sessionEvents: Pick<SessionEventSource, 'onInit' | 'onTransportContinuity' | 'isTransportInterrupted'>;
  readonly bindDatasourceRetirement: (
    current: () => boolean,
    retire: (event: IConnectionInfoEvent) => boolean,
    recover: (target?: DatasourceRecoveryTarget) => void,
  ) => () => void;
  readonly needsDatasourceRecovery: () => boolean;
  readonly projects: ProjectsService;
  readonly projectEvents: Pick<ProjectInfoEventHandler, 'on' | 'acquireDemand'>;
  readonly connectionResource: ConnectionInfoResource;
  readonly connectionStateEvents: Pick<ConnectionStateEventHandler, 'bindRetirement'>;
  readonly workspaceEvents: Pick<WorkspaceConfigEventHandler, 'bindIngress'>;
  readonly objectSettingsEvents: Pick<ObjectSettingsEventHandler, 'bindIngress'>;
  readonly connectionDemand: Effect.Effect<unknown, never, Scope.Scope>;
  readonly connectionFolderEvents: ConnectionFolderEventHandler;
  readonly navTreeResource: NavTreeResource;
  readonly auth: AppAuthService;
  readonly userResource: UserInfoResource;
};

export type IdentityActivationImpact =
  | { readonly _tag: 'IdentityEvidenceChanged' }
  | { readonly _tag: 'ProjectRetired'; readonly retirement: ProjectRetirement; readonly connections: readonly ConnectionRetirement[] }
  | { readonly _tag: 'ConnectionRetired'; readonly retirement: ConnectionRetirement }
  | { readonly _tag: 'ActiveProjectsChanged'; readonly projectIds: readonly string[] }
  | { readonly _tag: 'ConnectionFoldersChanged'; readonly event: IConnectionFolderEvent }
  | { readonly _tag: 'DirectoryReconciled'; readonly projects: readonly ProjectRef[] };

export type IdentityActivationInput = {
  readonly sessionIncarnation: string;
  readonly projects: Context.Service.Shape<typeof ProjectIncarnations>;
  readonly connections: Context.Service.Shape<typeof ConnectionIncarnations>;
  readonly projectState: ProjectDirectoryState;
  readonly connectionDirectory: Context.Service.Shape<typeof ConnectionDirectory>;
  readonly isCurrent: () => boolean;
  readonly work: <A, E>(effect: Effect.Effect<A, E>) => Effect.Effect<A, E>;
  readonly sources: IdentityCompatibilitySources;
  readonly onImpact: (impact: IdentityActivationImpact) => boolean | void;
  readonly onFailure: (cause: Cause.Cause<unknown>) => void;
  readonly onReconciled?: () => void;
  readonly onReady: Effect.Effect<void>;
};
