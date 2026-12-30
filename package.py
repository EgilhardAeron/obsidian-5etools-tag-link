"""Create the manual-install ZIP without vault state or dependency folders."""
from pathlib import Path
import json
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

manifest = json.loads(Path("manifest.json").read_text())
version = manifest["version"]
assert version == json.loads(Path("package.json").read_text())["version"]
assert json.loads(Path("versions.json").read_text())[version] == manifest["minAppVersion"]
name = manifest["id"] + "-" + version + ".zip"
files = {manifest["id"] + "/" + key: Path(key).read_bytes()
         for key in ["manifest.json", "main.js", "styles.css"]}
if not Path(name).exists():
    with ZipFile(name, "x") as archive:
        for path, data in files.items():
            info = ZipInfo(path)
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data, compress_type=ZIP_DEFLATED)
with ZipFile(name) as archive:
    assert {key: archive.read(key) for key in archive.namelist()} == files, "Existing package differs"
print(name)
