import pymupdf
from pathlib import Path
import pdfplumber
from importers.cambridge import cambridge

# One-liner to open dialogue and return file path. now


def crawl_diectory():
	folder = Path("import")
	files_paths = []
	for file_path in folder.rglob("*.pdf"):
		files_paths.append(file_path)
	return sorted(files_paths, key=newest_first)


def newest_first(path):
	metadata = cambridge.parse_file_name(path)
	year = 2000 + int(metadata['year']) if metadata and metadata.get('year') else 0
	return -year, str(path).lower()

def single_file():
	file_path = r"import\0654\Sciences - Co-ordinated (Double) (0654)\2025\2025 Oct-Nov\0654_w25_qp_21.pdf"
	return [file_path]


def manual_data():
	return

def file_import(file_paths):
	for file_path in sorted(file_paths, key=newest_first):
		
		with pymupdf.open(file_path) as pymu_doc, pdfplumber.open(file_path) as plumber_doc:
			page = pymu_doc[0]
			text = page.get_text()
		
			if "cambridge" in text.lower():
				valid, meta_data = cambridge.meta_data_check(file_path,text)
				if not valid: 
					cambridge.manual_data()
					continue
				if meta_data is None:
					continue
				questions = cambridge.process(pymu_doc,plumber_doc,meta_data)
				#print(str(len(questions))+" questions imported")
			#here, do i create a question from what is returned or should process return a full question object. and in that case do i need to import peep_objecte script here aswell . or will it be able to handle what is returned
		#move_file(meta_data)

	
	return 			


	#else:
		#print(text)
# I guess eventually make this more of an if, then run function based on what is found


if __name__ == "__main__":
	file_import(single_file())



	
