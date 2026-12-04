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
package io.cloudbeaver.model.session;

import io.cloudbeaver.CloudbeaverMockTest;
import io.cloudbeaver.DBWebException;
import io.cloudbeaver.WebSessionProjectImpl;
import io.cloudbeaver.model.WebAsyncTaskInfo;
import io.cloudbeaver.model.app.ServletAppConfiguration;
import io.cloudbeaver.model.app.ServletAuthApplication;
import org.eclipse.core.runtime.jobs.Job;
import org.jkiss.dbeaver.model.DBPDataSourceContainer;
import org.jkiss.dbeaver.model.access.DBACredentialsProvider;
import org.jkiss.dbeaver.model.auth.SMSession;
import org.jkiss.dbeaver.model.connection.DBPConnectionConfiguration;
import org.jkiss.dbeaver.model.connection.DBPDriver;
import org.jkiss.dbeaver.model.runtime.DBRProgressMonitor;
import org.jkiss.dbeaver.model.websocket.event.WSEventController;
import org.jkiss.utils.function.ThrowableConsumer;
import org.jkiss.utils.function.ThrowableFunction;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.time.Duration;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

public class WebSessionTest extends CloudbeaverMockTest {

    private WebSession session;

    @BeforeEach
    public void initWebSession() throws Exception {
        session = new WebSession(getFakeRequestInfo(), mockApplication(), Collections.emptyMap());
    }

    @Test
    public void localeAndBasicAttributes() throws Exception {
        // Locale
        session.setLocale("test-locale");
        Assertions.assertEquals("test-locale", session.getLocale());
        session.setLocale(null);
        Assertions.assertEquals(Locale.getDefault().getLanguage(), session.getLocale());

        // Persistent attribute must survive reset/close
        session.setAttribute("persistentKey", "persistValue", true);
        Assertions.assertEquals("persistValue", session.getAttribute("persistentKey"));

        // Non-persistent attribute created via getAttribute with creator/disposer
        AtomicBoolean disposed = new AtomicBoolean(false);
        ThrowableFunction<String, String, Exception> creator = (s) -> "created";
        ThrowableConsumer<String, Exception> disposer = (s) -> {
            disposed.set(true);
        };

        String created = session.getAttribute("createdKey", creator, disposer);
        Assertions.assertEquals("created", created);

        // persistent attribute should still be available
        Assertions.assertEquals("persistValue", session.getAttribute("persistentKey"));

        session.close();

        // persistent attribute should иу тгдд
        Assertions.assertNull(session.getAttribute("persistentKey"), "persistValue");
        Assertions.assertTrue(disposed.get(), "disposer must be invoked during close()");
    }

    @Test
    public void asyncTaskStatusNotFound() throws Exception {
        Assertions.assertThrows(
            DBWebException.class, () -> session.asyncTaskStatus("nonexistent-task", false),
            "DBWebException must be thrown for unknown async task"
        );
    }

    @Test
    public void asyncTaskCancellationNotifiesProcessor() throws Exception {
        WebAsyncTaskProcessor<?> processor = Mockito.mock(WebAsyncTaskProcessor.class);
        WebAsyncTaskInfo taskInfo = session.createAsyncTask("Test task");
        session.runAsyncTask(taskInfo, processor);

        session.asyncTaskCancel(taskInfo.getId());

        Mockito.verify(processor).cancel();
    }

    @Test
    public void cancellingQueuedTaskPublishesResultWithoutRunningProcessor() throws Exception {
        WebAsyncTaskProcessor<?> processor = Mockito.mock(WebAsyncTaskProcessor.class);
        Mockito.when(processor.supportsUserCancellationResult()).thenReturn(true);
        Object cancellationResult = new Object();
        Mockito.when(processor.getExtendedResults()).thenReturn(cancellationResult);

        Job.getJobManager().suspend();
        try {
            WebAsyncTaskInfo task = session.createAndRunAsyncTask("Queued test task", processor);
            Assertions.assertTrue(session.asyncTaskCancel(task.getId()));
            Assertions.assertFalse(session.asyncTaskCancel(task.getId()));

            Assertions.assertFalse(task.isRunning());
            Assertions.assertNull(task.getError());
            Assertions.assertSame(cancellationResult, task.getExtendedResult());
            Mockito.verify(processor).cancel();
            Mockito.verify(processor).prepareUserCancellationResult();
            Mockito.verify(processor, Mockito.never()).run(Mockito.any());
        } finally {
            Job.getJobManager().resume();
        }
    }

