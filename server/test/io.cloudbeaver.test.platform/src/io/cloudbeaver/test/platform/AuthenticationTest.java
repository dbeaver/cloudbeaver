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
import io.cloudbeaver.auth.SMTokenCredentialProvider;
import io.cloudbeaver.auth.provider.local.LocalAuthProvider;
import io.cloudbeaver.auth.provider.rp.RPAuthProvider;
import io.cloudbeaver.model.WebAsyncTaskInfo;
import io.cloudbeaver.model.config.CBAppConfig;
import io.cloudbeaver.model.session.WebSession;
import io.cloudbeaver.registry.WebAuthProviderDescriptor;
import io.cloudbeaver.service.auth.WebAsyncAuthJob;
import io.cloudbeaver.test.WebGQLClient;
import org.eclipse.core.runtime.Platform;
import org.jkiss.code.NotNull;
import org.jkiss.dbeaver.DBException;
import org.jkiss.dbeaver.Log;
import org.jkiss.dbeaver.model.auth.SMAuthStatus;
import org.jkiss.dbeaver.model.data.json.JSONUtils;
import org.jkiss.dbeaver.model.security.SMAuthProviderCustomConfiguration;
import org.jkiss.utils.SecurityUtils;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.stream.Collectors;

public class AuthenticationTest extends CloudbeaverMockTest {
    private static final String TEST_UI_SETTING = "authenticationTest";
    private static final int MAX_UI_SETTINGS_BYTES = 64000;
    private static final String GQL_UPDATE_LOCAL_CREDENTIALS = """
        query changePassword($oldPassword: String!, $newPassword: String!) {
          result: authChangeLocalPassword(oldPassword: $oldPassword, newPassword: $newPassword)
        }""";
    private static final String GQL_OPEN_SESSION = """
        mutation openSession($defaultLocale: String) {
          result: openSession(defaultLocale: $defaultLocale) {
            valid
          }
        }""";
    private static final String GQL_ACTIVE_USER = """
        query activeUser {
          result: activeUser {
            userId
          }
        }""";
    private static final String GQL_SESSION_LOG = """
        query readSessionLog {
          result: readSessionLog(clearEntries: true) {
            type
            message
          }
        }""";
    private static final String GQL_AUTH_LOGOUT = """
        query authLogoutExtended($provider: ID, $configuration: ID) {
          result: authLogoutExtended(provider: $provider, configuration: $configuration) {
            redirectLinks {
              url
              sameTabRedirect
            }
          }
        }""";
    private static final String GQL_ACTIVE_USER_CONFIGURATION = """
        query activeUserConfiguration {
          result: activeUser {
            userConfiguration
          }
        }""";
    private static final String GQL_UPDATE_USER_CONFIGURATION = """
        mutation updateUserConfiguration($configuration: Object!) {
          result: authSetUserConfiguration(configuration: $configuration)
        }""";
    private static final String GQL_CREATE_USER = """
        query createUser($userId: ID!, $enabled: Boolean!, $authRole: String) {
          result: createUser(userId: $userId, enabled: $enabled, authRole: $authRole) { userId }
        }""";
    private static final String GQL_DELETE_USER = """
        query deleteUser($userId: ID!) {
          result: deleteUser(userId: $userId)
        }""";
    private static final String GQL_SET_USER_CREDENTIALS = """
        query setUserCredentials($userId: ID!, $providerId: ID!, $credentials: Object!) {
          result: setUserCredentials(userId: $userId, providerId: $providerId, credentials: $credentials)
        }""";

    @Test
    public void testLegacyAuthUpdateStatusIsUnavailable() throws Exception {
        WebGQLClient client = CEAppStarter.createClient();
        client.sendQuery(GQL_OPEN_SESSION, null);
        Map<String, Object> activeUser = client.sendQuery(GQL_ACTIVE_USER, null);

        DBException error = Assertions.assertThrows(DBException.class, () -> client.sendQuery(
            "query { result: authUpdateStatus(authId: \"foreign-auth-attempt\") { authStatus } }", null
        ));

        Assertions.assertTrue(error.getMessage().contains("authUpdateStatus"));
        Assertions.assertTrue(error.getMessage().contains("FieldUndefined"));
        Assertions.assertEquals(activeUser, client.sendQuery(GQL_ACTIVE_USER, null));
    }

