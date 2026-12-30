#!/bin/bash
# Remove a rotina. As leituras em ~/Library/Application Support/DimensianTracker continuam lá.
launchctl bootout "gui/$(id -u)/com.dimensian.coleta" 2>/dev/null
rm -f "$HOME/Library/LaunchAgents/com.dimensian.coleta.plist"
echo "Rotina removida. Se programou o despertar das 9h45: sudo pmset repeat cancel"
