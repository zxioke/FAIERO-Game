#!/bin/bash

# FIERO launcher (macOS / Linux)
# Run with ./start.sh — installs dependencies if needed, then starts the server.

echo "======================================"
echo "  FIERO launcher"
echo "======================================"
echo ""

# Switch to the directory this script lives in
cd "$(dirname "$0")"

# Check that Node.js is installed
if ! command -v node &> /dev/null; then
    echo "Error: Node.js not found."
    echo "Install Node.js first: https://nodejs.org/"
    echo ""
    read -p "Press Enter to exit..."
    exit 1
fi

echo "Node.js version: $(node -v)"
echo "npm version:     $(npm -v)"
echo ""

# Install dependencies if node_modules is missing
if [ ! -d "node_modules" ]; then
    echo "node_modules not found. Installing dependencies..."
    echo ""
    npm install

    if [ $? -ne 0 ]; then
        echo ""
        echo "Dependency installation failed."
        read -p "Press Enter to exit..."
        exit 1
    fi

    echo ""
    echo "Dependencies installed."
else
    echo "Dependencies already installed."
fi

echo ""
echo "======================================"
echo "  Starting server..."
echo "======================================"
echo ""

npm start

echo ""
read -p "Press Enter to exit..."