    @Test
    public void testFederatedAuthTaskCannotBeReadFromAnotherSession() throws Exception {
        WebGQLClient ownerClient = CEAppStarter.createClient();
        ownerClient.sendQuery(GQL_OPEN_SESSION, null);
        WebSession ownerSession = (WebSession) CEAppStarter.getTestApp().getSessionManager()
            .getSession(ownerClient.getSessionIdCookie());
        WebAsyncTaskInfo task = ownerSession.createAsyncTask("Federated authentication test");
        WebAsyncAuthJob job = new WebAsyncAuthJob("SSO", "test-auth-attempt", false);
        job.setAuthResult(List.of());
        task.setJob(job);

        WebGQLClient otherClient = CEAppStarter.createClient();
        otherClient.sendQuery(GQL_OPEN_SESSION, null);
        Map<String, Object> activeUser = otherClient.sendQuery(GQL_ACTIVE_USER, null);
        String query = """
            query federatedAuthTaskResult($taskId: String!) {
              result: federatedAuthTaskResult(taskId: $taskId) {
                userTokens { authProvider }
              }
            }""";
        Map<String, Object> variables = Map.of("taskId", task.getId());

        Assertions.assertThrows(DBException.class, () -> otherClient.sendQuery("""
            mutation asyncTaskInfo($taskId: String!) {
              result: asyncTaskInfo(id: $taskId, removeOnFinish: true) { id running }
            }""", variables));
        Assertions.assertThrows(DBException.class, () -> otherClient.sendQuery(query, variables));
        Assertions.assertEquals(activeUser, otherClient.sendQuery(GQL_ACTIVE_USER, null));
        Assertions.assertSame(task, ownerSession.asyncTaskStatus(task.getId(), false));
        Map<String, Object> result = ownerClient.sendQuery(query, variables);
        Assertions.assertEquals(List.of(), result.get("userTokens"));
    }

    @Test
    public void testLoginUser() throws Exception {
        WebGQLClient client = CEAppStarter.createClient();
        Map<String, Object> authInfo = CEAppStarter.authenticateTestUser(client);
        Assertions.assertEquals(SMAuthStatus.SUCCESS.name(), JSONUtils.getString(authInfo, "authStatus"));
    }

    @Test
    public void testLocalProviderFederationCheckDoesNotLogTypeMismatch() {
        var configuration = Arrays.stream(
                Platform.getExtensionRegistry().getConfigurationElementsFor(WebAuthProviderDescriptor.EXTENSION_ID)
            )
            .filter(element -> LocalAuthProvider.PROVIDER_ID.equals(element.getAttribute("id")))
            .findFirst()
            .orElseThrow();
        var descriptor = new WebAuthProviderDescriptor(configuration);
        var output = new ByteArrayOutputStream();
        PrintStream previousLogWriter = Log.getLogWriter();
        try {
            Log.setLogWriter(output);
            Assertions.assertFalse(descriptor.isFederated());
        } finally {
            Log.setLogWriter(previousLogWriter);
        }
        String log = output.toString(StandardCharsets.UTF_8);
        Assertions.assertFalse(log.contains("doesn't match requested type"), log);
    }


    @Test
    public void testLoginUserWithCamelCase() throws Exception {
        WebGQLClient client = CEAppStarter.createClient();
        for (String userId : Set.of("Test", "tESt", "tesT", "TEST")) {
            Map<String, Object> credsWithCamelCase = getUserCredentials(userId);
            // authenticating with user
            Map<String, Object> authInfo = CEAppStarter.authenticateTestUser(client, credsWithCamelCase);
            Assertions.assertEquals(SMAuthStatus.SUCCESS.name(), JSONUtils.getString(authInfo, "authStatus"));
            Map<String, Object> activeUser = client.sendQuery(GQL_ACTIVE_USER, null);
            Assertions.assertEquals(userId.toLowerCase(), JSONUtils.getString(activeUser, "userId"));
            // making logout
            client.sendQuery(GQL_AUTH_LOGOUT, Map.of("provider", "local"));

            activeUser = client.sendQuery(GQL_ACTIVE_USER, null);
            Assertions.assertNotEquals(userId.toLowerCase(), JSONUtils.getString(activeUser, "userId"));
        }
    }

