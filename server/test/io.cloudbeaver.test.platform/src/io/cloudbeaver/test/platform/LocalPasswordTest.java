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
package io.cloudbeaver.test.platform;

import io.cloudbeaver.CloudbeaverMockTest;
import io.cloudbeaver.app.CEAppStarter;
import io.cloudbeaver.auth.provider.local.LocalAuthProvider;
import io.cloudbeaver.auth.provider.local.LocalPasswordHasher;
import io.cloudbeaver.model.config.SMControllerConfiguration;
import io.cloudbeaver.model.session.WebSession;
import io.cloudbeaver.model.user.WebUser;
import io.cloudbeaver.service.security.CBEmbeddedSecurityController;
import io.cloudbeaver.service.security.EmbeddedSecurityControllerFactory;
import org.jkiss.code.NotNull;
import org.jkiss.dbeaver.DBException;
import org.jkiss.dbeaver.model.auth.SMAuthStatus;
import org.jkiss.dbeaver.model.auth.SMCredentials;
import org.jkiss.dbeaver.model.runtime.VoidProgressMonitor;
import org.jkiss.dbeaver.model.security.SMAuthProviderCustomConfiguration;
import org.jkiss.dbeaver.model.security.user.SMUser;
import org.jkiss.utils.SecurityUtils;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.sql.SQLException;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

public class LocalPasswordTest extends CloudbeaverMockTest {
    private final String userId = "local-" + UUID.randomUUID();
    private final String password = SecurityUtils.makeDigest("old");
    private final String replacement = SecurityUtils.makeDigest("new");
    private CBEmbeddedSecurityController<?> controller;

    @BeforeEach
    public void createUser() throws DBException {
        controller = new CBEmbeddedSecurityController<>(
            CEAppStarter.getTestApp(), EmbeddedSecurityControllerFactory.getDbInstance(),
            () -> new SMCredentials("token", userId, "session", Set.of()), new SMControllerConfiguration()
        );
        controller.createUser(userId, Map.of(), true, null);
        setPassword(password);
    }

    @AfterEach
    public void deleteUser() throws DBException {
        controller.deleteUser(userId);
    }

    @Test
    public void onlySuccessfulLegacyLoginUpgradesPassword() throws Exception {
        useLegacyPassword();
        var legacy = credentials();
        assertThrows(DBException.class, () -> login(replacement));
        assertEquals(legacy, credentials());
        login(password);
        var upgraded = credentials();
        assertEquals(1, upgraded.get(LocalAuthProvider.CRED_VERSION));
        assertNotEquals(legacy.get(LocalAuthProvider.CRED_PASSWORD), upgraded.get(LocalAuthProvider.CRED_PASSWORD));
        login(password);
        assertThrows(DBException.class, () -> login(replacement));
        assertEquals(upgraded, credentials());
    }

    @Test
    public void adminResetWinsOverConcurrentUpgrade() throws Exception {
        var initial = credentials();
        assertEquals(1, initial.get(LocalAuthProvider.CRED_VERSION));
        setPassword(password);
        assertNotEquals(initial.get(LocalAuthProvider.CRED_PASSWORD), credentials().get(LocalAuthProvider.CRED_PASSWORD));
        useLegacyPassword();
        setPassword(replacement);
        assertFalse(controller.upgradeLocalPassword(userId, SecurityUtils.makeDigest(userId, password), password));
        login(replacement);
        assertThrows(DBException.class, () -> login(password));
    }

    @Test
    public void lowerCaseLegacySaltIsAcceptedOnlyAtLogin() throws Exception {
        useLegacyPassword();
        var session = Mockito.mock(WebSession.class);
        Mockito.when(session.getUser()).thenReturn(new WebUser(new SMUser(userId.toUpperCase(), true, null)));
        Mockito.when(session.getSecurityController()).thenReturn(controller);
        var legacy = credentials();
        assertThrows(DBException.class, () -> LocalAuthProvider.changeUserPassword(session, password, replacement));
        assertEquals(legacy, credentials());
        login(password);
    }

