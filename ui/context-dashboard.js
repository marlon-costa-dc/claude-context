// Claude Context Dashboard JavaScript
// Provides dynamic functionality for the dashboard

class ContextDashboard {
    constructor() {
        this.apiBase = 'http://localhost:3001/api/context';
        this.refreshInterval = null;
        this.init();
    }

    init() {
        this.bindEvents();
        this.startAutoRefresh();
        console.log('Claude Context Dashboard initialized');
    }

    bindEvents() {
        // Bind action button events
        document.querySelectorAll('.action-button').forEach(button => {
            const action = button.getAttribute('onclick');
            if (action) {
                const methodName = action.split('(')[0];
                button.addEventListener('click', () => {
                    if (typeof window[methodName] === 'function') {
                        window[methodName]();
                    }
                });
                button.removeAttribute('onclick'); // Remove inline onclick
            }
        });
    }

    startAutoRefresh() {
        this.refreshInterval = setInterval(() => {
            this.updateDashboard();
        }, 30000); // 30 seconds
    }

    stopAutoRefresh() {
        if (this.refreshInterval) {
            clearInterval(this.refreshInterval);
            this.refreshInterval = null;
        }
    }

    async updateDashboard() {
        try {
            const [statusData, metricsData] = await Promise.all([
                this.fetchStatus(),
                this.fetchMetrics()
            ]);

            this.updateStatus(statusData);
            this.updateMetrics(metricsData);
            this.updateAlerts(statusData.alerts || []);
            this.updateLastRefresh();

        } catch (error) {
            console.error('Dashboard update failed:', error);
            this.showConnectionError();
        }
    }

    async fetchStatus() {
        const response = await fetch(`${this.apiBase}/status`);
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        return await response.json();
    }

    async fetchMetrics() {
        const response = await fetch(`${this.apiBase}/metrics`);
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        return await response.json();
    }

    updateStatus(data) {
        const statusElement = document.getElementById('overall-status');
        const statusText = document.getElementById('status-text');

        // Remove existing status classes
        statusElement.classList.remove('status-healthy', 'status-warning', 'status-error');

        // Set new status
        const status = data.overallStatus || data.status || 'unknown';
        if (status === 'healthy' || status === 'ok') {
            statusElement.classList.add('status-healthy');
            statusText.textContent = 'System Healthy';
        } else if (status === 'warning' || status === 'degraded') {
            statusElement.classList.add('status-warning');
            statusText.textContent = 'System Warning';
        } else {
            statusElement.classList.add('status-error');
            statusText.textContent = 'System Error';
        }
    }

    updateMetrics(data) {
        const metrics = {
            'indexed-projects': data.indexedProjects || 0,
            'total-chunks': (data.totalChunks || 0).toLocaleString(),
            'avg-search-time': `${data.avgSearchTime || 0}ms`,
            'cache-hit-rate': `${data.cacheHitRate || 0}%`,
            'cpu-usage': `${data.cpuUsage || 0}%`,
            'memory-usage': `${data.memoryUsage || 0}%`
        };

        Object.entries(metrics).forEach(([id, value]) => {
            const element = document.getElementById(id);
            if (element) {
                element.textContent = value;
            }
        });
    }

    updateAlerts(alerts) {
        const container = document.getElementById('alerts-container');
        if (!container) return;

        container.innerHTML = '';

        if (!alerts || alerts.length === 0) {
            container.innerHTML = '<div class="alert alert-info"><strong>System Status:</strong> All services operational</div>';
            return;
        }

        alerts.forEach(alert => {
            const alertDiv = document.createElement('div');
            alertDiv.className = `alert alert-${alert.level || 'info'}`;
            alertDiv.innerHTML = `<strong>${alert.title || 'Alert'}:</strong> ${alert.message}`;
            container.appendChild(alertDiv);
        });
    }

    updateLastRefresh() {
        const element = document.getElementById('last-updated');
        if (element) {
            element.textContent = new Date().toLocaleTimeString();
        }
    }

    showConnectionError() {
        const statusElement = document.getElementById('overall-status');
        const statusText = document.getElementById('status-text');

        if (statusElement) {
            statusElement.className = 'status-indicator status-error';
        }
        if (statusText) {
            statusText.textContent = 'Connection Error';
        }

        this.updateAlerts([{
            level: 'error',
            title: 'Connection Error',
            message: 'Unable to connect to Claude Context API. Check if service is running.'
        }]);
    }

    // Action methods (called from HTML onclick)
    async reindexAll() {
        if (!confirm('This will reindex all projects. This may take several minutes. Continue?')) {
            return;
        }

        try {
            const response = await fetch(`${this.apiBase}/reindex`, { method: 'POST' });
            if (response.ok) {
                alert('Reindexing started. Check dashboard for progress.');
                this.updateDashboard();
            } else {
                const error = await response.text();
                alert(`Failed to start reindexing: ${error}`);
            }
        } catch (error) {
            alert(`Error starting reindex: ${error.message}`);
        }
    }

    async clearCache() {
        try {
            const response = await fetch(`${this.apiBase}/cache/clear`, { method: 'POST' });
            if (response.ok) {
                alert('Cache cleared successfully');
                this.updateDashboard();
            } else {
                const error = await response.text();
                alert(`Failed to clear cache: ${error}`);
            }
        } catch (error) {
            alert(`Error clearing cache: ${error.message}`);
        }
    }

    async optimizePerformance() {
        try {
            const response = await fetch(`${this.apiBase}/optimize`, { method: 'POST' });
            if (response.ok) {
                alert('Performance optimization started');
                this.updateDashboard();
            } else {
                const error = await response.text();
                alert(`Failed to start optimization: ${error}`);
            }
        } catch (error) {
            alert(`Error starting optimization: ${error.message}`);
        }
    }

    viewLogs() {
        // Open logs in new tab
        const logUrls = [
            '/logs/claude-context-daemon.log',
            '/logs/claude-context-mcp.log'
        ];

        logUrls.forEach(url => {
            window.open(url, '_blank');
        });
    }

    async restartDaemon() {
        if (!confirm('This will restart the daemon service. Continue?')) {
            return;
        }

        try {
            const response = await fetch(`${this.apiBase}/daemon/restart`, { method: 'POST' });
            if (response.ok) {
                alert('Daemon restart initiated');
                setTimeout(() => this.updateDashboard(), 3000);
            } else {
                const error = await response.text();
                alert(`Failed to restart daemon: ${error}`);
            }
        } catch (error) {
            alert(`Error restarting daemon: ${error.message}`);
        }
    }

    async exportMetrics() {
        try {
            const response = await fetch(`${this.apiBase}/metrics/export`);
            if (response.ok) {
                const blob = await response.blob();
                const url = window.URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `claude-context-metrics-${new Date().toISOString().split('T')[0]}.json`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                window.URL.revokeObjectURL(url);
            } else {
                const error = await response.text();
                alert(`Failed to export metrics: ${error}`);
            }
        } catch (error) {
            alert(`Error exporting metrics: ${error.message}`);
        }
    }
}

// Initialize dashboard when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    window.contextDashboard = new ContextDashboard();
});

// Cleanup on page unload
window.addEventListener('beforeunload', () => {
    if (window.contextDashboard) {
        window.contextDashboard.stopAutoRefresh();
    }
});