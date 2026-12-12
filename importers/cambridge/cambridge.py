import re
from pathlib import Path
import pymupdf
import peep_objects
import json
#import pdfplumber
import debug
from .unicode_map import UNICODE_REPLACEMENTS

def manual_data():
	print("if one document is relevant to multiple syllabi and years. please only pick one. reimport it again for the other instances of relevance")
	print("manual data not implemented yet")

def parse_file_name(file_path):
	pattern = re.compile(
	r'(?P<syllabus>\d{4})_'
	r'(?P<session>[smw])(?P<year>\d{2})_'
	r'(?P<type>qp|ms|er|gt|ci|eq)'
	r'(?:_(?P<paper>\d)(?P<timezone>\d)?)?')

	file_name = Path(file_path).name

	match = pattern.search(file_name)


	if match:
		meta_data = match.groupdict()
		meta_data["syllabus"] = [meta_data["syllabus"]]
		return meta_data
	else:
		return None

def parse_first_page(text):
	text_upper = text.upper()
	meta_data={}
	meta_data["syllabus"]=[]

	pattern = re.compile( 
		r"\b"
		r"(?P<syllabus>\d{4})/"
		r"0?(?P<paper>\d)"
		r"(?P<timezone>\d)?"
		r"\b"
		)

	matches = list(pattern.finditer(text))

	for match in matches:
		if match["syllabus"] not in meta_data["syllabus"]:
			meta_data["syllabus"].append(match["syllabus"])


	if "MAY/JUNE" in text_upper or "JUNE" in text_upper:
		meta_data["session"] = "s"
	elif "OCTOBER" in text_upper or "NOVEMBER" in text_upper:
		meta_data["session"] = "w"
	elif "FEBRUARY" in text_upper or "MARCH" in text_upper:
		meta_data["session"] = "m"
	elif "SPECIMEN" in text_upper:
		meta_data["session"] = "y"
	else:
		meta_data["session"] = None

	year_match = re.search(r'\b20\d{2}\b', text)

	if year_match:
		meta_data["year"] = str(year_match.group()[-2:])
	else:
		meta_data["year"] = None
		
	if "ERRATUM" in text_upper:
		meta_data["type"] = "eq"
	elif "MARK SCHEME" in text_upper:
		meta_data["type"] = "ms"
	elif "QUESTION PAPER" in text_upper or "READ THESE INSTRUCTIONS FIRST" in text_upper:
		meta_data["type"] = "qp"
	elif "EXAMINER REPORT" in text_upper:
		meta_data["type"] = "er"
	elif "GRADE THRESHOLD" in text_upper:
		meta_data["type"] = "gt"
		gt_pattern = re.compile(r"\((?P<syllabus>\d{4})\)")
		gt_match = gt_pattern.search(text)
		if gt_match:
			meta_data["syllabus"] = gt_match["syllabus"]

	elif "CONFIDENTIAL INSTRUCTIONS" in text_upper:
		meta_data["type"] = "ci"
	else:
		meta_data["type"] = None

	if matches and meta_data["type"] not in ["er", "gt"]:
		match = matches[0]
		meta_data["paper"] = match["paper"]
		meta_data["timezone"] = match["timezone"]
	else:
		meta_data["paper"] = None
		meta_data["timezone"] = None
	#print(meta_data)
	#if len(meta_data["syllabus"]) == 1:
		#meta_data["syllabus"] = meta_data["syllabus"][0]

	return(meta_data)

def meta_data_check(file_path, text):
	name_data = parse_file_name(file_path)
	file_data = parse_first_page(text)

	ismatch = file_data == name_data

	#if not ismatch:
		#print("Processing:", file_path)
		#print(name_data)
		#print(file_data)

	return ismatch, file_data

def combined_bbox(drawing):
	x0 = min(d[0] for d in drawing)
	y0 = min(d[1] for d in drawing)
	x1 = max(d[2] for d in drawing)
	y1 = max(d[3] for d in drawing)


	return [x0, y0, x1, y1]

def draw():
	outpdf = pymupdf.open()
	outpage = outpdf.new_page(width=doc[1].rect.width, height=doc[1].rect.height)
	shape = outpage.new_shape()  # make a drawing canvas for the output page
	# --------------------------------------
	# loop through the paths and draw them
	# --------------------------------------
	for path in drawings:
		# ------------------------------------
		# draw each entry of the 'items' list
		# ------------------------------------
		for item in path["items"]:  # these are the draw commands
			if item[0] == "l":  # line
				shape.draw_line(item[1], item[2])
			elif item[0] == "re":  # rectangle
				shape.draw_rect(item[1])
			elif item[0] == "qu":  # quad
				shape.draw_quad(item[1])
			elif item[0] == "c":  # curve
				shape.draw_bezier(item[1], item[2], item[3], item[4])
			else:
				raise ValueError("unhandled drawing", item)
		# ------------------------------------------------------
		# all items are drawn, now apply the common properties
		# to finish the path
		# ------------------------------------------------------
		shape.finish(
			fill=path["fill"],  # fill color
			color=path["color"],  # line color
			dashes=path["dashes"],  # line dashing
			even_odd=path.get("even_odd", True),  # control color of overlaps
			closePath=path["closePath"],  # whether to connect last and first point
			lineJoin=path["lineJoin"],  # how line joins should look like
			lineCap=max(path["lineCap"]),  # how line ends should look like
			width=path["width"],  # line width
			#stroke_opacity=path.get("stroke_opacity", 1),  # same value for both
			#fill_opacity=path.get("fill_opacity", 1),  # opacity parameters
			)
	# all paths processed - commit the shape to its page
	shape.commit()
	outpdf.save("drawings-page-0.pdf")

