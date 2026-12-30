/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

export function scanCloudbeaverDeps(packagePath: string): string[] {
  return scanProductDependencies(packagePath).directories;
}

export function scanProductDependencies(packagePath: string): { directories: string[]; platformIconModules: string[] } {
  const platformIconModules = new Set<string>();
  const seen = new Set<string>();
  const pending = [fs.realpathSync(packagePath)];

  for (const manifest of pending) {
    if (seen.has(manifest)) {
      continue;
    }

    seen.add(manifest);

    const { dependencies, peerDependencies, platformIconModules: modules = [] } = JSON.parse(fs.readFileSync(manifest, 'utf8'));
    const require = createRequire(manifest);

    for (const module of modules) {
      platformIconModules.add(module);
    }

    for (const name of Object.keys({ ...dependencies, ...peerDependencies })) {
      if (!name.startsWith('@cloudbeaver/')) {
        continue;
      }

      // Some packages do not export package.json, and their entry point may not be built yet.
      const dependencyManifest = require.resolve
        .paths(name)
        ?.map(directory => path.join(directory, name, 'package.json'))
        .find(candidate => fs.existsSync(candidate));

      if (!dependencyManifest) {
        throw new Error(`Could not find ${name} from ${manifest}`);
      }

      pending.push(fs.realpathSync(dependencyManifest));
    }
  }

  return {
    directories: Array.from(seen, manifest => path.dirname(manifest)),
    platformIconModules: Array.from(platformIconModules).sort(),
  };
}
