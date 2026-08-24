import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { MetricsCollector, metricsCollector } from './metrics';

describe('MetricsCollector', () => {
    let collector: MetricsCollector;

    beforeEach(() => {
        collector = new MetricsCollector();
    });

    afterEach(() => {
        collector.reset();
    });

    describe('CPU Metrics', () => {
        it('should return CPU metrics with valid structure', () => {
            const metrics = collector.getCPUMetrics();

            expect(metrics).toHaveProperty('usage');
            expect(metrics).toHaveProperty('cores');
            expect(metrics).toHaveProperty('model');
            expect(metrics).toHaveProperty('speed');

            expect(typeof metrics.usage).toBe('number');
            expect(metrics.usage).toBeGreaterThanOrEqual(0);
            expect(metrics.usage).toBeLessThanOrEqual(100);
            expect(metrics.cores).toBeGreaterThan(0);
        });

        it('should return realistic CPU usage percentages', () => {
            for (let i = 0; i < 3; i++) {
                const metrics = collector.getCPUMetrics();
                expect(metrics.usage).toBeGreaterThanOrEqual(0);
                expect(metrics.usage).toBeLessThanOrEqual(100);
            }
        });
    });

    describe('Memory Metrics', () => {
        it('should return memory metrics with valid structure', () => {
            const metrics = collector.getMemoryMetrics();

            expect(metrics).toHaveProperty('total');
            expect(metrics).toHaveProperty('used');
            expect(metrics).toHaveProperty('free');
            expect(metrics).toHaveProperty('usagePercent');

            expect(metrics.total).toBeGreaterThan(0);
            expect(metrics.used + metrics.free).toBeCloseTo(metrics.total, -6);
            expect(metrics.usagePercent).toBeGreaterThanOrEqual(0);
            expect(metrics.usagePercent).toBeLessThanOrEqual(100);
        });

        it('should have valid memory usage percentage', () => {
            const metrics = collector.getMemoryMetrics();
            const calculated = (metrics.used / metrics.total) * 100;

            expect(Math.abs(metrics.usagePercent - calculated)).toBeLessThan(1);
        });
    });

    describe('Disk Metrics', () => {
        it('should return disk metrics with valid structure', () => {
            const metrics = collector.getDiskMetrics();

            expect(metrics).toHaveProperty('total');
            expect(metrics).toHaveProperty('used');
            expect(metrics).toHaveProperty('available');
            expect(metrics).toHaveProperty('usagePercent');

            if (metrics.total > 0) {
                expect(metrics.used).toBeLessThanOrEqual(metrics.total);
                expect(metrics.available).toBeLessThanOrEqual(metrics.total);
                expect(metrics.usagePercent).toBeGreaterThanOrEqual(0);
                expect(metrics.usagePercent).toBeLessThanOrEqual(100);
            }
        });
    });

    describe('Network Metrics', () => {
        it('should return network metrics with valid structure', () => {
            const metrics = collector.getNetworkMetrics();

            expect(metrics).toHaveProperty('bytesReceived');
            expect(metrics).toHaveProperty('bytesSent');
            expect(metrics).toHaveProperty('packetsReceived');
            expect(metrics).toHaveProperty('packetsSent');

            expect(metrics.bytesReceived).toBeGreaterThanOrEqual(0);
            expect(metrics.bytesSent).toBeGreaterThanOrEqual(0);
            expect(metrics.packetsReceived).toBeGreaterThanOrEqual(0);
            expect(metrics.packetsSent).toBeGreaterThanOrEqual(0);
        });
    });

    describe('Process Metrics', () => {
        it('should return process metrics with valid structure', () => {
            const metrics = collector.getProcessMetrics();

            expect(metrics).toHaveProperty('pid');
            expect(metrics).toHaveProperty('memory');
            expect(metrics).toHaveProperty('memoryPercent');
            expect(metrics).toHaveProperty('cpuPercent');
            expect(metrics).toHaveProperty('uptime');

            expect(metrics.pid).toBe(process.pid);
            expect(metrics.memory).toBeGreaterThan(0);
            expect(metrics.memoryPercent).toBeGreaterThanOrEqual(0);
            expect(metrics.uptime).toBeGreaterThan(0);
        });
    });

    describe('Query Performance Tracking', () => {
        it('should track successful queries', () => {
            collector.recordQueryMetric(100, true);
            collector.recordQueryMetric(150, true);
            collector.recordQueryMetric(120, true);

            const metrics = collector.getQueryPerformanceMetrics();

            expect(metrics.totalQueries).toBe(3);
            expect(metrics.averageLatency).toBeCloseTo(123.33, 1);
            expect(metrics.successRate).toBe(100);
        });

        it('should track failed queries', () => {
            collector.recordQueryMetric(100, true);
            collector.recordQueryMetric(150, false);
            collector.recordQueryMetric(120, true);

            const metrics = collector.getQueryPerformanceMetrics();

            expect(metrics.totalQueries).toBe(3);
            expect(metrics.successRate).toBeCloseTo(66.67, 1);
        });

        it('should calculate p99 latency correctly', () => {
            // Add 100 queries with varying latencies
            for (let i = 0; i < 100; i++) {
                collector.recordQueryMetric(i + 1, true);
            }

            const metrics = collector.getQueryPerformanceMetrics();

            expect(metrics.totalQueries).toBe(100);
            expect(metrics.p99Latency).toBeGreaterThan(0);
            expect(metrics.p99Latency).toBeLessThanOrEqual(100);
        });

        it('should return zero metrics when no queries recorded', () => {
            const metrics = collector.getQueryPerformanceMetrics();

            expect(metrics.totalQueries).toBe(0);
            expect(metrics.averageLatency).toBe(0);
            expect(metrics.successRate).toBe(100);
        });
    });

    describe('Cache Metrics', () => {
        it('should track cache hits and misses', () => {
            collector.recordCacheHit();
            collector.recordCacheHit();
            collector.recordCacheMiss();

            const metrics = collector.getCacheMetrics();

            expect(metrics.hits).toBe(2);
            expect(metrics.misses).toBe(1);
            expect(metrics.hitRate).toBeCloseTo(66.67, 1);
        });

        it('should track cache size', () => {
            collector.setCacheSize(1024);
            let metrics = collector.getCacheMetrics();
            expect(metrics.size).toBe(1024);

            collector.setCacheSize(2048);
            metrics = collector.getCacheMetrics();
            expect(metrics.size).toBe(2048);
        });

        it('should return correct hit rate with no cache operations', () => {
            const metrics = collector.getCacheMetrics();

            expect(metrics.hits).toBe(0);
            expect(metrics.misses).toBe(0);
            expect(metrics.hitRate).toBe(0);
        });
    });

    describe('Comprehensive Metrics Collection', () => {
        it('should collect all metrics with valid structure', async () => {
            const metrics = await collector.collectMetrics();

            expect(metrics).toHaveProperty('timestamp');
            expect(metrics).toHaveProperty('cpu');
            expect(metrics).toHaveProperty('memory');
            expect(metrics).toHaveProperty('disk');
            expect(metrics).toHaveProperty('network');
            expect(metrics).toHaveProperty('process');
            expect(metrics).toHaveProperty('queryPerformance');
            expect(metrics).toHaveProperty('cache');

            expect(metrics.timestamp).toBeGreaterThan(0);
            expect(metrics.cpu.usage).toBeGreaterThanOrEqual(0);
            expect(metrics.memory.usagePercent).toBeGreaterThanOrEqual(0);
        });

        it('should have valid timestamp', async () => {
            const before = Date.now();
            const metrics = await collector.collectMetrics();
            const after = Date.now();

            expect(metrics.timestamp).toBeGreaterThanOrEqual(before);
            expect(metrics.timestamp).toBeLessThanOrEqual(after);
        });
    });

    describe('Metrics Reset', () => {
        it('should reset all metrics', () => {
            collector.recordQueryMetric(100);
            collector.recordCacheHit();
            collector.setCacheSize(1024);

            collector.reset();

            const queryMetrics = collector.getQueryPerformanceMetrics();
            const cacheMetrics = collector.getCacheMetrics();

            expect(queryMetrics.totalQueries).toBe(0);
            expect(cacheMetrics.hits).toBe(0);
            expect(cacheMetrics.size).toBe(0);
        });
    });

    describe('Global Metrics Collector', () => {
        it('should provide global collector instance', () => {
            expect(metricsCollector).toBeInstanceOf(MetricsCollector);
            expect(metricsCollector.collectMetrics).toBeDefined();
        });
    });

    describe('Metrics Accuracy', () => {
        it('memory metrics should be within 5% of system reality', () => {
            const metrics = collector.getMemoryMetrics();
            const systemMemory = require('os').totalmem();

            expect(Math.abs(metrics.total - systemMemory)).toBeLessThan(systemMemory * 0.05);
        });

        it('cpu metrics should return reasonable values', () => {
            const metrics = collector.getCPUMetrics();
            const cores = require('os').cpus().length;

            expect(Math.abs(metrics.cores - cores)).toBe(0);
        });
    });
});
