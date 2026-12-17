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
package io.cloudbeaver.auth.provider.local;

import org.bouncycastle.crypto.generators.Argon2BytesGenerator;
import org.bouncycastle.crypto.params.Argon2Parameters;
import org.jkiss.code.NotNull;
import org.jkiss.dbeaver.DBException;
import org.jkiss.dbeaver.model.auth.AuthPropertyEncryption;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;

public final class LocalPasswordHasher {
    public static final int VERSION_MD5 = 0;
    public static final int VERSION_ARGON2ID = 1;
    public static final int CURRENT_VERSION = VERSION_ARGON2ID;

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final int SALT_SIZE = 16;
    private static final int HASH_SIZE = 32;
    // Each active Argon2id computation needs 19 MiB plus JVM overhead, including during password changes.
    private static final Semaphore HASH_SLOTS = new Semaphore(Math.min(4, Runtime.getRuntime().availableProcessors()), true);
    private static final int HASH_WAIT_SECONDS = 30;

    public static final class HashUnavailableException extends DBException {
        private HashUnavailableException() {
            super("Password processing is busy. Try again later.");
        }

        private HashUnavailableException(@NotNull InterruptedException cause) {
            super("Password processing was interrupted", cause);
        }
    }

    private LocalPasswordHasher() {
    }

    @NotNull
    public static String hashPassword(@NotNull String clientPassword) throws HashUnavailableException {
        byte[] salt = new byte[SALT_SIZE];
        RANDOM.nextBytes(salt);
        return Base64.getEncoder().encodeToString(argon2id(clientPassword, salt));
    }

    public static boolean verifyPassword(
        @NotNull String userName,
        @NotNull String clientPassword,
        @NotNull String storedHash,
        int version
    ) throws HashUnavailableException {
        return switch (version) {
            case VERSION_MD5 -> storedHash.equals(AuthPropertyEncryption.hash.encrypt(userName, clientPassword));
            case VERSION_ARGON2ID -> {
                byte[] stored;
                try {
                    stored = Base64.getDecoder().decode(storedHash);
                } catch (IllegalArgumentException e) {
                    yield false;
                }
                yield stored.length == SALT_SIZE + HASH_SIZE
                    && MessageDigest.isEqual(stored, argon2id(clientPassword, Arrays.copyOf(stored, SALT_SIZE)));
            }
            default -> false;
        };
    }

    @NotNull
    private static byte[] argon2id(@NotNull String clientPassword, @NotNull byte[] salt) throws HashUnavailableException {
        try {
            if (!HASH_SLOTS.tryAcquire(HASH_WAIT_SECONDS, TimeUnit.SECONDS)) {
                throw new HashUnavailableException();
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new HashUnavailableException(e);
        }
        try {
            return computeArgon2id(clientPassword, salt);
        } finally {
            HASH_SLOTS.release();
        }
    }

    // Version 1 stores salt || digest. Changing these parameters requires a new credential version.
    @NotNull
    private static byte[] computeArgon2id(@NotNull String clientPassword, @NotNull byte[] salt) {
        var generator = new Argon2BytesGenerator();
        generator.init(new Argon2Parameters.Builder(Argon2Parameters.ARGON2_id)
            .withVersion(Argon2Parameters.ARGON2_VERSION_13)
            .withMemoryAsKB(19 * 1024)
            .withIterations(2)
            .withParallelism(1)
            .withSalt(salt)
            .build());
        byte[] result = Arrays.copyOf(salt, SALT_SIZE + HASH_SIZE);
        generator.generateBytes(clientPassword.getBytes(StandardCharsets.UTF_8), result, SALT_SIZE, HASH_SIZE);
        return result;
    }
}
