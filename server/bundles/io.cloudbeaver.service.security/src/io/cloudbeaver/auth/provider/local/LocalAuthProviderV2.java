/*
 * DBeaver - Universal Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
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
package io.cloudbeaver.auth.provider.local;

import io.cloudbeaver.model.session.WebSession;
import org.jkiss.code.NotNull;
import org.jkiss.code.Nullable;
import org.jkiss.dbeaver.DBException;
import org.jkiss.dbeaver.model.auth.AuthPropertyEncryption;
import org.jkiss.dbeaver.model.runtime.DBRProgressMonitor;
import org.jkiss.dbeaver.model.security.SMAuthProviderCustomConfiguration;
import org.jkiss.dbeaver.model.security.SMController;
import org.jkiss.utils.CommonUtils;

import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

public class LocalAuthProviderV2 extends LocalAuthProvider {
    @NotNull
    @Override
    public String validateLocalAuth(
        @NotNull DBRProgressMonitor monitor,
        @NotNull SMController securityController,
        @Nullable SMAuthProviderCustomConfiguration providerConfig,
        @NotNull Map<String, Object> userCredentials,
        @Nullable String activeUserId
    ) throws DBException {
        // The security controller resolves the identifying credential to an active account.
        if (activeUserId == null) {
            throw new DBException("Invalid user name or password");
        }
        Map<String, Object> storedCredentials = securityController.getUserCredentials(
            activeUserId, LocalAuthProviderConstants.PROVIDER_V2_ID);
        verify(storedCredentials, CommonUtils.toString(userCredentials.get(CRED_PASSWORD), ""));
        return activeUserId;
    }

    @Nullable
    @Override
    public Object getInputUsername(@NotNull Map<String, Object> credentials) {
        return credentials.get(CRED_USER) instanceof String name ? name.toLowerCase(Locale.ROOT) : null;
    }

    public static boolean changeUserPassword(
        @NotNull WebSession webSession,
        @NotNull String oldPassword,
        @NotNull String newPassword
    ) throws DBException {
        SMController controller = webSession.getSecurityController();
        String providerId = LocalAuthProviderConstants.PROVIDER_V2_ID;
        Map<String, Object> stored = controller.getCurrentUserCredentials(providerId);
        verify(stored, oldPassword);
        Map<String, Object> updated = new LinkedHashMap<>(stored);
        updated.put(CRED_PASSWORD, newPassword);
        controller.setCurrentUserCredentials(providerId, updated);
        return true;
    }

    private static void verify(@Nullable Map<String, Object> stored, @NotNull String value) throws DBException {
        if (stored == null || !(stored.get(CRED_PASSWORD) instanceof String verifier)
            || !AuthPropertyEncryption.passwordDigest.matches(value, verifier)) {
            throw new DBException("Invalid user name or password");
        }
    }
}
