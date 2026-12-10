class Question:
    def __init__(self,exam,box,page,number):
        # Identity
        self.id = None
        self.number = number
        self.type = None


        # Source
        self.exam = exam

        # Physical location in source PDF
        self.page = page
        self.bbox = box

        # Extracted content
        self.rawtext = []  # original extracted TextItems
        self.text = []     # original extracted TextItems
        self.tables = []
        self.diagrams = []
        self.choices = []
        self.response_space = []

        # Syllabus / classification
        self.syllabus_points = []

        # Assessment information
        self.marks = None
        self.markscheme = None
        self.subject_report = None

    def shrink_bbox(self):
        if not self.bbox:
            return

        elements = self.text + self.tables + self.diagrams + self.choices + self.response_space

        if not elements:
            return

        lowest_y = max(element.bbox[3] for element in elements)

        gap = self.bbox[3] - lowest_y

        if gap > 10:
            self.bbox = (
                self.bbox[0],
                self.bbox[1],
                self.bbox[2],
                lowest_y + 10
            )


class Exam:
    def __init__(self):
        self.exam_board = None
        self.qualification = None
        self.subject = None
        self.syllabus = None

        self.year = None
        self.session = None
        self.paper = None
        self.timezone = None

        self.source_file = None

class TextItem:
    def __init__(self, data):
        self.text = data["text"]
        self.bbox = data["bbox"]
        self.origin = data["origin"]
        self.font = data["font"]
        self.size = data["size"]
        self.flags = data["flags"]
        self.direction = data.get("dir",(1,0))
        self.roles = set()

class Drawing:
    def __init__(self, paths):
        self.paths = paths

        x0 = min(d["bbox"][0] for d in paths)
        y0 = min(d["bbox"][1] for d in paths)
        x1 = max(d["bbox"][2] for d in paths)
        y1 = max(d["bbox"][3] for d in paths)

        self.bbox = (x0, y0, x1, y1)

class Diagram:
    def __init__(self,drawings=None,images=None):
        self.drawings = None
        self.images = []
        self.text = []

        #self.tables = []
        self.graphs = [] 	#not needed but will create placeholder in case

        if drawings:
            self.drawings = Drawing(drawings)
        if images:
            for image in images:
                self.images.append(Image(image))
        bboxes = []

        if self.drawings:
            bboxes.append(self.drawings.bbox)

        for image in self.images:
            bboxes.append(image.bbox)

        if bboxes:
            x0 = min(bbox[0] for bbox in bboxes)
            y0 = min(bbox[1] for bbox in bboxes)
            x1 = max(bbox[2] for bbox in bboxes)
            y1 = max(bbox[3] for bbox in bboxes)

            self.bbox = (x0, y0, x1, y1)
        else:
            self.bbox = None


class Image:
    def __init__(self, info):
        self.bbox = info["bbox"]
        self.width = info["width"]
        self.height = info["height"]
        self.colorspace = info["cs-name"]
        self.xres = info["xres"]
        self.yres = info["yres"]
        self.bpc = info["bpc"]
        self.data = None
        self.labels = []
        self.blob = info["image"]
        self.ext = info["ext"]


class Choice:
    def __init__(self):
        self.letter = None
        self.text = []
        self.drawings = []
        self.images = []
        self.bbox = None

class Table:
    def __init__(self, cells, bbox,drawings=None,images=None):
        self.cells = cells
        self.bbox = bbox

        #contained items
        self.text = []
        self.images = []
        #self.diagrams = None

        if drawings:
            self.drawings = Drawing(drawings)

        if images:
            for image in images:
                self.images.append(Image(image))