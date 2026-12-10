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

import io.cloudbeaver.model.session.WebSession;
import io.cloudbeaver.service.auth.RPSessionHandler;
import io.cloudbeaver.service.auth.RPTrustedProxy;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.eclipse.jetty.ee11.servlet.ServletContextHandler;
import org.eclipse.jetty.ee11.servlet.ServletHolder;
import org.eclipse.jetty.server.ForwardedRequestCustomizer;
import org.eclipse.jetty.server.HttpConfiguration;
import org.eclipse.jetty.server.HttpConnectionFactory;
import org.eclipse.jetty.server.Server;
import org.eclipse.jetty.server.ServerConnector;
import org.jkiss.code.NotNull;
import org.jkiss.code.Nullable;
import org.jkiss.dbeaver.model.security.SMAuthProviderCustomConfiguration;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

public class RPTrustedProxyTest {

    @Test
    public void trustsOnlyConfiguredSocketPeer() throws Exception {
        Assertions.assertEquals("true:127.0.0.1", request("127.0.0.1"));
        Assertions.assertEquals("false:127.0.0.1", request("192.0.2.1"));
        Assertions.assertEquals("true:127.0.0.1", request(" 192.0.2.1,\r\n 127.0.0.1 \n::1"));
    }

    @Test
    public void missingOrInvalidConfigurationFailsClosed() throws Exception {
        for (String addresses : new String[] {null, "", " , \n", "*", "localhost", "127.0.0.1/8", "127.0.0.1,invalid"}) {
            Assertions.assertEquals("false:127.0.0.1", request(addresses), "Configuration: " + addresses);
        }
    }

    @Test
    public void forwardedHeadersCannotImpersonateTrustedPeer() throws Exception {
        // Confirm Jetty really rewrote getRemoteAddr(), while the actual socket peer remains untrusted.
        Assertions.assertEquals("false:192.0.2.1", request("192.0.2.1", "Forwarded", "for=192.0.2.1;proto=https"));
        Assertions.assertEquals("false:192.0.2.1", request("192.0.2.1", "X-Forwarded-For", "192.0.2.1"));
        // The inverse also matters: a trusted proxy's end-user address is not the proxy address.
        Assertions.assertEquals("true:192.0.2.1", request("127.0.0.1", "Forwarded", "for=192.0.2.1"));
    }

    @Test
    public void servletAddressWithoutTransportIsNotTrusted() {
        HttpServletRequest request = Mockito.mock(HttpServletRequest.class);
        Mockito.when(request.getRemoteAddr()).thenReturn("127.0.0.1");

        Assertions.assertFalse(RPTrustedProxy.isTrusted(request, "127.0.0.1"));
        Mockito.verify(request, Mockito.never()).getRemoteAddr();
        Mockito.verify(request, Mockito.never()).getHeader(Mockito.anyString());
    }

    @Test
    public void untrustedRequestIsIgnoredBeforeReadingClaimsOrAccessingSecurityController() throws Exception {
        HttpServletRequest request = Mockito.mock(HttpServletRequest.class);
        WebSession session = Mockito.mock(WebSession.class);
        SMAuthProviderCustomConfiguration configuration = Mockito.mock(SMAuthProviderCustomConfiguration.class);
        Mockito.when(configuration.getParameter("trusted-proxy-addresses")).thenReturn("127.0.0.1");
        var authenticate = RPSessionHandler.class.getDeclaredMethod(
            "reverseProxyAuthentication", HttpServletRequest.class, WebSession.class, SMAuthProviderCustomConfiguration.class
        );
        authenticate.setAccessible(true);

        authenticate.invoke(new RPSessionHandler(), request, session, configuration);

        Mockito.verifyNoInteractions(session);
        Mockito.verify(request, Mockito.never()).getHeader(Mockito.anyString());
    }

    @NotNull
    private static String request(@Nullable String addresses, @NotNull String... headers) throws Exception {
        Server server = new Server();
        HttpConfiguration httpConfiguration = new HttpConfiguration();
        httpConfiguration.addCustomizer(new ForwardedRequestCustomizer());
        ServerConnector connector = new ServerConnector(server, new HttpConnectionFactory(httpConfiguration));
        connector.setHost("127.0.0.1");
        connector.setPort(0);
        server.addConnector(connector);
        ServletContextHandler context = new ServletContextHandler();
        context.setContextPath("/");
        context.addServlet(new ServletHolder(new HttpServlet() {
            @Override
            protected void doGet(@NotNull HttpServletRequest request, @NotNull HttpServletResponse response) throws IOException {
                response.getWriter().write(RPTrustedProxy.isTrusted(request, addresses) + ":" + request.getRemoteAddr());
            }
        }), "/*");
        server.setHandler(context);
        try {
            server.start();
            try (HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build()) {
                var builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + connector.getLocalPort() + "/"))
                    .timeout(Duration.ofSeconds(5));
                if (headers.length > 0) {
                    builder.headers(headers);
                }
                var response = client.send(builder.build(), HttpResponse.BodyHandlers.ofString());
                Assertions.assertEquals(200, response.statusCode());
                return response.body();
            }
        } finally {
            server.stop();
        }
    }
}