    @Test
    public void profileChangeChecksBothVersions() throws Exception {
        var session = Mockito.mock(WebSession.class);
        Mockito.when(session.getUser()).thenReturn(new WebUser(controller.getUserById(userId)));
        Mockito.when(session.getSecurityController()).thenReturn(controller);
        useLegacyPassword();
        assertThrows(DBException.class, () -> LocalAuthProvider.changeUserPassword(session, replacement, password));
        assertEquals(0, credentials().get(LocalAuthProvider.CRED_VERSION));
        assertTrue(LocalAuthProvider.changeUserPassword(session, password, replacement));
        assertEquals(1, credentials().get(LocalAuthProvider.CRED_VERSION));
        assertThrows(DBException.class, () -> LocalAuthProvider.changeUserPassword(session, password, replacement));
        assertTrue(LocalAuthProvider.changeUserPassword(session, replacement, password));
        login(password);
    }

    @Test
    public void invalidFormatDoesNotFallBackToLegacy() throws DBException {
        String legacy = SecurityUtils.makeDigest(userId, password);
        assertFalse(LocalPasswordHasher.verifyPassword(userId, password, legacy, 1));
        assertFalse(LocalPasswordHasher.verifyPassword(userId, password, legacy, 99));
        assertFalse(LocalPasswordHasher.verifyPassword(userId, password, "!", 1));
    }

    @Test
    public void interruptedHashingDoesNotChangePassword() throws DBException {
        var initial = credentials();
        String hash = (String) initial.get(LocalAuthProvider.CRED_PASSWORD);
        try {
            Thread.currentThread().interrupt();
            assertThrows(LocalPasswordHasher.HashUnavailableException.class, () -> setPassword(replacement));
            assertTrue(Thread.currentThread().isInterrupted());
            assertThrows(LocalPasswordHasher.HashUnavailableException.class, () ->
                LocalPasswordHasher.verifyPassword(userId, password, hash, LocalPasswordHasher.VERSION_ARGON2ID));
            assertTrue(Thread.currentThread().isInterrupted());
        } finally {
            Thread.interrupted();
        }
        assertEquals(initial, credentials());
        login(password);
    }

    @Test
    public void unavailableUpgradeDoesNotCountAsIncorrectPassword() throws Exception {
        useLegacyPassword();
        var busyController = Mockito.spy(controller);
        Mockito.doThrow(LocalPasswordHasher.HashUnavailableException.class)
            .when(busyController).upgradeLocalPassword(userId, SecurityUtils.makeDigest(userId, password), password);
        var result = busyController.authenticate(
            UUID.randomUUID().toString(), null, Map.of(), WebSession.CB_SESSION_TYPE,
            LocalAuthProvider.PROVIDER_ID, null,
            Map.of(LocalAuthProvider.CRED_USER, userId, LocalAuthProvider.CRED_PASSWORD, password), false
        );
        assertEquals(SMAuthStatus.ERROR, result.getAuthStatus());
        assertEquals(SMAuthStatus.EXPIRED, controller.getAuthStatus(result.getAuthAttemptId()).getAuthStatus());
        assertEquals(LocalPasswordHasher.VERSION_MD5, credentials().get(LocalAuthProvider.CRED_VERSION));
    }

    private void useLegacyPassword() throws SQLException {
        try (var connection = EmbeddedSecurityControllerFactory.getDbInstance().openConnection();
             var statement = connection.prepareStatement(
                 "UPDATE {table_prefix}CB_USER_CREDENTIALS SET CRED_VALUE=?, CRED_VERSION=0 " +
                     "WHERE USER_ID=? AND PROVIDER_ID='local' AND CRED_ID='password'")) {
            statement.setString(1, SecurityUtils.makeDigest(userId, password));
            statement.setString(2, userId);
            assertEquals(1, statement.executeUpdate());
        }
    }

    @NotNull
    private Map<String, Object> credentials() throws DBException {
        return controller.getUserCredentials(userId, LocalAuthProvider.PROVIDER_ID);
    }

    private void setPassword(@NotNull String value) throws DBException {
        controller.setUserCredentials(userId, LocalAuthProvider.PROVIDER_ID, Map.of(
            LocalAuthProvider.CRED_USER, userId, LocalAuthProvider.CRED_PASSWORD, value
        ));
    }

    private void login(@NotNull String value) throws DBException {
        new LocalAuthProvider().validateLocalAuth(
            new VoidProgressMonitor(), controller, new SMAuthProviderCustomConfiguration("local"),
            Map.of(LocalAuthProvider.CRED_USER, userId.toUpperCase(), LocalAuthProvider.CRED_PASSWORD, value), null
        );
    }
}
