"""Compare static artifact bytes with an explicit HTTP(S) deployment.

No discovery, credentials or writes. A local server can exercise the same
acceptance path. CDN-added files are not enumerated or asserted absent.
"""
import argparse
import hashlib
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def verify(artifact: Path, base: str, timeout: int = 15) -> list[tuple[str, str]]:
    """Return the verified relative paths and digests, or raise on mismatch."""
    parsed = urlsplit(base)
    if (parsed.scheme not in {"http", "https"} or not parsed.netloc
            or parsed.username or parsed.password or parsed.query or parsed.fragment
            or not base.endswith("/")):
        raise ValueError("Use an explicit HTTP(S) base URL ending in /.")
    if not artifact.is_dir() or not (artifact / "index.html").is_file():
        raise ValueError("Use an extracted static artifact containing index.html.")
    files = sorted(p for p in artifact.rglob("*") if p.is_file())
    if not files:
        raise ValueError("Artifact is empty.")
    opener = build_opener(NoRedirect())
    result = []
    for file in files:
        if file.is_symlink():
            raise ValueError("Artifact may not contain symlinked files.")
        path = file.relative_to(artifact).as_posix()
        # Check root through the exact entry URL; all other paths are explicit.
        url = base if path == "index.html" else base + quote(path, safe="/")
        expected = file.read_bytes()
        try:
            with opener.open(Request(url, headers={"Cache-Control": "no-cache", "Accept-Encoding": "identity"}), timeout=timeout) as response:
                if response.status != 200 or response.geturl() != url:
                    raise ValueError(f"{path}: different URL or response status.")
                actual = response.read(len(expected) + 1)
        except HTTPError as exc:
            code = exc.code
            exc.close()
            raise ValueError(f"{path}: different URL or response status." if 300 <= code < 400 else f"{path}: download unavailable.") from exc
        except (URLError, TimeoutError) as exc:
            raise ValueError(f"{path}: download unavailable.") from exc
        digest = hashlib.sha256(expected).hexdigest()
        if actual != expected:
            raise ValueError(f"{path}: deployed bytes differ from artifact.")
        result.append((path, digest))
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("artifact", type=Path)
    parser.add_argument("base")
    args = parser.parse_args()
    try:
        result = verify(args.artifact, args.base)
    except ValueError as exc:
        parser.exit(1, str(exc) + "\n")
    for path, digest in result:
        print(f"{digest}  {path}")
    print(f"PASS: {len(result)}/{len(result)} exact deployed artifact files.")


if __name__ == "__main__":
    main()
