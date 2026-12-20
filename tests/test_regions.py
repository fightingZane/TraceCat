"""Verify that the schematic-reading order is independent from PCB modules."""
from unittest import TestCase

from sheet_regions import build_regions, sheet_hints


def part(page, x, y, net="SIG"):
    return dict(page=page, sy=[x, y], xy=[0, 0], pins={"1": [net, "", [x, y], None]})


class RegionTests(TestCase):
    def test_original_frames_override_proximity_and_name_collisions(self):
        docs = {"P1": {"RECT": {
            "a": dict(dotX1=80, dotY1=80, dotX2=10, dotY2=10),
            "b": dict(dotX1=81, dotY1=10, dotX2=200, dotY2=80)},
            "TEXT": {"a": dict(x=11, y=11, value="时钟电路"),
                     "b": dict(x=170, y=15, value="信号接口"),
                     "c": dict(x=14, y=33, value="<script>")}}}
        data = dict(sheets=["P1", "P2"], sheetHints=sheet_hints(docs),
                    parts={"R1": part("P1", 77, 20), "R2": part("P1", 82, 20), "R3": part("P2", 82, 20)},
                    meta=dict(id="example", curated=False), study=dict(modules=[{"parts": ["R1", "R2", "R3"]}]))
        self.assertNotIn("script", str(data["sheetHints"]))
        rows = build_regions(data)
        self.assertEqual([r["title"] for r in rows["P1"]], ["时钟电路", "信号接口"])
        self.assertEqual([r["parts"] for r in rows["P1"]], [["R1"], ["R2"]])
        self.assertEqual(rows["P2"][0]["parts"], ["R3"])
        self.assertTrue(all("推断" in r["source"] for page in rows.values() for r in page))

    def test_missing_coordinates_and_unframed_old_cache(self):
        parts = {"R1": part("p", 0, 0), "R2": part("p", 50, 0), "R3": part("p", 1500, 0),
                 "R4": part("p", 1510, 0), "R5": dict(page="p", sy=None, xy=[10,10], pins={})}
        parts["R2"]["sy"] = None
        data = dict(parts=parts, sheets=["p", "empty"])
        rows = build_regions(data)
        self.assertEqual(rows["empty"], [])
        self.assertEqual([set(r["parts"]) for r in rows["p"]], [{"R1", "R2"}, {"R3", "R4"}])
        self.assertEqual(build_regions(dict(sheets=[], parts=parts)), {})
        for p in parts.values():
            p["xy"] = [999, 100]
        self.assertEqual(build_regions(data), rows)

    def test_titles_and_non_electrical_symbols(self):
        hints = sheet_hints({"p": {"TEXT": {"a": dict(x=1, y=10, value="外接模块")}}})
        parts = {"U1": dict(page="p", sy=[0, 0], pins={}), "U2": dict(page="p", sy=[20, 10], pins={})}
        row, = build_regions(dict(parts=parts, sheets=["p"], sheetHints=hints))["p"]
        self.assertEqual(row["title"], "外接模块")
        self.assertEqual(row["nets"], [])
        self.assertIn("未找到", row["purpose"])
