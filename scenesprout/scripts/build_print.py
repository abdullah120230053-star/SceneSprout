"""Create SceneSprout print files from existing local artwork."""
import argparse
import json
from pathlib import Path

from PIL import Image, ImageOps
import reportlab
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

POINTS = 72
BLEED = 9
TRIMS = {"6x9", "8x10", "8.5x8.5", "8.5x11"}


def font_setup():
    fonts = Path(reportlab.__file__).parent / "fonts"
    pdfmetrics.registerFont(TTFont("Sprout", str(fonts / "Vera.ttf")))
    pdfmetrics.registerFont(TTFont("SproutBold", str(fonts / "VeraBd.ttf")))


def load_image(path, grayscale=False):
    with Image.open(path) as original:
        rgba = ImageOps.exif_transpose(original).convert("RGBA")
        white = Image.new("RGBA", rgba.size, "white")
        white.alpha_composite(rgba)
        return white.convert("L" if grayscale else "RGB")


def fit(image, width, height):
    scale = min(width / image.width, height / image.height)
    return image.width * scale, image.height * scale, POINTS / scale


def place(doc, image, x, y, width, height):
    w, h, _ = fit(image, width, height)
    doc.drawImage(ImageReader(image), x + (width - w) / 2, y + (height - h) / 2, w, h)


def text_block(doc, value, x, y, width, height, size, face="Sprout", minimum=8):
    from reportlab.platypus import Paragraph
    from reportlab.lib.styles import ParagraphStyle
    from xml.sax.saxutils import escape

    if not value:
        return
    for current in range(size, minimum - 1, -1):
        block = Paragraph(escape(value), ParagraphStyle("center", fontName=face,
                          fontSize=current, leading=current * 1.18, alignment=1, textColor=doc._fillColorObj))
        _, used = block.wrap(width, height)
        if used <= height:
            block.drawOn(doc, x, y + height - used)
            return
    raise ValueError("Cover or sheet text does not fit. Shorten: " + value[:45])


def build_sheet(args):
    reference, outline = load_image(args.reference), load_image(args.outline, grayscale=True)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    doc = canvas.Canvas(str(args.output), pagesize=(792, 612), pageCompression=1)
    doc.setTitle(args.title)
    text_block(doc, args.title, 36, 544, 720, 43, 24, "SproutBold")
    for image, label, x in [(reference, "Reference", 36), (outline, "Coloring page", 408)]:
        text_block(doc, label, x, 503, 348, 24, 12, "SproutBold")
        place(doc, image, x, 54, 348, 437)
    text_block(doc, args.credit, 36, 19, 720, 20, 9)
    doc.showPage()
    doc.save()


