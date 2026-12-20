"""Exercise the same import, overlay, teaching and export paths used by the UI."""
from http.client import HTTPConnection
from io import BytesIO
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from unittest import TestCase, main
from unittest.mock import patch
from zipfile import ZipFile

import demo
import library
from app import BoardServer, LocalHandler
from walk import build_walk


def payload(page):
    return json.loads(page.decode("utf8").split('id="dataset">', 1)[1].split('</script>', 1)[0])


class DemoTest(TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name)
        homes = patch.multiple(library, HOME=self.base, USER=self.base / "projects")
        homes.start()
        self.addCleanup(homes.stop)

    def test_linked_pads(self):
        data = library.lookup("demo")
        self.assertEqual(data["meta"], demo.META)
        self.assertEqual(data["audit"]["sheetMatches"], 7)
        self.assertEqual(data["audit"]["linkedNets"], 5)
        self.assertEqual(data["audit"]["padsWithXY"], 14)
        self.assertEqual(data["audit"]["pinsWithXY"], 14)
        self.assertEqual(set(data["images"]), {demo.SHEET, demo.BOARD})
        self.assertTrue(data["outline"]["path"])
        self.assertEqual(set(data["ends"]), set(data["traces"]))
        self.assertEqual(set(data["ends"]), set(data["sl"]))
        self.assertEqual(data["parts"]["SW1"]["pins"]["2"][0], "SW_OUT")
        self.assertCountEqual(data["ends"]["SW_OUT"], [["SW1", "2"], ["R2", "1"]])
        for name, ends in data["ends"].items():
            copper = {tuple(seg[i:i+2]) for seg in data["traces"][name] for i in (1, 3)}
            lines = {tuple(seg[i:i+2]) for seg in data["sl"][name][demo.SHEET] for i in (0, 2)}
            for ref, number in ends:
                net, _, xy, pad = data["parts"][ref]["pins"][number]
                self.assertEqual(net, name)
                self.assertIn(tuple(xy), lines)
                self.assertIn(tuple(pad[:2]), copper)

    def test_walk(self):
        data = payload(library.webpage("demo"))
        self.assertEqual(list(map(len, data["walk"])), [2, 3, 4])
        self.assertIn("松开按键", data["walk"][2][1]["why"])
        for steps, module in zip(data["walk"], data["study"]["modules"], strict=True):
            self.assertEqual([s["name"] for s in steps], module["nets"])
            for step in steps:
                self.assertEqual(len(step["ends"]), 2)
                for pin in step["ends"]:
                    self.assertIn(pin, data["ends"][step["name"]])
                for field in ("what", "why", "check"):
                    self.assertTrue(step[field])

    def test_import_cache_and_isolated_export(self):
        content = demo.archive()
        first = library.import_file("test.epro2", content)
        self.assertEqual(first["status"], "new")
        self.assertEqual(library.import_file("copy.epro2", content)["status"], "cached")
        key = first["items"][0]["id"]
        imported = library.lookup(key)
        self.assertFalse(imported["meta"]["curated"])
        self.assertTrue(any(build_walk(imported)))
        self.assertEqual(len(library.entries()), 2)
        for current in ("demo", key):
            data = payload(library.webpage(current, offline=True, standalone=True))
            self.assertEqual([item["id"] for item in data["catalog"]], [current])
            self.assertTrue(data["offline"])
            self.assertTrue(all(img[3].startswith("data:image/png;base64,") for img in data["images"].values()))

    def test_invalid_input(self):
        stream = BytesIO()
        with ZipFile(stream, "w") as z:
            z.writestr("../unexpected.epru", "invalid")
        for data in (stream.getvalue(), b"not a project", b""):
            with self.assertRaises(ValueError):
                library.import_file("bad.epro2", data)
        with self.assertRaises(KeyError):
            library.lookup("../unexpected")
        self.assertEqual(library.entries(), [demo.META])

    def test_loopback(self):
        with BoardServer(("127.0.0.1", 0), LocalHandler) as server:
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                conn = HTTPConnection("127.0.0.1", server.server_port, timeout=15)
                conn.request("GET", "/")
                self.assertEqual(payload(conn.getresponse().read())["meta"]["id"], "demo")
                conn.request("GET", "/export?b=demo")
                response = conn.getresponse()
                self.assertIn("attachment", response.getheader("Content-Disposition"))
                self.assertTrue(payload(response.read())["offline"])
                conn.request("GET", "/", headers={"Origin": "https://example.invalid"})
                self.assertEqual(conn.getresponse().status, 403)
                conn.close()
            finally:
                server.shutdown()
                thread.join()


if __name__ == "__main__":
    main()
