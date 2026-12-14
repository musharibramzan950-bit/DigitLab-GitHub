"""Train an offline digit recognizer and convert pen strokes to its input format."""

import numpy as np
from scipy.ndimage import distance_transform_edt
from sklearn.calibration import CalibratedClassifierCV
from sklearn.datasets import load_digits
from sklearn.metrics import confusion_matrix
from sklearn.model_selection import train_test_split
from sklearn.multiclass import OneVsRestClassifier
from sklearn.svm import SVC


def parse_strokes(strokes):
    """Accept finite [x, y] pairs in drawing-pad coordinates."""
    if not isinstance(strokes, list) or not 1 <= len(strokes) <= 64:
        raise ValueError("Send between 1 and 64 strokes.")
    if any(not isinstance(line, list) or not line for line in strokes):
        raise ValueError("Each stroke needs at least one point.")
    if sum(map(len, strokes)) > 8192:
        raise ValueError("Too many points. Clear the pad and try a shorter drawing.")
    for line in strokes:
        for point in line:
            if (not isinstance(point, list) or len(point) != 2
                    or any(type(v) not in (int, float) or not -10000 <= v <= 10000
                           for v in point)):
                raise ValueError("Points must be pairs of finite numbers in range.")
    return [np.asarray(line, dtype=float) for line in strokes]


def rasterize(lines):
    """Fit a pen drawing to the centered, antialiased 8x8 digits dataset."""
    points = np.concatenate(lines)
    origin = points.min(axis=0)
    width, height = points.max(axis=0) - origin
    if height < 3:
        raise ValueError("Draw a taller digit so the model can read it.")

    # Dataset glyphs fill the height and usually span 5–6 columns. Let
    # narrow digits such as 1 stay narrow while limiting very wide input.
    scale = np.array([min(7 / height, 4.6 / max(width, 1)), 6.6 / height])
    offset = np.array([4 - width * scale[0] / 2, 0.7])
    resolution = 12
    paper = np.ones((8 * resolution, 8 * resolution), dtype=bool)
    for line in lines:
        coords = ((line - origin) * scale + offset) * resolution
        # Uniform spacing keeps the stroke solid even for fast mouse movements.
        distances = np.linalg.norm(np.diff(coords, axis=0), axis=1)
        arc = np.r_[0, distances.cumsum()]
        positions = np.linspace(0, arc[-1], min(4096, int(arc[-1] * 2) + 2))
        x, y = [np.interp(positions, arc, axis).astype(int) for axis in coords.T]
        paper[y, x] = False

    distance = distance_transform_edt(paper) / resolution
    ink = np.clip(1.35 - distance * 1.65, 0, 1)
    return ink.reshape(8, resolution, 8, resolution).mean(axis=(1, 3))


class DigitModel:
    def __init__(self):
        digits = load_digits()
        train_x, test_x, train_y, test_y = train_test_split(
            digits.data / 16.0, digits.target, test_size=0.2,
            random_state=42, stratify=digits.target,
        )
        # Fit the probability calibration on training folds only.
        self.classifier = CalibratedClassifierCV(
            OneVsRestClassifier(SVC(C=5, kernel="rbf")), cv=3, ensemble=False
        ).fit(train_x, train_y)
        predicted = self.classifier.predict(test_x)
        self.metrics = {
            "training": len(train_x),
            "testing": len(test_x),
            "correct": int(np.sum(predicted == test_y)),
            "accuracy": float(np.mean(predicted == test_y)),
            "matrix": confusion_matrix(test_y, predicted, labels=range(10)).tolist(),
        }

    def predict(self, strokes):
        pixels = rasterize(parse_strokes(strokes))
        probabilities = self.classifier.predict_proba(pixels.reshape(1, -1))[0]
        return {
            "digit": int(probabilities.argmax()),
            "probabilities": probabilities.tolist(),
            "pixels": np.rint(16 * pixels).astype(int).tolist(),
        }


if __name__ == "__main__":
    import json
    print(json.dumps(DigitModel().metrics))