def get_text_direction(span, xml):
    left, top, right, bottom = span["bbox"]

    for line in xml:

        if not line.startswith("<line "):
            continue

        values = line.split('bbox="')[1].split('"')[0].split()
        x0, y0, x1, y1 = map(float, values)

        if abs(x0 - left) < 0.1 and abs(x1 - right) < 0.1:

            direction = line.split('dir="')[1].split('"')[0]
            return tuple(map(float, direction.split()))

    return (1, 0)
def parse_text(text, page):

	output = []
	boilerplate = []
	xml = None

	for block in text["blocks"]:

		if block["type"] != 0:
			continue

		for line in block["lines"]:

			for span in line["spans"]:

				left, top, right, bottom = span["bbox"]

				if top < 49 or bottom > 796:
					continue

				if span["text"] == " ":
					continue

				if span["size"] < 7 and len(span["text"].strip()) > 20:
					boilerplate.append(span["bbox"])
					continue

				txt = span["text"]
				original_txt = txt

				# -------------------------------------------------
				# Text direction
				# -------------------------------------------------

				dir = (1, 0)

				if span["origin"][0] > left + 0.01:

					if xml is None:
						xml = page.get_text("xml").splitlines()

					dir = get_text_direction(span, xml)

				# -------------------------------------------------
				# Cambridge private-use Unicode
				# -------------------------------------------------

				font_map = UNICODE_REPLACEMENTS.get(
					span["font"],
					{}
				)

				if font_map:

					txt = "".join(
						font_map.get(char, char)
						for char in txt
					)

				# -------------------------------------------------
				# Create text item
				# -------------------------------------------------

				item = {
					"text": txt,
					"bbox": list(span["bbox"]),
					"origin": list(span["origin"]),
					"font": span["font"],
					"size": span["size"],
					"flags": span["flags"],
				}

				if original_txt != txt:
					item["source_text"] = original_txt

				if dir != (1, 0):
					item["dir"] = dir

				output.append(item)

	return output, boilerplate

def question_markers(items):
	return sorted(
		(item for item in items if 48 < item["bbox"][0] < 51
		 and item["flags"] & 16 and re.fullmatch(r"[1-9]\d*", item["text"].strip())),
		key=lambda item: item["bbox"][1],
	)

def find_question_bbox(input):
	question_tops = []
	for block in question_markers(input):
		question_tops.append(block["bbox"][1])
			
	bbox = []
	for c, coord in enumerate(question_tops):
		top = round(coord)-10
		if c == len(question_tops) - 1:
			bottom = 790
		else:
			bottom = round(question_tops[c+1])-15
		bbox.append(pymupdf.Rect([40,top,555,bottom]))
	return(bbox)

def position_images(images,bbox):
	
	images_list =[]
	for i, rect in enumerate(bbox):
		images_list.append([])
		for image in images:
			if rect.contains(image["bbox"]):
				images_list[i].append(image)
	return images_list

def position_drawings(drawings, bbox):

    for path in drawings:
        rect = path["rect"]

        path["bbox"] = (
            rect.x0,
            rect.y0,
            rect.x1,
            rect.y1
        )
        del path["rect"]

    drawings_list = []

    for i, rect in enumerate(bbox):
        drawings_list.append([])

        for path in drawings:
            if rect.contains(pymupdf.Rect(path["bbox"])):
                drawings_list[i].append(path)

    return drawings_list

def position_tables(tables,bbox):
	tables_list=[]
	for i, rect in enumerate (bbox):
		tables_list.append([])
		for table in tables:
			if rect.contains(table.bbox):
				tbl = {"bbox": table.bbox, "cells": table.extract(),
				       "cell_boxes": [row.cells for row in table.rows]}
				tables_list[i].append(tbl)
	return tables_list

def set_exam_data(meta_data):
	exam = peep_objects.Exam()
	exam.exam_board = "Cambridge"
	syllabi_path = Path(__file__).parent / "cambridge_syllabi.json"
	with open(syllabi_path, "r", encoding="utf-8") as file:
		syllabi = json.load(file)

		exam.syllabus = meta_data["syllabus"]

	exam.qualification = []
	exam.subject = []

	for syllabus in exam.syllabus:
		exam.qualification.append(
			syllabi[syllabus]["qualification"]
		)
		exam.subject.append(
			syllabi[syllabus]["subject"]
		)
	exam.year = meta_data["year"]
	exam.session = meta_data["session"]
	exam.paper = meta_data["paper"]
	exam.timezone = meta_data["timezone"]

	exam.source_file = None
	return exam

