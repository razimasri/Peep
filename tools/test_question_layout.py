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
            print(page.evaluate('''async () => {
              const {appendTextFlow}=await import('./text-flow.js');
              const {responseRows,appendResponseRow,appendResponseParagraph}=await import('./response-flow.js');
              const {tableContainsLabel,compositeFigure}=await import('./question-layout.js');
              const {compositionContext,planContent}=await import('./question-composition.js');
              const {samePage}=await import('./spatial.js');
              const make=(id,kind,text,box,extra={})=>({id,kind,runs:text?[{text}]:[],...(box?{regions:[{document:1,page:0,box}]}:{}),...extra});
              const host=document.createElement('div'); document.body.replaceChildren(host);
              const runs=[{text:'ENDIF',monospace:true}];
              const code=[0,1].map(i=>make(i+1,'text','ENDIF',[0,i*11,50,i*11+10],{typography:[{text:'ENDIF',runs,code_line:true}]}));
              appendTextFlow(code,host);
              const lines=[...host.querySelectorAll('.question-code-line')];
              if(lines.length!==2 || lines[0].dataset.codeGroup===lines[1].dataset.codeGroup || host.querySelectorAll('br').length!==1) throw Error('Repeated lines lost block identity');
              const styled=[make(30,'text','same',[0,30,30,40],{typography:[{text:'same',runs:[{text:'same',bold:true}]}]}),make(31,'text','same',[35,30,65,40],{typography:[{text:'same',runs:[{text:'same',italic:true}]}]})];
              const styleHost=document.createElement('div'); host.append(styleHost); appendTextFlow(styled,styleHost);
              if(!styleHost.querySelector('strong') || !styleHost.querySelector('em')) throw Error('Different styles of identical text');
              const missing=make(3,'response_space','',null,{response_shape:'box'});
              appendResponseRow(responseRows([missing])[0],host,[missing]);
              if(!host.querySelector('.question-answer-box[aria-label="Answer space"]')) throw Error('Missing geometry lost answer box');
              const inline={blocks:[make(4,'text','Answer',[0,0,50,10]),make(5,'response_space','',[55,0,65,10],{response_shape:'box'})]};
              appendResponseParagraph(inline,host);
              if(!host.querySelector('.question-fill-answer.question-answer-box')) throw Error('Inline answer box changed shape');
              const sentence=[make(40,'text','The measured mass is',[0,60,100,70]),make(41,'response_space','',[102,60,140,70]),make(42,'text','grams.',[142,60,180,70])];
              if(responseRows(sentence)[0].kind!=='response_paragraph') throw Error('Single embedded answer');
              const table={table:{cells:[['one']]},regions:[{document:1,page:0,box:[0,0,100,100]}]};
              const inside={region:{document:1,page:0,box:[10,10,30,20]}};
              if(!tableContainsLabel(table,inside,make(6,'text','one')) || tableContainsLabel(table,inside,make(7,'text','caption'))) throw Error('Table hid unrelated label');
              const outside={region:{document:1,page:0,box:[110,10,130,20]}};
              if(tableContainsLabel(table,outside,make(8,'text','one'))) throw Error('Table hid outside label');
              const external=make(8,'text','caption',[110,10,150,20]);
              const ownedTable={...table,id:10,kind:'table',runs:[],components:[{kind:'label',block_id:8,...outside}]};
              const context=compositionContext([{blocks:[ownedTable,external],choices:[],parts:[]}],new Set(['image/svg+xml']));
              if(context.hidden.has(8) || planContent([ownedTable,external],context).reference.length!==2) throw Error('Ownership hid external table label');
              const rotated=make(9,'text','axis',[5,5,15,45],{source_spans:[{text:'axis',size:10,text_matrix:[0,10,-10,0]}]});
              const fig={asset:{path:'a',media_type:'image/svg+xml'},regions:[{document:1,page:0,box:[0,0,100,100]}],components:[{kind:'label',block_id:9,region:{document:1,page:0,box:[5,5,15,45]}}]};
              if(!compositeFigure(fig,host,new Map([[9,rotated]]),async()=>null,()=>true) || !host.querySelector('foreignObject').getAttribute('transform')?.startsWith('rotate(')) throw Error('Rotated label lost orientation');
              const multi={...fig,id:11,kind:'figure',runs:[],regions:[{document:1,page:0,box:[0,0,100,100]},{document:1,page:1,box:[0,0,100,100]}]};
              if(compositionContext([{blocks:[multi,rotated],choices:[],parts:[]}],new Set(['image/svg+xml'])).hidden.has(9)) throw Error('Ambiguous multi-region figure hid its label');
              if(samePage({box:[0,0,1,1]},{box:[0,0,1,1]})) throw Error('Unknown page treated as shared');
              return 'block identity, answer fallbacks, table ownership and rotated labels passed';
            }'''))
            print(page.evaluate('''async () => {
              const {responseRows,appendResponseParagraph}=await import('./response-flow.js');
              const {appendTextFlow}=await import('./text-flow.js');
              const make=(id,kind,text,box)=>({id,kind,runs:text?[{text}]:[],regions:[{document:1,page:0,box}]});
              const inputs=[make(1,'text','The first sentence has a blank in its middle',[0,0,180,10]),
                make(2,'response_space','',[182,0,235,10]),make(3,'text','. Another long sentence continues',[238,0,360,10]),
                make(4,'text','on a second line until the next blank',[0,25,180,35]),make(5,'response_space','',[182,25,235,35]),
                make(6,'text','. End.',[238,25,270,35])];
              const result=responseRows(inputs);
              if(result.length!==1 || result[0].kind!=='response_paragraph') throw Error('Embedded answer prose split');
              const host=document.createElement('div'); host.style.width='350px'; document.body.replaceChildren(host);
              appendResponseParagraph(result[0],host);
              if(host.querySelectorAll('.question-fill-answer').length!==2 || !host.textContent.includes('. Another')) throw Error('Lost embedded answers or punctuation');
              const list=[]; for(let row=0;row<4;row++) for(let col=0;col<(row===3?2:7);col++) list.push(make(10+row*7+col,'text',String(row*7+col),[col*45,row*26, col*45+10,row*26+10]));
              const grid=document.createElement('div'); grid.style.width='350px'; host.append(grid); appendTextFlow(list,grid);
              const rows=[...grid.querySelectorAll('.question-text-row')];
              const check=()=>{const xs=rows.map(r=>r.children[1].getBoundingClientRect().left); if(rows.length!==4 || Math.max(...xs)-Math.min(...xs)>1) throw Error('Ragged final list row');};
              check(); grid.style.width='220px'; check();
              return 'flowing answer paragraphs and aligned list rows passed';
            }'''))
            print(page.evaluate('''async () => {
              const {setPreviewFont} = await import('./preview-font.js');
              const outer=document.createElement('div'); outer.textContent='Interface';
              const content=document.createElement('div'); content.className='question-content';
              content.innerHTML='<span class="question-font-serif">Text</span> <code class="question-font-monospace">code</code>';
              document.body.replaceChildren(outer, content);
              const bodyFont=getComputedStyle(outer).fontFamily;
              setPreviewFont(content,'auto','serif');
              const text=content.querySelector('span'), code=content.querySelector('code');
              if(!getComputedStyle(text).fontFamily.includes('STIX Two Text')) throw Error('Automatic serif not applied');
              const mono=getComputedStyle(code).fontFamily;
              setPreviewFont(content,'sans-serif','serif');
              if(!getComputedStyle(text).fontFamily.includes('Peep Exam Sans') || getComputedStyle(code).fontFamily!==mono || getComputedStyle(outer).fontFamily!==bodyFont) throw Error('Preview font override escaped its scope');
              setPreviewFont(content,'auto',null);
              if(content.hasAttribute('data-preview-font')) throw Error('Missing font evidence fallback');
              return 'question preview base font, source styles and scope passed';
            }'''))
            print(page.evaluate('''async () => {
              const {groupCodeParagraphs} = await import('./question-typography.js');
              const {appendTextFlow} = await import('./text-flow.js');
              const host = document.createElement('div'); document.body.replaceChildren(host);
              const lines = ['01 FOR count', '02     INPUT value', '03 ENDIF'];
              const blocks = lines.map((text, i) => ({id:i+1, kind:'text', runs:[{text}],
                regions:[{document:1,page:0,box:[50,20+i*12,200,30+i*12]}],
                typography:[{text, code_line:true, runs:[{text, monospace:true, font_family:'monospace'}]}]}));
              appendTextFlow(blocks, host);
              groupCodeParagraphs(host);
              const code = host.querySelector('.question-code-block');
              if (!code || code.querySelectorAll('.question-code-line').length !== 3 ||
                  !code.textContent.includes('02     INPUT value')) throw Error('Lost fixed-width lines or indentation');
              const spans = [...code.querySelectorAll('.question-code-line')];
              if (!(spans[0].getBoundingClientRect().top < spans[1].getBoundingClientRect().top &&
                    spans[1].getBoundingClientRect().top < spans[2].getBoundingClientRect().top)) throw Error('Code lines overlap');
              return 'fixed-width line breaks and indentation passed';
            }'''))
            result = page.evaluate('''async () => {
              const {nativeTable, compositeFigure, spatialQuestion, choiceIsComposed} = await import('./question-layout.js');
              const composed = new Set([1, 2]);
              if (!choiceIsComposed({blocks:[{id:1},{id:2}]}, composed)) throw Error('Duplicated composed choice');
              if (choiceIsComposed({blocks:[{id:1},{id:3}]}, composed)) throw Error('Lost partially composed answer');
              if (choiceIsComposed({blocks:[]}, composed) || choiceIsComposed({blocks:[{id:3}]}, composed)) throw Error('Lost separate or unknown choice');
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
              const skewLabel={id:4,kind:'text',runs:[{text:'10'}],source_spans:[{text:'10',size:6,text_matrix:[6.6,0,3.7,5.4]}]};
              const skewBlock={...block,components:[{kind:'label',block_id:4,region:{document:1,page:0,box:[150,120,160,127]}}]};
              const skewHost=document.createElement('div'); host.append(skewHost);
              if(!compositeFigure(skewBlock,skewHost,new Map([[4,skewLabel]]),async()=>asset,()=>true) || !skewHost.querySelector('.figure-label').style.transform.startsWith('skewX(')) throw Error('Missing source shear');
              const numberHost=document.createElement('div'); numberHost.style.width='400px'; host.append(numberHost);
              const tickLabels=[0,1,2].map(i=>({id:10+i,kind:'text',runs:[{text:String(6+i)}]}));
              const numberLine={asset:{path:'line.svg',media_type:'image/svg+xml'},regions:[{document:1,page:0,box:[100,200,400,210]}],
                components:tickLabels.map((label,i)=>({kind:'label',block_id:label.id,region:{document:1,page:0,box:[150+i*70,211,156+i*70,225]}}))};
              if(!compositeFigure(numberLine,numberHost,new Map(tickLabels.map(l=>[l.id,l])),async()=>asset,()=>true)) throw Error('Number line composition');
              const numberSvg=numberHost.querySelector('svg'), tick=numberSvg.querySelector('foreignObject');
              const offset=()=> (tick.getBoundingClientRect().left-numberSvg.getBoundingClientRect().left)/numberSvg.getBoundingClientRect().width;
              const originalOffset=offset(); numberHost.style.width='180px';
              if(numberSvg.querySelectorAll('foreignObject').length!==3 || Math.abs(originalOffset-offset())>.001) throw Error('Number line labels do not scale with artwork');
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
            print(page.evaluate('''async () => {
              const {appendTextFlow}=await import('./text-flow.js');
              const make=(id,text,box,page=0)=>({id,kind:'text',runs:[{text}],regions:[{document:1,page,box}]});
              const blocks=[make(1,'Pure copper chloride can be obtained from a mixture of powdered copper and solid',[50,20,550,32]),
                make(2,'copper chloride.',[50,34,140,46]),make(3,'Three stages in the method are listed.',[50,65,290,77]),
                make(4,'P',[95,100,103,112]),make(5,'add water and stir',[119,100,230,112]),
                make(6,'Q',[95,125,103,137]),make(7,'crystallise',[119,125,190,137]),
                make(8,'R',[95,150,103,162]),make(9,'filter',[119,150,155,162]),
                make(10,'In which order are these stages carried out?',[50,185,350,197])];
              document.body.replaceChildren(); document.body.style.cssText='display:flex;gap:30px;padding:20px';
              for(const width of [900,220]) {
                const host=document.createElement('div');host.className='question-content question-part';host.style.width=width+'px';host.style.flex='none';document.body.append(host);
                appendTextFlow(blocks,host);
                if(host.children.length!==6 || host.firstChild.textContent!==blocks[0].runs[0].text+' copper chloride.') throw Error('Broken prose continuation or paragraph boundaries');
                const rows=[...host.querySelectorAll('.question-text-row')];
                if(rows.length!==3) throw Error('Stages lost source rows');
                for(const row of rows){
                  const [label,description]=[...row.children].map(c=>c.getBoundingClientRect());
                  if(Math.abs(label.top-description.top)>1 || description.left<label.right-1 || description.right>host.getBoundingClientRect().right+1) throw Error('Stage label/description lost alignment or overflowed');
                }
                if(Math.abs(rows[0].children[1].getBoundingClientRect().left-rows[2].children[1].getBoundingClientRect().left)>1) throw Error('Description columns shifted');
              }
              const separate=document.createElement('div');
              appendTextFlow([make(1,'page one',[50,10,80,22]),make(2,'page two',[100,10,150,22],1),{id:3,kind:'text',runs:[{text:'Unknown geometry'}]}],separate);
              if(separate.children.length!==3 || separate.querySelector('.question-text-row')) throw Error('Grouped unknown or different-page geometry');
              const equation=document.createElement('div'); document.body.append(equation);
              const prefix=make(20,'Calculate',[50,10,100,22]);
              const inline={...make(21,'',[102,10,180,22]),kind:'equation',runs:[{latex:'x^2+1'}]};
              appendTextFlow([prefix,inline],equation);
              if(equation.children.length!==1 || !equation.querySelector('math') || equation.querySelector('math').hasAttribute('display')) throw Error('Same-line equation detached from text');
              const standalone=document.createElement('div');appendTextFlow([inline],standalone);
              if(standalone.querySelector('math').getAttribute('display')!=='block') throw Error('Standalone equation lost display layout');
              equation.remove();
              return 'prose continuation, source rows/columns, wide/narrow wrapping and page boundaries passed';
            }'''))
            page.screenshot(path=str(ROOT / 'generated/text-flow.png'),full_page=True)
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