    @NotNull
    private Map<String, Object> getUserCredentials(@NotNull String userId) throws Exception {
        return Map.of(
            LocalAuthProvider.CRED_USER, userId,
            LocalAuthProvider.CRED_PASSWORD, SecurityUtils.makeDigest("test")
        );
    }


    @Test
    public void testReverseProxyAnonymousModeLogin() throws Exception {
        CBAppConfig appConfig = CEAppStarter.getTestApp().getAppConfiguration();
        Set<SMAuthProviderCustomConfiguration> originalConfigurations =
            new LinkedHashSet<>(appConfig.getAuthCustomConfigurations());
        try {
            setReverseProxyConfigurations(appConfig, List.of(
                createReverseProxyConfiguration(
                    "anonymous-reverse-proxy",
                    false,
                    Map.of("trusted-proxy-addresses", "127.0.0.1,::1")
                )
            ));
            WebGQLClient client = CEAppStarter.createClient();
            String testUserId = "reverseProxyTestUser";
            Map<String, String> headers = new HashMap<>();
            headers.put(RPAuthProvider.X_USER, testUserId);
            headers.put(RPAuthProvider.X_TEAM, "user");
            Map<String, Object> sessionInfo = client.sendQueryWithHeaders(GQL_OPEN_SESSION, null, headers);
            Assertions.assertTrue(JSONUtils.getBoolean(sessionInfo, "valid"));

            Map<String, Object> activeUser = client.sendQuery(GQL_ACTIVE_USER, null);
            Assertions.assertEquals(testUserId, JSONUtils.getString(activeUser, "userId"));
        } finally {
            appConfig.setAuthProvidersConfigurations(originalConfigurations);
        }
    }

    @Test
    public void testReverseProxyUsesEnabledConfiguration() throws Exception {
        CBAppConfig appConfig = CEAppStarter.getTestApp().getAppConfiguration();
        Set<SMAuthProviderCustomConfiguration> originalConfigurations =
            new LinkedHashSet<>(appConfig.getAuthCustomConfigurations());
        try {
            SMAuthProviderCustomConfiguration disabledConfiguration = createReverseProxyConfiguration(
                "disabled-reverse-proxy",
                true,
                Map.of()
            );
            SMAuthProviderCustomConfiguration enabledConfiguration = createReverseProxyConfiguration(
                "enabled-reverse-proxy",
                false,
                Map.of("trusted-proxy-addresses", "127.0.0.1,::1")
            );
            setReverseProxyConfigurations(appConfig, List.of(disabledConfiguration, enabledConfiguration));

            String testUserId = "enabledReverseProxyTestUser";
            WebGQLClient client = CEAppStarter.createClient();
            Map<String, Object> sessionInfo = client.sendQueryWithHeaders(
                GQL_OPEN_SESSION,
                null,
                Map.of(RPAuthProvider.X_USER, testUserId)
            );
            Assertions.assertTrue(JSONUtils.getBoolean(sessionInfo, "valid"));

            Map<String, Object> activeUser = client.sendQuery(GQL_ACTIVE_USER, null);
            Assertions.assertEquals(testUserId, JSONUtils.getString(activeUser, "userId"));
        } finally {
            appConfig.setAuthProvidersConfigurations(originalConfigurations);
        }
    }

    @Test
    public void testReverseProxySkipsAuthenticationWithoutEnabledConfiguration() throws Exception {
        CBAppConfig appConfig = CEAppStarter.getTestApp().getAppConfiguration();
        Set<SMAuthProviderCustomConfiguration> originalConfigurations =
            new LinkedHashSet<>(appConfig.getAuthCustomConfigurations());
        try {
            setReverseProxyConfigurations(appConfig, List.of(
                createReverseProxyConfiguration("disabled-reverse-proxy", true, Map.of())
            ));
            assertReverseProxyAuthenticationSkipped("disabledReverseProxyTestUser");
        } finally {
            appConfig.setAuthProvidersConfigurations(originalConfigurations);
        }
    }

