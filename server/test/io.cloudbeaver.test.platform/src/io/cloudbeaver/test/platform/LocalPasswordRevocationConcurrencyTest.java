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
import io.cloudbeaver.model.app.ServletAuthApplication;
import io.cloudbeaver.model.session.WebSession;
import io.cloudbeaver.model.session.WebSessionAuthProcessor;
import io.cloudbeaver.model.session.WebUserContext;
import io.cloudbeaver.service.security.CBEmbeddedSecurityController;
import io.cloudbeaver.service.security.EmbeddedSecurityControllerFactory;
import io.cloudbeaver.test.WebGQLClient;
import org.jkiss.code.NotNull;
import org.jkiss.dbeaver.DBException;
import org.jkiss.dbeaver.model.auth.SMAuthInfo;
import org.jkiss.dbeaver.model.auth.SMCredentials;
import org.jkiss.dbeaver.model.auth.SMCredentialsProvider;
import org.jkiss.dbeaver.model.security.SMAdminController;
import org.jkiss.dbeaver.model.security.SMController;
import org.jkiss.dbeaver.model.websocket.event.WSEventController;
import org.jkiss.dbeaver.model.websocket.event.WSUserCloseSessionsEvent;
import org.jkiss.utils.SecurityUtils;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.AdditionalAnswers;
import org.mockito.Mockito;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Exercises actual credential/token SQL using separate connections, with latches at the authentication lock boundary.
 */
public class LocalPasswordRevocationConcurrencyTest extends CloudbeaverMockTest {
    private static final long TIMEOUT_SECONDS = 10;
    private static final long BLOCK_CHECK_MILLIS = 100;
    private static final int TEST_SECRET_LENGTH = 32;

    private SMAdminController admin;
    private ServletAuthApplication application;
    private WSEventController events;
    private ExecutorService executor;
    private String userId;
    private String initialSecret;
    private String replacementSecret;
    private String expectedHash;
    private SMCredentials currentCredentials;

    @BeforeEach
    public void createUser() throws DBException {
        var testApp = CEAppStarter.getTestApp();
        admin = testApp.getSecurityController();
        events = Mockito.mock(WSEventController.class);
        application = Mockito.mock(ServletAuthApplication.class, AdditionalAnswers.delegatesTo(testApp));
        Mockito.doReturn(events).when(application).getEventController();
        executor = Executors.newFixedThreadPool(2);
        userId = "revocation-race-" + UUID.randomUUID();
        initialSecret = SecurityUtils.makeDigest(SecurityUtils.generatePassword(TEST_SECRET_LENGTH));
        replacementSecret = SecurityUtils.makeDigest(SecurityUtils.generatePassword(TEST_SECRET_LENGTH));
        admin.createUser(userId, Map.of(), true, null);
        admin.setUserCredentials(userId, LocalAuthProvider.PROVIDER_ID, Map.of(LocalAuthProvider.CRED_PASSWORD, initialSecret));
        currentCredentials = credentials(login(controller(() -> null)));
        expectedHash = (String) controller(() -> currentCredentials)
            .getCurrentUserCredentials(LocalAuthProvider.PROVIDER_ID).get(LocalAuthProvider.CRED_PASSWORD);
    }

    @AfterEach
    public void deleteUser() throws Exception {
        if (executor != null) {
            executor.shutdownNow();
            Assertions.assertTrue(executor.awaitTermination(TIMEOUT_SECONDS, TimeUnit.SECONDS));
        }
        if (userId != null && admin.getUserById(userId) != null) {
            admin.deleteUser(userId);
        }
    }

    @Test
    public void loginValidatedBeforeChangeMustRevalidateAfterWaitingForLock() throws Exception {
        PausedController loginController = new PausedController(() -> null, false);
        Future<SMAuthInfo> pending = executor.submit(() -> login(loginController));
        try {
            loginController.awaitReached();
            changeCredentials(controller(() -> currentCredentials));
        } finally {
            loginController.resume();
        }
        assertRejected(pending);
        controller(() -> currentCredentials).getTokenPermissions();
    }

