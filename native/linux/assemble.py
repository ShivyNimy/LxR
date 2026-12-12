from pathlib import Path
import struct
from sys import argv
stub=bytearray(Path('build/runtime').read_bytes())
fs=Path('build/AppDir.squashfs').read_bytes()
assert stub[:4]==b'\x7fELF' and fs[:4]==b'hsqs'
stub[8:11]=b'AI\x02'
stream=Path('build/AppDir/payload.tar.xz').read_bytes()
# A no-fragment, no-compression member occupies a single extent in SquashFS.
offset=fs.index(stream[:256]); assert stream==fs[offset:offset+len(stream)]
a=stub.index(b'LXR-ARCHIVE:')+12
stub[a:a+50]=f'{len(stub):016d}:{len(stub)+offset:016d}:{len(stream):016d}'.encode()
Path(argv[1]).write_bytes(stub+fs)
Path(argv[1]).chmod(0o755)
