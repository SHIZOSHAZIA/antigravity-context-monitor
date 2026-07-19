#!/bin/bash
echo "=============================================="
echo " Starting Antigravity Context Monitor..."
echo "=============================================="
echo ""

# Open default browser depending on OS
if which xdg-open > /dev/null; then
    xdg-open http://localhost:14888 &
elif which open > /dev/null; then
    open http://localhost:14888 &
else
    echo "Please open http://localhost:14888 in your browser."
fi

# Run python server
python3 "$(dirname "$0")/server.py"
