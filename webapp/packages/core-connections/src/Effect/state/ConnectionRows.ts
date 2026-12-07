/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { HashMap, Option } from 'effect';
import { Atom } from 'effect/reactivity';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import type { DatabaseConnection } from '../../DatabaseConnection.js';

interface Row {
  readonly key: IConnectionInfoParams;
  readonly value: DatabaseConnection;
  readonly order: number;
  readonly listed: boolean;
}

const empty = { rows: HashMap.empty<string, Row>(), paths: HashMap.empty<string, string>(), nextOrder: 0 };
const snapshot = Atom.make(empty).pipe(Atom.keepAlive);

export const connectionRowSnapshot = Atom.family((id: string) => Atom.make(get => Option.getOrUndefined(HashMap.get(get(snapshot).rows, id))?.value));

export const projectConnectionRows = Atom.family((projectIds: string) => {
  const projects = new Set(JSON.parse(projectIds) as string[]);

  return Atom.make(get =>
    Object.freeze(
      [...HashMap.values(get(snapshot).rows)]
        .filter(row => row.listed && projects.has(row.key.projectId))
        .sort((a, b) => a.order - b.order)
        .map(row => row.value),
    ),
  );
});

export function connectionRowIdentity({ projectId, connectionId }: IConnectionInfoParams): string {
  return JSON.stringify([projectId, connectionId]);
}

export class ConnectionRows {
  constructor(private readonly session: EffectSession) {}

  get entries(): Array<[IConnectionInfoParams, DatabaseConnection]> {
    const { rows } = this.session.registry.get(snapshot);
    return [...HashMap.values(rows)].sort((a, b) => a.order - b.order).map(({ key, value }) => [key, value]);
  }

  listedKeys(projects?: ReadonlySet<string>): IConnectionInfoParams[] {
    const { rows } = this.session.registry.get(snapshot);

    return [...HashMap.values(rows)]
      .filter(row => row.listed && (!projects || projects.has(row.key.projectId)))
      .sort((a, b) => a.order - b.order)
      .map(row => row.key);
  }

  find(key: IConnectionInfoParams): Row | undefined {
    return Option.getOrUndefined(HashMap.get(this.session.registry.get(snapshot).rows, connectionRowIdentity(key)));
  }

  findPath(path: string): DatabaseConnection | undefined {
    const { rows, paths } = this.session.registry.get(snapshot);
    return Option.getOrUndefined(Option.flatMap(HashMap.get(paths, path), id => HashMap.get(rows, id)))?.value;
  }

  set(key: IConnectionInfoParams, value: DatabaseConnection, visibility?: 'listed'): void {
    const current = this.session.registry.get(snapshot);
    const id = connectionRowIdentity(key);
    const previous = Option.getOrUndefined(HashMap.get(current.rows, id));
    const oldPath = previous?.value.nodePath;
    let paths = current.paths;

    if (oldPath && oldPath !== value.nodePath && Option.getOrUndefined(HashMap.get(paths, oldPath)) === id) {
      paths = HashMap.remove(paths, oldPath);
    }

    if (value.nodePath) {
      paths = HashMap.set(paths, value.nodePath, id);
    }

    const features = [...value.features];
    const supportedDataFormats = [...value.supportedDataFormats];
    Object.freeze(features);
    Object.freeze(supportedDataFormats);

    this.session.registry.set(snapshot, {
      rows: HashMap.set(current.rows, id, {
        key: previous?.key ?? Object.freeze({ ...key }),
        value: Object.freeze({ ...value, features, supportedDataFormats }),
        order: previous?.order ?? current.nextOrder,
        listed: visibility === 'listed' || previous?.listed === true,
      }),
      paths,
      nextOrder: previous ? current.nextOrder : current.nextOrder + 1,
    });
  }

  unlist(key: IConnectionInfoParams): void {
    const current = this.session.registry.get(snapshot);
    const id = connectionRowIdentity(key);
    const row = Option.getOrUndefined(HashMap.get(current.rows, id));

    if (row?.listed) {
      this.session.registry.set(snapshot, { ...current, rows: HashMap.set(current.rows, id, { ...row, listed: false }) });
    }
  }

  remove(key: IConnectionInfoParams): void {
    const current = this.session.registry.get(snapshot);
    const id = connectionRowIdentity(key);
    const row = Option.getOrUndefined(HashMap.get(current.rows, id));

    if (row) {
      const path = row.value.nodePath;
      const paths = path && Option.getOrUndefined(HashMap.get(current.paths, path)) === id ? HashMap.remove(current.paths, path) : current.paths;
      this.session.registry.set(snapshot, { ...current, rows: HashMap.remove(current.rows, id), paths });
    }
  }

  clear(): void {
    this.session.registry.set(snapshot, empty);
  }
}
