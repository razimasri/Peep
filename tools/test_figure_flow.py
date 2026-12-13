"""Browser checks for matching-diagram rows composed from stored rectangles."""
import functools
from http.server import ThreadingHTTPServer
from pathlib import Path
import threading
from playwright.sync_api import sync_playwright
from serve_browser import BrowserHandler


def main():
    root = Path(__file__).resolve().parents[1]
    server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(BrowserHandler, directory=str(root / 'webui')))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path='C:/Program Files/Google/Chrome/Application/chrome.exe')
            page = browser.new_page()
            page.goto(f'http://127.0.0.1:{server.server_port}/')
            print(page.evaluate('''async()=>{
              const {figureRows,appendFigureRow}=await import('./figure-flow.js');
              const make=(id,box,page=0)=>({id,kind:'figure',asset:{path:'fixture.svg'},regions:[{document:1,page,box}],runs:[]});
              const blocks=[make(1,[50,50,200,80]),make(2,[330,50,490,80]),make(3,[50,110,200,140]),make(4,[330,110,490,140])];
              const rows=figureRows(blocks);
              if(rows.length!==2)throw Error('Matching rows not grouped');
              const host=document.createElement('div');document.body.replaceChildren(host);
              for(const width of [600,260]){
                host.replaceChildren();host.style.width=width+'px';
                for(const row of rows)appendFigureRow(row,host,(block,cell)=>{cell.textContent='Label '+block.id;cell.style.border='1px solid black';});
                const [left,,right]=host.firstElementChild.children;
                const a=left.getBoundingClientRect(),b=right.getBoundingClientRect();
                if(Math.abs(a.top-b.top)>1 || b.left<=a.right || b.right>host.getBoundingClientRect().right+1)throw Error('Columns stacked or overflowed');
                if(host.textContent!=='Label 1Label 2Label 3Label 4')throw Error('Label ownership/order changed');
              }
              if(figureRows([blocks[0],make(5,[330,50,490,80],1)]).length!==2)throw Error('Cross-page grouping');
              if(figureRows([blocks[0],make(5,[100,50,250,80])]).length!==2)throw Error('Overlapping figure grouping');
              if(figureRows([blocks[0],{kind:'text',runs:[{text:'separator'}]},blocks[1]]).length!==3)throw Error('Grouped through prose');
              if(figureRows([blocks[0],make(5,[330,50,490,50])]).length!==2)throw Error('Invalid geometry grouping');
              const operator={kind:'text',runs:[{text:'+'}],regions:[{document:1,page:0,box:[250,57,260,72]}]};
              if(figureRows([blocks[0],operator,blocks[1]])[0].blocks.length!==3)throw Error('Equation operator detached from boxes');
              return 'Matching columns, local gaps, narrow layout, label order and geometry fallbacks passed';
            }'''))
            browser.close()
    finally:
        server.shutdown()


if __name__ == '__main__':
    main()
