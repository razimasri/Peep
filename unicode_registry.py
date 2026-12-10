import csv
import json
from pathlib import Path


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

	def __init__(self):

		self.catalogue = {}
		self.annotations = {}
		self.replacements = {}

		self.dirty = False

		self.load_catalogue()
		self.load_annotations()

	def load_catalogue(self):
		"""Load previously observed font and PUA combinations."""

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

	def load_annotations(self):
		"""Load user-confirmed glyph information and replacements."""

		if not ANNOTATIONS_PATH.exists():
			return

		with open(
			ANNOTATIONS_PATH,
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

				self.annotations[key] = row

				confirmed = (
					row.get("confirmed", "")
					.strip()
					.lower()
					in {"true", "yes", "1"}
				)

				replacement = row.get("replacement", "")

				if confirmed and replacement:
					self.replacements[key] = replacement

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
		"""Apply only confirmed replacements loaded from annotations."""

		return "".join(
			self.replacements.get(
				(font, ord(character)),
				character,
			)
			for character in text
		)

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