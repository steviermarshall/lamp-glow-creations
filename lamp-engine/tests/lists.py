"""Made-up Do Not Call lists for the tests. None of these numbers are real."""
import atexit
import shutil
import tempfile
from pathlib import Path

CODES = ("206", "212", "315", "503", "860", "973")


def folder(day, listed=(), codes=CODES):
    """A folder holding one Full List downloaded on `day`, covering `codes`."""
    top = Path(tempfile.mkdtemp())
    atexit.register(shutil.rmtree, top, ignore_errors=True)
    add(top, day, listed, codes)
    return str(top)


def add(top, day, listed=(), codes=CODES, name="list.txt"):
    d = Path(top) / str(day)
    d.mkdir(exist_ok=True)
    numbers = [c + "5559999" for c in codes] + list(listed)
    (d / name).write_text("".join(f"{n[:3]},{n[3:]}\n" for n in numbers))
