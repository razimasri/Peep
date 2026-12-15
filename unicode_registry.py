import csv
from hashlib import sha256
from io import StringIO
import json
from pathlib import Path
from importers.cambridge.unicode_map import UNICODE_REPLACEMENTS


# Local user-generated Unicode data.
# This can move to the operating system's application-data directory
# when Peep is eventually packaged.
UNICODE_DATA_DIRECTORY = (
	Path(__file__).parent
	/ "data"
	/ "unicode"
)

CATALOGUE_PATH = (
	UNICODE_DATA_DIRECTORY
	/ "unicode_catalogue.csv"
)
LEGACY_CATALOGUE_PATH = Path(__file__).parent / "import" / "unicode_symbol_catalogue.csv"

ANNOTATIONS_PATH = (
	UNICODE_DATA_DIRECTORY
	/ "unicode_annotations.csv"
)


CATALOGUE_FIELDS = [
	"font",
	"code",
	"raw_character",
	"occurrences",
	"example_pdf",
	"example_page",
	"bbox",
]

ANNOTATION_FIELDS = [
	"font",
	"code",
	"replacement",
	"classification",
	"confirmed",
	"notes",
]


def is_private_use(character):
	"""Return True if a character belongs to a Unicode private-use area."""

	code = ord(character)

	return (
		0xE000 <= code <= 0xF8FF
		or 0xF0000 <= code <= 0xFFFFD
		or 0x100000 <= code <= 0x10FFFD
	)


def format_code(character):
	"""Convert a character into a readable code such as U+F062."""

	return f"U+{ord(character):04X}"


def parse_code(code):
	"""Convert a code such as U+F062 into its integer value."""

	return int(code.removeprefix("U+"), 16)


class UnicodeRegistry:

	def __init__(self, *, annotations_path=None, load_catalogue=True):

		self._catalogue = None if load_catalogue else {}
		self.annotations = {}
		self.replacements = {}

		self.dirty = False

		self.load_annotations(annotations_path or ANNOTATIONS_PATH)

	@property
	def catalogue(self):
		# Extraction and browser packaging need no access to local PDF examples.
		if self._catalogue is None:
			self.load_catalogue()
		return self._catalogue

	def load_catalogue(self):
		"""Load previously observed font and PUA combinations."""

		self._catalogue = {}
		# Earlier scans stored observations under import/. Never treat a
		# suspected symbol as a confirmed replacement or sum repeat scans.
		if LEGACY_CATALOGUE_PATH.is_file():
			with LEGACY_CATALOGUE_PATH.open(encoding="utf-8-sig", newline="") as file:
				for row in csv.DictReader(file):
					key = row["font"], parse_code(row["code"])
					self.catalogue[key] = {
						"font": key[0], "code": row["code"], "raw_character": row["character"],
						"occurrences": int(row.get("count") or 1), "example_pdf": row["pdf"],
						"example_page": row["page"], "bbox": row["bbox"],
					}

		if not CATALOGUE_PATH.exists():
			return

		with open(
			CATALOGUE_PATH,
			"r",
			encoding="utf-8",
			newline="",
		) as file:

			reader = csv.DictReader(file)

			for row in reader:

				key = (
					row["font"],
					parse_code(row["code"]),
				)

				row["occurrences"] = int(
					row.get("occurrences", 0)
				)

				self.catalogue[key] = row

	def load_annotations(self, path=None):
		"""Load user-confirmed glyph information and replacements."""

		path = path or ANNOTATIONS_PATH
		self.annotations.clear()
		self.replacements.clear()
		if not path.exists():
			return

		with open(
			path,
			"r",
			encoding="utf-8-sig",
			newline="",
		) as file:

			reader = csv.DictReader(file)

			for row in reader:

				key = (
					row["font"],
					parse_code(row["code"]),
				)

				if key in self.annotations:
					raise ValueError(f"Duplicate Unicode annotation for {key!r}")
				self.annotations[key] = row

				confirmed = (
					row.get("confirmed", "")
					.strip()
					.lower()
					in {"true", "yes", "1"}
				)

				replacement = row.get("replacement", "")

				# A font/code pair cannot disambiguate a merged PDF subset.
				# Printable characters there need the actual embedded outline.
				if confirmed and replacement and key[0] and not key[0].split("+")[-1].startswith("AllAndNone"):
					self.replacements[key] = replacement

	def confirmed_csv(self):
		"""Portable mapping only. Never distribute catalogue evidence or notes."""
		output = StringIO()
		writer = csv.writer(output, lineterminator="\n")
		writer.writerow(["font", "code", "replacement", "confirmed"])
		for (font, code), value in sorted(self.replacements.items()):
			writer.writerow([font, format_code(chr(code)), value, "yes"])
		return output.getvalue().encode("utf-8")

	def fingerprint(self):
		return sha256(self.confirmed_csv()).hexdigest() if self.replacements else None

	def observe(
		self,
		text,
		font,
		example_pdf,
		example_page,
		bbox,
	):
		"""
		Record every PUA character found in an extracted text span.

	 Existing entries have their occurrence counts increased. New entries
	 retain this span as their first example.
		"""

		for character in text:

			if not is_private_use(character):
				continue

			key = (
				font,
				ord(character),
			)

			if key in self.catalogue:

				self.catalogue[key]["occurrences"] += 1

			else:

				self.catalogue[key] = {
					"font": font,
					"code": format_code(character),
					"raw_character": character,
					"occurrences": 1,
					"example_pdf": str(example_pdf),
					"example_page": example_page,
					"bbox": json.dumps(
						[float(value) for value in bbox]
					),
				}

			self.dirty = True

	def normalise(self, text, font):
		"""Resolve once, with confirmed annotations preceding shipped defaults."""
		defaults = UNICODE_REPLACEMENTS.get(font, {})
		return "".join(self.replacements.get((font, ord(c)), defaults.get(c, c)) for c in text)

	def span_text(self, span):
		"""A verified outline takes precedence over the encoded character."""
		if "decoded_text" in span:
			return span["decoded_text"]
		return self.normalise(span["text"], span["font"])

	def get_annotation(self, font, character):
		"""Return any annotation for an exact font-character pair."""

		return self.annotations.get(
			(font, ord(character))
		)

	def save(self):
		"""Save the updated catalogue without changing annotations."""

		if not self.dirty:
			return

		UNICODE_DATA_DIRECTORY.mkdir(
			parents=True,
			exist_ok=True,
		)

		temporary_path = CATALOGUE_PATH.with_suffix(
			".csv.tmp"
		)

		with open(
			temporary_path,
			"w",
			encoding="utf-8",
			newline="",
		) as file:

			writer = csv.DictWriter(
				file,
				fieldnames=CATALOGUE_FIELDS,
			)

			writer.writeheader()

			entries = sorted(
				self.catalogue.items(),
				key=lambda item: (
					item[0][0].casefold(),
					item[0][1],
				),
			)

			for key, row in entries:
				writer.writerow(row)

		temporary_path.replace(CATALOGUE_PATH)

		if not ANNOTATIONS_PATH.exists():

			with open(
				ANNOTATIONS_PATH,
				"w",
				encoding="utf-8",
				newline="",
			) as file:

				writer = csv.DictWriter(
					file,
					fieldnames=ANNOTATION_FIELDS,
				)

				writer.writeheader()

		self.dirty = False


unicode_registry = UnicodeRegistry()