    @Test
    public void testReverseProxyReportsMultipleEnabledConfigurations() throws Exception {
        CBAppConfig appConfig = CEAppStarter.getTestApp().getAppConfiguration();
        Set<SMAuthProviderCustomConfiguration> originalConfigurations =
            new LinkedHashSet<>(appConfig.getAuthCustomConfigurations());
        try {
            setReverseProxyConfigurations(appConfig, List.of(
                createReverseProxyConfiguration("first-reverse-proxy", false, Map.of()),
                createReverseProxyConfiguration("second-reverse-proxy", false, Map.of())
            ));
            WebGQLClient client = CEAppStarter.createClient();
            Map<String, Object> sessionInfo = client.sendQuery(GQL_OPEN_SESSION, null);
            Assertions.assertTrue(JSONUtils.getBoolean(sessionInfo, "valid"));
            List<Map<String, Object>> sessionLog = client.sendQuery(GQL_SESSION_LOG, null);
            Assertions.assertTrue(sessionLog.stream().anyMatch(entry ->
                "ERROR".equals(entry.get("type")) &&
                    String.valueOf(entry.get("message"))
                        .contains("Multiple reverse proxy authentication configurations are enabled")
            ));
        } finally {
            appConfig.setAuthProvidersConfigurations(originalConfigurations);
        }
    }

    @Test
    public void testUserUISettingsReplacementAndPersistence() throws Exception {
        WebGQLClient client = CEAppStarter.createClient();
        CEAppStarter.authenticateTestUser(client);
        try {
            Map<String, Object> initialSettings = Map.of(
                TEST_UI_SETTING, Map.of("panel", Map.of("active", true, "visible", false), "mode", "initial"),
                "removedKey", "initial"
            );
            Assertions.assertEquals(initialSettings, updateUISettings(client, initialSettings));
            Assertions.assertEquals(initialSettings, readUISettings(client));

            Map<String, Object> replacement = Map.of(TEST_UI_SETTING, Map.of("panel", Map.of("visible", true)));
            Assertions.assertEquals(replacement, updateUISettings(client, replacement));
            Assertions.assertEquals(replacement, readUISettings(client));

            WebGQLClient nextClient = CEAppStarter.createClient();
            CEAppStarter.authenticateTestUser(nextClient);
            Assertions.assertNotEquals(client.getSessionIdCookie(), nextClient.getSessionIdCookie());
            Assertions.assertEquals(replacement, readUISettings(nextClient));

            client.sendQuery(GQL_AUTH_LOGOUT, Map.of("provider", LocalAuthProvider.PROVIDER_ID));
            try {
                assertUISettingsAccessDenied(client);
            } finally {
                CEAppStarter.authenticateTestUser(client);
            }
            Assertions.assertEquals(replacement, readUISettings(client));

            Assertions.assertEquals(Map.of(), updateUISettings(client, Map.of()));
            Assertions.assertEquals(Map.of(), readUISettings(client));
            Assertions.assertEquals(Map.of(), readUISettings(nextClient));
            WebGQLClient clearedClient = CEAppStarter.createClient();
            CEAppStarter.authenticateTestUser(clearedClient);
            Assertions.assertEquals(Map.of(), readUISettings(clearedClient));
        } finally {
            updateUISettings(client, Map.of());
        }
    }

    @Test
    public void testAnonymousUISettingsAccessDenied() throws Exception {
        WebGQLClient client = CEAppStarter.createClient();
        client.sendQuery(GQL_OPEN_SESSION, null);
        assertUISettingsAccessDenied(client);

        WebGQLClient nextClient = CEAppStarter.createClient();
        nextClient.sendQuery(GQL_OPEN_SESSION, null);
        assertUISettingsAccessDenied(nextClient);
    }

