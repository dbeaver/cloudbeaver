/*
 * DBeaver - Universal Database Manager
 * Copyright (C) 2010-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package io.cloudbeaver.service.auth;

interface RPConstants {
    String PARAM_LOGOUT_URL = "logout-url";
    String PARAM_USER = "user-header";
    String PARAM_TEAM = "team-header";
    String PARAM_FIRST_NAME = "first-name-header";
    String PARAM_LAST_NAME = "last-name-header";
    String PARAM_FULL_NAME = "full-name-header";
    String PARAM_ROLE_NAME = "role-header";
    String PARAM_TEAM_DELIMITER = "team-delimiter";
    String PARAM_TRUSTED_PROXY_ADDRESSES = "trusted-proxy-addresses";
}
