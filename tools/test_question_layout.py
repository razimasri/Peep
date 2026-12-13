"""Chromium regressions for local question composition (no extraction rules)."""
import argparse
import functools
from http.server import ThreadingHTTPServer
from pathlib import Path
import sys
import threading

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'generated/render-browser-tools'))
from playwright.sync_api import sync_playwright
from serve_browser import BrowserHandler


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chrome", default="C:/Program Files/Google/Chrome/Application/chrome.exe")
    args = parser.parse_args()
    server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(BrowserHandler, directory=str(ROOT / 'webui')))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=args.chrome)
            page = browser.new_page()
            page.goto(f'http://127.0.0.1:{server.server_port}/')
            result = page.evaluate('''async () => {
              const {nativeTable, compositeFigure, spatialQuestion} = await import('./question-layout.js');
              const host = document.createElement('div'); document.body.replaceChildren(host);
              const table = nativeTable({cells:[['Group',''],['a','b']],header_rows:[
                [{column:0,colspan:2,rowspan:1,text:'Group'}],
                [{column:0,text:'Left'},{column:1,text:'Right'}]]});
              host.append(table);
              if(table.tHead.rows[0].cells[0].colSpan!==2 || table.tBodies[0].rows.length!==1) throw Error('Header spans or matrix replacement');
              const gaps = nativeTable({cells:[['','Header',''],['1','a','b']],header_rows:[
                [{column:0,rowspan:2,text:'Index'},{column:1,colspan:2,text:'Header'}],
                [{column:2,text:'Right'}]]});
              if(gaps.tHead.rows[1].cells.length!==2 || gaps.tHead.rows[1].cells[0].textContent!=='' || gaps.tHead.rows[1].cells[1].textContent!=='Right') throw Error('Header gaps or row spans');
              const answers = nativeTable({cells:[['Malware','Description'],['.'.repeat(38)+'\\n'+'.'.repeat(38),'.'.repeat(107)+'\\n'+'.'.repeat(107)]]});
              const answerHost = document.createElement('div'); answerHost.style.width='380px'; answerHost.append(answers); host.append(answerHost);
              const leaders=[...answers.querySelectorAll('.table-answer-leader')];
              if(leaders.length!==4) throw Error('Lost answer lines');
              if(Math.abs(leaders[1].getBoundingClientRect().top-leaders[0].getBoundingClientRect().bottom)>1) throw Error('Extra blank answer line');
              const heights=leaders.map(l=>l.getBoundingClientRect().height);
              const widths=leaders.map(l=>l.getBoundingClientRect().width);
              answerHost.style.width='240px';
              leaders.forEach((l,i)=>{
                if(l.getBoundingClientRect().height!==heights[i] || l.getBoundingClientRect().width>widths[i]+1 || l.getBoundingClientRect().right>l.closest('td').getBoundingClientRect().right) throw Error('Answer leader wrapped or overflowed');
              });
              answerHost.style.width='1400px';
              if(leaders.some(l=>l.getBoundingClientRect().width>l.scrollWidth+1)) throw Error('Answer leader grew beyond source length');
              if(answers.getBoundingClientRect().width>1401) throw Error('Answer leaders forced table width');
              const region = {document:1,page:0,box:[100,100,300,200]};
              const label = {id:2,runs:[{text:'axis '},{latex:'x^2'}]};
              const block = {asset:{path:'figure.svg',media_type:'image/svg+xml'},regions:[region],components:[
                {kind:'label',block_id:2,region:{document:1,page:0,box:[150,120,200,135]}}]};
              const asset='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><path d="M0 90H200M10 0V100" stroke="black"/></svg>');
              if(!compositeFigure(block,host,new Map([[2,label]]),async()=>asset,()=>true)) throw Error('Missing composition');
              await new Promise(r=>setTimeout(r,100));
              const svg=host.querySelector('svg'), text=svg.querySelector('foreignObject');
              if(text.getAttribute('x')!=='50'||text.getAttribute('y')!=='20'||svg.firstChild.tagName!=='image') throw Error('Coordinates or layering');
              const ratio=()=>text.getBoundingClientRect().width/svg.getBoundingClientRect().width;
              const before=ratio(); host.style.width='150px';
              if(Math.abs(before-ratio())>0.001) throw Error('Labels scale separately from artwork');
              if(host.querySelectorAll('.math').length!==1 || !svg.querySelector('.math math msup')) throw Error('Figure label math not typeset');
              const wrongPage={...block,components:[{...block.components[0],region:{...region,page:1}}]};
              if(compositeFigure(wrongPage,host,new Map([[2,label]]),async()=>asset,()=>true)) throw Error('Cross-page composition');
              const legacy={parts:[{blocks:[{id:1,runs:[]},{id:2,runs:[{text:'two lines'}]}],choices:[],parts:[]}]};
              const records={source_region:[{id:1,document_id:1,page_index:0,x0:10,y0:20,x1:40,y1:50}],
                block_source:[{block_id:1,position:0,region_id:1}],
                figure_component:[{figure_block_id:1,position:0,kind:'label',label_block_id:2,source_region_id:1}],
                content_block:[{id:2,plain_text:'two\\nlines'}]};
              const enriched=spatialQuestion(legacy,records);
              if(legacy.parts[0].blocks[0].regions || enriched.parts[0].blocks[0].components[0].region.box[0]!==10 || enriched.parts[0].blocks[1].spatial_runs[0].text!=='two\\nlines') throw Error('Legacy record enrichment');
              return 'spanning tables, inline runs, labelled graph, layering, responsive scaling, page isolation passed';
            }''')
            print(result)
            formulas = [r"{}^{23}_{11}\mathrm{Na}^{+}", r"\frac{a+b}{c}", r"\sqrt{x^2+1}",
                        r"\begin{pmatrix}a&b\\c&d\end{pmatrix}", r"\frac{"]
            print(page.evaluate('''async formulas => {
              const {mathElement} = await import('./math.js');
              const host = document.createElement('div'); host.className='question-content';
              host.style.cssText='padding:30px;width:600px';document.body.replaceChildren(host);
              const expected=['msubsup','mfrac','msqrt','mtable'];
              formulas.slice(0,4).forEach((latex,i)=>{
                const p=document.createElement('p');p.append('Notation: ',mathElement(latex),' in prose.');host.append(p);
                if(!p.querySelector(expected[i]) || p.querySelector('annotation').textContent!==latex) throw Error('Formula structure or source lost: '+latex);
              });
              const invalid=mathElement(formulas[4]);host.append(invalid);
              if(!invalid.classList.contains('math-unavailable') || invalid.textContent!==formulas[4]) throw Error('Invalid formula fallback');
              const display=mathElement(formulas[1],{display:true});host.append(display);
              if(display.querySelector('math').getAttribute('display')!=='block') throw Error('Display equation');
              const untrusted=mathElement(String.fromCharCode(92)+'href{javascript:alert(1)}{x}');host.append(untrusted);
              if(untrusted.querySelector('a,script,img')) throw Error('Untrusted formula created active content');
              invalid.remove(); untrusted.remove();
              await document.fonts.ready;
              return 'isotope, fractions, roots, matrices, inline/display layout and safe fallback passed';
            }''', formulas))
            page.screenshot(path=str(ROOT / 'generated/math-preview.png'), full_page=True)
            browser.close()
    finally:
        server.shutdown()


if __name__ == '__main__':
    main()