    @Test
    public void testAnonymousUISettingsAccessDeniedAfterFailedLogin() throws Exception {
        WebGQLClient client = CEAppStarter.createClient();
        client.sendQuery(GQL_OPEN_SESSION, null);
        assertUISettingsAccessDenied(client);

        Assertions.assertThrows(DBException.class, () -> CEAppStarter.authenticateTestUser(client, Map.of(
            LocalAuthProvider.CRED_USER, "test",
            LocalAuthProvider.CRED_PASSWORD, SecurityUtils.makeDigest("invalid")
        )));

        assertUISettingsAccessDenied(client);
    }

    @Test
    public void testUserUISettingsPreserveNulls() throws Exception {
        WebGQLClient client = CEAppStarter.createClient();
        CEAppStarter.authenticateTestUser(client);
        try {
            updateUISettings(client, Map.of(TEST_UI_SETTING, Map.of("panel", Map.of("active", true), "removed", true)));
            Map<String, Object> nullValue = new HashMap<>();
            nullValue.put("value", null);
            Map<String, Object> panel = new HashMap<>();
            panel.put("active", null);
            panel.put("visible", true);
            Map<String, Object> expected = new HashMap<>();
            expected.put("nullValue", null);
            expected.put(TEST_UI_SETTING, Map.of(
                "panel", panel,
                "items", Arrays.asList(null, nullValue, Arrays.asList(null, "value"), 42.0)
            ));

            // Variables preserve JSON nulls without invoking the scalar's inline-array coercion.
            Map<String, Object> result = updateUISettings(client, expected);
            Assertions.assertEquals(expected, result);
            Assertions.assertEquals(expected, readUISettings(client));
            WebGQLClient nextClient = CEAppStarter.createClient();
            CEAppStarter.authenticateTestUser(nextClient);
            Assertions.assertEquals(expected, readUISettings(nextClient));
        } finally {
            updateUISettings(client, Map.of());
        }
    }

    @Test
    public void testUserUISettingsAllowLongKeys() throws Exception {
        WebGQLClient client = CEAppStarter.createClient();
        CEAppStarter.authenticateTestUser(client);
        try {
            String longKey = "arbitrary.preference-key/".repeat(100);
            Map<String, Object> settings = Map.of(longKey, Map.of(longKey, List.of("value", true)));
            Assertions.assertEquals(settings, updateUISettings(client, settings));
            Assertions.assertEquals(settings, readUISettings(client));
        } finally {
            updateUISettings(client, Map.of());
        }
    }

    @Test
    public void testUserUISettingsCompactUTF8SizeLimit() throws Exception {
        WebGQLClient client = CEAppStarter.createClient();
        CEAppStarter.authenticateTestUser(client);
        try {
            for (String character : List.of("a", "界", "😀")) {
                Map<String, Object> atLimit = sizedUISettings(MAX_UI_SETTINGS_BYTES, character);
                Assertions.assertEquals(atLimit, updateUISettings(client, atLimit));
                Assertions.assertEquals(atLimit, readUISettings(client));

                Map<String, Object> overLimit = sizedUISettings(MAX_UI_SETTINGS_BYTES + 1, character);
                Assertions.assertThrows(DBException.class, () -> updateUISettings(client, overLimit));
                Assertions.assertEquals(atLimit, readUISettings(client));
                WebGQLClient nextClient = CEAppStarter.createClient();
                CEAppStarter.authenticateTestUser(nextClient);
                Assertions.assertEquals(atLimit, readUISettings(nextClient));
            }
        } finally {
            updateUISettings(client, Map.of());
        }
    }

