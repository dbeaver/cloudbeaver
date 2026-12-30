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
package io.cloudbeaver.service.security;

import io.cloudbeaver.auth.SMAuthProviderUnavailableException;
import org.jkiss.code.NotNull;
import org.jkiss.dbeaver.model.auth.AuthPropertyDescriptor;
import org.jkiss.dbeaver.model.auth.AuthPropertyEncryption;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;

public final class PasswordHasher {
    private static final SecureRandom RANDOM = new SecureRandom();
    // Each active Argon2id computation needs 19 MiB plus JVM overhead, including during password changes.
    private static final Semaphore HASH_SLOTS = new Semaphore(Math.min(4, Runtime.getRuntime().availableProcessors()), true);
    private static final int HASH_WAIT_SECONDS = 30;

    private PasswordHasher() {
    }

    @NotNull
    static String encryptForStorage(
        @NotNull AuthPropertyDescriptor property,
        @NotNull String userId,
        @NotNull String value
    ) throws SMAuthProviderUnavailableException {
        var storage = property.getStorageEncryption();
        if (storage == null) {
            return property.getEncryption().encrypt(userId, value);
        }
        byte[] salt = new byte[AuthPropertyEncryption.ARGON2_SALT_SIZE];
        RANDOM.nextBytes(salt);
        return hashWithLimit(storage, value, salt);
    }

    public static boolean verifyLegacyPassword(
        @NotNull String userName,
        @NotNull String clientPassword,
        @NotNull String storedHash
    ) {
        return storedHash.equals(AuthPropertyEncryption.hash.encrypt(userName, clientPassword));
    }

    public static boolean verifyArgon2Password(
        @NotNull String clientPassword,
        @NotNull String storedHash
    ) throws SMAuthProviderUnavailableException {
        byte[] stored;
        try {
            stored = Base64.getDecoder().decode(storedHash);
        } catch (IllegalArgumentException e) {
            return false;
        }
        if (stored.length != AuthPropertyEncryption.ARGON2_SALT_SIZE + AuthPropertyEncryption.ARGON2_HASH_SIZE) {
            return false;
        }
        byte[] salt = Arrays.copyOf(stored, AuthPropertyEncryption.ARGON2_SALT_SIZE);
        String computed = hashWithLimit(AuthPropertyEncryption.argon2id, clientPassword, salt);
        return MessageDigest.isEqual(storedHash.getBytes(StandardCharsets.US_ASCII), computed.getBytes(StandardCharsets.US_ASCII));
    }

    @NotNull
    private static String hashWithLimit(
        @NotNull AuthPropertyEncryption encryption,
        @NotNull String clientPassword,
        @NotNull byte[] salt
    ) throws SMAuthProviderUnavailableException {
        try {
            if (!HASH_SLOTS.tryAcquire(HASH_WAIT_SECONDS, TimeUnit.SECONDS)) {
                throw new SMAuthProviderUnavailableException("Password processing is busy. Try again later.");
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new SMAuthProviderUnavailableException("Password processing was interrupted", e);
        }
        try {
            return encryption.encrypt(Base64.getEncoder().encodeToString(salt), clientPassword);
        } finally {
            HASH_SLOTS.release();
        }
    }

}
