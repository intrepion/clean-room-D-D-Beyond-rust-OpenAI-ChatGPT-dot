import importlib.util
from pathlib import Path
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import threading
import unittest

SPEC = importlib.util.spec_from_file_location("deployed", Path(__file__).with_name("check-deployed.py"))
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class DeploymentVerification(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.artifact = Path(self.temp.name)
        (self.artifact / "index.html").write_bytes(b"hello")
        (self.artifact / "sub").mkdir()
        (self.artifact / "sub" / "space file.bin").write_bytes(b"\x00\x01")
        self.paths = {"/test/": b"hello", "/test/sub/space%20file.bin": b"\x00\x01"}
        paths = self.paths

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                if self.path not in paths:
                    self.send_error(404)
                    return
                data = paths[self.path]
                if isinstance(data, str):
                    self.send_response(302)
                    self.send_header("Location", data)
                    self.end_headers()
                    return
                self.send_response(200)
                self.end_headers()
                self.wfile.write(data)

            def log_message(self, *_):
                pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.addCleanup(self.server.server_close)
        self.worker = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.worker.start()
        self.addCleanup(self.server.shutdown)
        self.base = f"http://127.0.0.1:{self.server.server_port}/test/"

    def test_exact(self):
        result = MODULE.verify(self.artifact, self.base)
        self.assertEqual([r[0] for r in result], ["index.html", "sub/space file.bin"])
        self.assertEqual(result[0][1], "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824")

    def test_mismatch_and_missing(self):
        self.paths["/test/"] = b"hello!"
        with self.assertRaisesRegex(ValueError, "bytes differ"):
            MODULE.verify(self.artifact, self.base)
        self.paths["/test/"] = b"hello"
        del self.paths["/test/sub/space%20file.bin"]
        with self.assertRaisesRegex(ValueError, "unavailable"):
            MODULE.verify(self.artifact, self.base)

    def test_redirect_and_bad_inputs(self):
        self.paths["/test/"] = "/test/sub/space%20file.bin"
        with self.assertRaisesRegex(ValueError, "different URL"):
            MODULE.verify(self.artifact, self.base)
        for bad in ["file:///tmp/", self.base + "?x=1", self.base[:-1]]:
            with self.assertRaisesRegex(ValueError, "explicit"):
                MODULE.verify(self.artifact, bad)
        with self.assertRaisesRegex(ValueError, "extracted"):
            MODULE.verify(self.artifact / "sub", self.base)


if __name__ == "__main__":
    unittest.main()
