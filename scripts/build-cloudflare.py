"""Package the app and generate the standalone review pages."""

import json
import shutil
import sys
from html import escape
from pathlib import Path

FEATURES = (
    ("present", "Present", "present", "Use the mode rail to open Quiz, then return to Present. Enter “next slide” and “go back”.",
     "Switching modes keeps your slide. The navigation commands move one slide at a time."),
    ("pdf", "PDF lessons", "present", "Open a PDF with at least five pages and enter “go to slide 5”.",
     "The fifth page renders and the page strip highlights it."),
    ("hands", "Hand gestures", "present", "Turn on the camera and swipe both ways with your hand raised. Open Annotate, aim at the chart, enter “circle this”, then hold up an open palm.",
     "Each swipe changes one slide. The open palm cancels the pending mark."),
    ("annotate", "Annotation", "annotate", "Aim at the chart and enter “circle this”. Cancel, then repeat the command. After five seconds, enter “undo”.",
     "The target is outlined before the edit. Cancel prevents the first mark and undo removes the second."),
    ("gaze", "Gaze calibration", "annotate", "Turn on the camera and enter “calibrate gaze”. Look at each dot and say or enter “next”. Point at a large target and enter “circle this”.",
     "Calibration advances through the dots and the app outlines the slide target."),
    ("quiz", "Quiz", "quiz", "Enter “start question”. Use Y or N outside the command box, or turn on the camera and wait for “Head tracking ready” before nodding or shaking your head.",
     "Yes or No updates immediately. “Show results” ends voting and keeps the tally visible."),
    ("board", "Whiteboard", "whiteboard", "Use Add equation to enter x^2 and 2x + 1. Pan, zoom, and select a point. Enter “back to slides”, then “go to board page”.",
     "Both curves share a plane and stay on the same board during the session."),
    ("settings", "Settings", "present", "Open Settings, toggle an input, then reload and check the setting. Restore the original setting when finished.",
     "The input toggle persists in the same browser."),
)

NOTE_STYLE = """<style>
  body { grid-template-rows: auto auto minmax(0, 1fr) auto !important; }
  .review-note { background:#eef0ff;color:#222650;padding:10px 18px;border-bottom:1px solid #cdd2f5;font:14px/1.45 system-ui; }
  .review-note nav { margin-bottom:5px; }
  .review-note a { color:#333a94; }
  .review-note p { margin:3px 0 0; }
</style>"""


def review_page(html, feature):
    key, title, mode, description, expected = feature
    links = " · ".join(
        f'<a href="/review/{other_key}/">{label}</a>'
        for other_key, label, *_ in FEATURES
        if other_key != key
    )
    note = f"""<aside class="review-note" aria-label="Review instructions">
  <nav aria-label="Review features">{links}</nav>
  <strong>{escape(title)}</strong>
  <p>{escape(description)}</p>
  <p><strong>Expected behavior</strong> · {escape(expected)}</p>
</aside>"""
    script = f"""<script>
  window.addEventListener('DOMContentLoaded', () => {{
    if (document.body.dataset.mode !== {json.dumps(mode)}) {{
      document.querySelector('nav.rail button[data-mode="{mode}"]')?.click();
    }}
  }});
</script>"""
    return (html.replace("<head>", '<head><base href="/">', 1)
            .replace("<title>TeachFlow</title>", f"<title>{escape(title)} · TeachFlow review</title>", 1)
            .replace("</head>", NOTE_STYLE + "</head>", 1)
            .replace("<body>", "<body>" + note, 1)
            .replace("</body>", script + "</body>", 1))


def main(output):
    source = Path(__file__).resolve().parents[1] / "app"
    shutil.copytree(source, output)
    template = (source / "index.html").read_text(encoding="utf-8")
    for feature in FEATURES:
        page = output / "review" / feature[0] / "index.html"
        page.parent.mkdir(parents=True)
        page.write_text(review_page(template, feature), encoding="utf-8")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
