import { button, element } from './ui.js';

// Maths-only correction UI. The source snippet is independent of page hit targets.
export function mathsReassignment({ source, glyphs, destinations, view, state, apply }) {
  const dialog = element('dialog', '', 'maths-reassignment');
  const body = element('div', '', 'dialog-body');
  const header = element('div', '', 'panel-header');
  header.append(element('h2', 'Reassign characters to LaTeX maths'), button('Close', () => dialog.close()));
  const selected = new Set(source.source === 'glyph' ? [source] : []);
  const affected = glyphs.filter(o => o.box && source.box && o.box[0] <= source.box[2] && o.box[2] >= source.box[0] &&
    o.box[1] <= source.box[3] && o.box[3] >= source.box[1]);
  const paper = view.querySelector('canvas');
  if (!paper || !source.box || !affected.length) return;
  const [l,t,r,b] = source.box;
  const scale = Number(paper.dataset.pixelsPerPoint) || 1;
  const bounds = [Math.max(0,l-10), Math.max(0,t-10), Math.min(paper.width/scale,r+10), Math.min(paper.height/scale,b+10)];
  const [x,y,right,bottom] = bounds, width = right-x, height = bottom-y;
  const snippet = element('div', '', 'maths-snippet');
  snippet.style.aspectRatio = width + ' / ' + height;
  const image = element('canvas'); image.width = Math.ceil(width*scale); image.height = Math.ceil(height*scale);
  image.getContext('2d').drawImage(paper,x*scale,y*scale,width*scale,height*scale,0,0,image.width,image.height);
  snippet.append(image);
  const choices = element('div', '', 'maths-characters');
  const summary = element('p'); summary.setAttribute('role','status');
  const save = button('Move selected characters', () => {
    if (!target.value || !selected.size) return;
    apply([...selected],destinations.find(o => o.id === target.value),latex.value.trim());
    dialog.close();
  });
  const controls = [];
  function refresh() {
    for (const [o,control] of controls) control.setAttribute('aria-pressed',selected.has(o));
    summary.textContent = selected.size + ' character(s) selected. Only these will move; the other text stays in place.';
    save.disabled = !selected.size || !target.value;
  }
  for (const o of affected) {
    const toggle = () => { if (selected.has(o)) selected.delete(o); else selected.add(o); refresh(); };
    const text = o.label || 'Unknown character';
    const target = button('',toggle);
    target.setAttribute('aria-label','Select character ' + text);
    const [a,c,d,e] = o.box;
    Object.assign(target.style,{left:(a-x)/width*100+'%',top:(c-y)/height*100+'%',
      width:(d-a)/width*100+'%',height:(e-c)/height*100+'%'});
    snippet.append(target); controls.push([o,target]);
    const chip = button(text,toggle); chip.setAttribute('aria-label','Character ' + text);
    choices.append(chip); controls.push([o,chip]);
  }
  const target = element('select');
  target.add(new Option('Choose the receiving maths object',''));
  for (const o of destinations) target.add(new Option(o.label || o.id,o.id));
  const latex = element('textarea'); latex.rows = 2; latex.placeholder = 'Optional: y = x^2 + x - 3';
  const targetPreview = element('canvas'); targetPreview.hidden = true;
  target.onchange = () => {
    const object = destinations.find(o => o.id === target.value);
    latex.value = object ? state(object).latex ?? object.original.latex ?? '' : '';
    targetPreview.hidden = !object?.box;
    if (object?.box) {
      const [a,c,d,e] = object.box;
      targetPreview.width = Math.max(1,Math.ceil((d-a)*scale)); targetPreview.height = Math.max(1,Math.ceil((e-c)*scale));
      targetPreview.getContext('2d').drawImage(paper,a*scale,c*scale,(d-a)*scale,(e-c)*scale,0,0,targetPreview.width,targetPreview.height);
    }
    refresh();
  };
  const label = (title,input) => { const node = element('label',title); node.append(input); return node; };
  const actions = element('div','','actions'); save.className = 'primary';
  actions.append(save,button('Cancel',()=>dialog.close()));
  body.append(element('p','Select just the characters to remove from the text. The PDF selection stays locked while this editor is open.'),
    snippet,choices,summary,label('Receiving maths object',target),targetPreview,label('Complete LaTeX expression (optional)',latex),
    element('small','The receiving object will be marked as LaTeX maths. This records a correction draft, not a bank edit.'),actions);
  dialog.append(header,body);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  dialog.addEventListener('keydown',event=>event.stopPropagation());
  document.body.append(dialog); dialog.showModal(); refresh();
}
