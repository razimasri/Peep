"""Persisted typography parity through extraction and browser rendering."""
import base64
import functools
from http.server import ThreadingHTTPServer
from pathlib import Path
import sys
import threading
import json
import pymupdf
from playwright.sync_api import sync_playwright
from serve_browser import BrowserHandler

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / 'tests')]
from importers.browser_api import extract_document
from synthetic_paper import question_pdf


def main():
    with pymupdf.open(stream=question_pdf(), filetype='pdf') as doc:
        page = doc[1]
        page.insert_text((75, 300), 'Give ', fontname='helv')
        page.insert_text((101, 300), 'three', fontname='hebo')
        page.insert_text((75, 330), '01     INPUT Value', fontname='cour')
        page.insert_text((75, 360), 'Describe the result.', fontname='heit')
        data = doc.tobytes()
    expected = extract_document(data, '0654_m25_qp_12.pdf')
    assert expected['status'] in {'succeeded', 'needs_review'}, expected['errors']
    payloads = [json.loads(b['payload_json']) for b in expected['records']['content_block']]
    assert any(p.get('source_spans') for p in payloads)
    assert 'mcq_typography' in expected['runs'][0]['components']
    server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(BrowserHandler, directory=str(ROOT / 'webui')))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path='C:/Program Files/Google/Chrome/Application/chrome.exe')
            page = browser.new_page()
            page.goto(f'http://127.0.0.1:{server.server_port}/')
            actual = page.evaluate('''async pdf=>{
              const {ExtractionClient}=await import('./extraction-client.js');
              const {applyTypography,typographyBlocks}=await import('./question-typography.js');
              const client=new ExtractionClient();
              const result=await client.extract(new File([Uint8Array.from(atob(pdf),c=>c.charCodeAt(0))],'0654_m25_qp_12.pdf'));
              const host=document.createElement('div');host.className='question-content';document.body.replaceChildren(host);
              const blocks=result.questions.flatMap(typographyBlocks);
              for(const block of blocks)for(const run of block.runs){if(run.text){const p=document.createElement('p');p.textContent=run.text;host.append(p);}}
              const styles=blocks.flatMap(b=>(b.typography??[]).map(s=>({...s,group:b.id})));
              applyTypography(host,styles);
              if(![...host.querySelectorAll('strong')].some(e=>e.textContent==='three') || !host.querySelector('em') || !host.querySelector('code'))throw Error('Persisted font types missing');
              const code=[...host.querySelectorAll('code')].find(e=>e.textContent.includes('INPUT Value'));
              if(!code || getComputedStyle(code).fontFamily.indexOf('monospace')<0 || !code.textContent.includes('01     INPUT Value'))throw Error('Code font or spacing lost');
              const text=host.textContent;applyTypography(host,styles);
              if(host.textContent!==text)throw Error('Repeated styling changed text');
              const mixed=document.createElement('p');host.append(mixed);
              mixed.append('01     INPUT X',document.createTextNode(' '),'02     Value ',document.createTextNode(' ← '),'Result');
              const mono=text=>[{text,monospace:true}];
              applyTypography(host,[{text:'01     INPUT X',runs:mono('01     INPUT X'),code_line:true,group:1},
                {text:'02     Value ',runs:mono('02     Value '),code_line:true,group:2},
                {text:'Result',runs:mono('Result'),code_line:true,group:2}]);
              if(mixed.querySelectorAll('br').length!==1)throw Error('Code line or inline formula grouping lost');
              host.style.width='260px';
              const scroller=mixed.closest('.question-code-block');
              if(!scroller || scroller.getBoundingClientRect().width>261 || getComputedStyle(scroller).overflowX!=='auto')throw Error('Code scroll layout not responsive');
              client.cancel();return result.records.content_block.map(b=>JSON.parse(b.payload_json));
            }''', base64.b64encode(data).decode())
            assert actual == payloads, 'Native/browser persisted font evidence differs'
            print('Extraction retains source fonts/styles; native/browser parity, bold, italic, code and spacing passed')
            browser.close()
    finally:
        server.shutdown()


if __name__ == '__main__':
    main()
