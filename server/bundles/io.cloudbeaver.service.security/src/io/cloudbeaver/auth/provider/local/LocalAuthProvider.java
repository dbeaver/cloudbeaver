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

import io.cloudbeaver.auth.CredentialsUpdater;
import io.cloudbeaver.auth.SMBruteForceProtected;
import io.cloudbeaver.model.session.WebSession;
import io.cloudbeaver.service.security.PasswordHasher;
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
    private static final int VERSION_MD5 = 0;
    private static final int VERSION_ARGON2ID = 1;

    @Override
    public int getCredentialsVersion() {
        return VERSION_ARGON2ID;
    }

    @NotNull
    @Override
    public String validateLocalAuth(
        @NotNull DBRProgressMonitor monitor,
        @NotNull SMController securityController,
        @NotNull SMAuthProviderCustomConfiguration providerConfig,
        @NotNull Map<String, Object> userCredentials,
        @Nullable String activeUserId
    ) throws DBException {
        String userName = CommonUtils.toString(userCredentials.get(CRED_USER), null);
        if (CommonUtils.isEmpty(userName)) {
            throw new DBException("Invalid user name or password");
        }

        Map<String, Object> storedCredentials = securityController.getUserCredentials(userName, PROVIDER_ID);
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
        if (!verifyPassword(userName, clientPassword, storedPasswordHash, version)) {
            throw new DBException("Invalid user name or password");
        }
        if (version != getCredentialsVersion()) {
            upgradeCredentials(securityController, userName, clientPassword, storedCredentials);
        }

        return activeUserId == null ? userName : activeUserId;
    }

    @NotNull
    private static Map<String, Object> credentialsWithPassword(
        @NotNull Map<String, Object> storedCredentials,
        @NotNull String password
    ) throws DBException {
        if (!(storedCredentials.get(CRED_USER) instanceof String user)) {
            throw new DBException("Invalid user name or password");
        }
        return Map.of(CRED_USER, user, CRED_PASSWORD, password);
    }

    private static void upgradeCredentials(
        @NotNull SMController securityController,
        @NotNull String userName,
        @NotNull String clientPassword,
        @NotNull Map<String, Object> storedCredentials
    ) throws DBException {
        if (!(securityController instanceof CredentialsUpdater updater)) {
            return;
        }
        var replacement = credentialsWithPassword(storedCredentials, clientPassword);
        if (updater.replaceCredentialsIfUnchanged(userName, PROVIDER_ID, storedCredentials, replacement)) {
            return;
        }
        // Another login may have upgraded the password, or an administrator may have reset it.
        var current = securityController.getUserCredentials(userName, PROVIDER_ID);
        if (current == null || !verifyPassword(
            userName, clientPassword, CommonUtils.toString(current.get(CRED_PASSWORD)), getPasswordVersion(current)
        )) {
            throw new DBException("Invalid user name or password");
        }
    }

    private static boolean verifyPassword(
        @NotNull String userName,
        @NotNull String clientPassword,
        @NotNull String storedHash,
        int version
    ) throws DBException {
        return switch (version) {
            // CB-5833: legacy hashes may use the lower-case user name as the salt.
            case VERSION_MD5 -> PasswordHasher.verifyLegacyPassword(userName, clientPassword, storedHash)
                || PasswordHasher.verifyLegacyPassword(userName.toLowerCase(), clientPassword, storedHash);
            case VERSION_ARGON2ID -> PasswordHasher.verifyArgon2Password(clientPassword, storedHash);
            default -> false;
        };
    }

    private static int getPasswordVersion(@NotNull Map<String, Object> credentials) {
        return CommonUtils.toInt(credentials.get(CredentialsUpdater.CRED_VERSION), -1);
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
        Map<String, Object> storedCredentials = smController.getCurrentUserCredentials(PROVIDER_ID);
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
        if (!verifyPassword(userName, oldPassword, storedPasswordHash, getPasswordVersion(storedCredentials))) {
            throw new DBException("Invalid user name or password");
        }

        var replacement = credentialsWithPassword(storedCredentials, newPassword);
        if (smController instanceof CredentialsUpdater updater) {
            if (!updater.replaceCredentialsIfUnchanged(userName, PROVIDER_ID, storedCredentials, replacement)) {
                throw new DBException("Invalid user name or password");
            }
        } else {
            smController.setCurrentUserCredentials(PROVIDER_ID, replacement);
        }
        return true;
    }

    @Override
    public Object getInputUsername(@NotNull Map<String, Object> cred) {
        return cred.get("user");
    }
}