    @Test
    public void cancellingFinishedTaskPreservesResult() throws Exception {
        WebAsyncTaskProcessor<String> processor = new WebAsyncTaskProcessor<>() {
            @Override
            public boolean supportsUserCancellationResult() {
                return true;
            }

            @Override
            public void run(DBRProgressMonitor monitor) {
                this.result = "original result";
            }
        };
        WebAsyncTaskInfo task = session.createAndRunAsyncTask("Finished test task", processor);
        Assertions.assertTimeoutPreemptively(Duration.ofSeconds(10), () -> task.getJob().join());
        Assertions.assertFalse(session.asyncTaskCancel(task.getId()));

        Assertions.assertFalse(task.isUserCancellationRequested());
        Assertions.assertNull(task.getError());
        Assertions.assertEquals("original result", task.getResult());
    }

    @Test
    public void acceptedCancellationWinsOverSuccessfulCompletion() throws Exception {
        var readyToReturn = new CountDownLatch(1);
        var allowReturn = new CountDownLatch(1);
        WebAsyncTaskProcessor<String> processor = new WebAsyncTaskProcessor<>() {
            @Override
            public boolean supportsUserCancellationResult() {
                return true;
            }

            @Override
            public void prepareUserCancellationResult() {
                this.result = "canceled";
                this.extendedResults = "cancellation result";
            }

            @Override
            public void run(DBRProgressMonitor monitor) throws InterruptedException {
                this.result = "success";
                this.extendedResults = "query result";
                readyToReturn.countDown();
                Assertions.assertTrue(allowReturn.await(5, TimeUnit.SECONDS));
            }
        };
        WebAsyncTaskInfo task = session.createAndRunAsyncTask("Completion race test task", processor);
        try {
            Assertions.assertTrue(readyToReturn.await(5, TimeUnit.SECONDS));
            Assertions.assertTrue(session.asyncTaskCancel(task.getId()));
            Assertions.assertTrue(task.isRunning());
        } finally {
            allowReturn.countDown();
            Assertions.assertTimeoutPreemptively(Duration.ofSeconds(5), () -> task.getJob().join());
        }
        Assertions.assertFalse(task.isRunning());
        Assertions.assertNull(task.getError());
        Assertions.assertEquals("canceled", task.getResult());
        Assertions.assertEquals("cancellation result", task.getExtendedResult());
    }

    @Test
    public void authInfoIsIdentifiedByProviderAndConfiguration() throws Exception {
        WebAuthInfo firstConfig = mockAuthInfo("ldap", "ldap-1");
        WebAuthInfo secondConfig = mockAuthInfo("ldap", "ldap-2");
        WebAuthInfo updatedFirstConfig = mockAuthInfo("ldap", "ldap-1");

        session.addAuthInfo(firstConfig);
        session.addAuthInfo(secondConfig);

        Assertions.assertEquals(2, session.getAllAuthInfo().size());
        Assertions.assertSame(firstConfig, session.getAuthInfo("ldap", "ldap-1"));
        Assertions.assertSame(secondConfig, session.getAuthInfo("ldap", "ldap-2"));
        Assertions.assertNull(session.getAuthInfo("ldap", "ldap-3"));

        session.addAuthInfo(updatedFirstConfig);

        Assertions.assertEquals(2, session.getAllAuthInfo().size());
        Assertions.assertSame(updatedFirstConfig, session.getAuthInfo("ldap", "ldap-1"));
        Assertions.assertSame(secondConfig, session.getAuthInfo("ldap", "ldap-2"));

        Assertions.assertEquals(List.of(secondConfig), session.removeAuthInfo("ldap", "ldap-2"));
        Assertions.assertNull(session.getAuthInfo("ldap", "ldap-2"));
        Assertions.assertSame(updatedFirstConfig, session.getAuthInfo("ldap", "ldap-1"));
    }

