"""Preview only the eight public recovery assets. Owner: Adiyar Malik-Aidar."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from shutil import copyfile

REPOSITORY = Path(__file__).resolve().parents[2]
ASSETS = (
    'experiments/recovery/index.html', 'experiments/recovery/recovery.css',
    'experiments/recovery/recovery.js', 'app/src/core/recovery.js',
    'app/src/core/lifecycle.js', 'app/src/core/commands.js',
    'app/src/core/events.js', 'app/src/input/speech.js',
)

if __name__ == '__main__':
    with TemporaryDirectory(prefix='teachflow-recovery-preview-') as directory:
        for asset in ASSETS:
            destination = Path(directory) / asset
            destination.parent.mkdir(parents=True, exist_ok=True)
            copyfile(REPOSITORY / asset, destination)
        server = ThreadingHTTPServer(('127.0.0.1', 8000), partial(SimpleHTTPRequestHandler, directory=directory))
        print('Recovery preview: http://127.0.0.1:8000/experiments/recovery/index.html', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            server.server_close()
