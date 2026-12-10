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
package io.cloudbeaver.service.auth;

import jakarta.servlet.http.HttpServletRequest;
import org.eclipse.jetty.ee11.servlet.ServletContextRequest;
import org.jkiss.code.NotNull;
import org.jkiss.code.Nullable;

import java.net.InetAddress;
import java.net.InetSocketAddress;

/**
 * Verifies the immediate transport peer before accepting reverse-proxy identity claims.
 * The proxy must also remove client-supplied identity headers before injecting authenticated claims.
 */
public final class RPTrustedProxy {

    private RPTrustedProxy() {
    }

    public static boolean isTrusted(@NotNull HttpServletRequest request, @Nullable String trustedProxyAddresses) {
        if (trustedProxyAddresses == null || trustedProxyAddresses.isBlank()) {
            return false;
        }
        InetAddress peer;
        try {
            // ForwardedRequestCustomizer rewrites servlet/metadata addresses, but not the connection's endpoint.
            var contextRequest = ServletContextRequest.getServletContextRequest(request);
            var connection = contextRequest.getConnectionMetaData().getConnection();
            if (connection == null || connection.getEndPoint() == null ||
                !(connection.getEndPoint().getRemoteSocketAddress() instanceof InetSocketAddress socketAddress) ||
                socketAddress.getAddress() == null
            ) {
                return false;
            }
            peer = socketAddress.getAddress();
        } catch (IllegalStateException e) {
            // No verified Jetty transport: never fall back to request headers or getRemoteAddr().
            return false;
        }
        boolean matches = false;
        for (String entry : trustedProxyAddresses.split("[,\\r\\n]")) {
            String address = entry.trim();
            if (address.isEmpty()) {
                continue;
            }
            try {
                // Literal-only parsing avoids DNS lookups, hostnames, wildcards and implicit network ranges.
                matches |= peer.equals(InetAddress.ofLiteral(address));
            } catch (IllegalArgumentException e) {
                return false;
            }
        }
        return matches;
    }
}