    @Test
    public void loginHoldingLockMustBeIncludedInRevocationAndCloseEvent() throws Exception {
        PausedController loginController = new PausedController(() -> null, true);
        PausedController changeController = new PausedController(() -> currentCredentials, false);
        // Only the login is deliberately paused. The change reports its lock attempt, then blocks in database SQL.
        changeController.resume();
        Future<SMAuthInfo> pendingLogin = executor.submit(() -> login(loginController));
        Future<?> pendingChange = null;
        try {
            loginController.awaitReached();
            pendingChange = executor.submit(() -> {
                changeCredentials(changeController);
                return null;
            });
            changeController.awaitReached();
            assertBlocked(pendingChange);
        } finally {
            loginController.resume();
        }
        SMAuthInfo lateLogin = pendingLogin.get(TIMEOUT_SECONDS, TimeUnit.SECONDS);
        pendingChange.get(TIMEOUT_SECONDS, TimeUnit.SECONDS);
        assertRevoked(lateLogin);
    }

    @Test
    public void refreshReadBeforeChangeCannotReplaceRevokedToken() throws Exception {
        SMAuthInfo otherLogin = login(controller(() -> null));
        SMCredentials otherCredentials = credentials(otherLogin);
        PausedController refreshController = new PausedController(() -> otherCredentials, false);
        Future<?> pending = executor.submit(() -> refreshController.refreshSession(otherLogin.getSmRefreshToken()));
        try {
            refreshController.awaitReached();
            changeCredentials(controller(() -> currentCredentials));
        } finally {
            refreshController.resume();
        }
        assertRejected(pending);
        assertRevoked(otherLogin);
    }

    @Test
    public void refreshHoldingLockMustHaveItsReplacementRevoked() throws Exception {
        SMAuthInfo otherLogin = login(controller(() -> null));
        SMCredentials otherCredentials = credentials(otherLogin);
        PausedController refreshController = new PausedController(() -> otherCredentials, true);
        PausedController changeController = new PausedController(() -> currentCredentials, false);
        changeController.resume();
        var pendingRefresh = executor.submit(() -> refreshController.refreshSession(otherLogin.getSmRefreshToken()));
        Future<?> pendingChange = null;
        try {
            refreshController.awaitReached();
            pendingChange = executor.submit(() -> {
                changeCredentials(changeController);
                return null;
            });
            changeController.awaitReached();
            assertBlocked(pendingChange);
        } finally {
            refreshController.resume();
        }
        var replacement = pendingRefresh.get(TIMEOUT_SECONDS, TimeUnit.SECONDS);
        pendingChange.get(TIMEOUT_SECONDS, TimeUnit.SECONDS);
        var replacementCredentials = new SMCredentials(
            replacement.getSmAccessToken(), userId, otherCredentials.getSmSessionId(), otherCredentials.getPermissions()
        );
        var replacementController = controller(() -> replacementCredentials);
        Assertions.assertThrows(DBException.class, replacementController::getTokenPermissions);
        Assertions.assertThrows(DBException.class, () -> replacementController.refreshSession(replacement.getSmRefreshToken()));
        verifyCloseEvent(otherCredentials.getSmSessionId());
    }

    @Test
    public void concurrentChangeCannotUseAnOutdatedCredentialCheck() throws Exception {
        PausedController secondChange = new PausedController(() -> currentCredentials, false);
        Future<?> pending = executor.submit(() -> {
            changeCredentials(secondChange);
            return null;
        });
        try {
            secondChange.awaitReached();
            changeCredentials(controller(() -> currentCredentials));
        } finally {
            secondChange.resume();
        }
        assertRejected(pending);
    }

