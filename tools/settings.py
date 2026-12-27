"""Your settings: config.json in the project root, or templates/config.json until you have made your own.

Anything missing from your file is taken from the template, so an older config.json keeps working."""
import datetime as dt
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MINE, TEMPLATE = ROOT / "config.json", ROOT / "templates" / "config.json"


def load():
    c = json.loads(TEMPLATE.read_text())
    if MINE.exists():
        for section, values in json.loads(MINE.read_text()).items():
            if isinstance(values, dict):
                c.setdefault(section, {}).update(values)
            else:
                c[section] = values
    day = lambda s: dt.date.fromisoformat(s) if s else None
    c["dates"]["move_in_from"], c["dates"]["move_in_to"] = day(c["dates"]["move_in_from"]), day(c["dates"]["move_in_to"])
    return c
