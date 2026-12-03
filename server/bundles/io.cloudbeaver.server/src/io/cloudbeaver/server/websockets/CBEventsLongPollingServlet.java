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
package io.cloudbeaver.server.websockets;

import io.cloudbeaver.model.session.BaseWebSession;
import io.cloudbeaver.model.session.WebHttpRequestInfo;
import io.cloudbeaver.server.CBConstants;
import io.cloudbeaver.server.WebAppSessionManager;
import io.cloudbeaver.server.WebAppUtils;
import io.cloudbeaver.utils.ServletAppUtils;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.jkiss.code.NotNull;
import org.jkiss.code.Nullable;
import org.jkiss.dbeaver.Log;
import org.jkiss.dbeaver.model.security.exception.SMAccessTokenExpiredException;
import org.jkiss.dbeaver.model.security.exception.SMException;
import org.jkiss.dbeaver.model.websocket.WSConstants;
import org.jkiss.dbeaver.model.websocket.WSUtils;
import org.jkiss.dbeaver.model.websocket.event.WSEvent;
import org.jkiss.dbeaver.model.websocket.event.session.WSSocketConnectedEvent;
import org.jkiss.dbeaver.runtime.DBWorkbench;
import org.jkiss.utils.CommonUtils;
import org.jkiss.utils.HttpConstants;
import org.jkiss.utils.rest.RpcConstants;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

public class CBEventsLongPollingServlet extends HttpServlet {

    private static final Log log = Log.getLog(CBEventsLongPollingServlet.class);

    private static final int POLL_TIMEOUT_SEC = 25;
    private static final int SESSION_IDLE_TIMEOUT_SEC = 60;
    private static final int MAX_CHANNELS_PER_SESSION = 16;
    private static final String EVENT_CHANNEL_PARAMETER = "eventChannelId";

    private volatile boolean running = false;
    private final Map<PollChannelKey, CBEventsLongPolling> sessions = new ConcurrentHashMap<>();
    private final List<SessionResolver> resolvers = List.of(
        new HeadlessSessionResolver(),
        new CookieSessionResolver()
    );

    @Override
    public void init() throws ServletException {
        super.init();
        running = true;
        new LongPollingMonitorJob(DBWorkbench.getPlatform(), this).scheduleMonitor();
    }

    @Override
    protected void doOptions(@NotNull HttpServletRequest req, @NotNull HttpServletResponse resp) {
        addCorsHeaders(req, resp);
        resp.setStatus(HttpServletResponse.SC_NO_CONTENT);
    }

    @Override
    protected void doGet(@NotNull HttpServletRequest req, @NotNull HttpServletResponse resp) throws IOException {
        addCorsHeaders(req, resp);

        try {
            final BaseWebSession ws = resolveSessionOrSendError(req, resp);
            if (ws == null) {
                return;
            }

            CBEventsLongPolling ps = getOrCreatePollSession(ws, req, resp);
            if (ps == null) {
                return;
            }
            ps.onPoll();

            List<WSEvent> events = ps.pollEvents(POLL_TIMEOUT_SEC);

            if (events.isEmpty()) {
                resp.setStatus(HttpServletResponse.SC_NO_CONTENT);
                return;
            }

            resp.setContentType(HttpConstants.CONTENT_TYPE_JSON);
            WSUtils.clientGson.toJson(Map.of("events", events), resp.getWriter());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            log.debug("Long-poll interrupted (likely client disconnected)", e);
            resp.setStatus(HttpServletResponse.SC_NO_CONTENT);
        }
    }

