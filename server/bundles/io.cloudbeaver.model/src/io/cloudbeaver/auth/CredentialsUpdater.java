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
package io.cloudbeaver.auth;

import org.jkiss.code.NotNull;
import org.jkiss.dbeaver.DBException;

import java.util.Map;

public interface CredentialsUpdater {
    String CRED_VERSION = "version";

    /** Encode and replace the complete set only if it still matches the verified storage snapshot. */
    boolean replaceCredentialsIfUnchanged(
        @NotNull String userId,
        @NotNull String providerId,
        @NotNull Map<String, Object> expectedCredentials,
        @NotNull Map<String, Object> newCredentials
    ) throws DBException;

    /** Explicit password changes may revoke sessions, unlike transparent storage upgrades. */
    default boolean changePasswordIfUnchanged(
        @NotNull String userId,
        @NotNull String providerId,
        @NotNull Map<String, Object> expectedCredentials,
        @NotNull Map<String, Object> newCredentials
    ) throws DBException {
        return replaceCredentialsIfUnchanged(userId, providerId, expectedCredentials, newCredentials);
    }
}
