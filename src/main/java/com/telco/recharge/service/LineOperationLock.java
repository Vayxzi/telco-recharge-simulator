package com.telco.recharge.service;

import org.springframework.stereotype.Component;

import java.util.concurrent.locks.ReentrantLock;
import java.util.function.Supplier;

/**
 * Serializes balance-mutating transactions so concurrent requests against SQLite
 * never overwrite each other's updates (lost updates).
 */
@Component
public class LineOperationLock {

    private final ReentrantLock lock = new ReentrantLock(true);

    public <T> T execute(Supplier<T> action) {
        lock.lock();
        try {
            return action.get();
        } finally {
            lock.unlock();
        }
    }
}