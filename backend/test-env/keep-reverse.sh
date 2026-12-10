#!/bin/bash
# Re-creates the adb reverse link (phone 127.0.0.1:8788 -> laptop fixture server) every 15 seconds, because USB hiccups drop it silently.
while true; do adb reverse tcp:8788 tcp:8788 >/dev/null 2>&1; sleep 15; done
