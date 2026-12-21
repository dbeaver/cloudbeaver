/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
export {
  injectable,
  ModuleRegistry,
  type IModule,
  type IServiceScope,
  type ServiceType,
  createService,
  factory,
  optional,
  proxy,
  value,
} from '@wroud/di';
export type { IServiceCollection } from '@wroud/di/types';
export type { SingleServiceType } from '@wroud/di/types';
export * from '@wroud/di/extras';
