#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if ! command -v xcodegen >/dev/null 2>&1; then
  echo "Instalando XcodeGen con Homebrew..."
  brew install xcodegen
fi

echo "Generando StartRPE.xcodeproj..."
xcodegen generate
echo "Abriendo StartRPE.xcodeproj en Xcode..."
open StartRPE.xcodeproj
