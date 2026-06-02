#!/bin/bash
INPUT="$1"
FAULT="${2:-Unknown}"

if [[ ! -f "$INPUT" ]]; then
    echo "Error: File '$INPUT' not found."
    exit 1
fi

# Create temporary files
tmp_reqs=$(mktemp)
tmp_dur=$(mktemp)
tmp_block=$(mktemp)

# Extract relevant lines
grep -E '"metric":"http_reqs".*"type":"Point"' "$INPUT" > "$tmp_reqs"
grep -E '"metric":"http_req_duration".*"type":"Point"' "$INPUT" > "$tmp_dur"
grep -E '"metric":"http_req_blocked".*"type":"Point"' "$INPUT" > "$tmp_block"

# Process each endpoint by URL (name tag)
# We'll collect data in separate files per endpoint
declare -a endpoints
while IFS= read -r line; do
    # Extract URL from "name":"..."
    url=$(echo "$line" | sed -n 's/.*"name":"\([^"]*\)".*/\1/p')
    [[ -z "$url" ]] && continue
    # Normalize double-slash? Keep as is.
    endpoints+=("$url")
done < "$tmp_reqs"
# Unique endpoints
endpoints=($(printf "%s\n" "${endpoints[@]}" | sort -u))

# Function to map URL to friendly name
map_name() {
    case "$1" in
        "http://34.52.189.173/")          echo "frontend-external" ;;
        "http://34.52.189.173//")         echo "frontend-external" ;;  # treat same? but your data shows different
        "http://34.52.189.173//cart")     echo "cartservice" ;;
        "http://34.52.189.173/cart")      echo "cartservice" ;;
        "http://34.52.189.173//product/1") echo "productcatalogservice" ;;
        "http://34.52.189.173/product/1") echo "productcatalogservice" ;;
        *) echo "$1" ;;
    esac
}

# Output header
printf "%-30s %-15s %-8s %-8s %-10s %-16s %-12s %-16s %-15s\n" \
    "Service Endpoint" "Total Requests" "Success" "Failed" "Redirects" "Avg Latency (ms)" "P95 Latency" "Connection Delay" "Network Fault"

# For each endpoint, compute stats
for url in "${endpoints[@]}"; do
    service=$(map_name "$url")
    
    # Count total, success, redirect, failed from http_reqs lines
    total=0; success=0; redirect=0; failed=0
    while IFS= read -r line; do
        if [[ "$line" == *"\"name\":\"$url\""* ]]; then
            ((total++))
            status=$(echo "$line" | grep -oE '"status":"[0-9]+"' | grep -oE '[0-9]+')
            case $status in
                2??) ((success++));;
                3??) ((redirect++));;
                4??|5??|0) ((failed++));;
            esac
        fi
    done < "$tmp_reqs"
    
    # Collect latencies for this endpoint
    latencies=()
    while IFS= read -r line; do
        if [[ "$line" == *"\"name\":\"$url\""* ]]; then
            val=$(echo "$line" | grep -oE '"value":[0-9.]+' | grep -oE '[0-9.]+')
            [[ -n "$val" ]] && latencies+=("$val")
        fi
    done < "$tmp_dur"
    
    # Average latency
    avg="N/A"
    if [[ ${#latencies[@]} -gt 0 ]]; then
        sum=$(printf "%s\n" "${latencies[@]}" | awk '{sum+=$1} END {print sum}')
        cnt=${#latencies[@]}
        avg=$(echo "scale=2; $sum / $cnt" | bc)
    fi
    
    # P95 latency
    p95="N/A"
    if [[ ${#latencies[@]} -gt 0 ]]; then
        sorted=$(printf "%s\n" "${latencies[@]}" | sort -n)
        count=${#latencies[@]}
        idx=$(echo "scale=0; ($count * 0.95) - 1" | bc | awk '{print int($0)}')
        [[ $idx -lt 0 ]] && idx=0
        p95=$(echo "$sorted" | sed -n "$((idx+1))p")
        p95=$(printf "%.0f" "$p95")
    fi
    
    # Connection delay (average blocked)
    conn_delay="N/A"
    blocked_vals=()
    while IFS= read -r line; do
        if [[ "$line" == *"\"name\":\"$url\""* ]]; then
            val=$(echo "$line" | grep -oE '"value":[0-9.]+' | grep -oE '[0-9.]+')
            [[ -n "$val" ]] && blocked_vals+=("$val")
        fi
    done < "$tmp_block"
    if [[ ${#blocked_vals[@]} -gt 0 ]]; then
        sum=$(printf "%s\n" "${blocked_vals[@]}" | awk '{sum+=$1} END {print sum}')
        cnt=${#blocked_vals[@]}
        conn_delay=$(echo "scale=2; $sum / $cnt" | bc)
        conn_delay=$(printf "%.0f" "$conn_delay")
    fi
    
    # Print row
    printf "%-30s %-15s %-8s %-8s %-10s %-16s %-12s %-16s %-15s\n" \
        "$service" "$total" "$success" "$failed" "$redirect" "$avg" "$p95" "$conn_delay" "$FAULT"
done

# Cleanup
rm -f "$tmp_reqs" "$tmp_dur" "$tmp_block"