    @Test
    public void testUserUISettingsRejectNonObjectRoots() throws Exception {
        WebGQLClient client = CEAppStarter.createClient();
        CEAppStarter.authenticateTestUser(client);
        try {
            Map<String, Object> previousSettings = Map.of(TEST_UI_SETTING, Map.of("preserved", true));
            updateUISettings(client, previousSettings);
            for (Object invalidRoot : Arrays.asList(null, "invalid", List.of(), List.of(Map.of("key", true)), true, 42.0)) {
                Map<String, Object> variables = new HashMap<>();
                variables.put("configuration", invalidRoot);
                Assertions.assertThrows(DBException.class, () -> client.sendQuery(
                    GQL_UPDATE_USER_CONFIGURATION, variables
                ));
                Assertions.assertEquals(previousSettings, readUISettings(client));
            }
            // Keep root-literal validation covered independently of the variable-based requests.
            for (String invalidRoot : List.of("null", "\"invalid\"", "[]", "[{}]", "true", "42")) {
                Assertions.assertThrows(DBException.class, () -> client.sendQuery(
                    "mutation { result: authSetUserConfiguration(configuration: " + invalidRoot + ") }", null
                ));
                Assertions.assertEquals(previousSettings, readUISettings(client));
            }
            WebGQLClient nextClient = CEAppStarter.createClient();
            CEAppStarter.authenticateTestUser(nextClient);
            Assertions.assertEquals(previousSettings, readUISettings(nextClient));
        } finally {
            updateUISettings(client, Map.of());
        }
    }

    @Test
    public void testUserUISettingsAreIsolatedBetweenUsers() throws Exception {
        WebGQLClient client = CEAppStarter.createClient();
        CEAppStarter.authenticateTestUser(client);
        String userId = "ui-settings-isolation-test";
        try {
            client.sendQuery(GQL_CREATE_USER, Map.of("userId", userId, "enabled", true, "authRole", "user"));
            client.sendQuery(GQL_SET_USER_CREDENTIALS, Map.of(
                "userId", userId,
                "providerId", LocalAuthProvider.PROVIDER_ID,
                "credentials", Map.of(LocalAuthProvider.CRED_PASSWORD, SecurityUtils.makeDigest("test"))
            ));
            WebGQLClient otherClient = CEAppStarter.createClient();
            Map<String, Object> authInfo = CEAppStarter.authenticateTestUser(otherClient, getUserCredentials(userId));
            Assertions.assertEquals(SMAuthStatus.SUCCESS.name(), JSONUtils.getString(authInfo, "authStatus"));

            Map<String, Object> settings = Map.of(TEST_UI_SETTING, "first user");
            Map<String, Object> otherSettings = Map.of(TEST_UI_SETTING, "second user");
            updateUISettings(client, settings);
            Assertions.assertEquals(Map.of(), readUISettings(otherClient));
            Assertions.assertEquals(otherSettings, updateUISettings(otherClient, otherSettings));
            Assertions.assertEquals(settings, readUISettings(client));
            Assertions.assertEquals(otherSettings, readUISettings(otherClient));

            Assertions.assertEquals(Map.of(), updateUISettings(client, Map.of()));
            Assertions.assertEquals(otherSettings, readUISettings(otherClient));
            WebGQLClient nextClient = CEAppStarter.createClient();
            CEAppStarter.authenticateTestUser(nextClient, getUserCredentials(userId));
            Assertions.assertEquals(otherSettings, readUISettings(nextClient));
        } finally {
            try {
                updateUISettings(client, Map.of());
            } finally {
                client.sendQuery(GQL_DELETE_USER, Map.of("userId", userId));
            }
        }
    }

