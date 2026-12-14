"""Exercise checkpoint close failures without touching a real library."""
from pathlib import Path
import shutil
import subprocess
import unittest


class CheckpointRetryTest(unittest.TestCase):
    @unittest.skipUnless(shutil.which('node'), 'Node.js is required')
    def test_retry_never_overwrites_a_changed_database(self):
        source = (Path(__file__).resolve().parents[1] / 'webui/library-storage.js').read_text(encoding='utf-8')
        source = '\n'.join(line for line in source.splitlines() if not line.startswith('import '))
        harness = r"""
import { createHash } from 'node:crypto';
const digest = async blob => createHash('sha256').update(Buffer.from(await blob.arrayBuffer())).digest('hex');
const readFileSnapshot = async getFile => getFile();
const navigator = { locks: { request: async (name, callback) => callback() } };
""" + source + r"""
async function scenario(mode) {
  let bytes = new TextEncoder().encode('old'), closes = 0, prepares = 0;
  const handle = {name:'bank.sqlite', getFile:async()=>new Blob([bytes]), createWritable:async()=>{
    let draft; return {write:async image=>{draft=image}, abort:async()=>{}, close:async()=>{
      closes++; if(closes===1 || mode==='always'){
        if(mode==='changed') bytes=new TextEncoder().encode('other');
        if(mode==='committed') bytes=draft;
        throw new DOMException('changed','InvalidStateError');
      } bytes=draft;
    }};
  }};
  const bank={id:'test',dbHandle:handle,dbDirectory:{getFileHandle:async()=>{throw new DOMException('missing','NotFoundError')}}};
  const client={prepareLibrary:async()=>{prepares++;return {image:new TextEncoder().encode('new')}}};
  let failed=false;
  try { await publishMaintenanceState(bank,client,{},'running'); }
  catch(e){ failed=true; if(!((mode==='changed' && e.message.includes('Library changed')) ||
      (mode==='always' && e.checkpointUnavailable))) throw e; }
  if(mode==='retry'&&(closes!==2||prepares!==2||failed||new TextDecoder().decode(bytes)!=='new')) throw Error('retry failed');
  if(mode==='changed'&&(closes!==1||prepares!==1||!failed||new TextDecoder().decode(bytes)!=='other')) throw Error('changed library overwritten');
  if(mode==='committed'&&(closes!==1||prepares!==1||failed)) throw Error('committed image not recognised');
  if(mode==='always'&&(closes!==3||prepares!==3||!failed||new TextDecoder().decode(bytes)!=='old')) throw Error('retry limit failed');
}
await scenario('retry'); await scenario('changed'); await scenario('committed'); await scenario('always');
"""
        subprocess.run([shutil.which('node'), '--input-type=module'], input=harness,
                       text=True, encoding='utf-8', check=True, timeout=10)


if __name__ == '__main__':
    unittest.main()
