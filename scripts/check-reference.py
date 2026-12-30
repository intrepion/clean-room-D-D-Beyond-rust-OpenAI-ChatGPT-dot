"""Check the exact creature name set shared by browser and portable Rust bookmarks."""
import json,pathlib,re
root=pathlib.Path(__file__).resolve().parents[1]
rows=json.loads((root/'web/public/reference/srd-creatures.json').read_text())
source=(root/'crates/rules/src/creature_names.rs').read_text()
names=[json.loads(line.strip().rstrip(',')) for line in source.splitlines() if line.strip().startswith('"')]
assert names==sorted({row['name'] for row in rows}) and len(names)==330
assert all(1<=r['ac']<=40 and 1<=r['hp']<=10000 and -30<=r['initiative']<=30 and r['xp']>=0 and r['stats'].startswith('AC ') for r in rows)
print('330 creature names and core stats consistent')