    @ParameterizedTest(name = "Local password change revokes all user sessions (by admin: {0})")
    @ValueSource(booleans = {false, true})
    public void testLocalPasswordChangeRevokesAllUserSessions(boolean byAdmin) throws Exception {
        var admin = CEAppStarter.createClient();
        CEAppStarter.authenticateTestUser(admin);
        String userId = "password-" + UUID.randomUUID();
        String oldPassword = SecurityUtils.makeDigest(UUID.randomUUID().toString());
        String newPassword = SecurityUtils.makeDigest(UUID.randomUUID().toString());
        Map<String, Object> credentials = Map.of(
            LocalAuthProvider.CRED_USER, userId, LocalAuthProvider.CRED_PASSWORD, oldPassword
        );
        admin.sendQuery(GQL_CREATE_USER, Map.of("userId", userId, "enabled", true, "authRole", "user"));
        try {
            admin.sendQuery(GQL_SET_USER_CREDENTIALS, Map.of(
                "userId", userId, "providerId", LocalAuthProvider.PROVIDER_ID,
                "credentials", Map.of(LocalAuthProvider.CRED_PASSWORD, oldPassword)
            ));
            var current = CEAppStarter.createClient();
            var other = CEAppStarter.createClient();
            CEAppStarter.authenticateTestUser(current, credentials);
            CEAppStarter.authenticateTestUser(other, credentials);
            var app = CEAppStarter.getTestApp();
            var manager = app.getSessionManager();
            String currentId = current.getSessionIdCookie();
            String otherId = other.getSessionIdCookie();
            Assertions.assertNotNull(manager.getSession(currentId));
            Assertions.assertNotNull(manager.getSession(otherId));
            var currentCredentials = manager.getSession(currentId).getUserContext().getActiveUserCredentials();
            Assertions.assertNotNull(currentCredentials);
            var currentController = app.createSecurityController(() -> currentCredentials);

            // linkWithActiveUser uses the same method as a local password change.
            currentController.setCurrentUserCredentials(RPAuthProvider.AUTH_PROVIDER, Map.of("user", userId));
            Assertions.assertEquals(userId, currentController.getCurrentUserCredentials(RPAuthProvider.AUTH_PROVIDER).get("user"));
            currentController.getTokenPermissions();
            readUISettings(other);

            // Keep a token pair independent of the browser sessions to check refresh after revocation.
            var auth = app.createSecurityController(() -> null).authenticate(
                UUID.randomUUID().toString(), null, Map.of(), WebSession.CB_SESSION_TYPE,
                LocalAuthProvider.PROVIDER_ID, null, credentials, false
            );
            Assertions.assertNotNull(auth.getSmRefreshToken());
            var controller = app.createSecurityController(new SMTokenCredentialProvider(auth.getSmAccessToken()));
            Assertions.assertThrows(DBException.class, () -> current.sendQuery(
                GQL_UPDATE_LOCAL_CREDENTIALS, Map.of("oldPassword", newPassword, "newPassword", oldPassword)
            ));
            readUISettings(current);
            readUISettings(other);
            currentController.getTokenPermissions();
            controller.getTokenPermissions();

            String loginId = byAdmin ? userId.toUpperCase(Locale.ROOT) : userId;
            Boolean changed = byAdmin
                ? admin.sendQuery(GQL_SET_USER_CREDENTIALS, Map.of(
                    "userId", loginId, "providerId", LocalAuthProvider.PROVIDER_ID,
                    "credentials", Map.of(LocalAuthProvider.CRED_PASSWORD, newPassword)
                ))
                : current.sendQuery(GQL_UPDATE_LOCAL_CREDENTIALS, Map.of("oldPassword", oldPassword, "newPassword", newPassword));
            Assertions.assertEquals(Boolean.TRUE, changed);
            Assertions.assertThrows(DBException.class, currentController::getTokenPermissions);
            Assertions.assertThrows(DBException.class, () ->
                currentController.setCurrentUserCredentials(LocalAuthProvider.PROVIDER_ID, credentials)
            );
            Assertions.assertThrows(DBException.class, controller::getTokenPermissions);
            Assertions.assertThrows(DBException.class, () -> controller.refreshSession(auth.getSmRefreshToken()));
            Assertions.assertTimeoutPreemptively(Duration.ofSeconds(4), () -> {
                while (manager.getSession(currentId) != null || manager.getSession(otherId) != null) {
                    Thread.sleep(25);
                }
            });
            Assertions.assertThrows(DBException.class, () -> readUISettings(other));
            Assertions.assertThrows(DBException.class, () -> readUISettings(current));
            readUISettings(admin);

            Assertions.assertThrows(DBException.class, () ->
                CEAppStarter.authenticateTestUser(CEAppStarter.createClient(), credentials)
            );
            var login = CEAppStarter.authenticateTestUser(CEAppStarter.createClient(), Map.of(
                LocalAuthProvider.CRED_USER, loginId, LocalAuthProvider.CRED_PASSWORD, newPassword
            ));
            Assertions.assertEquals(SMAuthStatus.SUCCESS.name(), JSONUtils.getString(login, "authStatus"));
        } finally {
            admin.sendQuery(GQL_DELETE_USER, Map.of("userId", userId));
        }
    }

