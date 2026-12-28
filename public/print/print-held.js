/* ============================================================
   REALITY PRINT STUDIO — putting held work back, without losing any
   ------------------------------------------------------------
   Pure: what the store should hold, given what it holds now and what
   was kept outside it while it didn't answer (print-docs.js says when
   and why, and runs this inside one transaction).
   ============================================================ */
import { uid } from '../studio-shared/util.js';

function sig(d){   // a sheet's fingerprint (cyrb53)
  const s=JSON.stringify(d); let a=0xdeadbeef, b=0x41c6ce57;
  for(let i=0;i<s.length;i++){ const c=s.charCodeAt(i); a=Math.imul(a^c, 2654435761); b=Math.imul(b^c, 1597334677); }
  a=Math.imul(a^(a>>>16), 2246822507)^Math.imul(b^(b>>>13), 3266489909);
  b=Math.imul(b^(b>>>16), 2246822507)^Math.imul(a^(a>>>13), 3266489909);
  return s.length+'.'+(4294967296*(2097151&b)+(a>>>0)).toString(36);
}
const ids=(list)=> (list||[]).map(t=>t&&t.id);
const art=(d)=> sig([d.size, d.orient, d.accent, d.elements]);
/* `mine` as it is, plus whatever is stored that this tab never saw. A stored
   one it did see and no longer has was deleted here. Two different templates
   under one id (both made while neither tab could see the other) both stay. */
function mergeTpls(mine, stored, seen){
  const saw=new Set(seen||[]), have=new Map(mine.map(t=>[t && t.id, t]));
  return mine.concat((stored||[]).filter(t=>t && !saw.has(t.id) && !(have.has(t.id) && sig(have.get(t.id))===sig(t)))
    .map(t=> have.has(t.id) ? Object.assign({}, t, { id:uid() }) : t));
}
/* stored: { doc, tpls } · helds: journals [{ at, doc, base, tpls, tplBase }] ·
   legacy: the old localStorage { doc, tpls }. → { doc, tpls, kept:[names] } */
function reconcile(stored, helds, legacy, now){
  let doc=stored.doc==null ? null : stored.doc, tpls=Array.isArray(stored.tpls) ? stored.tpls : null;
  const kept=[];
  const keep=(d)=>{   // as a template: the whole sheet, so nothing about it is lost
    if(!d || !Array.isArray(d.elements) || !d.elements.length) return;
    const s=art(d); if((tpls||[]).some(t=>t && t.doc && art(t.doc)===s)) return;
    const at=new Date(now||Date.now());
    const name=(d.title||'Earlier sheet')+' · '+at.getDate()+'.'+(at.getMonth()+1)+'.'+String(at.getFullYear()).slice(2);
    tpls=[{ id:uid(), name, savedAt:+at, doc:d }].concat(tpls||[]); kept.push(name);
  };
  if(legacy && legacy.doc){ if(doc==null) doc=legacy.doc; else if(sig(doc)!==sig(legacy.doc)) keep(legacy.doc); }
  if(legacy && legacy.tpls) tpls=mergeTpls(tpls||[], legacy.tpls);
  helds.slice().sort((a,b)=>a.at-b.at).forEach(h=>{
    if(h.doc){
      if(doc!=null){ const s=sig(doc); if(s!==sig(h.doc) && (h.base||[]).indexOf(s)<0) keep(doc); }
      doc=h.doc;
    }
    if(h.tpls) tpls=mergeTpls(h.tpls, tpls, h.tplBase);
  });
  return { doc, tpls, kept };
}

export { reconcile, sig, ids };
