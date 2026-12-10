import pymupdf
from pathlib import Path
import webbrowser
import json
from peep_objects import

def combined_bbox(drawing):
	x0 = 48
	y0 = min(d["rect"].y0 for d in drawing)
	x1 = 550
	y1 = max(d["rect"].y1 for d in drawing)

	return pymupdf.Rect(x0, y0, x1, y1)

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

def parse_text(text):
	output = []

	for block in text["blocks"]:
		if block["type"] != 0:
			continue

		for line in block["lines"]:
			for span in line["spans"]:
				left, top, right, bottom = span["bbox"]
				if top < 49 or bottom >796:
					continue
				if span["text"] == " ":
					continue
				output.append({
					"text": span["text"],
					"bbox": list(span["bbox"]),
					"origin": list(span["origin"]),
					"font": span["font"],
					"size": span["size"],
					"flags": span["flags"]
				})

	#with open("text.json", "w", encoding="utf-8") as file:
		#json.dump(output, file, indent=2, ensure_ascii=False)

	return output

def find_question_bbox(input):
	question_tops = []
	for block in input:
		if 48 < block["bbox"][0] < 51 and block["flags"] == 20:
			question_tops.append(block["bbox"][1])
			
	bbox = []
	for c, coord in enumerate(question_tops):
		top = round(coord)-2
		if c == len(question_tops) - 1:
			bottom = 790
		else:
			bottom = round(question_tops[c+1])-2
		bbox.append(pymupdf.Rect([48,top,550,bottom]))
	return(bbox)

def position_drawings(drawings,bbox):
	#print(drawings[0])
	drawings_list =[]
	for i, rect in enumerate(bbox):
		drawings_list.append([])
		for path in drawings:
			if rect.contains(path["rect"]):
				drawings_list[i].append(path)
	return drawings_list

def question_text(bbox,text,drawing):
	q_text_list =[]
	for i, rect in enumerate(bbox):
		q_text_list.append([])
		for line in text:
			if rect.contains(line["bbox"]):
				q_text_list[i].append(line) 
			if drawing[i] and combined_bbox(drawing[i]).contains(line["bbox"]):
				print(i)
				print(combined_bbox(drawing[i]))
			if line["text"] == "X":
				print(line["bbox"])
	#print(q_text_list)
	return q_text_list


doc = pymupdf.open(r"import\0654\Sciences - Co-ordinated (Double) (0654)\2024\2024 Nov\0654_w24_qp_21.pdf")
page = doc[1]
page_text = page.get_text("dict")
page_drawings = page.get_drawings()
page_images = page.get_images()
#print(text)
doc.close()

parsed_text = parse_text(page_text)

q_bbox = find_question_bbox(parsed_text)
q_drawing = position_drawings(page_drawings,q_bbox)
q_text = question_text(q_bbox,parsed_text,q_drawing)

# so the sequence should be, 
# detect question number. detect next number or end of page
# use it to define bounding box, 
# determine which drawing and images are within that bounding box. 
# determine table or label based question if possible. Choices will be within image bounding box
# this assumes 1 image. might be more later. have not determined label based questions and tables
# this distinction is important as labels are in order so in the future these are not candidates for answer rearrangments

#left ≈ 49.6   → question number
#left ≈ 70.8   → question text / answer letter
#left ≈ 92.0   → answer text