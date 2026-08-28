#!/usr/bin/env node

/**
 * Claude Context Daemon CLI
 * Based on claude-mem worker-cli pattern
 * Provides start/stop/restart/status commands for the context daemon
 */

import { spawn } from 'child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';

// Configuration
const DAEMON_PID_FILE = '/tmp/claude-context-daemon.pid';
const DAEMON_LOG_FILE = '/tmp/claude-context-daemon.log';
const DAEMON_SCRIPT = join(homedir(), '.claude', 'servers', 'claude-context-mcp', 'context-daemon.js');

// Logger
class Logger {
    info(message, data = {}) {
        console.log(`[INFO] ${message}`, Object.keys(data).length ? JSON.stringify(data) : '');
    }

    error(message, error = null) {
        console.error(`[ERROR] ${message}`, error ? (error instanceof Error ? error.message : error) : '');
    }
}

const logger = new Logger();

// Daemon Manager
class ContextDaemonManager {
    static async start() {
        // Check if already running
        if (await this.isRunning()) {
            const pidInfo = this.getPidInfo();
            return { success: true, pid: pidInfo?.pid, message: 'Daemon already running' };
        }

        try {
            // Start daemon process
            const child = spawn('node', [DAEMON_SCRIPT], {
                detached: true,
                stdio: ['ignore', 'pipe', 'pipe'],
                env: { ...process.env }
            });

            // Wait for startup
            await new Promise((resolve, reject) => {
                let stdout = '';
                let stderr = '';

                child.stdout?.on('data', (data) => {
                    stdout += data.toString();
                });

                child.stderr?.on('data', (data) => {
                    stderr += data.toString();
                });

                child.on('error', (error) => {
                    reject(error);
                });

                // Wait for daemon to write PID file
                const checkPid = () => {
                    if (existsSync(DAEMON_PID_FILE)) {
                        const pidInfo = this.getPidInfo();
                        if (pidInfo && this.isProcessAlive(pidInfo.pid)) {
                            resolve(pidInfo);
                        } else {
                            setTimeout(checkPid, 500);
                        }
                    } else {
                        setTimeout(checkPid, 500);
                    }
                };

                setTimeout(() => {
                    checkPid();
                }, 1000);

                // Timeout after 10 seconds
                setTimeout(() => {
                    child.kill();
                    reject(new Error('Daemon startup timeout'));
                }, 10000);
            });

            const pidInfo = this.getPidInfo();
            return { success: true, pid: pidInfo?.pid };

        } catch (error) {
            return { success: false, error: error.message };
        }
    }

    static async stop(timeout = 5000) {
        const pidInfo = this.getPidInfo();
        if (!pidInfo) {
            return true; // Already stopped
        }

        try {
            // Send SIGTERM first
            process.kill(pidInfo.pid, 'SIGTERM');

            // Wait for graceful shutdown
            const startTime = Date.now();
            while (Date.now() - startTime < timeout) {
                if (!this.isProcessAlive(pidInfo.pid)) {
                    this.removePidFile();
                    return true;
                }
                await new Promise(resolve => setTimeout(resolve, 100));
            }

            // Force kill if still running
            process.kill(pidInfo.pid, 'SIGKILL');
            this.removePidFile();
            return true;

        } catch (error) {
            this.removePidFile();
            return true; // Consider stopped even if kill failed
        }
    }

    static async restart() {
        await this.stop();
        return await this.start();
    }

    static async status() {
        const pidInfo = this.getPidInfo();
        if (!pidInfo) {
            return { running: false };
        }

        const alive = this.isProcessAlive(pidInfo.pid);
        if (!alive) {
            this.removePidFile();
            return { running: false };
        }

        return {
            running: true,
            pid: pidInfo.pid,
            uptime: this.formatUptime(pidInfo.startedAt)
        };
    }

    static async isRunning() {
        const pidInfo = this.getPidInfo();
        if (!pidInfo) {
            return false;
        }

        const alive = this.isProcessAlive(pidInfo.pid);
        if (!alive) {
            this.removePidFile();
        }
        return alive;
    }

    static getPidInfo() {
        try {
            if (!existsSync(DAEMON_PID_FILE)) {
                return null;
            }

            const data = readFileSync(DAEMON_PID_FILE, 'utf-8');
            return JSON.parse(data);
        } catch (error) {
            logger.error('Failed to read PID file', error);
            return null;
        }
    }

    static writePidFile(info) {
        try {
            writeFileSync(DAEMON_PID_FILE, JSON.stringify(info, null, 2));
        } catch (error) {
            logger.error('Failed to write PID file', error);
        }
    }

    static removePidFile() {
        try {
            if (existsSync(DAEMON_PID_FILE)) {
                require('fs').unlinkSync(DAEMON_PID_FILE);
            }
        } catch (error) {
            logger.error('Failed to remove PID file', error);
        }
    }

    static isProcessAlive(pid) {
        try {
            process.kill(pid, 0);
            return true;
        } catch {
            return false;
        }
    }

    static formatUptime(startedAt) {
        const start = new Date(startedAt).getTime();
        const now = Date.now();
        const diff = now - start;

        const seconds = Math.floor(diff / 1000);
        const minutes = Math.floor(seconds / 60);
        const hours = Math.floor(minutes / 60);
        const days = Math.floor(hours / 24);

        if (days > 0) return `${days}d ${hours % 24}h`;
        if (hours > 0) return `${hours}h ${minutes % 60}m`;
        if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
        return `${seconds}s`;
    }
}

// CLI Interface
async function main() {
    const command = process.argv[2];

    switch (command) {
        case 'start':
            const startResult = await ContextDaemonManager.start();
            if (startResult.success) {
                if (process.stdout.isTTY) {
                    console.log(`Context daemon started (PID: ${startResult.pid})`);
                    console.log(`Logs: ${DAEMON_LOG_FILE}`);
                } else {
                    console.log('{"continue": true, "suppressOutput": true}');
                }
                process.exit(0);
            } else {
                console.error(`Failed to start daemon: ${startResult.error}`);
                process.exit(1);
            }
            break;

        case 'stop':
            await ContextDaemonManager.stop();
            console.log(process.stdout.isTTY ? 'Context daemon stopped' : '{"continue": true, "suppressOutput": true}');
            process.exit(0);
            break;

        case 'restart':
            const restartResult = await ContextDaemonManager.restart();
            if (restartResult.success) {
                console.log(process.stdout.isTTY ? `Context daemon restarted (PID: ${restartResult.pid})` : '{"continue": true, "suppressOutput": true}');
                process.exit(0);
            } else {
                console.error(`Failed to restart daemon: ${restartResult.error}`);
                process.exit(1);
            }
            break;

        case 'status':
            const statusResult = await ContextDaemonManager.status();
            if (process.stdout.isTTY) {
                if (statusResult.running) {
                    console.log('Context daemon is running');
                    console.log(`  PID: ${statusResult.pid}`);
                    console.log(`  Uptime: ${statusResult.uptime}`);
                } else {
                    console.log('Context daemon is not running');
                }
            } else {
                console.log('{"continue": true, "suppressOutput": true}');
            }
            process.exit(0);
            break;

        default:
            console.log('Usage: context-daemon-cli.js <start|stop|restart|status>');
            process.exit(1);
    }
}

// Handle errors
main().catch(error => {
    console.error('Daemon CLI error:', error);
    process.exit(1);
});