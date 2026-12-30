"""Reproducible uncompressed offline-payload regression gate."""
from pathlib import Path
dist = Path(__file__).resolve().parents[1] / 'web/dist'
paths = [p for p in dist.rglob('*') if p.is_file()]
wasm = [p for p in paths if p.suffix == '.wasm']
assert len(wasm) == 1, wasm
size = wasm[0].stat().st_size
total = sum(p.stat().st_size for p in paths)
print(f'WASM {size:,} B; offline payload {total:,} B ({len(paths)} files)')
assert size <= 900_000, 'WASM exceeds 900 KB budget'
assert total <= 1_500_000, 'Offline payload exceeds 1.5 MB budget'
