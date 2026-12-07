#!/usr/bin/env node

// Simple HTTP server to serve Claude Context dashboard
const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

const PORT = process.env.CONTEXT_DASHBOARD_PORT || 3002;
const UI_DIR = path.join(__dirname, 'ui');

console.log(`[DASHBOARD] Starting Claude Context Dashboard server on port ${PORT}`);
console.log(`[DASHBOARD] Serving files from: ${UI_DIR}`);

// MIME types
const MIME_TYPES = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml'
};

const server = http.createServer((req, res) => {
    const parsedUrl = url.parse(req.url, true);
    let pathname = parsedUrl.pathname;

    // Default to index.html
    if (pathname === '/' || pathname === '') {
        pathname = '/context-dashboard.html';
    }

    // Remove leading slash
    pathname = pathname.startsWith('/') ? pathname.slice(1) : pathname;

    const filePath = path.join(UI_DIR, pathname);

    // Security check - only serve files from UI directory
    if (!filePath.startsWith(UI_DIR)) {
        res.writeHead(403);
        res.end('Access denied');
        return;
    }

    fs.access(filePath, fs.constants.F_OK, (err) => {
        if (err) {
            res.writeHead(404);
            res.end('File not found');
            return;
        }

        // Read and serve file
        fs.readFile(filePath, (err, data) => {
            if (err) {
                res.writeHead(500);
                res.end('Internal server error');
                return;
            }

            // Determine MIME type
            const ext = path.extname(filePath);
            const mimeType = MIME_TYPES[ext] || 'application/octet-stream';

            res.writeHead(200, {
                'Content-Type': mimeType,
                'Cache-Control': 'no-cache'
            });
            res.end(data);
        });
    });
});

server.listen(PORT, () => {
    console.log(`[DASHBOARD] ✅ Dashboard available at: http://localhost:${PORT}`);
    console.log(`[DASHBOARD] 📊 API endpoints will be available at: http://localhost:3001/api/context/*`);
});

// Graceful shutdown
process.on('SIGINT', () => {
    console.log('\n[DASHBOARD] Shutting down gracefully...');
    server.close(() => {
        console.log('[DASHBOARD] ✅ Server closed');
        process.exit(0);
    });
});

process.on('SIGTERM', () => {
    console.log('\n[DASHBOARD] Received SIGTERM, shutting down...');
    server.close(() => {
        process.exit(0);
    });
});