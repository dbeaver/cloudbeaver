/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { RuleTester } from 'oxlint/plugins-dev';

import rule from './singlePluginBootstrap.js';

RuleTester.describe = describe;
RuleTester.it = it;

const root = mkdtempSync(path.join(tmpdir(), 'cloudbeaver-bootstrap-'));
after(() => rmSync(root, { recursive: true, force: true }));

const directory = path.join(root, 'packages/plugin-example/src');
const filename = path.join(directory, 'module.ts');
mkdirSync(directory, { recursive: true });
writeFileSync(path.join(directory, 'MenuService.ts'), 'export class MenuService { register(): void {} }');
writeFileSync(
  path.join(directory, 'PluginBootstrap.ts'),
  `import { MenuService as Menu } from './MenuService.js';
   export class PluginBootstrap extends Bootstrap {
     constructor(private readonly menu: Menu) { super(); }
     override register() { this.menu.register(); }
   }`,
);

const imports = `import { Bootstrap, proxy } from '@cloudbeaver/core-di';
  import { MenuService } from './MenuService.js';
  import { PluginBootstrap } from './PluginBootstrap.js';`;

const multiple = 'services.addSingleton(Bootstrap, PluginBootstrap).addSingleton(Bootstrap, proxy(MenuService));';

const ruleTester = new RuleTester({ languageOptions: { parserOptions: { lang: 'ts' } } });

ruleTester.run('single-plugin-bootstrap', rule, {
  valid: [
    { filename, code: 'ModuleRegistry.add({ configure: () => {} });' },
    { filename, code: `${imports} services.addSingleton(MenuService);` },
    { filename, code: 'services.addSingleton(IPreloadService, Preloader);' },
    { filename, code: `${imports} services.addSingleton(Bootstrap, PluginBootstrap).addSingleton(MenuService);` },
    {
      filename,
      code: `${imports}
        class Preloader { register() {} load() {} }
        services.addSingleton(Bootstrap, PluginBootstrap).addSingleton(IPreloadService, proxy(Preloader)).addSingleton(Preloader);`,
    },
    {
      filename,
      code: `${imports}
        class RegistryService { register(item: string) {} }
        class InternalService { private register() {} }
        services.addSingleton(Bootstrap, proxy(PluginBootstrap)).addSingleton(PluginBootstrap).addSingleton(RegistryService).addSingleton(InternalService);`,
    },
    { filename: '/workspace/packages/core-example/src/module.ts', code: multiple },
    { filename: '/workspace/packages/plugin-set-example/src/module.ts', code: 'import "@cloudbeaver/plugin-example/module";' },
    { filename: path.join(directory, 'example.test.ts'), code: multiple },
    {
      filename,
      code: `class Main extends Bootstrap { override load() {} }
        class SearchService { async load() {} }
        services.addSingleton(Bootstrap, Main).addSingleton(SearchService);`,
    },
  ],
  invalid: [
    {
      filename,
      code: `class ScreenService { register() {} async load() {} }
        class Main extends Bootstrap {
          constructor(private readonly screen: ScreenService) { super(); }
          override register() { this.screen.register(); }
          override load() { return this.screen.load(); }
        }
        services.addSingleton(Bootstrap, Main).addSingleton(ScreenService);`,
      errors: [{ messageId: 'serviceLoad', data: { service: 'ScreenService', bootstrap: 'Main' } }],
    },
    { filename, code: `${imports} ${multiple}`, errors: [{ messageId: 'multiple', data: { count: 2 } }] },
    {
      filename: 'C:\\workspace\\packages\\plugin-example\\src\\module.ts',
      code: `import { Bootstrap as Init } from '@cloudbeaver/core-di';
        services.addSingleton(Init, Main);
        services.addSingleton(Init, Extra);`,
      errors: [{ messageId: 'multiple', line: 3 }],
    },
    {
      filename,
      code: `${imports}
        class ExtraService extends Bootstrap { override register() {} }
        services.addSingleton(Bootstrap, PluginBootstrap).addSingleton(ExtraService);`,
      errors: [{ messageId: 'extraClass', data: { service: 'ExtraService', bootstrap: 'PluginBootstrap' } }],
    },
    {
      filename,
      code: `${imports}
        class MissingService { register() {} }
        services.addSingleton(Bootstrap, proxy(PluginBootstrap)).addSingleton(MenuService).addSingleton(MissingService);`,
      errors: [{ messageId: 'missingCall', data: { service: 'MissingService', bootstrap: 'PluginBootstrap' } }],
    },
    {
      filename,
      code: `${imports}
        class Main extends Bootstrap {
          constructor(private readonly menu: MenuService) { super(); }
          register() { /* this.menu.register(); */ }
          load() { this.menu.register(); }
        }
        services.addSingleton(Bootstrap, Main).addSingleton(MenuService);`,
      errors: [{ messageId: 'missingCall', data: { service: 'MenuService', bootstrap: 'Main' } }],
    },
  ],
});
