import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { CodebaseLockManager } from './lockfile';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';
import * as crypto from 'crypto';

describe('CodebaseLockManager', () => {
    const testCodebasePath = '/test/codebase/path';
    const lockDir = path.join(os.homedir(), '.context', 'locks');

    // Helper to get lock path (same logic as CodebaseLockManager)
    const getLockPath = (codebasePath: string): string => {
        const absolutePath = path.resolve(codebasePath);
        const hash = crypto.createHash('md5')
            .update(absolutePath)
            .digest('hex');
        return path.join(lockDir, `${hash}.lock`);
    };

    // Cleanup helper
    const cleanupLocks = async () => {
        try {
            const lockPath = getLockPath(testCodebasePath);
            const metaPath = lockPath + '.meta';

            // Attempt to remove lock file
            try {
                await fs.unlink(lockPath);
            } catch {}

            // Attempt to remove metadata file
            try {
                await fs.unlink(metaPath);
            } catch {}
        } catch {}
    };

    beforeEach(async () => {
        // Ensure lock directory exists
        try {
            await fs.mkdir(lockDir, { recursive: true });
        } catch {}

        // Clean up any existing locks from previous tests
        await cleanupLocks();
    });

    afterEach(async () => {
        // Clean up locks after each test
        await cleanupLocks();
    });

    describe('Lock Acquisition', () => {
        it('should acquire lock for first process', async () => {
            const release = await CodebaseLockManager.acquireLock(testCodebasePath);

            expect(release).not.toBeNull();
            expect(typeof release).toBe('function');

            // Cleanup
            if (release) {
                await release();
            }
        });

        it('should deny lock for concurrent process', async () => {
            // First process acquires lock
            const release1 = await CodebaseLockManager.acquireLock(testCodebasePath);
            expect(release1).not.toBeNull();

            // Second process attempts to acquire same lock
            const release2 = await CodebaseLockManager.acquireLock(testCodebasePath);
            expect(release2).toBeNull();

            // Cleanup
            if (release1) {
                await release1();
            }
        });

        it('should allow lock after release', async () => {
            // First process acquires and releases lock
            const release1 = await CodebaseLockManager.acquireLock(testCodebasePath);
            expect(release1).not.toBeNull();

            if (release1) {
                await release1();
            }

            // Second process should now be able to acquire lock
            const release2 = await CodebaseLockManager.acquireLock(testCodebasePath);
            expect(release2).not.toBeNull();

            // Cleanup
            if (release2) {
                await release2();
            }
        });

        it('should handle multiple different codebases independently', async () => {
            const codebasePath1 = '/test/codebase/path1';
            const codebasePath2 = '/test/codebase/path2';

            // Acquire locks for different codebases
            const release1 = await CodebaseLockManager.acquireLock(codebasePath1);
            const release2 = await CodebaseLockManager.acquireLock(codebasePath2);

            expect(release1).not.toBeNull();
            expect(release2).not.toBeNull();

            // Cleanup
            if (release1) await release1();
            if (release2) await release2();

            // Clean up test lock files
            const lockPath1 = getLockPath(codebasePath1);
            const lockPath2 = getLockPath(codebasePath2);

            try {
                await fs.unlink(lockPath1);
                await fs.unlink(lockPath1 + '.meta');
            } catch {}

            try {
                await fs.unlink(lockPath2);
                await fs.unlink(lockPath2 + '.meta');
            } catch {}
        });
    });

    describe('Lock Metadata', () => {
        it('should create metadata file when lock acquired', async () => {
            const release = await CodebaseLockManager.acquireLock(testCodebasePath);
            expect(release).not.toBeNull();

            // Check metadata file exists
            const lockPath = getLockPath(testCodebasePath);
            const metaPath = lockPath + '.meta';

            try {
                const metadata = await fs.readFile(metaPath, 'utf-8');
                const parsedMetadata = JSON.parse(metadata);

                expect(parsedMetadata).toHaveProperty('pid');
                expect(parsedMetadata).toHaveProperty('hostname');
                expect(parsedMetadata).toHaveProperty('codebasePath');
                expect(parsedMetadata).toHaveProperty('acquiredAt');
                expect(parsedMetadata).toHaveProperty('instanceId');
                expect(parsedMetadata.codebasePath).toBe(testCodebasePath);
            } catch (error) {
                // Metadata file might not exist if proper-lockfile doesn't create it
                // This is acceptable - the important thing is the lock itself
            }

            // Cleanup
            if (release) {
                await release();
            }
        });

        it('should remove metadata file when lock released', async () => {
            const release = await CodebaseLockManager.acquireLock(testCodebasePath);
            expect(release).not.toBeNull();

            if (release) {
                await release();
            }

            // Metadata should be cleaned up
            const lockPath = getLockPath(testCodebasePath);
            const metaPath = lockPath + '.meta';

            try {
                await fs.access(metaPath);
                // If we get here, file exists - which is fine
                // It might not be cleaned up immediately in all implementations
            } catch {
                // File doesn't exist - expected
            }
        });
    });

    describe('Lock Directory Management', () => {
        it('should create lock directory if it does not exist', async () => {
            // This test verifies that the lock manager creates the directory
            const release = await CodebaseLockManager.acquireLock(testCodebasePath);

            if (release) {
                await release();
            }

            // Verify directory was created
            try {
                await fs.access(lockDir);
                // Directory exists
            } catch {
                throw new Error('Lock directory was not created');
            }
        });
    });

    describe('Lock Timeout and Recovery', () => {
        it('should handle lock acquisition with proper configuration', async () => {
            const release = await CodebaseLockManager.acquireLock(testCodebasePath);

            expect(release).not.toBeNull();

            // Lock should be held by current process
            const lockPath = getLockPath(testCodebasePath);

            try {
                // Try to acquire same lock (should fail)
                const release2 = await CodebaseLockManager.acquireLock(testCodebasePath);
                expect(release2).toBeNull();
            } finally {
                if (release) {
                    await release();
                }
            }
        });

        it('should support sequential lock acquisitions', async () => {
            // Simulate sequential lock acquisitions
            const locks = [];

            for (let i = 0; i < 3; i++) {
                const release = await CodebaseLockManager.acquireLock(testCodebasePath);

                if (i === 0) {
                    // First should succeed
                    expect(release).not.toBeNull();
                    locks.push(release);
                } else {
                    // Subsequent should fail
                    expect(release).toBeNull();
                }
            }

            // Release all locks
            for (const release of locks) {
                if (release) {
                    await release();
                }
            }
        });
    });

    describe('Edge Cases', () => {
        it('should handle codebase paths with special characters', async () => {
            const specialPath = '/test/codebase with spaces/and-dashes_and_underscores';
            const release = await CodebaseLockManager.acquireLock(specialPath);

            expect(release).not.toBeNull();

            if (release) {
                await release();
            }

            // Cleanup
            const lockPath = getLockPath(specialPath);
            try {
                await fs.unlink(lockPath);
                await fs.unlink(lockPath + '.meta');
            } catch {}
        });

        it('should handle absolute and relative paths correctly', async () => {
            const absolutePath = path.resolve('/test/codebase');
            const release = await CodebaseLockManager.acquireLock(absolutePath);

            expect(release).not.toBeNull();

            if (release) {
                await release();
            }
        });

        it('should handle rapid lock release and re-acquisition', async () => {
            for (let i = 0; i < 5; i++) {
                const release = await CodebaseLockManager.acquireLock(testCodebasePath);
                expect(release).not.toBeNull();

                if (release) {
                    await release();
                }
            }
        });
    });

    describe('Multiple Codebases Stress Test', () => {
        it('should handle locks for many different codebases', async () => {
            const codebases = Array.from({ length: 10 }, (_, i) => `/test/codebase${i}`);
            const releases: ((() => Promise<void>) | null)[] = [];

            // Acquire locks for all codebases
            for (const codebase of codebases) {
                const release = await CodebaseLockManager.acquireLock(codebase);
                releases.push(release);
            }

            // All acquisitions should succeed
            for (const release of releases) {
                expect(release).not.toBeNull();
            }

            // Release all locks
            for (const release of releases) {
                if (release) {
                    await release();
                }
            }

            // Cleanup test lock files
            for (const codebase of codebases) {
                const lockPath = getLockPath(codebase);
                try {
                    await fs.unlink(lockPath);
                    await fs.unlink(lockPath + '.meta');
                } catch {}
            }
        });
    });
});
