/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Effect } from 'effect';

export interface IVersion {
  number: string;
  date: string;
  releaseNotes: string;
}

interface ReleaseFeed {
  latestVersion?: string;
  versions?: IVersion[];
}

export type ReleaseCatalog = {
  readonly versions: readonly IVersion[];
  readonly latest: IVersion | undefined;
  readonly latestNumber: string | undefined;
  readonly get: (number: string) => IVersion | undefined;
};

function toCatalog(feed: ReleaseFeed, previous?: ReleaseCatalog): ReleaseCatalog {
  const incoming = feed.versions ? new Map(feed.versions.map(version => [version.number, version])) : undefined;
  const versions = new Map<string, IVersion>();

  for (const version of previous?.versions ?? []) {
    if (!incoming || incoming.has(version.number)) {
      versions.set(version.number, incoming?.get(version.number) ?? version);
    }
  }

  for (const [number, version] of incoming ?? []) {
    versions.set(number, version);
  }

  const latestNumber = feed.latestVersion || previous?.latestNumber;

  return {
    get versions() {
      return Array.from(versions.values());
    },
    latest: latestNumber ? versions.get(latestNumber) : undefined,
    latestNumber,
    get: number => versions.get(number),
  };
}

export function fetchReleaseCatalog(link: string | null, isAdmitted: () => boolean, previous?: ReleaseCatalog): Effect.Effect<ReleaseCatalog, Error> {
  return Effect.tryPromise({
    try: async signal => {
      if (!isAdmitted()) {
        return null;
      }

      if (!link) {
        return toCatalog({});
      }

      const response = await fetch(link, { cache: 'no-cache', signal });

      return toCatalog((await response.json()) as ReleaseFeed, previous);
    },
    catch: cause => new Error('versions_load_fail', { cause }),
  }).pipe(Effect.flatMap(catalog => (catalog ? Effect.succeed(catalog) : Effect.interrupt)));
}
