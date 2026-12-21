/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type Context, Layer } from 'effect';
import { Atom } from 'effect/reactivity';
import { AdminTeams } from '../domain/AdminTeams.js';
import { AdminUsers } from '../domain/AdminUsers.js';
import { SubjectInventoryApi } from '../domain/SubjectInventoryApi.js';

export const subjectInventoryLayer = Layer.merge(AdminTeams.layer, AdminUsers.layer).pipe(Layer.provideMerge(SubjectInventoryApi.layer));
export const subjectInventoryServices = Atom.make<Context.Context<Layer.Success<typeof subjectInventoryLayer>> | null>(null).pipe(Atom.keepAlive);
