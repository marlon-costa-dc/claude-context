import * as os from 'os';
import * as fs from 'fs';
import * as path from 'path';
import { execSync } from 'child_process';

/**
 * System Metrics Collection Module
 * Provides comprehensive system monitoring for CPU, memory, disk, and network
 */

export interface CPUMetrics {
    usage: number; // Percentage (0-100)
    cores: number;
    model: string;
    speed: number; // MHz
}

export interface MemoryMetrics {
    total: number; // Bytes
    used: number; // Bytes
    free: number; // Bytes
    usagePercent: number; // Percentage (0-100)
}

export interface DiskMetrics {
    total: number; // Bytes
    used: number; // Bytes
    available: number; // Bytes
    usagePercent: number; // Percentage (0-100)
}

export interface NetworkMetrics {
    bytesReceived: number;
    bytesSent: number;
    packetsReceived: number;
    packetsSent: number;
}

export interface ProcessMetrics {
    pid: number;
    memory: number; // Bytes
    memoryPercent: number; // Percentage
    cpuPercent: number; // Percentage
    uptime: number; // Seconds
}

export interface QueryPerformanceMetrics {
    totalQueries: number;
    averageLatency: number; // ms
    p99Latency: number; // ms
    successRate: number; // Percentage
}

export interface CacheMetrics {
    hits: number;
    misses: number;
    hitRate: number; // Percentage
    size: number; // Bytes
}

export interface SyncMetrics {
    totalAttempts: number;
    successful: number;
    skipped: number;
    failed: number;
    skipRate: number; // Percentage
}

export interface SystemMetrics {
    timestamp: number;
    cpu: CPUMetrics;
    memory: MemoryMetrics;
    disk: DiskMetrics;
    network: NetworkMetrics;
    process: ProcessMetrics;
    queryPerformance: QueryPerformanceMetrics;
    cache: CacheMetrics;
    sync?: SyncMetrics;
}

/**
 * Metrics Collector
 * Gathers and tracks system metrics over time
 */
export class MetricsCollector {
    private lastCPUMeasurement: { time: number; idle: number; total: number } | null = null;
    private queryMetricsHistory: Array<{ latency: number; success: boolean }> = [];
    private cacheMetrics = { hits: 0, misses: 0, size: 0 };
    private syncMetrics = { attempts: 0, successful: 0, skipped: 0, failed: 0 };
    private maxHistorySize = 1000;

    /**
     * Collect CPU metrics
     */
    getCPUMetrics(): CPUMetrics {
        const cpus = os.cpus();
        const usage = this.calculateCPUUsage();

        return {
            usage,
            cores: cpus.length,
            model: cpus[0]?.model || 'Unknown',
            speed: cpus[0]?.speed || 0
        };
    }

    /**
     * Calculate CPU usage percentage
     * Uses /proc/stat for more accurate measurement on Linux
     */
    private calculateCPUUsage(): number {
        try {
            if (process.platform === 'linux') {
                const stats = fs.readFileSync('/proc/stat', 'utf-8').split('\n')[0];
                const fields = stats.split(/\s+/).slice(1).map(Number);

                const idle = fields[3];
                const total = fields.reduce((a, b) => a + b, 0);

                if (this.lastCPUMeasurement) {
                    const idleDiff = idle - this.lastCPUMeasurement.idle;
                    const totalDiff = total - this.lastCPUMeasurement.total;
                    const usage = totalDiff === 0 ? 0 : 100 * (1 - idleDiff / totalDiff);
                    this.lastCPUMeasurement = { time: Date.now(), idle, total };
                    return Math.min(100, Math.max(0, usage));
                }

                this.lastCPUMeasurement = { time: Date.now(), idle, total };
                return 0;
            }

            // Fallback: use os module average
            const cpus = os.cpus();
            let totalIdle = 0;
            let totalTick = 0;

            cpus.forEach(cpu => {
                for (const type in cpu.times) {
                    totalTick += cpu.times[type as keyof typeof cpu.times];
                }
                totalIdle += cpu.times.idle;
            });

            const idle = totalIdle / cpus.length;
            const total = totalTick / cpus.length;
            const usage = 100 - ~~(100 * idle / total);

            return Math.min(100, Math.max(0, usage));
        } catch (error) {
            console.error('[METRICS] Error calculating CPU usage:', error);
            return 0;
        }
    }

    /**
     * Collect memory metrics
     */
    getMemoryMetrics(): MemoryMetrics {
        const totalMemory = os.totalmem();
        const freeMemory = os.freemem();
        const usedMemory = totalMemory - freeMemory;

        return {
            total: totalMemory,
            used: usedMemory,
            free: freeMemory,
            usagePercent: (usedMemory / totalMemory) * 100
        };
    }

    /**
     * Collect disk metrics
     */
    getDiskMetrics(): DiskMetrics {
        try {
            if (process.platform === 'linux') {
                const result = execSync('df -B1 / 2>/dev/null || df /', { encoding: 'utf-8' });
                const lines = result.trim().split('\n');

                if (lines.length > 1) {
                    const fields = lines[1].split(/\s+/);
                    const total = parseInt(fields[1], 10) || 0;
                    const used = parseInt(fields[2], 10) || 0;
                    const available = parseInt(fields[3], 10) || 0;

                    return {
                        total,
                        used,
                        available,
                        usagePercent: total === 0 ? 0 : (used / total) * 100
                    };
                }
            }
        } catch (error) {
            console.error('[METRICS] Error getting disk metrics:', error);
        }

        // Fallback: estimate based on home directory
        return {
            total: 0,
            used: 0,
            available: 0,
            usagePercent: 0
        };
    }