    @Override
    protected void doPost(@NotNull HttpServletRequest req, @NotNull HttpServletResponse resp) throws IOException {
        addCorsHeaders(req, resp);

        final BaseWebSession ws = resolveSessionOrSendError(req, resp);
        if (ws == null) {
            return;
        }

        CBEventsLongPolling ps = getOrCreatePollSession(ws, req, resp);
        if (ps == null) {
            return;
        }
        ps.onUserActivity();

        String json = new String(req.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        if (CommonUtils.isEmpty(json)) {
            sendError(resp, HttpServletResponse.SC_BAD_REQUEST, "Empty payload");
            return;
        }

        ps.onMessage(json);

        resp.setStatus(HttpServletResponse.SC_NO_CONTENT);

    }

    @Override
    public void destroy() {
        super.destroy();
        running = false;
        List<CBEventsLongPolling> openChannels;
        synchronized (sessions) {
            openChannels = List.copyOf(sessions.values());
            sessions.clear();
        }
        openChannels.forEach(CBEventsLongPolling::close);
        log.debug("HTTP Long-Polling transport stopped");
    }

    public void cleanupIdleSessions() {
        long now = System.currentTimeMillis();

        sessions.forEach((key, ps) -> {
            long idleMillis = now - ps.lastPoll();
            if (idleMillis > SESSION_IDLE_TIMEOUT_SEC * 1000L && sessions.remove(key, ps)) {
                try {
                    ps.close();
                } catch (Exception e) {
                    log.debug("Failed to remove event handler for " + key.sessionId(), e);
                }
            }
        });
    }

    public boolean isRunning() {
        return running;
    }

    @Nullable
    protected BaseWebSession resolveSessionOrSendError(
        @NotNull HttpServletRequest req,
        @NotNull HttpServletResponse resp
    ) {

        try {
            return resolveSession(req);
        } catch (SMException e) {
            log.debug("LP request rejected: access token expired");
            sendError(resp, HttpConstants.CODE_TOKEN_EXPIRED, e.getMessage());
        } catch (SecurityException e) {
            log.debug("LP request rejected: " + e.getMessage());
            sendError(resp, HttpConstants.CODE_UNAUTHORIZED, e.getMessage());
        }
        return null;
    }

    private void addCorsHeaders(@NotNull HttpServletRequest req, @NotNull HttpServletResponse resp) {
        String origin = req.getHeader("Origin");
        if (origin == null) {
            return;
        }

        resp.setHeader("Access-Control-Allow-Origin", origin);
        resp.setHeader("Access-Control-Allow-Credentials", "true");

        String reqHeaders = req.getHeader("Access-Control-Request-Headers");
        if (reqHeaders != null) {
            resp.setHeader("Access-Control-Allow-Headers", reqHeaders);
        }

        resp.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    }

    @Nullable
    protected BaseWebSession resolveSession(@NotNull HttpServletRequest req) throws SMException {
        for (SessionResolver r : resolvers) {
            BaseWebSession s = r.resolve(req);
            if (s != null) {
                return s;
            }
        }
        throw new SecurityException("No web session found for long-poll request");
    }

    @Nullable
    private CBEventsLongPolling getOrCreatePollSession(
        @NotNull BaseWebSession ws,
        @NotNull HttpServletRequest req,
        @NotNull HttpServletResponse resp
    ) {
        String rawChannelId = req.getParameter(EVENT_CHANNEL_PARAMETER);
        UUID channelId;
        try {
            channelId = rawChannelId == null ? null : UUID.fromString(rawChannelId);
        } catch (IllegalArgumentException e) {
            sendError(resp, HttpServletResponse.SC_BAD_REQUEST, "Invalid event channel ID");
            return null;
        }
        var key = new PollChannelKey(ws.getSessionId(), channelId);
        var existing = sessions.get(key);
        if (existing != null) {
            return existing;
        }

        // Register and close handlers outside the channel-map lock: session rotation takes the session lock first.
        var created = new CBEventsLongPolling(ws, this);
        created.handleWebSessionEvent(new WSSocketConnectedEvent(ws.getApplication().getApplicationRunId()));
        synchronized (sessions) {
            key = new PollChannelKey(created.webSession().getSessionId(), channelId);
            existing = sessions.get(key);
            String sid = key.sessionId();
            if (existing == null && (channelId == null || sessions.keySet().stream()
                .filter(channel -> channel.channelId() != null && channel.sessionId().equals(sid))
                .limit(MAX_CHANNELS_PER_SESSION).count() < MAX_CHANNELS_PER_SESSION)) {
                sessions.put(key, created);
                resp.setHeader(WSConstants.WS_SESSION_HEADER, sid);
                resp.setHeader(WSConstants.WS_SESSION_HEADER_LEGACY, sid);
                return created;
            }
        }
        created.close();
        if (existing == null) {
            sendError(resp, 429, "Too many event channels for this session");
        }
        return existing;
    }

    public static void sendError(
        @NotNull HttpServletResponse resp,
        int status,
        @NotNull String message
    ) {
        try {
            resp.setStatus(status);
            resp.setContentType(HttpConstants.CONTENT_TYPE_JSON);

            Map<String, Object> error = Map.of(
                "error", message,
                "status", status
            );

            RpcConstants.COMPACT_GSON.toJson(error, resp.getWriter());
        } catch (IOException e) {
            log.warn("Failed to send error response: " + status + " / " + message, e);
        }
    }

    @NotNull
    protected static WebHttpRequestInfo createRequestInfo(
        @Nullable String sessionId,
        @NotNull HttpServletRequest req
    ) {
        return new WebHttpRequestInfo(
            sessionId,
            req.getAttribute("locale"),
            req.getRemoteAddr(),
            req.getHeader(HttpConstants.HEADER_USER_AGENT)
        );
    }

    void rekeySession(@NotNull CBEventsLongPolling channel, @NotNull String oldSid, @NotNull String newSid) {
        synchronized (sessions) {
            sessions.forEach((key, existing) -> {
                if (key.sessionId().equals(oldSid) && existing == channel && sessions.remove(key, existing)) {
                    sessions.put(new PollChannelKey(newSid, key.channelId()), existing);
                }
            });
        }
    }

    private record PollChannelKey(@NotNull String sessionId, @Nullable UUID channelId) {
    }

    /**
     * Resolves a {@link BaseWebSession} from an incoming HTTP request.
     * <p>
     * Implementations may use different resolution strategies
     * (e.g. cookies, headers, tokens).
     * </p>
     *
     */
    public interface SessionResolver {
        /**
         * @return session or null if resolver is not applicable
         */
        @Nullable
        BaseWebSession resolve(@NotNull HttpServletRequest req) throws SMException;
    }

    public static class CookieSessionResolver implements SessionResolver {

        @Nullable
        @Override
        public BaseWebSession resolve(@NotNull HttpServletRequest req) {

            String sid = ServletAppUtils.getRequestCookie(req, CBConstants.CB_SESSION_COOKIE_NAME);

            if (CommonUtils.isEmpty(sid)) {
                return null;
            }

            WebHttpRequestInfo info = CBEventsLongPollingServlet.createRequestInfo(sid, req);

            WebAppSessionManager sm = WebAppUtils.getWebApplication().getSessionManager();

            return sm.getOrRestoreWebSession(info);
        }

    }

    public static class HeadlessSessionResolver implements SessionResolver {

        @Nullable
        @Override
        public BaseWebSession resolve(@NotNull HttpServletRequest req) throws SMException {

            String sid = ServletAppUtils.getHeaderOrLegacy(req, WSConstants.WS_SESSION_HEADER, WSConstants.WS_SESSION_HEADER_LEGACY);
            String token = req.getHeader(WSConstants.WS_AUTH_HEADER);

            if (CommonUtils.isEmpty(sid) && CommonUtils.isEmpty(token)) {
                return null;
            }

            WebHttpRequestInfo info = CBEventsLongPollingServlet.createRequestInfo(sid, req);

            try {
                WebAppSessionManager sm = WebAppUtils.getWebApplication().getSessionManager();

                return sm.getHeadlessSession(token, info, true);

            } catch (SMAccessTokenExpiredException te) {
                throw te;
            } catch (Exception e) {
                log.warn("Failed to resolve headless session", e);
                return null;
            }
        }
    }

}
