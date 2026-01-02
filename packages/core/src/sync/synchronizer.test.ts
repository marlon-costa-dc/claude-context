import { FileSynchronizer } from './synchronizer';

describe('FileSynchronizer', () => {
    describe('shouldIgnore with negation patterns', () => {
        // Access private method for testing
        const createSynchronizer = (patterns: string[]) => {
            const sync = new FileSynchronizer('/test', patterns);
            // @ts-ignore - accessing private method for testing
            return (path: string, isDir: boolean = false) => sync['shouldIgnore'](path, isDir);
        };

        it('should ignore files matching basic patterns', () => {
            const shouldIgnore = createSynchronizer(['*.log', 'node_modules/']);

            expect(shouldIgnore('error.log')).toBe(true);
            expect(shouldIgnore('app.ts')).toBe(false);
        });

        it('should support negation patterns (!pattern)', () => {
            const shouldIgnore = createSynchronizer([
                '*',           // Ignore everything
                '!flext-*',    // But NOT flext-* directories
            ]);

            expect(shouldIgnore('random-file.txt')).toBe(true);  // Ignored by *
            expect(shouldIgnore('flext-core')).toBe(false);       // Un-ignored by !flext-*
            expect(shouldIgnore('flext-api')).toBe(false);        // Un-ignored by !flext-*
        });

        it('should handle whitelist-style gitignore patterns', () => {
            const shouldIgnore = createSynchronizer([
                '/*',          // Ignore everything at root
                '!flext-*/',   // But NOT flext-* directories
                '!scripts/',   // And NOT scripts/
            ]);

            expect(shouldIgnore('random-dir', true)).toBe(true);   // Ignored by /*
            expect(shouldIgnore('flext-core', true)).toBe(false);  // Un-ignored
            expect(shouldIgnore('scripts', true)).toBe(false);     // Un-ignored
        });

        it('should use last matching pattern (gitignore semantics)', () => {
            const shouldIgnore = createSynchronizer([
                '*.txt',       // Ignore all .txt files
                '!important.txt', // But not important.txt
                'important.txt',  // Actually, ignore important.txt too
            ]);

            expect(shouldIgnore('random.txt')).toBe(true);
            expect(shouldIgnore('important.txt')).toBe(true);  // Last pattern wins
        });

        it('should handle nested paths with negation', () => {
            const shouldIgnore = createSynchronizer([
                '*',
                '!src/',
                '!src/**',
            ]);

            expect(shouldIgnore('random.txt')).toBe(true);
            expect(shouldIgnore('src', true)).toBe(false);
            expect(shouldIgnore('src/file.ts')).toBe(false);
        });

        it('should always ignore hidden files regardless of patterns', () => {
            const shouldIgnore = createSynchronizer([
                '!.*',         // Try to un-ignore hidden files
            ]);

            expect(shouldIgnore('.git', true)).toBe(true);  // Still ignored
            expect(shouldIgnore('.env')).toBe(true);         // Still ignored
        });
    });
});