    /**
     * Collect network metrics
     */
    getNetworkMetrics(): NetworkMetrics {
        try {
            if (process.platform === 'linux') {
                const result = fs.readFileSync('/proc/net/dev', 'utf-8');
                const lines = result.split('\n').slice(2);

                let bytesReceived = 0;
                let bytesSent = 0;
                let packetsReceived = 0;
                let packetsSent = 0;

                lines.forEach(line => {
                    if (line.includes('lo')) return; // Skip loopback

                    const parts = line.split(/\s+/);
                    if (parts.length >= 10) {
                        bytesReceived += parseInt(parts[1], 10) || 0;
                        packetsReceived += parseInt(parts[2], 10) || 0;
                        bytesSent += parseInt(parts[9], 10) || 0;
                        packetsSent += parseInt(parts[10], 10) || 0;
                    }
                });

                return {
                    bytesReceived,
                    bytesSent,
                    packetsReceived,
                    packetsSent
                };
            }
        } catch (error) {
            console.error('[METRICS] Error getting network metrics:', error);
        }

        return {
            bytesReceived: 0,
            bytesSent: 0,
            packetsReceived: 0,
            packetsSent: 0
        };
    }

    /**
     * Collect process metrics
     */
    getProcessMetrics(): ProcessMetrics {
        const pid = process.pid;
        const usage = process.memoryUsage();
        const uptime = process.uptime();

        // Memory percentage
        const totalMemory = os.totalmem();
        const memoryPercent = (usage.heapUsed / totalMemory) * 100;

        return {
            pid,
            memory: usage.heapUsed,
            memoryPercent,
            cpuPercent: 0, // Will be calculated separately
            uptime
        };
    }

    /**
     * Record query metrics
     */
    recordQueryMetric(latency: number, success: boolean = true): void {
        this.queryMetricsHistory.push({ latency, success });

        // Keep history size manageable
        if (this.queryMetricsHistory.length > this.maxHistorySize) {
            this.queryMetricsHistory = this.queryMetricsHistory.slice(-this.maxHistorySize);
        }
    }

    /**
     * Get query performance metrics
     */
    getQueryPerformanceMetrics(): QueryPerformanceMetrics {
        if (this.queryMetricsHistory.length === 0) {
            return {
                totalQueries: 0,
                averageLatency: 0,
                p99Latency: 0,
                successRate: 100
            };
        }

        const latencies = this.queryMetricsHistory.map(q => q.latency).sort((a, b) => a - b);
        const successCount = this.queryMetricsHistory.filter(q => q.success).length;

        return {
            totalQueries: this.queryMetricsHistory.length,
            averageLatency: latencies.reduce((a, b) => a + b, 0) / latencies.length,
            p99Latency: latencies[Math.floor(latencies.length * 0.99)],
            successRate: (successCount / this.queryMetricsHistory.length) * 100
        };
    }

    /**
     * Update cache metrics
     */
    recordCacheHit(): void {
        this.cacheMetrics.hits++;
    }

    recordCacheMiss(): void {
        this.cacheMetrics.misses++;
    }

    setCacheSize(bytes: number): void {
        this.cacheMetrics.size = bytes;
    }

    /**
     * Get cache metrics
     */
    getCacheMetrics(): CacheMetrics {
        const total = this.cacheMetrics.hits + this.cacheMetrics.misses;
        const hitRate = total === 0 ? 0 : (this.cacheMetrics.hits / total) * 100;

        return {
            hits: this.cacheMetrics.hits,
            misses: this.cacheMetrics.misses,
            hitRate,
            size: this.cacheMetrics.size
        };
    }

    /**
     * Record sync attempt result
     */
    recordSyncAttempt(result: 'success' | 'skipped' | 'failed'): void {
        this.syncMetrics.attempts++;

        if (result === 'success') {
            this.syncMetrics.successful++;
        } else if (result === 'skipped') {
            this.syncMetrics.skipped++;
        } else {
            this.syncMetrics.failed++;
        }
    }

    /**
     * Get sync coordination metrics
     */
    getSyncMetrics(): SyncMetrics {
        const totalAttempts = this.syncMetrics.attempts || 1;

        return {
            totalAttempts: this.syncMetrics.attempts,
            successful: this.syncMetrics.successful,
            skipped: this.syncMetrics.skipped,
            failed: this.syncMetrics.failed,
            skipRate: (this.syncMetrics.skipped / totalAttempts) * 100
        };
    }

    /**
     * Collect all system metrics
     */
    async collectMetrics(): Promise<SystemMetrics> {
        const cpu = this.getCPUMetrics();
        const memory = this.getMemoryMetrics();
        const disk = this.getDiskMetrics();
        const network = this.getNetworkMetrics();
        const process = this.getProcessMetrics();
        const queryPerformance = this.getQueryPerformanceMetrics();
        const cache = this.getCacheMetrics();
        const sync = this.getSyncMetrics();

        return {
            timestamp: Date.now(),
            cpu,
            memory,
            disk,
            network,
            process,
            queryPerformance,
            cache,
            sync
        };
    }

    /**
     * Reset metrics
     */
    reset(): void {
        this.queryMetricsHistory = [];
        this.cacheMetrics = { hits: 0, misses: 0, size: 0 };
        this.syncMetrics = { attempts: 0, successful: 0, skipped: 0, failed: 0 };
        this.lastCPUMeasurement = null;
    }
}

// Global metrics collector instance
export const metricsCollector = new MetricsCollector();
