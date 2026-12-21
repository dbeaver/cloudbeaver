/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { type NavNode, NodeManagerUtils, NODE_DATASOURCES_SEGMENT } from '@cloudbeaver/core-navigation-tree';
import { HashMap, HashSet, Option } from 'effect';
import { Atom } from 'effect/reactivity';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import type { DatabaseConnection } from '../../DatabaseConnection.js';
import { connectionReadEpoch } from './ConnectionReadStatuses.js';

interface Row {
  readonly key: IConnectionInfoParams;
  readonly value: DatabaseConnection;
  readonly order: number;
  readonly listed: boolean;
}

const empty = { rows: HashMap.empty<string, Row>(), paths: HashMap.empty<string, string>(), deleted: HashSet.empty<string>(), nextOrder: 0 };
const removalRevision = Atom.family<string, Atom.Writable<number>>(() => Atom.make(0).pipe(Atom.keepAlive));
const snapshot = Atom.make(empty).pipe(Atom.keepAlive);

export const connectionRowSnapshot = Atom.family((id: string) => Atom.make(get => Option.getOrUndefined(HashMap.get(get(snapshot).rows, id))?.value));

export function connectionKeyForNode(node: Pick<NavNode, 'projectId' | 'objectId' | 'uri'> | undefined): IConnectionInfoParams | undefined {
  if (!node?.projectId || !node.objectId || !NodeManagerUtils.isDatabaseObject(node.uri)) {
    return undefined;
  }

  return { projectId: node.projectId, connectionId: node.objectId };
}

export function connectionNodeIdentity(node: NavNode | undefined): string | null {
  const key = connectionKeyForNode(node);

  if (!node || !key) {
    return null;
  }

  const plain = NodeManagerUtils.getPlainPath(node.uri);
  const segments = plain.split('/');
  const index = segments.indexOf(key.connectionId, segments.indexOf(NODE_DATASOURCES_SEGMENT) + 1);

  if (index < 0) {
    return null;
  }

  const path = node.uri.slice(0, node.uri.length - plain.length) + segments.slice(0, index + 1).join('/');

  return JSON.stringify([key.projectId, key.connectionId, path]);
}

export const connectionForNodeSnapshot = Atom.family((identity: string | null) => {
  if (!identity) {
    return Atom.make(undefined);
  }

  const [projectId, connectionId, path] = JSON.parse(identity) as [string, string, string];
  const id = connectionRowIdentity({ projectId, connectionId });

  return Atom.make(get => {
    const { rows, paths } = get(snapshot);
    const byPath = Option.getOrUndefined(Option.flatMap(HashMap.get(paths, path), rowId => HashMap.get(rows, rowId)))?.value;

    return byPath?.projectId === projectId ? byPath : Option.getOrUndefined(HashMap.get(rows, id))?.value;
  });
});

export function cachedNodeConnection(session: EffectSession | null | undefined, node: NavNode | undefined): DatabaseConnection | undefined {
  return session?.active ? session.registry.get(connectionForNodeSnapshot(connectionNodeIdentity(node))) : undefined;
}

export const connectionDeleted = Atom.family((id: string) => Atom.make(get => HashSet.has(get(snapshot).deleted, id)));
const deletedConnections = Atom.map(snapshot, state => state.deleted);

export function subscribeConnectionRemovals(
  session: EffectSession,
  removed: (includes: (key: IConnectionInfoParams) => boolean) => void,
): () => void {
  if (!session.active) {
    return () => {};
  }

  let previous = session.registry.get(deletedConnections);

  return session.registry.subscribe(deletedConnections, current => {
    const before = previous;
    previous = current;

    if (session.active && HashSet.size(current) > 0) {
      removed(key => {
        const id = connectionRowIdentity(key);
        return HashSet.has(current, id) && !HashSet.has(before, id);
      });
    }
  });
}

const projectConnectionRevision = Atom.family<string, Atom.Writable<number>>(() => Atom.make(0).pipe(Atom.keepAlive));
export const projectConnectionChanges = Atom.family((key: string) => {
  const projectIds = JSON.parse(key) as string[];
  return Atom.make(get => [get(connectionReadEpoch), ...projectIds.map(id => get(projectConnectionRevision(id)))]);
});

export function invalidateProjectConnections(session: EffectSession, projectIds: Iterable<string>): void {
  if (session.active) {
    Atom.batch(() => {
      for (const id of new Set(projectIds)) {
        session.registry.update(projectConnectionRevision(id), revision => revision + 1);
      }
    });
  }
}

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
      deleted: HashSet.remove(current.deleted, id),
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

  captureIdentity(key: IConnectionInfoParams): () => boolean {
    const revision = removalRevision(connectionRowIdentity(key));
    const value = this.session.registry.get(revision);

    return () => this.session.active && this.session.registry.get(revision) === value;
  }

  remove(key: IConnectionInfoParams): void {
    const current = this.session.registry.get(snapshot);
    const id = connectionRowIdentity(key);
    const row = Option.getOrUndefined(HashMap.get(current.rows, id));

    this.session.registry.update(removalRevision(id), revision => revision + 1);

    if (row || !HashSet.has(current.deleted, id)) {
      const path = row?.value.nodePath;
      const paths = path && Option.getOrUndefined(HashMap.get(current.paths, path)) === id ? HashMap.remove(current.paths, path) : current.paths;
      this.session.registry.set(snapshot, { ...current, rows: HashMap.remove(current.rows, id), paths, deleted: HashSet.add(current.deleted, id) });
    }
  }

  clear(): void {
    this.session.registry.set(snapshot, empty);
  }
}