def build_book(args):
    m = json.loads(args.manifest.read_text(encoding="utf-8"))
    trim, layout, pages = m["trim"], m["layout"], m["pages"]
    if trim not in TRIMS or layout not in {"single", "pair", "double"}:
        raise ValueError("Choose a supported trim and layout.")
    if not isinstance(pages, list) or not pages:
        raise ValueError("Supply one page object per design.")
    total = len(pages) * (1 if layout == "double" else 2)
    if total < 24 or total > 150:
        raise ValueError("This helper supports 24–150 interior pages.")
    total += total % 2
    keywords = m["keywords"]
    if not isinstance(keywords, list) or len(keywords) != 7 or any(
        not isinstance(word, str) or not word.strip() or len(word) > 50 for word in keywords
    ) or len({word.strip().casefold() for word in keywords}) != 7:
        raise ValueError("Supply seven distinct keyword phrases of up to 50 characters each.")
    for field in ("title", "description", "back_blurb"):
        if not isinstance(m.get(field), str) or not m[field].strip():
            raise ValueError("Supply a value for " + field + ".")
    width, height = (float(value) * POINTS for value in trim.split("x"))
    base = args.manifest.parent
    art_width, art_height = width - 63, height - 60
    images = []
    for page in pages:
        images.append((base / page["outline"], True))
        if layout == "single":
            images.append(None)
        elif layout == "pair":
            images.append((base / page["color"], False))
    if len(images) < total:
        images.append(None)
    cover = load_image(base / m["cover"])
    front_width, wrap_height = width + BLEED, height + 2 * BLEED
    cover_ppi = POINTS * min(cover.width / front_width, cover.height / wrap_height)
    if cover_ppi < 300 and not args.draft:
        raise ValueError(f"Cover artwork has {cover_ppi:.0f} effective PPI. Use a higher resolution or --draft.")
    for item in filter(None, images):
        file, gray = item
        ppi = fit(load_image(file, gray), art_width, art_height)[2]
        if ppi < 300 and not args.draft:
            raise ValueError(f"{file.name} has {ppi:.0f} effective PPI. Use higher resolution or --draft.")

    args.output.mkdir(parents=True, exist_ok=True)
    prefix = "draft-" if args.draft else ""
    doc = canvas.Canvas(str(args.output / (prefix + "interior.pdf")), pagesize=(width, height), pageCompression=1)
    doc.setTitle(m["title"])
    for index, item in enumerate(images):
        if item:
            file, gray = item
            place(doc, load_image(file, gray), 27 if index % 2 else 36, 30, art_width, art_height)
        doc.showPage()
    doc.save()

    spine = total * (0.002347 if layout == "pair" else 0.002252) * POINTS
    wrap_width = 2 * width + spine + 2 * BLEED
    front = width + BLEED + spine
    pixels = tuple(round(value * 300 / POINTS) for value in (front_width, wrap_height))
    doc = canvas.Canvas(str(args.output / (prefix + "wrap-cover.pdf")), pagesize=(wrap_width, wrap_height), pageCompression=1)
    doc.setTitle(m["title"] + " — paperback cover")
    doc.setFillColor("#223f34")
    doc.rect(0, 0, wrap_width, wrap_height, fill=1, stroke=0)
    doc.drawImage(ImageReader(ImageOps.fit(cover, pixels)), front, 0, front_width, wrap_height)
    # Solid strip for high-contrast typesetting on arbitrary source illustrations.
    band_y = wrap_height - height * 0.36
    doc.rect(front, band_y, front_width, wrap_height - band_y, fill=1, stroke=0)
    doc.setFillColor("#fff4dc")
    text_block(doc, m["title"], front + 33, band_y + height * .12,
               width - 66, height * .18, 42, "SproutBold")
    text_block(doc, m.get("subtitle", ""), front + 33, band_y + 11, width - 66, height * .09, 15)
    text_block(doc, m["title"], BLEED + 36, height * .63, width - 72, height * .13, 25, "SproutBold")
    text_block(doc, m["back_blurb"], BLEED + 42, height * .37, width - 84, height * .22, 16)
    doc.showPage()
    doc.save()

    print_mode = "Premium color" if layout == "pair" else "Black ink"
    lines = [m["title"], m.get("subtitle", ""), "", m["description"], "",
             *[f"{index}. {word}" for index, word in enumerate(keywords, 1)], "",
             f"{len(pages)} coloring designs. {total} interior pages.",
             f"{trim} in. {print_mode} on white paper. No interior bleed.",
             "Review the files in KDP Print Previewer and disclose AI-generated material when required."]
    if args.draft:
        lines.insert(0, "DRAFT — review source image resolution before publishing.")
    (args.output / (prefix + "listing.txt")).write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"{len(pages)} designs, {total} interior pages, wrap {wrap_width / POINTS:.4f} x {wrap_height / POINTS:.4f} in")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    sub = cli.add_subparsers(dest="command", required=True)
    sheet = sub.add_parser("sheet", help="Make a side-by-side landscape Letter PDF")
    sheet.add_argument("reference", type=Path)
    sheet.add_argument("outline", type=Path)
    sheet.add_argument("output", type=Path)
    sheet.add_argument("--title", default="Color the scene")
    sheet.add_argument("--credit", default="")
    sheet.set_defaults(build=build_sheet)
    book = sub.add_parser("book", help="Make an interior, wrap cover, and KDP listing")
    book.add_argument("manifest", type=Path)
    book.add_argument("output", type=Path)
    book.add_argument("--draft", action="store_true", help="Allow lower resolution; mark output as draft")
    book.set_defaults(build=build_book)
    args = cli.parse_args()
    try:
        font_setup()
        args.build(args)
    except (OSError, ValueError, KeyError, TypeError) as exc:
        cli.exit(1, f"{exc}\n")


if __name__ == "__main__":
    main()

