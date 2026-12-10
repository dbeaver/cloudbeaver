/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { ServerSettingsService } from './Settings/ServerSettingsService.js';
import { WorkspaceConfigEventHandler } from './WorkspaceConfigEventHandler.js';
import { WindowEventsService } from './WindowEventsService.js';
import { ServerSettingsResource } from './Settings/ServerSettingsResource.js';
import { SettingsTransformationService } from './Settings/SettingsTransformationService.js';
import { ServerSettingsManagerService } from './Settings/ServerSettingsManagerService.js';
import { SessionResource } from './SessionResource.js';
import { SessionPermissionEventHandler } from './SessionPermissionEventHandler.js';
import { SessionPermissionsResource } from './SessionPermissionsResource.js';
import { SessionInfoEventHandler } from './SessionInfoEventHandler.js';
import { SessionExpireService } from './SessionExpireService.js';
import { SessionEventSource } from './SessionEventSource.js';
import { SessionExpireEventService } from './SessionExpireEventService.js';
import { SessionDataResource } from './SessionDataResource.js';
import { SessionActivityService } from './SessionActivityService.js';
import { SessionActionService } from './SessionActionService.js';
import { ServerResourceQuotasResource } from './ServerResourceQuotasResource.js';
import { ServerNodeService } from './ServerNodeService.js';
import { ServerLicenseStatusResource } from './ServerLicenseStatusResource.js';
import { ServerConfigResource } from './ServerConfigResource.js';
import { RootBootstrap } from './RootBootstrap.js';
import { ServerConfigEventHandler } from './ServerConfigEventHandler.js';
import { QuotasService } from './QuotasService.js';
import { ProductInfoResource } from './ProductInfoResource.js';
import { PermissionsService } from './PermissionsService.js';
import { NetworkStateService } from './NetworkStateService.js';
import { PasswordPolicyResource } from './PasswordPolicyResource.js';
import { FeaturesResource } from './FeaturesResource.js';
import { DefaultNavigatorSettingsResource } from './DefaultNavigatorSettingsResource.js';
import { DataSynchronizationService } from './DataSynchronization/DataSynchronizationService.js';
import { AsyncTaskInfoService } from './AsyncTask/AsyncTaskInfoService.js';
import { AsyncTaskInfoEventHandler } from './AsyncTask/AsyncTaskInfoEventHandler.js';
import { ServerDefaultSettingsService } from './Settings/ServerDefaultSettingsService.js';
import { ObjectSettingsEventHandler } from './ObjectSettingsEventHandler.js';

export default Layer.module(
  NetworkStateService,
  RootBootstrap,
  SessionExpireService,
  WindowEventsService,
  ServerNodeService,
  SessionActivityService,
  SessionExpireEventService,
  SessionDataResource,
  SessionPermissionsResource,
  ServerLicenseStatusResource,
  ServerResourceQuotasResource,
  ProductInfoResource,
  PasswordPolicyResource,
  ServerConfigResource,
  DefaultNavigatorSettingsResource,
  FeaturesResource,
  SessionResource,
  ServerSettingsResource,
  AsyncTaskInfoEventHandler,
  ServerSettingsService,
  ServerDefaultSettingsService,
  WorkspaceConfigEventHandler,
  SettingsTransformationService,
  ServerSettingsManagerService,
  SessionPermissionEventHandler,
  SessionInfoEventHandler,
  SessionEventSource,
  SessionActionService,
  ServerConfigEventHandler,
  ObjectSettingsEventHandler,
  QuotasService,
  PermissionsService,
  DataSynchronizationService,
  AsyncTaskInfoService,
);
