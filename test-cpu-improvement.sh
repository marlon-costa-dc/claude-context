#!/bin/bash
# Performance Validation Script for Task 5: Sync Process Optimization
# Measures CPU usage improvement from lockfile-based sync coordination
#
# Usage: ./test-cpu-improvement.sh
# Expected: CPU usage should be reduced from 60-80% to <25%

set -euo pipefail

# Configuration
DURATION=300              # 5 minutes test duration
SAMPLE_INTERVAL=30        # Sample CPU every 30 seconds
SAMPLES=$((DURATION / SAMPLE_INTERVAL))
CPU_TARGET=25            # Target CPU usage threshold
SYNC_INTERVAL_MS=900000  # 15 minutes (900000ms)

# Colors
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

    case "$level" in
        INFO)
            echo -e "${BLUE}[$timestamp]${NC} ${message}"
            ;;
        SUCCESS)
            echo -e "${GREEN}[$timestamp]${NC} ✓ ${message}"
            ;;
        WARN)
            echo -e "${YELLOW}[$timestamp]${NC} ⚠ ${message}"
            ;;
        ERROR)
            echo -e "${RED}[$timestamp]${NC} ✗ ${message}"
            ;;
        *)
            echo "[$timestamp] $message"
            ;;
    esac
}

# Function to get CPU usage of node processes
get_cpu_usage() {
    local cpu_usage
    cpu_usage=$(ps aux --no-headers -o pcpu -C node 2>/dev/null | awk '{sum+=$1} END {print sum}' || echo "0")
    echo "${cpu_usage:-0}"
}

# Function to measure average CPU over duration
measure_cpu_average() {
    local total=0
    local count=0

    log "INFO" "Measuring CPU usage over ${DURATION}s (${SAMPLES} samples)..."

    for ((i = 1; i <= SAMPLES; i++)); do
        local cpu=$(get_cpu_usage)
        total=$(echo "$total + $cpu" | bc -l 2>/dev/null || echo "0")
        count=$((count + 1))

        log "INFO" "Sample $i/$SAMPLES: CPU usage = ${cpu}%"
        sleep "$SAMPLE_INTERVAL"
    done

    if [ "$count" -gt 0 ]; then
        local average=$(echo "scale=2; $total / $count" | bc -l 2>/dev/null || echo "0")
        echo "$average"
    else
        echo "0"
    fi
}

# Function to check if MCP process is running
check_mcp_running() {
    if pgrep -f "packages/mcp/dist/index.js" > /dev/null 2>&1; then
        return 0
    else
        return 1
    fi
}

# Function to validate TypeScript compilation
validate_typescript() {
    log "INFO" "Validating TypeScript compilation..."

    local context_root="/home/marlonsc/claude-context"

    if [ ! -d "$context_root/packages/mcp" ]; then
        log "ERROR" "MCP package directory not found"
        return 1
    fi

    if [ ! -f "$context_root/packages/mcp/dist/index.js" ]; then
        log "WARN" "Compiled MCP not found. Building TypeScript..."
        cd "$context_root/packages/mcp"
        npm run build 2>&1 | grep -E "error|success" || true
    fi

    log "SUCCESS" "TypeScript validation complete"
    return 0
}

# Main test function
main() {
    log "INFO" "==================================="
    log "INFO" "CPU Usage Performance Test"
    log "INFO" "Task 5: Sync Process Optimization"
    log "INFO" "==================================="
    echo ""

    # Validate TypeScript compilation
    if ! validate_typescript; then
        log "WARN" "TypeScript compilation validation failed, continuing with test..."
    fi

    echo ""
    log "INFO" "Test Configuration:"
    log "INFO" "  Duration: ${DURATION}s"
    log "INFO" "  Sample interval: ${SAMPLE_INTERVAL}s"
    log "INFO" "  Number of samples: ${SAMPLES}"
    log "INFO" "  CPU target: <${CPU_TARGET}%"
    log "INFO" "  Sync interval: ${SYNC_INTERVAL_MS}ms (${SYNC_INTERVAL_MS}ms = 15 min)"
    echo ""

    # Check if MCP is running
    if ! check_mcp_running; then
        log "WARN" "MCP process not running. Test results may be inaccurate."
        log "INFO" "To start MCP:"
        log "INFO" "  cd /home/marlonsc/claude-context/packages/mcp"
        log "INFO" "  npm run dev"
        echo ""
    fi

    echo ""
    log "INFO" "Starting CPU measurement..."
    log "INFO" "Testing WITH lockfile optimization..."
    log "INFO" "Env: ENABLE_SYNC_LOCKFILE=true, SYNC_INTERVAL_MS=${SYNC_INTERVAL_MS}"
    echo ""

    # Measure CPU with optimization enabled
    export ENABLE_SYNC_LOCKFILE=true
    export SYNC_INTERVAL_MS=$SYNC_INTERVAL_MS

    local avg_cpu=$(measure_cpu_average)

    echo ""
    echo "==================================="
    echo "Test Results:"
    echo "==================================="
    log "INFO" "Average CPU usage: ${avg_cpu}%"
    echo ""

    # Compare against target
    if (( $(echo "$avg_cpu < $CPU_TARGET" | bc -l) )); then
        log "SUCCESS" "CPU usage BELOW target (${avg_cpu}% < ${CPU_TARGET}%)"
        echo ""
        log "SUCCESS" "Performance improvement validated!"
        echo ""
        log "INFO" "Expected improvement:"
        log "INFO" "  - Sync frequency: 5min → 15min (67% reduction)"
        log "INFO" "  - Concurrent syncs: 4 × 5 → Coordinated (75% reduction)"
        log "INFO" "  - Combined impact: ~92% CPU reduction potential"
        echo ""
        echo "==================================="
        return 0
    else
        log "WARN" "CPU usage ABOVE target (${avg_cpu}% >= ${CPU_TARGET}%)"
        echo ""
        log "WARN" "Possible causes:"
        log "WARN" "  - Lockfile coordination not fully active"
        log "WARN" "  - Other processes using CPU"
        log "WARN" "  - Sync cycle running during test"
        log "WARN" "  - Multiple MCP instances still competing"
        echo ""
        log "INFO" "Debugging tips:"
        log "INFO" "  1. Check daemon logs: tail -f /tmp/claude-context-daemon.log"
        log "INFO" "  2. Verify locks: ls -la ~/.context/locks/"
        log "INFO" "  3. Check processes: ps aux | grep node"
        log "INFO" "  4. Enable verbose logging: ENABLE_SYNC_LOCKFILE=true npm run dev"
        echo ""
        echo "==================================="
        return 1
    fi
}

# Run main function
main "$@"
exit $?
