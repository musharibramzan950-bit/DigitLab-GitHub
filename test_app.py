"""Run with python -m unittest -v after installing requirements.txt."""

import json
import unittest
from pathlib import Path

from app import create_app


class DigitLabTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        app = create_app()
        app.testing = True
        cls.client = app.test_client()
        cls.samples = json.loads((Path(app.static_folder) / "samples.json").read_text())

    def test_page_and_local_assets(self):
        page = self.client.get("/")
        self.assertEqual(page.status_code, 200)
        self.assertIn(b"Digit recognizer", page.data)
        self.assertIn(b"Confusion matrix", page.data)
        for asset in ("style.css", "app.js", "mark.svg", "fonts/dm-sans.woff2"):
            with self.client.get("/static/" + asset) as response:
                self.assertEqual(response.status_code, 200)

    def test_all_samples_through_api(self):
        self.assertEqual(len(self.samples), 10)
        for digit, strokes in enumerate(self.samples):
            with self.subTest(digit=digit):
                response = self.client.post("/api/predict", json={"strokes": strokes})
                self.assertEqual(response.status_code, 200)
                result = response.get_json()
                self.assertEqual(result["digit"], digit)
                probabilities = result["probabilities"]
                self.assertEqual(len(probabilities), 10)
                self.assertAlmostEqual(sum(probabilities), 1)
                self.assertEqual(probabilities[digit], max(probabilities))
                self.assertEqual(len(result["pixels"]), 8)
                for row in result["pixels"]:
                    self.assertEqual(len(row), 8)
                    self.assertTrue(all(0 <= pixel <= 16 for pixel in row))

    def test_position_and_size_do_not_change_recognition(self):
        for points in ([[0, 0], [0, 100]], [[132, -88], [132, -45]]):
            result = self.client.post("/api/predict", json={"strokes": [points]})
            self.assertEqual(result.get_json()["digit"], 1)

    def test_invalid_input(self):
        for strokes in (None, [], [[]], "7", [[[0, 0]]], [[[0, 0], [4, 0]]],
                        [[[0, 0], [None, 1]]], [[[1, True]]], [[[0, 0]] * 8193]):
            response = self.client.post("/api/predict", json={"strokes": strokes})
            self.assertEqual(response.status_code, 400)
            self.assertIn("error", response.get_json())
        self.assertEqual(self.client.post("/api/predict", data="invalid").status_code, 400)
        oversized = self.client.post("/api/predict", data=" " * 300000, content_type="application/json")
        self.assertEqual(oversized.status_code, 413)

    def test_report_counts(self):
        report = self.client.get("/api/model").get_json()
        matrix = report["matrix"]
        self.assertEqual(len(matrix), 10)
        self.assertEqual(sum(map(sum, matrix)), report["testing"])
        self.assertEqual(sum(row[i] for i, row in enumerate(matrix)), report["correct"])
        self.assertEqual(report["training"] + report["testing"], 1797)
        self.assertAlmostEqual(report["accuracy"], report["correct"] / report["testing"])
        self.assertGreater(report["accuracy"], 0.95)


if __name__ == "__main__":
    unittest.main()
