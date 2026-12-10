/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { NavNodeExtensionsService } from './NavTree/NavNodeExtensionsService.js';
import { DBDriverResource } from './DBDriverResource.js';
import { DatabaseAuthModelsResource } from './DatabaseAuthModelsResource.js';
import { ContainerResource } from './ContainerResource.js';
import { ConnectionToolsResource } from './ConnectionToolsResource.js';
import { ConnectionsSettingsService } from './ConnectionsSettingsService.js';
import { ConnectionStateEventHandler } from './ConnectionStateEventHandler.js';
import { ConnectionsManagerService } from './ConnectionsManagerService.js';
import { ConnectionsLocaleService } from './ConnectionsLocaleService.js';
import { ConnectionPublicSecretsResource } from './ConnectionPublicSecretsResource.js';
import { ConnectionInfoResource } from './ConnectionInfoResource.js';
import { ConnectionInfoProviderPropertiesResource } from './ConnectionInfoProviderPropertiesResource.js';
import { ConnectionInfoPropertiesResource } from './ConnectionInfoPropertiesResource.js';
import { ConnectionInfoOriginResource } from './ConnectionInfoOriginResource.js';
import { ConnectionInfoOriginDetailsResource } from './ConnectionInfoOriginDetailsResource.js';
import { ConnectionInfoNetworkHandlersResource } from './ConnectionInfoNetworkHandlersResource.js';
import { ConnectionInfoExternalNetworkHandlersService } from './ConnectionInfoExternalNetworkHandlersService.js';
import { ConnectionInfoAuthPropertiesResource } from './ConnectionInfoAuthPropertiesResource.js';
import { ConnectionInfoEventHandler } from './ConnectionInfoEventHandler.js';
import { ConnectionInfoCustomOptionsResource } from './ConnectionInfoCustomOptionsResource.js';
import { ConnectionFolderResource } from './ConnectionFolderResource.js';
import { ConnectionExecutionContextService } from './ConnectionExecutionContext/ConnectionExecutionContextService.js';
import { ConnectionFolderEventHandler } from './ConnectionFolderEventHandler.js';
import { ConnectionExecutionContextResource } from './ConnectionExecutionContext/ConnectionExecutionContextResource.js';
import { ConnectionDialectResource } from './ConnectionDialectResource.js';
import { DBDriverExpertSettingsResource } from './DBDriverExpertSettingsResource.js';
import { ConnectionTypeService } from './ConnectionType/ConnectionTypeService.js';
import { ConnectionTypeResource } from './ConnectionType/ConnectionTypeResource.js';

export default Layer.module(
  ConnectionsLocaleService,
  ConnectionsSettingsService,
  ConnectionDialectResource,
  DBDriverResource,
  DatabaseAuthModelsResource,
  ContainerResource,
  ConnectionToolsResource,
  ConnectionPublicSecretsResource,
  ConnectionInfoResource,
  ConnectionInfoProviderPropertiesResource,
  ConnectionInfoPropertiesResource,
  ConnectionInfoOriginResource,
  ConnectionInfoOriginDetailsResource,
  ConnectionInfoNetworkHandlersResource,
  ConnectionInfoAuthPropertiesResource,
  ConnectionInfoCustomOptionsResource,
  ConnectionFolderResource,
  ConnectionExecutionContextResource,
  DBDriverExpertSettingsResource,
  ConnectionTypeResource,
  NavNodeExtensionsService,
  ConnectionStateEventHandler,
  ConnectionsManagerService,
  ConnectionInfoExternalNetworkHandlersService,
  ConnectionInfoEventHandler,
  ConnectionExecutionContextService,
  ConnectionFolderEventHandler,
  ConnectionTypeService,
);
