"""Real Chromium checks for streaming intake, bounded concurrency and recovery copy."""
import functools
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import sqlite3
import sys
import threading

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / 'tests'), str(ROOT / 'generated/pdf-structure-tools')]
from synthetic_paper import question_pdf, scheme_pdf
from serve_browser import BrowserHandler
from test_browser_parity import read_bank_file

class QuietHandler(BrowserHandler):
    def log_message(self, format, *args): pass


def stage(page, bank, count):
    page.evaluate('''async ({bank,count,qp,ms}) => {
      const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle(bank);
      const intake = await folder.getDirectoryHandle('import');
      async function put(path, bytes) {
        const dirs = path.split('/'); const name = dirs.pop(); let parent = intake;
        for (const part of dirs) parent = await parent.getDirectoryHandle(part,{create:true});
        const file = await parent.getFileHandle(name,{create:true});
        const stream = await file.createWritable(); await stream.write(bytes); await stream.close();
      }
      await put('000/0654_m25_qp_12.pdf', new Uint8Array(qp));
      for (let offset=0; offset<count-2; offset+=64) {
        await Promise.all(Array.from({length:Math.min(64,count-2-offset)}, (_, n) => {
          const i=offset+n; return put(`010/resource-${String(i).padStart(5,'0')}.txt`,new TextEncoder().encode(`Reference ${i}`));
        }));
      }
      await put('020/0654_m25_ms_12.pdf',new Uint8Array(ms));
    }''', dict(bank=bank,count=count,qp=list(question_pdf()),ms=list(scheme_pdf())))


def check(browser, url, count, cancel, output):
    from playwright.sync_api import expect
    bank='Streaming library'
    context=browser.new_context(viewport={'width':1500,'height':900})
    page=context.new_page()
    page.set_default_timeout(120000)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script('''window.showDirectoryPicker=async()=> (await navigator.storage.getDirectory()).getDirectoryHandle('Streaming library',{create:true});
      FileSystemHandle.prototype.queryPermission=async()=> 'granted';
      FileSystemHandle.prototype.requestPermission=async()=> 'granted';''')
    page.goto(url)
    # A global browser-only import must not be described as work in the new folder.
    page.evaluate('''async()=> {
      const db=await new Promise(resolve=>{
        const r=indexedDB.open('peep-question-bank',1);
        r.onupgradeneeded=()=>{r.result.createObjectStore('documents',{keyPath:'sha256'});r.result.createObjectStore('papers',{keyPath:'key'});};
        r.onsuccess=()=>resolve(r.result);
      });
      await new Promise(resolve=>{const tx=db.transaction('documents','readwrite');tx.objectStore('documents').put({sha256:'a'.repeat(64),name:'old-saved-paper.pdf'});tx.oncomplete=resolve;});db.close();
    }''')
    page.locator('#new-bank').click()
    expect(page.locator('#bank-workspace')).to_be_visible()
    page.locator('#activity-toggle').click()
    page.locator('#pause-watch').click()
    page.locator('#whiskers-toggle').click()
    page.locator('#close-activity').click()
    page.get_by_role('link',name='Settings',exact=True).click()
    expect(page.locator('#earlier-import-info')).to_contain_text('separate from this library folder')
    expect(page.locator('#earlier-import-files')).to_contain_text('old-saved-paper.pdf')
    assert 'Earlier browser imports are available' not in page.locator('#bank-status').text_content()
    page.get_by_role('link',name='Questions',exact=True).click()
    stage(page,bank,count)
    page.evaluate('''async()=>{
      const {ExtractionClient}=await import('./extraction-client.js');
      const inspect=ExtractionClient.prototype.inspect, extract=ExtractionClient.prototype.extract;
      window.activeChecks=0;window.peakChecks=0;window.finishedChecks=0;window.extractStarts=[];
      ExtractionClient.prototype.inspect=async function(...args){
        window.activeChecks++;window.peakChecks=Math.max(window.peakChecks,window.activeChecks);
        try {await new Promise(resolve=>setTimeout(resolve,50));return await inspect.apply(this,args);}
        finally {window.activeChecks--;window.finishedChecks++;}
      };
      ExtractionClient.prototype.extract=function(...args){window.extractStarts.push(window.finishedChecks);return extract.apply(this,args);};
    }''')
    page.locator('[data-import]').first.click()
    page.locator('#start-import').click()
    expect(page.locator('#question-count')).to_have_text('1 question',timeout=180000)
    metrics=page.evaluate('({peak:peakChecks,checked:finishedChecks,firstExtraction:extractStarts[0]})')
    assert metrics['peak']==2,metrics
    assert metrics['firstExtraction']<count,metrics
    assert metrics['firstExtraction']<=32,metrics
    if cancel:
        page.locator('#close-activity').click()
        page.get_by_role('link',name='Source catalogue',exact=True).click()
        page.get_by_role('link',name='Questions',exact=True).click()
        page.locator('#question-list [role=option]').first.click()
        expect(page.locator('#question-content')).not_to_be_empty()
        page.locator('#activity-toggle').click()
        page.locator('#cancel-import').click()
        expect(page.locator('#job-list [data-status=active]')).to_have_count(0,timeout=30000)
        page.wait_for_function("document.querySelector('#change-bank').disabled === false",timeout=30000)
    else:
        expect(page.locator('#save-status')).to_have_text('Import complete',timeout=180000)
        page.wait_for_function("document.querySelector('#change-bank').disabled === false")
        expect(page.locator('#job-list [data-status=failed]')).to_have_count(0)
    assert not errors,errors
    image=read_bank_file(page,'database/bank.sqlite',bank)
    target=output/('large.sqlite' if cancel else 'complete.sqlite')
    target.write_bytes(image)
    conn=sqlite3.connect(target)
    assert not conn.execute('PRAGMA foreign_key_check').fetchall()
    assert conn.execute('SELECT count(*) FROM question').fetchone()==(1,)
    if not cancel:
        assert conn.execute('SELECT count(*) FROM document').fetchone()==(count,)
        assert conn.execute('SELECT count(*) FROM part_mark_entry').fetchone()==(1,)
        assert conn.execute('SELECT count(*) FROM question_revision').fetchone()==(1,)
    metrics.update(files=count,cancelled=cancel,documents_saved=conn.execute('SELECT count(*) FROM document').fetchone()[0],browser_errors=errors)
    page.screenshot(path=str(output/('large.png' if cancel else 'complete.png')))
    conn.close();context.close()
    return metrics


def main():
    output=ROOT/'generated/import-streaming';output.mkdir(parents=True,exist_ok=True)
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(QuietHandler,directory=str(ROOT/'webui')))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    from playwright.sync_api import sync_playwright
    try:
      with sync_playwright() as p:
        browser=p.chromium.launch(executable_path='C:/Program Files/Google/Chrome/Application/chrome.exe',headless=True)
        evidence=[]
        for count,cancel in [(5883,True),(48,False)]:
            result=check(browser,f'http://127.0.0.1:{server.server_port}/',count,cancel,output)
            evidence.append(result);print(json.dumps(result),flush=True)
        browser.close()
        (output/'evidence.json').write_text(json.dumps(evidence,indent=2))
    finally:server.shutdown();server.server_close()


if __name__=='__main__': main()
