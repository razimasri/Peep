import pymupdf
from pathlib import Path
import easygui
import pdfplumber
import peep_objects
from importers.cambridge import cambridge

# One-liner to open dialogue and return file path. now


def crawl_diectory():
	folder = Path("import")
	files_paths = []
	for file_path in folder.rglob("*.pdf"):
		files_paths.append(files_paths)
	return files_paths	

def single_file():
	#file_path = easygui.fileopenbox()
	file_path = r"import\0654\Sciences - Co-ordinated (Double) (0654)\2025\2025 Oct-Nov\0654_w25_qp_21.pdf"
	return [file_path]


def manual_data():
	return

def file_import(file_paths):
	for file_path in file_paths:
		
		with pymupdf.open(file_path) as pymu_doc, pdfplumber.open(file_path) as plumber_doc:
			page = pymu_doc[0]
			text = page.get_text()
		
			if "cambridge" in text.lower():
				valid, meta_data = cambridge.meta_data_check(file_path,text)
				if not valid: 
					meta_data = cambridge.manual_data(pymu_doc, meta_data)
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


file_import(single_file())



	
