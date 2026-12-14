#!/bin/bash
# Build an unpublished, verified distribution. The signing key must already be in Keychain.
set -euo pipefail
version=$(python3 scripts/check-version.py "$@")
: "${APPLE_SIGNING_IDENTITY:?Set the Developer ID Application signing identity}"
: "${NOTARY_PROFILE:?Select a provisioned notarytool Keychain profile}"
app=src-tauri/target/universal-apple-darwin/release/bundle/macos/catalog.app
out=src-tauri/target/verified
mkdir -p "$out"
name="catalog_${version}_universal"
test ! -e "$out/$name.dmg" || { echo "A candidate already exists for $version" >&2; exit 1; }
scratch=$(mktemp -d "$out/.staging-XXXXXXXX")
npm run tauri build -- --ci --target universal-apple-darwin --bundles app --no-sign
lipo "$app/Contents/MacOS/catalog" -verify_arch arm64 x86_64
codesign --force --options runtime --timestamp --sign "$APPLE_SIGNING_IDENTITY" "$app"
codesign --verify --deep --strict "$app"
codesign -dv --verbose=4 "$app" 2>&1 | grep '^Authority=Developer ID Application:'
python3 scripts/smoke-macos.py "$app" arm64
python3 scripts/smoke-macos.py "$app" x86_64
ditto -c -k --keepParent "$app" "$scratch/catalog.zip"
notarize() {
  xcrun notarytool submit "$1" --keychain-profile "$NOTARY_PROFILE" --wait --output-format json > "$2"
  python3 -c 'import json,sys; sys.exit(0 if json.load(open(sys.argv[1]))["status"]=="Accepted" else 1)' "$2"
}
notarize "$scratch/catalog.zip" "$scratch/app-result.json"
xcrun stapler staple "$app"
xcrun stapler validate "$app"
spctl --assess --type execute "$app"
mkdir "$scratch/image"
ditto "$app" "$scratch/image/catalog.app"
ln -s /Applications "$scratch/image/Applications"
hdiutil create -quiet -volname Catalog -srcfolder "$scratch/image" -format UDZO "$scratch/$name.dmg"
codesign --timestamp --sign "$APPLE_SIGNING_IDENTITY" "$scratch/$name.dmg"
notarize "$scratch/$name.dmg" "$scratch/dmg-result.json"
xcrun stapler staple "$scratch/$name.dmg"
xcrun stapler validate "$scratch/$name.dmg"
hdiutil verify "$scratch/$name.dmg"
mv "$scratch/$name.dmg" "$out/"
(cd "$out" && shasum -a 256 "$name.dmg" > "$name.dmg.sha256" && shasum -a 256 -c "$name.dmg.sha256")