def remove_near_boilerplate(drawings, boilerplate):
	if not boilerplate:
		return drawings
	padding = 10
	bx0, by0, bx1, by1 = combined_bbox(boilerplate)
	box = [bx0, by0-padding, bx1, by1+padding]
	cleaned = []

	for path in drawings:
		if path["rect"].intersects(box):
			continue

		cleaned.append(path)

	return cleaned

def get_elements(pymu_page,plumber_page):
	text = pymu_page.get_text("dict")
	drawings = pymu_page.get_drawings()
	images = pymu_page.get_image_info(xrefs=True)
	tables = plumber_page.find_tables()

	for image in images:
		image_data = pymu_page.parent.extract_image(image["xref"]) if image["xref"] else next(
			(block for block in text["blocks"] if block["type"] == 1 and
			 max(abs(a - b) for a, b in zip(block["bbox"], image["bbox"])) < 1),
			None,
		)
		if not image_data:
			continue
		if not image["xref"]:
			image["bbox"] = image_data["bbox"]
		image["image"] = image_data["image"]
		image["ext"] = image_data["ext"]
		image["mask"] = image_data.get("mask")
		image["smask"] = image_data.get("smask", 0)
		image["rect"] = pymupdf.Rect(image["bbox"])

	parsed_text,boilerplate = parse_text(text,pymu_page)

	if boilerplate:
		drawings = remove_near_boilerplate(drawings,boilerplate)

	q_bbox = find_question_bbox(parsed_text)

	q_drawings = position_drawings(drawings,q_bbox)
	q_images = position_images([image for image in images if "image" in image],q_bbox)
	q_tables = position_tables(tables,q_bbox)

	return q_bbox, q_drawings, q_images, q_tables, parsed_text

def cull_elements(bbox, elements):
	rect = pymupdf.Rect(bbox)

	culled = []
	contained = []
	for element in elements:
		if rect.intersects(element["bbox"]):
			contained.append(element)
		else:
			culled.append(element)
	return contained, culled
			

def confirm_table(drawings):
	for drawing in drawings:
		dx0,dy0,dx1,dy1 = drawing["bbox"]
		width = min(dx1-dx0,dy1-dy0)

		if width < 0.9:
			return True

	return False

def add_diagrams(question,drawings,images,tables):

	if tables:	
		for table in tables:
			table_drawings, culled_drawings = cull_elements(table["bbox"],drawings)
			table_images, images = cull_elements(table["bbox"],images)

			if not confirm_table(table_drawings):
				continue


			tbl = peep_objects.Table(table["cells"],table["bbox"],table_drawings,table_images)
			question.tables.append(tbl)
			drawings = culled_drawings

	if drawings or images:
		diagram = peep_objects.Diagram(drawings,images)
		question.diagrams.append(diagram)

def add_element_text(elements, text):
	padding = 12
	for element in elements:
		element.text = []
		#remaining = []
		left, top, right, bottom = element.bbox
		bbox = (48,top-padding,550,bottom+padding)

		element_text, culled = cull_elements(bbox,text)     

		remaining = []
		for line in culled:
			l, t, r, b = line["bbox"]
			if l > 100 and b >= top-padding*2.5 and t <= bottom+padding*1.5:
				element_text.append(line)
			else:
				remaining.append(line)

		text = remaining
		for line in element_text:
			element.text.append(peep_objects.TextItem(line))
	return text

def detect_scientific(text):

	scientific = []

	for line in text:

		if (
			line["flags"] == 6			# italic
			or line["flags"] == 5		# superscript
			or "source_text" in line		# Unicode replacement occurred
		):
			scientific.append(line)

	return scientific

def add_text(question, parsed_text):

	maths_text = detect_scientific(parsed_text)
	print(maths_text)
	parsed_text = add_element_text(question.tables,parsed_text)
	parsed_text = add_element_text(question.diagrams,parsed_text)

	# Whatever remains is normal question text
	for line in parsed_text:
		if pymupdf.Rect(question.bbox).contains(line["bbox"]):
			text = peep_objects.TextItem(line)
			question.rawtext.append(text)
			question.text.append(text)

def process(pymu_doc,plumber_doc,meta_data): #still only for MCQ where question end neatly per page


	if meta_data["type"] == "qp":
		questions = process_question_paper(pymu_doc,plumber_doc,meta_data)



	debug.debug_pdf(pymu_doc, questions)

	
	return questions

def process_question_paper(pymu_doc,plumber_doc,meta_data):
	questions = []

	exam = set_exam_data(meta_data)

	for p, pymu_page in enumerate(pymu_doc):

		bbox, drawings, images, tables, text = get_elements(pymu_page,plumber_doc.pages[p])
		markers = question_markers(text)
			
		for b, box in enumerate(bbox):

			#question = create_question(box,q_drawings[b],)
			question = peep_objects.Question(exam,box,p+1,int(markers[b]["text"]))
			
			questions.append(question)
			
			add_diagrams(question,drawings[b],images[b],tables[b])
			
			add_text(question,text)	
		
	for question in questions:
		question.shrink_bbox()

	return questions
