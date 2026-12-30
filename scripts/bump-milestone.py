"""Advance a verified Wayfarer development milestone once; never publish a release."""
import argparse
import json
import pathlib
import re

root = pathlib.Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("target", type=int, help="next minor version, e.g. 17")
parser.add_argument("--check", action="store_true", help="verify current version without editing")
args = parser.parse_args()
manifest = (root / "Cargo.toml").read_text()
current = int(re.search(r'(?m)^version = "0\.(\d+)\.0"$', manifest).group(1))
target = args.target
if args.check:
    assert target == current, (current, target)
else:
    assert target == current + 1, (current, target)
old, new = f"0.{current}.0", f"0.{target}.0"
updates = {}

def replace(path, before, after):
    p = root / path
    text = updates.get(p, p.read_text())
    assert text.count(before) == 1, (path, before)
    updates[p] = text.replace(before, after, 1)

replace("Cargo.toml", f'version = "{old}"', f'version = "{new}"')
replace("ios/Info.plist", f'<key>CFBundleShortVersionString</key><string>{old}</string>', f'<key>CFBundleShortVersionString</key><string>{new}</string>')
replace("ios/Info.plist", f'<key>CFBundleVersion</key><string>{current}</string>', f'<key>CFBundleVersion</key><string>{target}</string>')
replace("android/app/build.gradle.kts", f'versionCode = {current}; versionName = "{old}"', f'versionCode = {target}; versionName = "{new}"')
# The displayed version is now derived directly from package.json.
assert "5E compatible · v{packageInfo.version.replace" in (root / "web/src/pages/index.astro").read_text()
for path in ["web/package.json", "web/package-lock.json"]:
    p = root / path
    document = json.loads(p.read_text())
    assert document["version"] == old
    document["version"] = new
    if path.endswith("lock.json"):
        assert document["packages"][""]["version"] == old
        document["packages"][""]["version"] = new
    updates[p] = json.dumps(document, indent=2) + "\n"

if not args.check:
    for path, contents in updates.items():
        path.write_text(contents)
    print(f"Updated milestone metadata to {new}. Update Cargo.lock via cargo check --offline --workspace and run all tests.")
else:
    print(f"Version metadata consistent: {old}.")
