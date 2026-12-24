/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
function extractDocsVersion(version: string | undefined): string | null {
  if (!version) {
    return null;
  }

  const parts = version.split('.');
  const major = parts[0];
  const minor = parts[1];

  if (!major || !minor) {
    return null;
  }

  return `${major}.${minor}`;
}

export const WEBSITE_LINKS = {
  ROOT_PAGE: 'https://dbeaver.com/',
  DOCS_PAGE: 'https://dbeaver.com/docs/cloudbeaver/',
  TEAM_EDITION_DOCS_PAGE: 'https://dbeaver.com/docs/team-edition/',
  DATA_EDITOR_DOCUMENTATION_PAGE: 'https://dbeaver.com/docs/cloudbeaver/Data-editor/',
  SQL_EDITOR_DOCUMENTATION_PAGE: 'https://dbeaver.com/docs/cloudbeaver/SQL-Editor/',
  SSL_CONFIGURATION_DOCUMENTATION_PAGE: 'https://dbeaver.com/docs/cloudbeaver/SSL-Configuration/',
  SERVER_CONFIGURATION_RESOURCE_QUOTAS_PAGE: 'https://dbeaver.com/docs/cloudbeaver/Server-configuration/#resource-quotas',
  DATABASE_NAVIGATOR_DOCUMENTATION_PAGE: 'https://dbeaver.com/docs/cloudbeaver/Database-Navigator/',
  USERS_DOCUMENTATION_PAGE: 'https://dbeaver.com/docs/cloudbeaver/Users/',
  TEAMS_DOCUMENTATION_PAGE: 'https://dbeaver.com/docs/cloudbeaver/Teams/',
  PROJECTS_DOCUMENTATION_PAGE: 'https://dbeaver.com/docs/team-edition/Projects/',
  GLOBAL_PERMISSIONS_DOCUMENTATION_PAGE: 'https://dbeaver.com/docs/cloudbeaver/Global-Permissions/',
  DRIVERS_DOCUMENTATION_PAGE: 'https://dbeaver.com/docs/cloudbeaver/Drivers-Management/',
  AUTHENTICATION_METHODS_DOCUMENTATION_PAGE: 'https://dbeaver.com/docs/cloudbeaver/Authentication-methods/',
  CLOUD_CONFIGURATION_DOCUMENTATION_PAGE: 'https://dbeaver.com/docs/cloudbeaver/Cloud-Explorer/#cloud-configuration',
  SECRET_MANAGEMENT_DOCUMENTATION_PAGE: 'https://dbeaver.com/docs/cloudbeaver/Configure-Secret-Providers/',
  AI_SETTINGS_DOCUMENTATION_PAGE: 'https://dbeaver.com/docs/cloudbeaver/AI-Assistance-settings/',
  AI_PROFILES_DOCUMENTATION_PAGE: 'https://dbeaver.com/docs/cloudbeaver/AI-Assistance-settings/#ai-profiles',
  AI_TOOLS_AND_MCP_DOCUMENTATION_PAGE: 'https://dbeaver.com/docs/cloudbeaver/AI-Tools-and-MCP/',
  LICENSE_IMPORT_DOCUMENTATION_PAGE: 'https://dbeaver.com/docs/cloudbeaver/How-to-Import-License/',
  AUDIT_LOGGING_DOCUMENTATION_PAGE: 'https://dbeaver.com/docs/cloudbeaver/Audit-Logging/',
  QUERY_MANAGER_DOCUMENTATION_PAGE: 'https://dbeaver.com/docs/cloudbeaver/Query-Manager/',
  AWS_SETTINGS_DOCUMENTATION_PAGE: 'https://dbeaver.com/docs/cloudbeaver/AWS-Settings/',
  SETTINGS_DOCUMENTATION_PAGE: 'https://dbeaver.com/docs/cloudbeaver/Settings/',
  SERVER_CONFIGURATION_DOCUMENTATION_PAGE: 'https://dbeaver.com/docs/cloudbeaver/Server-configuration-administration/',
  CONNECTION_TYPES_DOCUMENTATION_PAGE: 'https://dbeaver.com/docs/cloudbeaver/Connection-Types/',
  GLOBAL_PROFILES_DOCUMENTATION_PAGE: 'https://dbeaver.com/docs/cloudbeaver/Network-profiles/#manage-global-profiles',
  AWS_DEPLOY_UPDATE_PAGE: 'https://github.com/dbeaver/cloudbeaver-deploy?tab=readme-ov-file#updating-the-cluster',
  PROXY_CONFIGURATION_DOCUMENTATION_PAGE: 'https://dbeaver.com/docs/cloudbeaver/Proxy-Configuration/',
  API_TOKEN_DOCUMENTATION_PAGE: 'https://dbeaver.com/docs/cloudbeaver/Generate-API-access-token/',

  ENTERPRISE_BUY_PRODUCT_PAGE: 'https://dbeaver.com/products/cloudbeaver-enterprise/',
  ENTERPRISE_RELEASE_NOTES_PAGE: 'https://dbeaver.com/cloudbeaver-enterprise-release-notes/',
  TEAM_EDITION_BUY_PRODUCT_PAGE: 'https://dbeaver.com/products/team-edition/',
  TEAM_EDITION_RELEASE_NOTES_PAGE: 'https://dbeaver.com/dbeaver-team-release-notes/',
  LATEST_COMMUNITY_VERSION_PAGE: 'https://dbeaver.com/product/cloudbeaver-ce-version.json',
  TEAM_ARCHIVE: 'https://dbeaver.com/downloads-team',
  CONTACT_PAGE: 'https://dbeaver.com/contact/',

  getTeamArchiveById(id: string): string {
    return `${WEBSITE_LINKS.TEAM_ARCHIVE}/${id}`;
  },

  getProductBuyPage(distributed: boolean): string {
    if (distributed) {
      return WEBSITE_LINKS.TEAM_EDITION_BUY_PRODUCT_PAGE;
    }

    return WEBSITE_LINKS.ENTERPRISE_BUY_PRODUCT_PAGE;
  },

  getDocumentationPage(distributed: boolean, version: string | undefined): string {
    let url = distributed ? WEBSITE_LINKS.TEAM_EDITION_DOCS_PAGE : WEBSITE_LINKS.DOCS_PAGE;

    const majorMinor = extractDocsVersion(version);

    if (majorMinor) {
      url += `${majorMinor}/`;
    }

    return url;
  },
};
