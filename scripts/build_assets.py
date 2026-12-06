"""Convert assets/*.png into web-sized WebP files in public/assets/ and link each game's card image in src/games.json."""
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "assets"
TARGET = ROOT / "public" / "assets"
RENAME = {"j7-concept": "j7", "autochess": "auto-chess", "ballsort": "ball-sort"}
CATALOG = ROOT / "src" / "games.json"
CARD_WIDTH = 960
HERO_WIDTH = 2000


def convert(path: Path) -> Path:
    stem = RENAME.get(path.stem, path.stem)
    width = HERO_WIDTH if stem == "hero" else CARD_WIDTH
    image = Image.open(path).convert("RGB")
    if image.width > width:
        image = image.resize((width, round(image.height * width / image.width)), Image.LANCZOS)
    out = TARGET / f"{stem}.webp"
    image.save(out, "WEBP", quality=80, method=6)
    return out


def main() -> None:
    TARGET.mkdir(parents=True, exist_ok=True)
    for path in sorted(SOURCE.glob("*.png")):
        out = convert(path)
        print(f"{path.name} -> {out.relative_to(ROOT)} ({out.stat().st_size // 1024} KB)")
    link_catalog()


def link_catalog() -> None:
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    for game in catalog["games"]:
        if (TARGET / f"{game['id']}.webp").exists():
            game["image"] = f"assets/{game['id']}.webp"
    CATALOG.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
