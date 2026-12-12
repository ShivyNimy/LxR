#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Build after npm run build. Set SQUASHFS_TOOLS to a local squashfs-tools bin directory.
node tools/runtime.mjs
node tools/bundle.mjs
root=$PWD
export PATH="${SQUASHFS_TOOLS:-$root/.cache/deps/squashfs-tools-4.7.2/squashfs-tools}:$root/.cache/go/go/bin:$PATH"
out=${LXR_OUT:-$root/release}
mkdir -p "$out"
linux=.cache/deps/node-linux-x64-22.24.0
win=.cache/deps/node-win-x64-22.24.0
mac=.cache/deps/node-bin-darwin-arm64-22.24.0
rm -rf build/{linux,deb,AppDir,win,LXR.app}
mkdir -p build/{linux,AppDir,deb/DEBIAN,deb/opt,deb/usr/bin,deb/usr/share/applications,deb/usr/share/icons/hicolor/512x512/apps,win,LXR.app/Contents/{MacOS,Resources}}
cp "$linux/LICENSE" build/core/NODE-LICENSE.txt
cp -r build/core build/linux/app
cp "$linux/bin/node" build/linux/app/node
strip build/linux/app/node
cp native/linux/{AppRun,lxr.desktop} build/linux/
cp public/lxr-512.png build/linux/lxr.png
cp build/linux/lxr.png build/linux/.DirIcon
cp native/linux/control build/deb/DEBIAN/
cp -r build/linux/app build/deb/opt/lxr
printf '#!/bin/sh\nexec /opt/lxr/node /opt/lxr/launch.cjs "$@"\n' >build/deb/usr/bin/lxr
chmod 755 build/deb/usr/bin/lxr
cp build/linux/lxr.desktop build/deb/usr/share/applications/
cp build/linux/lxr.png build/deb/usr/share/icons/hicolor/512x512/apps/
dpkg-deb --root-owner-group --threads-max=1 -Zxz -z8 --build build/deb "$out/lxr_2.0.0_amd64.deb"
cp build/linux/{AppRun,lxr.desktop,lxr.png,.DirIcon} build/AppDir/
tar --owner=0 --group=0 -C build/linux -cf - . | xz -8 -T1 > build/AppDir/payload.tar.xz
mksquashfs build/AppDir build/AppDir.squashfs -noappend -no-fragments -noD -no-duplicates -comp xz -all-root -processors 2 -quiet -no-progress
gcc -s -O2 native/linux/runtime.c -o build/runtime
python3 native/linux/assemble.py "$out/LXR-x86_64.AppImage"
cp -r build/core/. build/win/
cp "$win/bin/node.exe" build/win/
export GOOS=windows GOARCH=amd64 CGO_ENABLED=0
for file in setup launcher;do go build -buildvcs=false -trimpath -ldflags='-s -w -H=windowsgui' -o "build/$file.exe" "native/windows/$file.go";done
cp build/launcher.exe build/win/LXR.exe
rm -f build/windows.zip
(cd build/win; zip -9qrD ../windows.zip .)
cat build/setup.exe build/windows.zip > "$out/LXR-Setup-x64.exe"
zip -A "$out/LXR-Setup-x64.exe"
cp native/macos/Info.plist build/LXR.app/Contents/
cp native/macos/LXR build/LXR.app/Contents/MacOS/
cp -r build/core/. build/LXR.app/Contents/Resources/
cp "$mac/bin/node" build/LXR.app/Contents/Resources/
python3 - <<'PY'
from pathlib import Path
import struct
image=Path('public/lxr-512.png').read_bytes()
Path('build/LXR.app/Contents/Resources/LXR.icns').write_bytes(struct.pack('>4sI4sI',b'icns',len(image)+16,b'ic09',len(image)+8)+image)
PY
tar -cf - -C build LXR.app | xz -8 -T1 > "$out/LXR-macOS-arm64.tar.xz"
(cd "$out" && sha256sum *.AppImage *.deb *.exe *.tar.xz >SHA256SUMS)
ls -lh "$out"
