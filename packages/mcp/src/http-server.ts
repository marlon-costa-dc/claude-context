import * as http from 'http';
import * as url from 'url';
import { ToolHandlers } from './handlers.js';
import { metricsCollector } from './metrics.js';

/**
 * HTTP API Server for Claude Context Metrics
 * Provides REST endpoints for metrics collection and system status
 */

export class HttpApiServer {
    private server: http.Server | null = null;
    private port: number;
    private toolHandlers: ToolHandlers | null = null;

    constructor(port: number = 3001) {
        this.port = port;
        this.setupServer();
    }

    /**
     * Setup HTTP server with routes
     */
    private setupServer(): void {
        this.server = http.createServer(async (req, res) => {
            // Set CORS headers for dashboard access
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
            res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
            res.setHeader('Content-Type', 'application/json');

            // Handle CORS preflight
            if (req.method === 'OPTIONS') {
                res.writeHead(200);
                res.end();
                return;
            }

            const parsedUrl = url.parse(req.url || '', true);
            const pathname = parsedUrl.pathname;

            try {
                // Health check endpoint
                if (pathname === '/api/health') {
                    res.writeHead(200);
                    res.end(JSON.stringify({ status: 'ok', timestamp: Date.now() }));
                    return;
                }

                // Metrics endpoint
                if (pathname === '/api/context/metrics') {
                    const metrics = await metricsCollector.collectMetrics();
                    res.writeHead(200);
                    res.end(JSON.stringify(metrics));
                    return;
                }

                // Status endpoint
                if (pathname === '/api/context/status') {
                    const metrics = await metricsCollector.collectMetrics();
                    const status = {
                        timestamp: Date.now(),
                        service: 'claude-context-mcp',
                        version: '1.0.0',
                        uptime: process.uptime(),
                        pid: process.pid,
                        health: {
                            cpu: metrics.cpu.usage < 80 ? 'healthy' : metrics.cpu.usage < 95 ? 'warning' : 'critical',
                            memory: metrics.memory.usagePercent < 80 ? 'healthy' : metrics.memory.usagePercent < 95 ? 'warning' : 'critical',
                            disk: metrics.disk.usagePercent > 0 && metrics.disk.usagePercent < 85 ? 'healthy' : metrics.disk.usagePercent > 95 ? 'critical' : 'warning'
                        },
                        metrics: {
                            cpu: parseFloat(metrics.cpu.usage.toFixed(2)),
                            memory: parseFloat(metrics.memory.usagePercent.toFixed(2)),
                            disk: parseFloat(metrics.disk.usagePercent.toFixed(2)),
                            queries: metrics.queryPerformance.totalQueries,
                            avgLatency: parseFloat(metrics.queryPerformance.averageLatency.toFixed(2)),
                            cacheHitRate: parseFloat(metrics.cache.hitRate.toFixed(2))
                        }
                    };

                    res.writeHead(200);
                    res.end(JSON.stringify(status));
                    return;
                }

                // CPU metrics endpoint
                if (pathname === '/api/context/metrics/cpu') {
                    const cpu = metricsCollector.getCPUMetrics();
                    res.writeHead(200);
                    res.end(JSON.stringify(cpu));
                    return;
                }

                // Memory metrics endpoint
                if (pathname === '/api/context/metrics/memory') {
                    const memory = metricsCollector.getMemoryMetrics();
                    res.writeHead(200);
                    res.end(JSON.stringify(memory));
                    return;
                }

                // Disk metrics endpoint
                if (pathname === '/api/context/metrics/disk') {
                    const disk = metricsCollector.getDiskMetrics();
                    res.writeHead(200);
                    res.end(JSON.stringify(disk));
                    return;
                }

                // Network metrics endpoint
                if (pathname === '/api/context/metrics/network') {
                    const network = metricsCollector.getNetworkMetrics();
                    res.writeHead(200);
                    res.end(JSON.stringify(network));
                    return;
                }

                // Query performance endpoint
                if (pathname === '/api/context/metrics/queries') {
                    const queryPerf = metricsCollector.getQueryPerformanceMetrics();
                    res.writeHead(200);
                    res.end(JSON.stringify(queryPerf));
                    return;
                }

                // Cache metrics endpoint
                if (pathname === '/api/context/metrics/cache') {
                    const cache = metricsCollector.getCacheMetrics();
                    res.writeHead(200);
                    res.end(JSON.stringify(cache));
                    return;
                }

                // Process metrics endpoint
                if (pathname === '/api/context/metrics/process') {
                    const process = metricsCollector.getProcessMetrics();
                    res.writeHead(200);
                    res.end(JSON.stringify(process));
                    return;
                }

                // Endpoint not found
                res.writeHead(404);
                res.end(JSON.stringify({ error: 'Endpoint not found', path: pathname }));
            } catch (error: any) {
                console.error('[HTTP-SERVER] Error handling request:', error);
                res.writeHead(500);
                res.end(JSON.stringify({
                    error: error.message || 'Internal server error',
                    timestamp: Date.now()
                }));
            }
        });
    }

    /**
     * Start the HTTP server
     */
    async start(): Promise<void> {
        return new Promise((resolve, reject) => {
            if (!this.server) {
                reject(new Error('Server not initialized'));
                return;
            }

            this.server.listen(this.port, () => {
                console.log(`[HTTP-API] 🚀 Metrics API server started on http://localhost:${this.port}`);
                console.log(`[HTTP-API] 📊 Endpoints available:`);
                console.log(`[HTTP-API]   - GET /api/health`);
                console.log(`[HTTP-API]   - GET /api/context/metrics (comprehensive metrics)`);
                console.log(`[HTTP-API]   - GET /api/context/status (system health status)`);
                console.log(`[HTTP-API]   - GET /api/context/metrics/cpu`);
                console.log(`[HTTP-API]   - GET /api/context/metrics/memory`);
                console.log(`[HTTP-API]   - GET /api/context/metrics/disk`);
                console.log(`[HTTP-API]   - GET /api/context/metrics/network`);
                console.log(`[HTTP-API]   - GET /api/context/metrics/queries`);
                console.log(`[HTTP-API]   - GET /api/context/metrics/cache`);
                console.log(`[HTTP-API]   - GET /api/context/metrics/process`);
                resolve();
            });

            this.server.on('error', (error: any) => {
                if (error.code === 'EADDRINUSE') {
                    console.warn(`[HTTP-API] ⚠️  Port ${this.port} already in use, skipping HTTP server`);
                    resolve(); // Don't fail if port is in use
                } else {
                    reject(error);
                }
            });
        });
    }

    /**
     * Stop the HTTP server
     */
    async stop(): Promise<void> {
        return new Promise((resolve, reject) => {
            if (!this.server) {
                resolve();
                return;
            }

            this.server.close((error) => {
                if (error) {
                    reject(error);
                } else {
                    console.log('[HTTP-API] ✅ Metrics API server stopped');
                    resolve();
                }
            });
        });
    }

    /**
     * Set tool handlers for metrics recording
     */
    setToolHandlers(handlers: ToolHandlers): void {
        this.toolHandlers = handlers;
    }

    /**
     * Get port number
     */
    getPort(): number {
        return this.port;
    }
}