    @Test
    public void loginCannotActivateAfterItsCloseEventAlreadyRan() throws Exception {
        var manager = CEAppStarter.getTestApp().getSessionManager();
        WebGQLClient client = CEAppStarter.createClient();
        client.sendQuery("mutation { result: openSession { valid } }", null);
        WebSession pendingSession = (WebSession) manager.getSession(client.getSessionIdCookie());
        Assertions.assertNotNull(pendingSession);
        try {
            SMAuthInfo pendingLogin = login(controller(() -> null), pendingSession.getSessionId());
            Assertions.assertNotEquals(pendingLogin.getAuthPermissions().getSessionId(), pendingSession.getUserContext().getSmSessionId());
            // Run the real session manager's close-event path before authorization installs the new SM session ID.
            Mockito.doAnswer(invocation -> {
                if (invocation.getArgument(0) instanceof WSUserCloseSessionsEvent close) {
                    manager.closeSessions(close.getSessionIds());
                }
                return null;
            }).when(events).addEvent(Mockito.any());
            changeCredentials(controller(() -> currentCredentials));
            verifyCloseEvent(pendingLogin.getAuthPermissions().getSessionId());
            Assertions.assertSame(pendingSession, manager.getSession(client.getSessionIdCookie()));

            Assertions.assertThrows(DBException.class, () ->
                new WebSessionAuthProcessor(pendingSession, pendingLogin, false).authenticateSession()
            );
            Assertions.assertNull(pendingSession.getUser());
            Assertions.assertFalse(pendingSession.getUserContext().isNonAnonymousUserAuthorizedInSM());
            Assertions.assertThrows(DBException.class, () -> client.sendQuery(
                "mutation { result: authSetUserConfiguration(configuration: {}) }", null
            ));
        } finally {
            manager.closeSession(pendingSession.getSessionId());
        }
    }

    @Test
    public void closeEventWaitsForActivationAndSeesTheInstalledSessionId() throws Exception {
        var testApp = CEAppStarter.getTestApp();
        var manager = testApp.getSessionManager();
        WebGQLClient client = CEAppStarter.createClient();
        client.sendQuery("mutation { result: openSession { valid } }", null);
        WebSession workspaceSession = (WebSession) manager.getSession(client.getSessionIdCookie());
        Assertions.assertNotNull(workspaceSession);
        CountDownLatch verified = new CountDownLatch(1);
        CountDownLatch resumeActivation = new CountDownLatch(1);
        CountDownLatch closeStarted = new CountDownLatch(1);
        AtomicBoolean matched = new AtomicBoolean();
        Mockito.doAnswer(invocation -> {
            SMController candidate = Mockito.spy(testApp.createSecurityController(invocation.getArgument(0)));
            Mockito.doAnswer(check -> {
                var permissions = check.callRealMethod();
                verified.countDown();
                Assertions.assertTrue(resumeActivation.await(TIMEOUT_SECONDS, TimeUnit.SECONDS));
                return permissions;
            }).when(candidate).getTokenPermissions();
            return candidate;
        }).when(application).createSecurityController(Mockito.any());
        WebUserContext context = new WebUserContext(application, workspaceSession.getWorkspace());
        try {
            SMAuthInfo pendingLogin = login(controller(() -> null));
            Future<?> activation = executor.submit(() -> context.refresh(pendingLogin));
            Assertions.assertTrue(verified.await(TIMEOUT_SECONDS, TimeUnit.SECONDS));
            changeCredentials(controller(() -> currentCredentials));
            String revokedId = pendingLogin.getAuthPermissions().getSessionId();
            verifyCloseEvent(revokedId);
            Future<?> close = executor.submit(() -> {
                closeStarted.countDown();
                // This is the same synchronized ID matching used by CBSessionManager.closeSessions().
                if (revokedId.equals(context.getSmSessionId())) {
                    matched.set(true);
                    context.reset();
                }
                return null;
            });
            Assertions.assertTrue(closeStarted.await(TIMEOUT_SECONDS, TimeUnit.SECONDS));
            try {
                assertBlocked(close);
            } finally {
                resumeActivation.countDown();
            }
            try {
                activation.get(TIMEOUT_SECONDS, TimeUnit.SECONDS);
            } catch (ExecutionException e) {
                // Revocation may also make later initialization fail; either outcome must remain fail-closed.
                Assertions.assertInstanceOf(DBException.class, e.getCause());
            }
            close.get(TIMEOUT_SECONDS, TimeUnit.SECONDS);
            Assertions.assertTrue(matched.get());
            Assertions.assertNull(context.getActiveUserCredentials());
            Assertions.assertFalse(context.isNonAnonymousUserAuthorizedInSM());
        } finally {
            resumeActivation.countDown();
            manager.closeSession(workspaceSession.getSessionId());
        }
    }

    private void changeCredentials(@NotNull CBEmbeddedSecurityController<?> controller) throws DBException {
        controller.setCurrentUserCredentialsAndInvalidateOtherSessions(
            LocalAuthProvider.PROVIDER_ID, Map.of(LocalAuthProvider.CRED_PASSWORD, replacementSecret), expectedHash
        );
    }

