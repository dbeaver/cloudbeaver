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
import io.cloudbeaver.auth.SMAuthProviderUnavailableException;
import io.cloudbeaver.auth.provider.local.LocalAuthProvider;
import io.cloudbeaver.model.config.SMControllerConfiguration;
import io.cloudbeaver.model.session.WebSession;
import io.cloudbeaver.model.user.WebUser;
import io.cloudbeaver.registry.WebAuthProviderRegistry;
import io.cloudbeaver.service.security.CBEmbeddedSecurityController;
import io.cloudbeaver.service.security.EmbeddedSecurityControllerFactory;
import io.cloudbeaver.service.security.PasswordHasher;
import org.jkiss.code.NotNull;
import org.jkiss.dbeaver.DBException;
import org.jkiss.dbeaver.model.auth.AuthPropertyEncryption;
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
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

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
            () -> null, new SMControllerConfiguration()
        );
        controller.createUser(userId, Map.of(), true, null);
        setPassword(password);
    }

    @AfterEach
    public void deleteUser() throws DBException {
        controller.deleteUser(userId);
    }

    @Test
    public void storageEncryptionDoesNotChangeClientEncryption() {
        var provider = WebAuthProviderRegistry.getInstance().getAuthProvider(LocalAuthProvider.PROVIDER_ID);
        var profile = provider.getCredentialProfiles().getFirst();
        var passwordProperty = profile.getCredentialParameter(LocalAuthProvider.CRED_PASSWORD);
        assertEquals(AuthPropertyEncryption.hash, passwordProperty.getEncryption());
        assertEquals(AuthPropertyEncryption.argon2id, passwordProperty.getStorageEncryption());
        assertNull(profile.getCredentialParameter(LocalAuthProvider.CRED_USER).getStorageEncryption());
        assertEquals(1, provider.getInstance().getCredentialsVersion());
    }

    @Test
    public void verifiesArgon2HashWrittenBeforeMovingHashingToTheModel() throws DBException {
        String stored = "l1M9rk068UR1ZlltrZS+HkX7FMdpYxkd+OskCaCUZhR4M49rMPZRSuMD3n0ZzaIJ";
        assertTrue(PasswordHasher.verifyArgon2Password("0123456789abcdef0123456789abcdef", stored));
        assertFalse(PasswordHasher.verifyArgon2Password(replacement, stored));
    }

    @Test
    public void savingLocalCredentialsIgnoresClientVersionAndUnknownFields() throws DBException {
        controller.setUserCredentials(userId, LocalAuthProvider.PROVIDER_ID, Map.of(
            LocalAuthProvider.CRED_USER, userId,
            LocalAuthProvider.CRED_PASSWORD, password,
            "version", 0,
            "unknown", "ignored"
        ));
        var restored = credentials();
        assertEquals(Set.of("user", "password", "version"), restored.keySet());
        assertEquals(userId, restored.get(LocalAuthProvider.CRED_USER));
        assertEquals(1, restored.get("version"));
        assertNotEquals(password, restored.get(LocalAuthProvider.CRED_PASSWORD));
    }

    @Test
    public void onlyProviderManagedCredentialsSupportVersionedUpdates() throws DBException {
        Map<String, Object> values = Map.of("user", userId);
        controller.setUserCredentials(userId, "reverseProxy", values);
        assertEquals(Map.of("user", userId, "version", 0), controller.getUserCredentials(userId, "reverseProxy"));
        assertThrows(DBException.class, () -> controller.replaceCredentialsIfUnchanged(userId, "reverseProxy", values, values));
        for (String provider : Set.of("reverseProxy", LocalAuthProvider.PROVIDER_ID)) {
            var stored = controller.getUserCredentials(userId, provider);
            assertThrows(DBException.class, () -> controller.replaceCredentialsIfUnchanged(
                userId, provider, stored, Map.of("user", "other", "password", password)
            ));
            assertEquals(userId, controller.getUserCredentials(userId, provider).get("user"));
        }
    }

    @Test
    public void onlySuccessfulLegacyLoginUpgradesPassword() throws Exception {
        var existingSession = authenticatedController(password);
        useLegacyPassword();
        var legacy = credentials();
        assertEquals(0, legacy.get("version"));
        assertThrows(DBException.class, () -> login(replacement));
        assertEquals(legacy, credentials());
        assertStoredVersion(0);
        login(password);
        existingSession.getTokenPermissions();
        var upgraded = credentials();
        assertEquals(1, upgraded.get("version"));
        assertStoredVersion(1);
        assertNotEquals(legacy.get(LocalAuthProvider.CRED_PASSWORD), upgraded.get(LocalAuthProvider.CRED_PASSWORD));
        login(password);
        assertThrows(DBException.class, () -> login(replacement));
        assertEquals(upgraded, credentials());
    }

    @Test
    public void adminResetWinsOverConcurrentUpgrade() throws Exception {
        var initial = credentials();
        assertEquals(1, initial.get("version"));
        assertStoredVersion(1);
        setPassword(password);
        assertNotEquals(initial.get(LocalAuthProvider.CRED_PASSWORD), credentials().get(LocalAuthProvider.CRED_PASSWORD));
        useLegacyPassword();
        var legacy = credentials();
        setPassword(replacement);
        assertFalse(controller.replaceCredentialsIfUnchanged(
            userId, LocalAuthProvider.PROVIDER_ID, legacy, Map.of("user", userId, "password", password)
        ));
        login(replacement);
        assertThrows(DBException.class, () -> login(password));
    }

    @Test
    public void onlyOneWriterCanReplaceTheSameSnapshot() throws Exception {
        var expected = credentials();
        var barrier = new CyclicBarrier(2);
        String other = SecurityUtils.makeDigest("other");
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(() -> {
                barrier.await(2, TimeUnit.SECONDS);
                return controller.replaceCredentialsIfUnchanged(
                    userId, LocalAuthProvider.PROVIDER_ID, expected, Map.of("user", userId, "password", replacement)
                );
            });
            var second = pool.submit(() -> {
                barrier.await(2, TimeUnit.SECONDS);
                return controller.replaceCredentialsIfUnchanged(
                    userId, LocalAuthProvider.PROVIDER_ID, expected, Map.of("user", userId, "password", other)
                );
            });
            boolean firstWon = first.get(3, TimeUnit.SECONDS);
            assertNotEquals(firstWon, second.get(3, TimeUnit.SECONDS));
            login(firstWon ? replacement : other);
            assertThrows(DBException.class, () -> login(firstWon ? other : replacement));
        }
    }

    @Test
    public void profileChangeCannotOverwriteResetAtSameVersion() throws DBException {
        var session = Mockito.mock(WebSession.class);
        var staleController = Mockito.spy(authenticatedController(password));
        Mockito.when(session.getUser()).thenReturn(new WebUser(controller.getUserById(userId)));
        Mockito.when(session.getSecurityController()).thenReturn(staleController);
        Mockito.doReturn(credentials()).when(staleController).getCurrentUserCredentials(LocalAuthProvider.PROVIDER_ID);
        setPassword(replacement);
        var reset = credentials();
        assertThrows(DBException.class, () -> LocalAuthProvider.changeUserPassword(session, password, password));
        assertEquals(reset, credentials());
        login(replacement);
    }

    @Test
    public void deletedCredentialsCannotBeRecreatedByStaleLogin() throws DBException {
        var expected = credentials();
        controller.deleteUserCredentials(userId, LocalAuthProvider.PROVIDER_ID);
        assertFalse(controller.replaceCredentialsIfUnchanged(
            userId, LocalAuthProvider.PROVIDER_ID, expected, Map.of("user", userId, "password", password)
        ));
        assertTrue(credentials().isEmpty());
    }

    @Test
    public void profileChangeAcceptsLowerCaseLegacySalt() throws Exception {
        var current = authenticatedController(password);
        useLegacyPassword();
        var session = Mockito.mock(WebSession.class);
        Mockito.when(session.getUser()).thenReturn(new WebUser(new SMUser(userId.toUpperCase(), true, null)));
        Mockito.when(session.getSecurityController()).thenReturn(current);
        assertTrue(LocalAuthProvider.changeUserPassword(session, password, replacement));
        assertStoredVersion(1);
        login(replacement);
        assertThrows(DBException.class, () -> login(password));
    }

    @Test
    public void profileChangeChecksLegacyPasswordAndRevokesSession() throws Exception {
        var current = authenticatedController(password);
        var session = Mockito.mock(WebSession.class);
        Mockito.when(session.getUser()).thenReturn(new WebUser(controller.getUserById(userId)));
        Mockito.when(session.getSecurityController()).thenReturn(current);
        useLegacyPassword();
        assertThrows(DBException.class, () -> LocalAuthProvider.changeUserPassword(session, replacement, password));
        assertEquals(0, credentials().get("version"));
        assertTrue(LocalAuthProvider.changeUserPassword(session, password, replacement));
        assertEquals(1, credentials().get("version"));
        assertStoredVersion(1);
        assertThrows(DBException.class, () -> LocalAuthProvider.changeUserPassword(session, password, replacement));
        assertThrows(DBException.class, () -> LocalAuthProvider.changeUserPassword(session, replacement, password));
        login(replacement);
    }

    @Test
    public void profileChangeChecksCurrentPassword() throws DBException {
        var current = authenticatedController(password);
        var session = Mockito.mock(WebSession.class);
        Mockito.when(session.getUser()).thenReturn(new WebUser(controller.getUserById(userId)));
        Mockito.when(session.getSecurityController()).thenReturn(current);
        assertThrows(DBException.class, () -> LocalAuthProvider.changeUserPassword(session, replacement, password));
        assertTrue(LocalAuthProvider.changeUserPassword(session, password, replacement));
        login(replacement);
    }

    @Test
    public void invalidFormatDoesNotFallBackToLegacy() throws Exception {
        useLegacyPassword();
        try (var connection = EmbeddedSecurityControllerFactory.getDbInstance().openConnection();
             var statement = connection.prepareStatement(
                 "UPDATE {table_prefix}CB_USER_CREDENTIALS SET CRED_VERSION=? WHERE USER_ID=? AND PROVIDER_ID='local'")) {
            statement.setString(2, userId);
            for (int version : new int[]{1, 99}) {
                statement.setInt(1, version);
                assertEquals(2, statement.executeUpdate());
                assertThrows(DBException.class, () -> login(password));
                assertStoredVersion(version);
            }
        }
        assertFalse(PasswordHasher.verifyArgon2Password(password, "!"));
    }

    @Test
    public void controllerReturnsStoredVersionWithoutInterpretingIt() throws SQLException, DBException {
        try (var connection = EmbeddedSecurityControllerFactory.getDbInstance().openConnection();
             var statement = connection.prepareStatement(
                 "UPDATE {table_prefix}CB_USER_CREDENTIALS SET CRED_VERSION=42 WHERE USER_ID=? AND PROVIDER_ID='local'")) {
            statement.setString(1, userId);
            assertEquals(2, statement.executeUpdate());
        }
        assertEquals(42, credentials().get("version"));
        assertThrows(DBException.class, () -> login(password));
    }

    @Test
    public void interruptedHashingDoesNotChangePassword() throws DBException {
        var initial = credentials();
        String hash = (String) initial.get(LocalAuthProvider.CRED_PASSWORD);
        try {
            Thread.currentThread().interrupt();
            assertThrows(SMAuthProviderUnavailableException.class, () -> setPassword(replacement));
            assertTrue(Thread.currentThread().isInterrupted());
            assertThrows(SMAuthProviderUnavailableException.class, () ->
                PasswordHasher.verifyArgon2Password(password, hash));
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
        var legacy = credentials();
        Mockito.doThrow(new SMAuthProviderUnavailableException("Provider busy"))
            .when(busyController).replaceCredentialsIfUnchanged(
                Mockito.eq(userId), Mockito.eq(LocalAuthProvider.PROVIDER_ID),
                Mockito.eq(legacy), Mockito.anyMap()
            );
        var result = busyController.authenticate(
            UUID.randomUUID().toString(), null, Map.of(), WebSession.CB_SESSION_TYPE,
            LocalAuthProvider.PROVIDER_ID, null,
            Map.of(LocalAuthProvider.CRED_USER, userId, LocalAuthProvider.CRED_PASSWORD, password), false
        );
        assertEquals(SMAuthStatus.ERROR, result.getAuthStatus());
        assertEquals(SMAuthStatus.EXPIRED, controller.getAuthStatus(result.getAuthAttemptId()).getAuthStatus());
        assertEquals(0, credentials().get("version"));
    }

    private void assertStoredVersion(int version) throws SQLException {
        try (var connection = EmbeddedSecurityControllerFactory.getDbInstance().openConnection();
             var statement = connection.prepareStatement(
                 "SELECT CRED_ID, CRED_VERSION FROM {table_prefix}CB_USER_CREDENTIALS WHERE USER_ID=? AND PROVIDER_ID='local'")) {
            statement.setString(1, userId);
            try (var rows = statement.executeQuery()) {
                Map<String, Integer> versions = new HashMap<>();
                while (rows.next()) {
                    versions.put(rows.getString(1), rows.getInt(2));
                }
                assertEquals(Map.of("user", version, "password", version), versions);
            }
        }
    }

    private void useLegacyPassword() throws SQLException {
        try (var connection = EmbeddedSecurityControllerFactory.getDbInstance().openConnection();
             var statement = connection.prepareStatement(
                 "UPDATE {table_prefix}CB_USER_CREDENTIALS SET CRED_VERSION=0, " +
                     "CRED_VALUE=CASE WHEN CRED_ID='password' THEN ? ELSE CRED_VALUE END " +
                     "WHERE USER_ID=? AND PROVIDER_ID='local'")) {
            statement.setString(1, SecurityUtils.makeDigest(userId, password));
            statement.setString(2, userId);
            assertEquals(2, statement.executeUpdate());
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

    @NotNull
    private CBEmbeddedSecurityController<?> authenticatedController(@NotNull String value) throws DBException {
        String sessionId = UUID.randomUUID().toString();
        var auth = controller.authenticate(
            sessionId, null, Map.of(), WebSession.CB_SESSION_TYPE, LocalAuthProvider.PROVIDER_ID, null,
            Map.of(LocalAuthProvider.CRED_USER, userId, LocalAuthProvider.CRED_PASSWORD, value), false
        );
        assertEquals(SMAuthStatus.SUCCESS, auth.getAuthStatus());
        return new CBEmbeddedSecurityController<>(
            CEAppStarter.getTestApp(), EmbeddedSecurityControllerFactory.getDbInstance(),
            () -> new SMCredentials(auth.getSmAccessToken(), userId, sessionId, Set.of()), new SMControllerConfiguration()
        );
    }

    private void login(@NotNull String value) throws DBException {
        new LocalAuthProvider().validateLocalAuth(
            new VoidProgressMonitor(), controller, new SMAuthProviderCustomConfiguration("local"),
            Map.of(LocalAuthProvider.CRED_USER, userId.toUpperCase(), LocalAuthProvider.CRED_PASSWORD, value), null
        );
    }
}