    @Test
    public void providerOnlyRemovalKeepsSingleTargetBehavior() throws Exception {
        WebAuthInfo firstConfig = mockAuthInfo("ldap", "ldap-1");
        WebAuthInfo secondConfig = mockAuthInfo("ldap", "ldap-2");
        session.addAuthInfo(firstConfig);
        session.addAuthInfo(secondConfig);

        Assertions.assertEquals(List.of(firstConfig), session.removeAuthInfo("ldap"));
        Assertions.assertNull(session.getAuthInfo("ldap", "ldap-1"));
        Assertions.assertSame(secondConfig, session.getAuthInfo("ldap", "ldap-2"));
    }

    @Test
    public void inputOnlyAuthRemainsRestrictedDuringCredentialProviderCallback() throws Exception {
        SMSession authSession = Mockito.mock(
            SMSession.class,
            Mockito.withSettings().extraInterfaces(DBACredentialsProvider.class)
        );
        DBACredentialsProvider contextCredentialsProvider = (DBACredentialsProvider) authSession;
        WebAuthInfo authInfo = mockAuthInfo("entra", "entra-1");
        Mockito.when(authInfo.getAuthSession()).thenReturn(authSession);
        session.addAuthInfo(authInfo);

        DBPDataSourceContainer dataSource = Mockito.mock(DBPDataSourceContainer.class);
        DBPDriver driver = Mockito.mock(DBPDriver.class);
        Mockito.when(dataSource.getDriver()).thenReturn(driver);
        DBPConnectionConfiguration configuration = new DBPConnectionConfiguration();

        session.provideInputAuthParameters(session.getProgressMonitor(), dataSource, configuration);
        session.provideAuthParameters(session.getProgressMonitor(), dataSource, configuration);

        Assertions.assertEquals(
            true,
            configuration.getRuntimeAttribute(WebSession.RUNTIME_PARAM_INPUT_AUTH_ONLY)
        );
        Mockito.verify(contextCredentialsProvider, Mockito.never()).provideAuthParameters(
            Mockito.any(),
            Mockito.any(),
            Mockito.any()
        );
    }

    @Test
    public void projectLookupFallsBackToActiveProjectOnlyForMissingId() {
        WebSessionProjectImpl activeProject = Mockito.mock(WebSessionProjectImpl.class);
        WebSessionProjectImpl accessibleProject = Mockito.mock(WebSessionProjectImpl.class);
        Mockito.when(activeProject.getId()).thenReturn("active-project");
        Mockito.when(accessibleProject.getId()).thenReturn("accessible-project");

        WebSessionWorkspace workspace = session.getWorkspace();
        session.addSessionProject(activeProject);
        session.addSessionProject(accessibleProject);
        workspace.setActiveProject(activeProject);

        Assertions.assertSame(activeProject, session.getProjectById(null));
        Assertions.assertSame(accessibleProject, session.getProjectById("accessible-project"));
        Assertions.assertNull(session.getProjectById("inaccessible-project"));
    }

    private WebHttpRequestInfo getFakeRequestInfo() {
        return new WebHttpRequestInfo(
            "test-session-id",
            "en",
            "127.0.0.1",
            "JUnit"
        );
    }

    private ServletAuthApplication mockApplication() {
        ServletAuthApplication app = Mockito.mock(ServletAuthApplication.class);
        WSEventController eventController = Mockito.mock(WSEventController.class);

        // Make configuration/anonymous checks safe for constructor
        Mockito.when(app.isAnonymousAccessEnabled()).thenReturn(false);
        Mockito.when(app.getEventController()).thenReturn(eventController);
        Mockito.when(app.getAppConfiguration()).thenReturn(Mockito.mock(ServletAppConfiguration.class));
        return app;
    }

    private WebAuthInfo mockAuthInfo(String providerId, String configurationId) {
        WebAuthInfo authInfo = Mockito.mock(WebAuthInfo.class);
        Mockito.when(authInfo.getAuthProvider()).thenReturn(providerId);
        Mockito.when(authInfo.getAuthConfiguration()).thenReturn(configurationId);
        Mockito.when(authInfo.getAuthSession()).thenReturn(Mockito.mock(SMSession.class));
        return authInfo;
    }
}