    private static void assertUISettingsAccessDenied(@NotNull WebGQLClient client) {
        DBException readError = Assertions.assertThrows(DBException.class, () -> readUISettings(client));
        Assertions.assertTrue(readError.getMessage().contains("Access denied"), readError.getMessage());
        for (Map<String, Object> settings : List.of(Map.<String, Object>of(TEST_UI_SETTING, true), Map.<String, Object>of())) {
            DBException writeError = Assertions.assertThrows(DBException.class, () -> updateUISettings(client, settings));
            Assertions.assertTrue(writeError.getMessage().contains("Access denied"), writeError.getMessage());
        }
    }

    private static void assertReverseProxyAuthenticationSkipped(@NotNull String userId) throws Exception {
        WebGQLClient client = CEAppStarter.createClient();
        Map<String, Object> sessionInfo = client.sendQueryWithHeaders(
            GQL_OPEN_SESSION,
            null,
            Map.of(RPAuthProvider.X_USER, userId)
        );
        Assertions.assertTrue(JSONUtils.getBoolean(sessionInfo, "valid"));

        Map<String, Object> activeUser = client.sendQuery(GQL_ACTIVE_USER, null);
        Assertions.assertTrue(
            activeUser == null || !userId.equals(JSONUtils.getString(activeUser, "userId")),
            "Reverse proxy authentication must be skipped"
        );
    }

    @NotNull
    private static SMAuthProviderCustomConfiguration createReverseProxyConfiguration(
        @NotNull String id,
        boolean disabled,
        @NotNull Map<String, Object> parameters
    ) {
        SMAuthProviderCustomConfiguration configuration = new SMAuthProviderCustomConfiguration(id);
        configuration.setProvider(RPAuthProvider.AUTH_PROVIDER);
        configuration.setDisplayName(id);
        configuration.setDisabled(disabled);
        Map<String, Object> configurationParameters = new HashMap<>(parameters);
        configurationParameters.put(RPAuthProvider.PARAM_AUTO_USER_PROVISIONING, true);
        configuration.setParameters(configurationParameters);
        return configuration;
    }

    private static void setReverseProxyConfigurations(
        @NotNull CBAppConfig appConfig,
        @NotNull Collection<SMAuthProviderCustomConfiguration> reverseProxyConfigurations
    ) {
        List<SMAuthProviderCustomConfiguration> configurations = appConfig.getAuthCustomConfigurations().stream()
            .filter(configuration -> !RPAuthProvider.AUTH_PROVIDER.equals(configuration.getProvider()))
            .collect(Collectors.toCollection(ArrayList::new));
        configurations.addAll(reverseProxyConfigurations);
        appConfig.setAuthProvidersConfigurations(configurations);
    }

    @NotNull
    private static Map<String, Object> sizedUISettings(int byteSize, @NotNull String character) {
        // No escaping is needed for these characters; count the compact JSON envelope, not the HTTP request.
        int payloadBytes = byteSize - "{\"value\":\"\"}".getBytes(StandardCharsets.UTF_8).length;
        int characterBytes = character.getBytes(StandardCharsets.UTF_8).length;
        String value = character.repeat(payloadBytes / characterBytes) + "a".repeat(payloadBytes % characterBytes);
        Assertions.assertEquals(byteSize, ("{\"value\":\"" + value + "\"}").getBytes(StandardCharsets.UTF_8).length);
        return Map.of("value", value);
    }

    @NotNull
    private static Map<String, Object> readUISettings(@NotNull WebGQLClient client) throws Exception {
        Map<String, Object> activeUser = client.sendQuery(GQL_ACTIVE_USER_CONFIGURATION, null);
        Assertions.assertNotNull(activeUser);
        Assertions.assertInstanceOf(Map.class, activeUser.get("userConfiguration"));
        return JSONUtils.getObject(activeUser, "userConfiguration");
    }

    @NotNull
    private static Map<String, Object> updateUISettings(
        @NotNull WebGQLClient client,
        @NotNull Map<String, Object> settings
    ) throws Exception {
        return client.sendQuery(GQL_UPDATE_USER_CONFIGURATION, Map.of("configuration", settings));
    }
}
