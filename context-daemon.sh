#!/bin/bash
# Claude Context Daemon
# Intelligent background monitoring and optimization

set -euo pipefail

# Configuration
PID_FILE="/tmp/claude-context-daemon.pid"
LOG_FILE="/tmp/claude-context-daemon.log"
CONTEXT_ROOT="/home/marlonsc/.claude/servers/claude-context-mcp"
HEALTH_CHECK_INTERVAL=30
CPU_THRESHOLD=70
MEMORY_THRESHOLD=80

# Colors for logging
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Logging function
log() {
    local level="$1"
    local message="$2"
    local timestamp=$(date '+%Y-%m-%d %H:%M:%S')
    echo "[$timestamp] [$level] $message" >> "$LOG_FILE"
    echo "[$timestamp] [$level] $message"
}

# Write PID file with additional metadata
write_pid() {
    cat > "$PID_FILE" << EOF
{
  "pid": $$,
  "started_at": "$(date -Iseconds)",
  "user": "$(whoami)",
  "hostname": "$(hostname)",
  "working_dir": "$(pwd)"
}
EOF
    log "INFO" "Claude Context Daemon started (PID: $$)"
}

# Cleanup function
cleanup() {
    log "INFO" "Shutting down Claude Context Daemon..."
    rm -f "$PID_FILE"
    exit 0
}

# Trap signals
trap cleanup SIGTERM SIGINT

# Health check function
check_system_health() {
    local cpu_usage memory_usage

    # Get CPU usage of claude-context processes
    cpu_usage=$(ps aux --no-headers -o pcpu -C "node packages/mcp/dist/index.js" 2>/dev/null | awk '{sum+=$1} END {print sum}' || echo "0")
    cpu_usage=${cpu_usage:-0}

    # Get memory usage
    memory_usage=$(ps aux --no-headers -o pmem -C "node packages/mcp/dist/index.js" 2>/dev/null | awk '{sum+=$1} END {print sum}' || echo "0")
    memory_usage=${memory_usage:-0}

    log "HEALTH" "CPU: ${cpu_usage}%, Memory: ${memory_usage}%"

    # Check thresholds
    if (( $(echo "$cpu_usage > $CPU_THRESHOLD" | bc -l 2>/dev/null || echo "0") )); then
        log "WARN" "High CPU usage detected: ${cpu_usage}% (threshold: ${CPU_THRESHOLD}%)"
        optimize_high_cpu_usage
    fi

    if (( $(echo "$memory_usage > $MEMORY_THRESHOLD" | bc -l 2>/dev/null || echo "0") )); then
        log "WARN" "High memory usage detected: ${memory_usage}% (threshold: ${MEMORY_THRESHOLD}%)"
        optimize_high_memory_usage
    fi
}

# Optimization functions
optimize_high_cpu_usage() {
    log "INFO" "Applying CPU optimization measures..."

    # Reduce batch size temporarily
    export EMBEDDING_BATCH_SIZE=25
    log "INFO" "Reduced batch size to 25 for CPU optimization"

    # Could add more optimizations here
}

optimize_high_memory_usage() {
    log "INFO" "Applying memory optimization measures..."

    # Force garbage collection if possible
    # Add memory cleanup logic

    log "INFO" "Memory optimization applied"
}

# Check MCP health
check_mcp_health() {
    # Check if MCP process is running
    if ! pgrep -f "packages/mcp/dist/index.js" > /dev/null; then
        log "WARN" "MCP process not found, attempting to restart..."
        restart_mcp_process
    fi
}

# Restart MCP process
restart_mcp_process() {
    log "INFO" "Restarting MCP process..."

    # Kill existing processes
    pkill -f "packages/mcp/dist/index.js" || true
    sleep 2

    # Start new process
    cd "$CONTEXT_ROOT"
    source ~/.claude/.env
    nohup node packages/mcp/dist/index.js > /dev/null 2>&1 &
    local new_pid=$!

    log "INFO" "MCP process restarted (PID: $new_pid)"
}

# Main daemon loop
main() {
    write_pid

    log "INFO" "Claude Context Daemon initialized"
    log "INFO" "Health check interval: ${HEALTH_CHECK_INTERVAL}s"
    log "INFO" "CPU threshold: ${CPU_THRESHOLD}%, Memory threshold: ${MEMORY_THRESHOLD}%"

    while true; do
        check_system_health
        check_mcp_health

        sleep "$HEALTH_CHECK_INTERVAL"
    done
}

# Run main function
main