    @NotNull
    private SMAuthInfo login(@NotNull CBEmbeddedSecurityController<?> controller) throws DBException {
        return login(controller, UUID.randomUUID().toString());
    }

    @NotNull
    private SMAuthInfo login(@NotNull CBEmbeddedSecurityController<?> controller, @NotNull String appSessionId) throws DBException {
        return controller.authenticate(
            appSessionId, null, Map.of(), WebSession.CB_SESSION_TYPE,
            LocalAuthProvider.PROVIDER_ID, null,
            Map.of(LocalAuthProvider.CRED_USER, userId, LocalAuthProvider.CRED_PASSWORD, initialSecret), false
        );
    }

    @NotNull
    private SMCredentials credentials(@NotNull SMAuthInfo info) {
        var permissions = info.getAuthPermissions();
        Assertions.assertNotNull(permissions);
        Assertions.assertNotNull(info.getSmAccessToken());
        Assertions.assertNotNull(info.getSmRefreshToken());
        return new SMCredentials(info.getSmAccessToken(), userId, permissions.getSessionId(), permissions.getPermissions());
    }

    private void assertRevoked(@NotNull SMAuthInfo info) throws DBException {
        var savedCredentials = credentials(info);
        var savedController = controller(() -> savedCredentials);
        Assertions.assertThrows(DBException.class, savedController::getTokenPermissions);
        Assertions.assertThrows(DBException.class, () -> savedController.refreshSession(info.getSmRefreshToken()));
        verifyCloseEvent(savedCredentials.getSmSessionId());
    }

    private void verifyCloseEvent(@NotNull String sessionId) {
        Mockito.verify(events, Mockito.atLeastOnce()).addEvent(Mockito.argThat(event ->
            event instanceof WSUserCloseSessionsEvent close && close.getSessionIds().contains(sessionId)
        ));
    }

    private static void assertRejected(@NotNull Future<?> pending) {
        ExecutionException error = Assertions.assertThrows(
            ExecutionException.class, () -> pending.get(TIMEOUT_SECONDS, TimeUnit.SECONDS)
        );
        Assertions.assertInstanceOf(DBException.class, error.getCause());
    }

    private static void assertBlocked(@NotNull Future<?> pending) {
        Assertions.assertThrows(TimeoutException.class, () -> pending.get(BLOCK_CHECK_MILLIS, TimeUnit.MILLISECONDS));
    }

    @NotNull
    private CBEmbeddedSecurityController<ServletAuthApplication> controller(@NotNull SMCredentialsProvider provider) {
        return new CBEmbeddedSecurityController<>(
            application, EmbeddedSecurityControllerFactory.getDbInstance(), provider,
            CEAppStarter.getTestApp().getServerConfiguration().getSecurityManagerConfiguration()
        );
    }

    private class PausedController extends CBEmbeddedSecurityController<ServletAuthApplication> {
        private final CountDownLatch reached = new CountDownLatch(1);
        private final CountDownLatch released = new CountDownLatch(1);
        private final boolean afterLock;

        PausedController(@NotNull SMCredentialsProvider provider, boolean afterLock) {
            super(
                LocalPasswordRevocationConcurrencyTest.this.application,
                EmbeddedSecurityControllerFactory.getDbInstance(), provider,
                CEAppStarter.getTestApp().getServerConfiguration().getSecurityManagerConfiguration()
            );
            this.afterLock = afterLock;
        }

        @Override
        protected void lockUserAuthentication(@NotNull Connection dbCon, @NotNull String id) throws SQLException, DBException {
            if (!afterLock) {
                pause();
            }
            super.lockUserAuthentication(dbCon, id);
            if (afterLock) {
                pause();
            }
        }

        void awaitReached() throws InterruptedException {
            Assertions.assertTrue(reached.await(TIMEOUT_SECONDS, TimeUnit.SECONDS), "Authentication lock was not reached");
        }

        void resume() {
            released.countDown();
        }

        private void pause() throws DBException {
            reached.countDown();
            try {
                if (!released.await(TIMEOUT_SECONDS, TimeUnit.SECONDS)) {
                    throw new DBException("Timed out waiting to resume authentication");
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new DBException("Authentication interrupted", e);
            }
        }
    }
}
