<img src="https://github.com/dbeaver/cloudbeaver/wiki/images/cloudbeaver-logo.png" alt="CloudBeaver logo" align="right" width="250"/>

# CloudBeaver Community

[![CI](https://github.com/dbeaver/cloudbeaver/actions/workflows/push-pr-devel.yml/badge.svg?branch=devel)](https://github.com/dbeaver/cloudbeaver/actions/workflows/push-pr-devel.yml)
[![Codacy Badge](https://app.codacy.com/project/badge/Grade/6432d4c03ff941d0bc434b20a7f08b29)](https://app.codacy.com/gh/dbeaver/cloudbeaver/dashboard?utm_source=gh&utm_medium=referral&utm_content=&utm_campaign=Badge_grade)
[![Apache 2.0](https://img.shields.io/github/license/dbeaver/cloudbeaver.svg)](LICENSE)

Cloud Database Manager - Community Edition.  
CloudBeaver is a web server that provides a rich web interface. The server itself is a Java application, and the web part is written in TypeScript and React.  
It is free to use and open-source (licensed under [Apache 2](https://github.com/dbeaver/cloudbeaver/blob/devel/LICENSE) license).  

<a><img src="https://github.com/dbeaver/cloudbeaver/wiki/images/connection-creation-demo.png" width="400"/></a>
<img src="https://github.com/dbeaver/cloudbeaver/wiki/images/gis-demo.png" width="400"/>
<img src="https://github.com/dbeaver/cloudbeaver/wiki/images/data-transfer-demo.png" width="400"/>
<img src="https://github.com/dbeaver/cloudbeaver/wiki/images/sql-editor-demo.png" width="400"/>

## Documentation
- [GitHub WIKI](https://github.com/dbeaver/cloudbeaver/wiki)
- [Official documentation](https://dbeaver.com/docs/cloudbeaver/)

## Run in Docker

- [Official Docker repository](https://hub.docker.com/r/dbeaver/cloudbeaver)
- [Deployment instructions](https://github.com/dbeaver/cloudbeaver/wiki/CloudBeaver-Deployment)

## Demo server

You can see a live demo of CloudBeaver server here: https://demo.cloudbeaver.io  

[Database access instructions](https://github.com/dbeaver/cloudbeaver/wiki/Demo-Server)

## Changelog

### 26.3.1 2026-12-21

- AI Assistant:
  - Added a loading indicator while sending large AI Chat messages.
  - Restored AI Chat connection selection based on the active execution context instead of a saved connection preference.
- Administration:
  - Added a Users filter popover with an active-filter count, Apply and Reset actions, and adjusted administration form and table layouts.
  - Added AI model suggestions without provider credentials for supported engines.
- Authorization:
  - Restricted reverse-proxy authentication to one enabled configuration and fixed selection of the enabled provider.
  - Removed a misleading provider-type error on the first local sign-in after a server restart.
- SQL Editor:
  - Added automatic navigator refresh after DDL statements.
  - Added a notification when closing an editor with a running query; Close all leaves busy editors open and closes the remaining tabs.
  - Made Tab insert whitespace at the cursor or replace a partial single-line selection, while retaining indentation for whole-line and multiline selections.
  - Applied SQL parameter and variable preference changes without signing in again.
- Data Editor:
  - Included the initially focused cell when starting a multi-selection with Ctrl/Cmd-click.
  - Restored Generate SQL before the reset and column-pinning actions in the grid context menu.
  - Restored keyboard shortcuts for canceling Data Editor edits and executing SQL in a new result tab.
- Data transfer:
  - JSON export now writes NaN and infinite values as strings to produce valid JSON.
  - Preserved non-ASCII letters in table and column names in XML and DbUnit exports.
- Accessibility:
  - Added a visible keyboard focus indicator in the Navigator Tree.
  - Fixed keyboard removal of drivers from the Disabled Drivers list.
  - Identified sign-in and password input purposes for assistive technologies and autofill.
  - Added accessible names, screen-reader announcements, and keyboard focus for AI Chat content and query actions.
  - Added item-specific accessible names to Remove actions in Grouping configuration.
- Connectivity:
  - Added automatic idle connection closure settings to the connection form.
  - Refreshed cached navigator branches when switching between Simple and Advanced connection views.
- General:
  - Reduced the JavaScript and CSS downloaded at startup through revised application bundle splitting.
  - Removed a redundant service-worker update check during the first visit.
- Security:
  - Strengthened MySQL connection validation to prevent restricted driver settings from enabling unauthorized server-file access.
  - Restricted ClickHouse driver file-access settings to prevent unauthorized access to server files and server-side code execution.
  - Strengthened browser-origin validation for event transports to protect SQL confirmation workflows.
  - Updated ws to 8.23.2 to address GHSA-37g9-w4hg-h9qr and addressed vulnerable tar dependencies, including CVE-2026-140230 and CVE-2026-140231; the current pnpm dependency graph no longer includes tar or node-gyp.
- Databases and drivers:
  - ClickHouse:
    - Removed the obsolete legacy driver registration that caused startup errors
    - Added support for BFloat16 and Array(BFloat16) values
    - Fixed column metadata loading on servers older than 22.12
    - Fixed row counts for SELECT queries with JOIN syntax the parser cannot recognize
  - Cloudflare D1: Added driver support.
  - DuckDB: Fixed active schema detection and SQL autocompletion.
  - Firebird: Fixed procedure call generation to use only input parameters and the correct syntax for selectable and executable procedures.
  - MySQL and MariaDB: Fixed quoting of identifiers named OFFSET in generated SQL.
  - Oracle:
    - Removed extra whitespace from generated ALTER COLUMN SET NULL statements
    - Fixed schema-specific table filters being ignored when loading metadata
  - PostgreSQL:
    - Fixed SQL type names in generated DDL and table properties
    - Fixed UPDATE FROM generation for tables without a unique key
    - Fixed autocompletion after IS DISTINCT FROM
    - Fixed duplicate index definitions in generated DDL for exclusion constraints
  - SQL Server:
    - Fixed alias completion in unfinished SELECT statements inside triggers
    - Fixed column lengths in properties and DDL being read from the wrong database

### 26.3.0 2026-11-30

### Changes since 26.2.0

- AI Assistant:
  - Added image attachments to AI Chat, with drag-and-drop, clipboard paste, image previews, and support for PNG, JPEG, GIF, and WebP files.
  - Added the ability for users to configure their own API tokens for administrator-created AI profiles. Users can set, update, and reset API tokens from AI Chat and User Settings.
  - Added Ollama support for running local AI models.
  - Added support for authenticating user-created OpenAI profiles with a ChatGPT subscription via a browser or device code.
  - Added the ability to clone AI profiles with all settings and saved tokens.
  - Fixed an issue that caused AI Chat to stop responding when no database connection was selected.
- Administration:
  - Redesigned the server configuration page with separate panels for settings, security, authentication, server information, and drivers.
  - Redesigned the Users and Teams administration page with updated layouts, icons, and controls.
  - Added an ability for administrators to control which database objects will be included in AI context.
  - Added the Reset credentials on target change setting in Server configuration, enabled by default, to prevent saved credentials from being reused when a connection’s destination changes.
  - Added team membership sources to the Administration panel to help prevent unintended membership removal during provider synchronization.
  - Fixed reverse proxy login failures when the team header included groups not configured in CloudBeaver. Unknown groups are now ignored. (thanks to [@hbenali](https://github.com/hbenali))
- Authorization:
  - Added configurable LDAP attribute mappings to populate users' first and last names on first login. (thanks to [@hbenali](https://github.com/hbenali))
  - Added synchronization of mapped team memberships with authentication-provider groups at login.
  - Added the ability to change the database user password from the connection context menu when the corresponding setting is enabled in Server configuration. (thanks to [@ThomasSwinicki](https://github.com/ThomasSwinicki))
- SQL Editor:
  - Added the ability to continue SQL script execution after an error.
  - Added a SQL Editor setting in user preferences to control whether blank lines separate SQL statements.
  - Added SQL generation for multiple objects selected in the Database Navigator.
  - Fixed an issue that prevented the selected connection from being saved with a SQL script.
- Navigator:
  - Fixed an issue where folders moved using drag-and-drop were not synchronized between browser tabs.
  - Added the ability to create new folders from the context menu for the Scripts tabs.
- Accessibility:
  - Improved AI Chat accessibility by adding descriptive names for action buttons used by screen readers.
  - Fixed accessibility labels and tab structure in the navigator, SQL Editor, and menus.
  - Added the ability to copy content from the administration tables using the standard copying shortcut.
  - Added keyboard navigation for the Connection and Scripts trees, including expanding, collapsing, and opening items.
- Data Transfer:
  - Added format settings for data import in CloudBeaver, allowing users to configure how imported data is parsed and processed.
  - Added more CSV header quoting options: always, when necessary, and never.
- General:
  - The interface now maintains the personal user's view even when the user switches workstations.
  - Added the ability to delete multiple selected items at once in the Database Navigator and Scripts.
  - Redesigned the connection page: connection, authentication, database-specific, and other settings moved to vertical tabs on the left side of the page.
  - User profile tabs were moved to a vertical layout to prevent horizontal scrolling on smaller screens.
  - Fixed an issue where subfolders disappeared when another folder with the same name was created in CloudBeaver.
  - Fixed notifications for opened connections when they are moved to a folder or deleted from another CloudBeaver session.
- Databases and Drivers:
  - ClickHouse: Added the ability to rename tables from the Navigator tree.
  - Databend: Removed the connector from CloudBeaver Community due to a security risk in the driver libraries.
  - DuckDB:
    - Updated the driver to version 1.5.6.0 (thanks to [@leonardovida](https://github.com/leonardovida))
    - Added SQL LIMIT clauses to Data Editor queries to prevent excessive memory use with large tables
  - Firebird: Fixed function DDL generation to preserve parameter and return types, nullability, and SQL security mode.
  - MariaDB:
    - Updated Connector/J to version 3.5.11 to address CVE-2026-119276, CVE-2026-119281, CVE-2026-119210, and CVE-2026-119277
    - Fixed an issue where the Constraints tab could show a CHECK expression from another table
  - Oracle: Fixed missing constraint columns when "Always use DBA views" is enabled.
  - PostgreSQL:
    - Updated the JDBC driver to version 42.7.14 to address CVE-2026-107314
    - Fixed bulk imports that mishandled literal backslashes or custom CSV escape characters
    - Fixed SQL formatting for the @? Operator
    - Added partition metadata into full DDL generation for tables and schemas
    - Fixed errors when displaying curved PostGIS geometries in the Spatial data viewer
  - SQL Server: Index key columns are now displayed before INCLUDE columns in the DDL.
- Localization:
  - Expanded more of the application's translations across all supported languages.
  - Added automatic interface language selection based on browser preferences on first launch in Easy configuration, with English as the fallback.
- Security:
  - Updated the bundled Java runtime to protect TLS connections from certificates affected by the eMudhra CA key compromise.
  - Updated the bundled Java runtime to address the Java4Shell vulnerability, which could allow remote code execution (CVE-2026-114938).
  - Fixed LDAP access-filter validation to check the authenticating user's own entry rather than matching entries beneath it.
  - Disabled external SQL formatters in server mode to prevent command execution through formatter preferences.
  - Strengthened authorization checks and prevented refresh-token reuse during session renewal.
  - Fixed authorization checks to prevent users from accessing or modifying resources in shared projects without permission.
  - Restricted web-service actions in CloudBeaver configuration mode to prevent unauthorized access before server setup is complete.
  - Restricted CloudBeaver file system API access and added file name validation to prevent unauthorized file operations.
  - Fixed file uploads checking SQL editing permission instead of filesystem editing permission.
  - Fixed an authentication vulnerability in CloudBeaver by ensuring federated SSO login can only be completed in the session that initiated it.
  - Fixed an authorization vulnerability in CloudBeaver by restricting access to exported BLOB and CLOB files to the session that created them (CWE-639).
  - Fixed a high-severity vulnerability in the Google Guava library (CVE-2026-102554). The library was updated to version 33.8.0-jre.
  - Fixed a high-severity vulnerability in the Logback Core library (CVE-2026-13006). The library was updated to version 1.5.38.
  - Fixed a high-severity vulnerability in the Jetty Security library (CVE-2026-19863). The library was updated to version 12.1.13.
  - Fixed a high-severity vulnerability in the decode-uri-component library (CVE-2026-118664). The library was updated to version 0.5.1.
  - Fixed a high-severity vulnerability in the happy-dom library (CVE-2026-115895). The library was updated to version 21.0.4.
  - Fixed high-severity vulnerabilities in the Bouncy Castle library (CVE-2026-18036, CVE-2026-71891, CVE-2026-71889, CVE-2026-71888, CVE-2026-71887, CVE-2026-71886, and CVE-2026-85515). The library was updated to version 1.86.
  - Fixed one critical and three high-severity vulnerabilities in the shell-quote, source-map-js, @graphql-tools/utils, and @graphql-tools/executor-legacy-ws libraries (CVE-2026-102422, CVE-2026-93749, CVE-2026-104852, and CVE-2026-103921). The libraries were updated to versions 1.12.0, 1.2.2, 12.0.3, and 1.1.37, respectively.
  - Fixed three high-severity vulnerabilities in the @fastify/busboy and probe-image-size libraries (GHSA-x8mw-p69m-v3mx, GHSA-xjh9-v7x6-24jw, and GHSA-gjj5-9665-rwrc). The libraries were updated to versions 3.2.2 and 7.4.0, respectively.
  - Updated frontend dependencies, including Subscript, Execa, concurrently, and jest-dom, to address vulnerabilities in outdated libraries.

## Contribution

As a community-driven open-source project, we warmly welcome contributions through GitHub pull requests.

[We are happy to reward](https://dbeaver.com/help-dbeaver/) our most active contributors every major sprint.
