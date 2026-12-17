/*
 * DBeaver - Universal Database Manager
 * Copyright (C) 2010-2024 DBeaver Corp and others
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

import io.cloudbeaver.auth.SMBruteForceProtected;
import io.cloudbeaver.model.session.WebSession;
import io.cloudbeaver.registry.WebAuthProviderDescriptor;
import io.cloudbeaver.registry.WebAuthProviderRegistry;
import org.jkiss.code.NotNull;
import org.jkiss.code.Nullable;
import org.jkiss.dbeaver.DBException;
import org.jkiss.dbeaver.model.auth.SMAuthProvider;
import org.jkiss.dbeaver.model.auth.SMSession;
import org.jkiss.dbeaver.model.runtime.DBRProgressMonitor;
import org.jkiss.dbeaver.model.security.SMAuthProviderCustomConfiguration;
import org.jkiss.dbeaver.model.security.SMController;
import org.jkiss.utils.CommonUtils;

import java.util.Map;

/**
 * Local auth provider
 */
public class LocalAuthProvider implements SMAuthProvider<LocalAuthSession>, SMBruteForceProtected {

    public static final String PROVIDER_ID = LocalAuthProviderConstants.PROVIDER_ID;
    public static final String CRED_USER = LocalAuthProviderConstants.CRED_USER;
    public static final String CRED_PASSWORD = LocalAuthProviderConstants.CRED_PASSWORD;
    public static final String CRED_PASSWORD_VERSION = "$passwordVersion";

    @NotNull
    @Override
    public String validateLocalAuth(@NotNull DBRProgressMonitor monitor,
                                    @NotNull SMController securityController,
                                    @NotNull SMAuthProviderCustomConfiguration providerConfig,
                                    @NotNull Map<String, Object> userCredentials,
                                    @Nullable String activeUserId) throws DBException {


        String userName = CommonUtils.toString(userCredentials.get(CRED_USER), null);

        WebAuthProviderDescriptor authProvider = WebAuthProviderRegistry.getInstance().getAuthProvider(PROVIDER_ID);
        Map<String, Object> storedCredentials = securityController.getUserCredentials(userName, authProvider.getId());
        if (storedCredentials == null) {
            throw new DBException("Invalid user name or password");
        }

        String storedPasswordHash = CommonUtils.toString(storedCredentials.get(CRED_PASSWORD), null);
        if (CommonUtils.isEmpty(storedPasswordHash)) {
            throw new DBException("User has no password (login restricted)");
        }
        String clientPassword = CommonUtils.toString(userCredentials.get(CRED_PASSWORD), null);
        if (CommonUtils.isEmpty(clientPassword)) {
            throw new DBException("No user password provided");
        }
        int version = getPasswordVersion(storedCredentials);
        if (!verifyLoginPassword(userName, clientPassword, storedPasswordHash, version)) {
            throw new DBException("Invalid user name or password");
        }
        if (version == LocalPasswordHasher.VERSION_MD5 && securityController instanceof PasswordUpdater updater
            && !updater.upgradeLocalPassword(userName, storedPasswordHash, clientPassword)) {
            // Another login may have upgraded the password, or an administrator may have reset it.
            var current = securityController.getUserCredentials(userName, PROVIDER_ID);
            if (current == null || !verifyLoginPassword(
                userName, clientPassword, CommonUtils.toString(current.get(CRED_PASSWORD)), getPasswordVersion(current)
            )) {
                throw new DBException("Invalid user name or password");
            }
        }

        return activeUserId == null ? userName : activeUserId;
    }

    private static boolean verifyLoginPassword(
        @NotNull String userName,
        @NotNull String clientPassword,
        @NotNull String storedHash,
        int version
    ) {
        // CB-5833: only login accepts a legacy hash salted with the lower-case user name.
        return LocalPasswordHasher.verifyPassword(userName, clientPassword, storedHash, version)
            || (version == LocalPasswordHasher.VERSION_MD5
                && LocalPasswordHasher.verifyPassword(userName.toLowerCase(), clientPassword, storedHash, version));
    }

    private static int getPasswordVersion(@NotNull Map<String, Object> credentials) {
        return CommonUtils.toInt(credentials.get(CRED_PASSWORD_VERSION), -1);
    }

    @Override
    public LocalAuthSession openSession(
        @NotNull DBRProgressMonitor monitor,
        @NotNull SMSession mainSession,
        @Nullable SMAuthProviderCustomConfiguration customConfiguration,
        @NotNull Map<String, Object> userCredentials
    ) throws DBException {
        String userName = CommonUtils.toString(userCredentials.get(CRED_USER));
        if (CommonUtils.isEmpty(userName)) {
            throw new DBException("Invalid user name");
        }
        return new LocalAuthSession(mainSession, userName);
    }

    @Override
    public void closeSession(@NotNull SMSession mainSession, LocalAuthSession localAuthSession) throws DBException {

    }

    @Override
    public void refreshSession(@NotNull DBRProgressMonitor monitor, @NotNull SMSession mainSession, LocalAuthSession localAuthSession) throws DBException {

    }

    @Override
    public boolean supportsOpeningSessionAsChild() {
        return false;
    }

    public static boolean changeUserPassword(@NotNull WebSession webSession, @NotNull String oldPassword, @NotNull String newPassword) throws DBException {
        String userName = webSession.getUser().getUserId();

        SMController smController = webSession.getSecurityController();
        WebAuthProviderDescriptor authProvider = WebAuthProviderRegistry.getInstance().getAuthProvider(PROVIDER_ID);
        Map<String, Object> storedCredentials = smController.getCurrentUserCredentials(authProvider.getId());
        if (CommonUtils.isEmpty(storedCredentials)) {
            throw new DBException("Invalid user name or password");
        }
        String storedPasswordHash = CommonUtils.toString(storedCredentials.get(CRED_PASSWORD), null);
        if (CommonUtils.isEmpty(storedPasswordHash)) {
            throw new DBException("User has no saved credentials");
        }
        if (CommonUtils.isEmpty(oldPassword)) {
            throw new DBException("No user password provided");
        }
        if (!LocalPasswordHasher.verifyPassword(userName, oldPassword, storedPasswordHash, getPasswordVersion(storedCredentials))) {
            throw new DBException("Invalid user name or password");
        }

        storedCredentials.remove(CRED_PASSWORD_VERSION);
        storedCredentials.put(CRED_PASSWORD, newPassword);
        smController.setCurrentUserCredentials(authProvider.getId(), storedCredentials);
        return true;
    }

    @Override
    public Object getInputUsername(@NotNull Map<String, Object> cred) {
        return cred.get("user");
    }
}
