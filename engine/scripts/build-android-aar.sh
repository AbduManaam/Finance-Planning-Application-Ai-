#!/usr/bin/env bash
# Builds the engine's gomobile AAR and installs it into the project-local Maven
# repository android/.engine-repo, where the engine-bridge module resolves it
# as app.payplan:payplan-engine:<version>. Needs Go, the Android NDK
# (ANDROID_NDK_HOME) and gomobile/gobind on PATH (`go install tool` in engine/).
set -euo pipefail

VERSION="${ENGINE_AAR_VERSION:-1.0.0}"
ENGINE_DIR="$(cd "$(dirname "$0")/.." && pwd)"
REPO_DIR="$ENGINE_DIR/../android/.engine-repo"
OUT="$REPO_DIR/app/payplan/payplan-engine/$VERSION"

mkdir -p "$OUT"
cd "$ENGINE_DIR"
gomobile bind -target=android/arm64,android/arm,android/amd64 -androidapi 26 \
  -javapkg app.payplan.engine -trimpath -ldflags="-s -w" \
  -o "$OUT/payplan-engine-$VERSION.aar" ./mobile

cat > "$OUT/payplan-engine-$VERSION.pom" <<POM
<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion>
  <groupId>app.payplan</groupId>
  <artifactId>payplan-engine</artifactId>
  <version>$VERSION</version>
  <packaging>aar</packaging>
</project>
POM
echo "Installed $OUT/payplan-engine-$VERSION.aar"
