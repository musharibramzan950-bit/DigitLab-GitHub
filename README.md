# DigitLab

Draw one handwritten digit from 0 to 9 and see the model's prediction, confidence and scores for all ten digits. **View input** shows the 8 × 8 image the classifier received. **Model insights** shows its accuracy and confusion matrix.

## Preview

![DigitLab playground screenshot](DigitLab-screenshot.png)

## Start on Windows

Use 64-bit Python 3.12–3.14. The project was tested with Python 3.14.0 on Windows.

Double-click **run.bat**. It creates a local `.venv` if needed, installs the Python requirements and opens the app in your default browser. Leave the terminal open while using the app. Press **Ctrl+C** in that terminal to stop the server.

The first installation needs internet access. Once installed, the app runs locally with no API key, GPU, Node.js, database or separate dataset download. If you move the project to another computer, extract the source ZIP there and create a fresh virtual environment.

## Start from a terminal

With a virtual environment already active, run these commands from the project folder.

```shell
python -m pip install -r requirements.txt
python app.py
```

To start from scratch in PowerShell, you can use the virtual environment's Python directly. This works even when script activation is disabled.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe app.py
```

On macOS or Linux, use `python3 -m venv .venv` and `source .venv/bin/activate`, then run the two commands for an active environment.

The server listens only on this computer. It tries [127.0.0.1:5000](http://127.0.0.1:5000/) and prints the address it uses. To set a different port or skip opening the browser, run `python app.py --port 5050 --no-browser`.

## Try it

- The first stroke replaces the example. Use a mouse, pen or finger. Lift the pointer to get a prediction and add another stroke if needed.
- Choose a sample to send its strokes through the same API. Try **3** and **7** to compare the model's confidence.
- Use **Undo** or **Ctrl+Z** to remove the last stroke. Use **Clear** or **Delete** before writing a new digit.
- Write a single, upright digit. The model always chooses among ten classes, so it can give an incorrect answer for unusual handwriting, letters or scribbles. It does not read multi-digit numbers.

## How it works

- `model.py` loads scikit-learn's Digits dataset. A stratified split with seed 42 reserves 360 of the 1,797 images for testing. Training uses the other 1,437 images.
- At startup, the app fits one radial basis function support vector classifier per digit. Three-fold cross-validation on the training set provides scores for probability calibration. The fitted model stays in memory.
- `static/app.js` sends stroke coordinates to Flask. Python centers and scales them, renders the strokes at higher resolution and averages them into a grayscale 8 × 8 grid. The classifier uses those 64 values. The pixel preview rounds the values to a 0–16 scale.
- `app.py` serves the UI, JSON API and static assets together with Waitress. Drawings are processed in memory. The browser saves only the theme preference.
- In the tested environment the model got **356 of 360** held-out images correct (**98.9%**). This measures recognition of dataset images. Freehand accuracy depends on handwriting and preprocessing. A score for an individual drawing is an estimate.

## API and tests

`GET /api/model` returns the split sizes, correct count, accuracy and a confusion matrix. Rows represent true labels and columns represent predicted labels.

`POST /api/predict` accepts JSON with one or more strokes, each a list of x and y coordinates. The y coordinate increases downward. This example draws a 1.

```json
{"strokes": [[[50, 0], [50, 100]]]}
```

The response includes `digit`, `probabilities` in order from 0 to 9, and `pixels`. Invalid drawings return a JSON error.

Run these from an activated environment.

```shell
python -m unittest -v
python model.py
```

The first command tests the UI assets, prediction API, error cases and metrics. The second trains the model and prints the evaluation as JSON.

The bundled DM Sans font is distributed under the [SIL Open Font License](static/fonts/OFL.txt).
