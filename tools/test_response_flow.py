"""Browser regressions for stored response geometry; uses local Chrome."""
import functools
from http.server import ThreadingHTTPServer
from pathlib import Path
import threading
from playwright.sync_api import sync_playwright
from serve_browser import BrowserHandler

ROOT = Path(__file__).resolve().parents[1]


def main():
    server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(BrowserHandler, directory=str(ROOT / 'webui')))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path='C:/Program Files/Google/Chrome/Application/chrome.exe')
            page = browser.new_page()
            page.goto(f'http://127.0.0.1:{server.server_port}/')
            print(page.evaluate('''async () => {
              const {responseRows, appendResponseRow, appendPartMarks} = await import('./response-flow.js');
              const appendResponseFlow=(blocks,host)=>{for(const block of responseRows(blocks)) {
                if(block.kind==='response_row')appendResponseRow(block,host,blocks);
                else {const p=document.createElement('p');p.textContent=block.runs.map(r=>r.text??'').join('');host.append(p);}
              }};
              const make=(kind,text,box,page=0,shape=null)=>({kind,runs:text?[{text}]:[],response_shape:shape,regions:[{document:1,page,box}]});
              const blocks=[make('text','Explain your answer.',[50,10,350,22]),
                make('text','1',[50,40,57,52]),make('response_space','',[62,40,350,52]),
                make('response_space','',[50,66,350,78]),
                make('text','2',[50,92,57,104]),make('response_space','',[62,92,350,104])];
              for(const width of [600,260]) {
                const host=document.createElement('section');host.className='question-content question-part';host.style.width=width+'px';document.body.replaceChildren(host);
                appendResponseFlow(blocks,host);appendPartMarks(host,3);
                if(host.querySelectorAll('.question-answer-line').length!==3)throw Error('Response lines lost');
                if(host.querySelectorAll('.question-answer-label').length!==2)throw Error('Numbered answers detached');
                const marked=host.querySelector('.question-answer-marks');
                if(!marked || !marked.querySelector('.part-marks') || !marked.querySelector('.question-answer-line'))throw Error('Marks detached');
                for(const line of host.querySelectorAll('.question-answer-line'))if(line.getBoundingClientRect().right>host.getBoundingClientRect().right+1)throw Error('Answer overflow');
                const labelled=host.querySelector('.question-answer-row');
                if(labelled.children.length!==2)throw Error('Same-line label separated');
              }
              const host=document.createElement('section');host.className='question-content question-part';document.body.replaceChildren(host);
              appendResponseFlow([make('text','A',[50,50,57,62]),make('text','First option',[70,50,160,62]),make('response_space','',[190,44,212,66],0,'box')],host);
              if(host.querySelector('.question-answer-row').children.length!==3 || !host.querySelector('.question-answer-box'))throw Error('Tick-box shape/alignment lost');
              appendPartMarks(host,1);
              if(host.querySelector('.question-answer-marks'))throw Error('Marks attached to choice box');
              host.replaceChildren();host.style.width='260px';
              appendResponseFlow([make('text','D',[50,50,57,62]),make('text','MOD',[70,50,90,62]),make('response_space','',[110,44,132,66],0,'box')],host);
              const word=host.querySelectorAll('.question-answer-label')[1];
              if(word.getBoundingClientRect().height>30)throw Error('Short operator split across lines');
              host.replaceChildren();
              appendResponseFlow([make('text','Page one',[50,50,100,62]),make('response_space','',[110,50,200,62],1),{kind:'response_space',runs:[]}],host);
              if(host.firstElementChild.tagName!=='P' || host.children.length!==3)throw Error('Cross-page grouping or missing geometry failure');
              host.replaceChildren();
              appendResponseFlow([make('text','Length',[50,10,100,22]),make('response_space','',[250,50,330,62]),make('text','cm',[335,50,350,62])],host);appendPartMarks(host,1);
              if(host.querySelector('.question-answer-row').children.length!==2 || parseFloat(host.querySelector('.question-answer-row').style.marginInlineStart)<50)throw Error('Right-aligned unit detached');
              host.replaceChildren();host.style.width='260px';
              appendResponseFlow([make('text','Calculate',[50,10,350,22]),make('text','speed =',[200,50,240,62]),make('response_space','',[242,50,320,62]),make('text','m / s',[323,50,350,62])],host);appendPartMarks(host,3);
              const fragments=[...host.querySelectorAll('.question-answer-label')];
              if(fragments.some(e=>e.getBoundingClientRect().height>30) || Math.abs(fragments[0].getBoundingClientRect().top-fragments[1].getBoundingClientRect().top)>1)throw Error('Answer expression or unit wrapped');
              const {nativeTable}=await import('./question-layout.js');
              host.replaceChildren(nativeTable({cells:[['Statement to select',''],['Another statement','']]}));
              const empty=host.querySelector('td:last-child');
              if(empty.getBoundingClientRect().width<parseFloat(getComputedStyle(empty).fontSize)*2.5-1 || parseFloat(getComputedStyle(host.querySelector('td')).borderInlineEndWidth)<1)throw Error('Blank response column collapsed or lost divider');
              return 'Response lines, numbered groups, tick boxes, units, marks, narrow layout and geometry fallbacks passed';
            }'''))
            browser.close()
    finally:
        server.shutdown()


if __name__ == '__main__':
    main()
