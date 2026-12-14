"""Local web server for DigitLab. Run with python app.py."""

import argparse
import errno
import json
import webbrowser
from pathlib import Path

from flask import Flask, jsonify, render_template, request
from waitress import create_server

from model import DigitModel


def create_app():
    app = Flask(__name__)
    app.config["MAX_CONTENT_LENGTH"] = 256 * 1024
    model = DigitModel()
    samples = json.loads((Path(app.static_folder) / "samples.json").read_text())

    @app.get("/")
    def index():
        return render_template("index.html", samples=samples, metrics=model.metrics)

    @app.get("/api/model")
    def metrics():
        return jsonify(model.metrics)

    @app.post("/api/predict")
    def predict():
        data = request.get_json(silent=True)
        if not isinstance(data, dict) or "strokes" not in data:
            return jsonify(error="Provide a JSON object with a strokes array."), 400
        try:
            result = model.predict(data["strokes"])
        except ValueError as exc:
            return jsonify(error=str(exc)), 400
        return jsonify(result)

    @app.errorhandler(413)
    def too_large(_error):
        return jsonify(error="Drawing too large. Clear the pad and try again."), 413

    return app


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Run DigitLab on this computer.")
    parser.add_argument("--port", type=int, help="Use a specific port (default: 5000 or a free port)")
    parser.add_argument("--no-browser", action="store_true", help="Skip opening a browser tab")
    args = parser.parse_args()
    if args.port is not None and not 1 <= args.port <= 65535:
        parser.error("Choose a port between 1 and 65535.")
    print("Training DigitLab on the local digits dataset...", flush=True)
    app = create_app()
    try:
        server = create_server(app, host="127.0.0.1", port=args.port or 5000)
    except OSError as exc:
        if args.port is None and exc.errno in (errno.EADDRINUSE, errno.EACCES):
            server = create_server(app, host="127.0.0.1", port=0)
        else:
            raise SystemExit(f"Could not start DigitLab: {exc}\n"
                             "Try another port with python app.py --port 5050") from exc
    url = f"http://127.0.0.1:{server.effective_port}/"
    print(f"DigitLab is ready at {url}  Press Ctrl+C to stop.", flush=True)
    if not args.no_browser:
        webbrowser.open(url)
    server.run()
