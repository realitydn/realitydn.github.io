/* ============================================================
   REALITY STUDIOS — the press panels, once
   ------------------------------------------------------------
   The riso press (riso-press.js, one pure core) runs under every photo
   treatment in Poster and Print, and both inspectors expose the same
   three things about it: the STOCK the job runs on, THE PRESS itself
   (registration, the drum, the run, tone transfer) and a PROOF of one
   plate. They were written twice — Poster's PressStock / SepPressFold /
   SepProofFold, Print's PressCommon — with the same dials at the same
   ranges typed in two places. This is the one copy, built on the RUI
   atoms so each Studio's class prefix (rs- / ps-) styles it.

   What differs between the Studios is configuration, set once per host
   (each Studio's bundle has its own copy of this module):
     stockDefault — the sheet an element with no `stock` runs on: Poster
                    'day' (cream, and an Auto swatch that means it),
                    Print 'white' (the true-white sheet it prints on; no
                    Auto — white IS the default).
     stockNote    — a closing line under the stock picker (Print's).
     hintTight    — Poster's inspector runs its hints tight.
     hideDials    — dials the full press (no `dials`) leaves out unless an
                    element already has one set off its default, so a pared
                    dial never strands a value you can't see. Poster hides
                    Run, RIP and Flood cap (none moved on 182 posters,
                    pared 13.10.26); Print's subset is unaffected.
   (the outline an outlined swatch takes is RUI's swatchBorder — the
   --st-sw-border token in studio-base.css, which Print overrides).
   and per call:
     PressFold `dials` — Print exposes a SUBSET of the press (drift, skew,
                    stretch, streaks, starvation, pull) as a section of its
                    treatment fold; Poster shows every dial, grouped, as a
                    fold of its own. The dial table below is shared either
                    way, so a range or default can't drift between them.
     `fold` — a RUI.Fold (Poster) or a section header (Print).
   Physics and defaults: riso-press.js. This file only exposes them.
   ============================================================ */
import { RUI } from './studio-ui.jsx';
import { inkTitle, INK_CHOICES, PALETTE } from './brand.js';

const CFG = { stockDefault:'day', stockNote:null, hintTight:true, hideDials:[] };
function configure(opts){ Object.assign(CFG, opts||{}); }

const cls = (s)=> RUI.cls(s);
function H(props){ return <RUI.Hint tight={CFG.hintTight} {...props} />; }
function Sech({ children }){ return <div className={cls('sech')}>{children}</div>; }
function press(){ return window.RISO && window.RISO.press; }

/* the stocks, by name — the picker's tooltips and the hint's lead word */
const STOCK_LABEL = { day:'Cream', white:'White', news:'Newsprint', straw:'Straw', kraft:'Kraft', salmon:'Salmon',
                      grey:'Grey board', flint:'Flint', steel:'Steel', night:'Night' };
/* the separation's screens: the machine's own grain, or a dot screen.
   "FM grain", not "Grain" — the photo panel also has a separation LOOK called
   Machine grain and a Finish slider called Grain, three different things */
const SEP_SCREENS = [{v:'grain',l:'FM grain'},{v:'s43',l:'43'},{v:'s71',l:'71'},{v:'s106',l:'106'}];

/* ---- STOCK ------------------------------------------------------------
   `stockKey` / `opaque` are what the host resolved (the stock this element
   really runs on, and whether its ink goes opaque on it). */
function PressStock({ el, update, stockKey, opaque }){
  const RP = press(); if(!RP) return null;
  const auto = CFG.stockDefault==='day';
  const on = (s)=> auto ? el.stock===s : (el.stock||CFG.stockDefault)===s;
  const key = stockKey || el.stock || CFG.stockDefault;
  return (
    <React.Fragment>
      <Sech>Stock</Sech>
      <div className={cls('swatches')}>
        {auto && <div className={cls('sw')+(el.stock==null?' on':'')} title="Auto — cream"
          style={{ background:RP.PAPER.day, border:'1.5px solid '+RUI.swatchBorder() }} onClick={()=>update({ stock:null, opaque:null })} />}
        {RP.STOCKS.map(s=>(<div key={s} className={cls('sw')+(on(s)?' on':'')} title={STOCK_LABEL[s]||s}
          style={auto ? { background:RP.PAPER[s] } : { background:RP.PAPER[s], border:'1.5px solid '+RUI.swatchBorder() }}
          onClick={()=>update({ stock:s, opaque:null })} />))}
      </div>
      <H><b>{STOCK_LABEL[key]||key}.</b> {opaque
        ? 'Dark stock — opaque ink, a screenprint rather than a riso: each plate covers what is under it.'
        : 'Translucent ink: the sheet shows through every plate, so a tinted stock colours the whole print.'}
        {CFG.stockNote ? ' '+CFG.stockNote : null}</H>
    </React.Fragment>
  );
}

/* ---- THE PRESS -------------------------------------------------------
   Every dial once: label, range, the engine's default. `show` hides a dial
   that means nothing until another is set. */
const PRESS_DIALS = {
  drift:      { l:'Drift',       min:0,   max:24,   step:0.5,   def:0,    suffix:'px' },
  skew:       { l:'Feed skew',   min:0,   max:24,   step:0.5,   def:0,    suffix:'px' },
  stretch:    { l:'Stretch',     min:0,   max:30,   step:0.5,   def:0,    suffix:'px' },
  duo:        { chips:[{v:true,l:'Dual-drum'},{v:false,l:'One drum'}], l:'Drums', get:el=>el.duo!==false },
  drumStreak: { l:'Streaks',     min:0,   max:1,    step:0.02,  def:0 },
  drumBand:   { l:'Drum band',   min:0,   max:1,    step:0.02,  def:0 },
  bandPeriod: { l:'Drum period', min:20,  max:260,  step:2,     def:90,   suffix:'px', show:el=>el.drumBand>0 },
  starve:     { l:'Starvation',  min:0,   max:1,    step:0.02,  def:0 },
  wet:        { l:'Wet-on-wet',  min:0,   max:0.7,  step:0.01,  def:0.25 },
  pull:       { l:'Pull',        min:0,   max:400,  step:1,     def:0 },
  pressRun:   { chips:[{v:true,l:'Modelled'},{v:false,l:'Reseed only'}], l:'Run', get:el=>el.pressRun!==false },
  gain:       { l:'Dot gain',    min:0,   max:1.2,  step:0.02,  def:0.8 },
  linear:     { chips:[{v:true,l:'Compensated'},{v:false,l:'Straight to press'}], l:'RIP', get:el=>el.linear!==false },
  floor:      { l:'Tone floor',  min:0,   max:0.3,  step:0.01,  def:0.10 },
  ceiling:    { l:'Plate ceiling', min:0.7, max:1,  step:0.005, def:0.98 },
  solidity:   { l:'Solidity',    min:0.7, max:1,    step:0.005, def:0.97 },
  floodCap:   { l:'Flood cap',   min:0,   max:1,    step:0.01,  def:0 },
};
/* the dials that count toward the fold's "changed" badge */
const PRESS_DIRTY_KEYS = ['drift','skew','stretch','duo','drumStreak','drumBand','starve','wet','pull','pressRun','fountainTo','gain','linear','floor','ceiling','solidity','floodCap'];
function PressDial({ k, el, update }){
  const d = PRESS_DIALS[k];
  if(!d || (d.show && !d.show(el))) return null;
  if(d.chips) return <RUI.Chips label={d.l} options={d.chips} value={d.get(el)} onChange={v=>update({ [k]:v })} />;
  return <RUI.Slider label={d.l} val={el[k]!=null?el[k]:d.def} min={d.min} max={d.max} step={d.step}
    onChange={v=>update({ [k]:v })} suffix={d.suffix} />;
}
/* an ink swatch row with a leading Auto/Off slot (null) */
function InkRow({ label, value, onChange, autoTitle }){
  return (
    <React.Fragment>
      <div className={cls('lab')}>{label} <span className="val">{value||'auto'}</span></div>
      <div className={cls('swatches')}>
        <div className={cls('sw')+(value==null?' on':'')} title={autoTitle||'Auto'} style={{ border:'1.5px solid '+RUI.swatchBorder() }} onClick={()=>onChange(null)} />
        {INK_CHOICES.map(a=>(
          <div key={a} className={cls('sw')+(value===a?' on':'')} title={inkTitle(a)} style={{ background:PALETTE[a] }} onClick={()=>onChange(a)} />
        ))}
      </div>
    </React.Fragment>
  );
}
/* a hidden dial still shows on an element that has it set — see hideDials */
function dialShown(k, el){
  if((CFG.hideDials||[]).indexOf(k)<0) return true;
  const d = PRESS_DIALS[k];
  return d.chips ? d.get(el)!==d.chips[0].v : (el[k]!=null && el[k]!==d.def);
}
/* The press, in full (no `dials`) — Poster: grouped, with the split
   fountain — or a flat SUBSET (`dials: [...]`, `note`) — Print. */
function PressFold({ el, update, plates, other, dials, note, fold=true, dirtyBase }){
  const D = (k)=> dialShown(k, el) ? <PressDial key={k} k={k} el={el} update={update} /> : null;
  const pared = !dialShown('linear', el) && !dialShown('floodCap', el);
  const n = Math.max(2, (plates||[]).length);
  const body = dials
    ? <React.Fragment>{dials.map(D)}{note && <H>{note}</H>}</React.Fragment>
    : <React.Fragment>
        {other && <H>The <b>{other}</b> is separated back into these plates and run through the same press — every dial here moves it too, and they stay set when you switch treatment.</H>}
        <Sech>Registration</Sech>
        {['drift','skew','stretch','duo'].map(D)}
        <Sech>Ink on the drum</Sech>
        {['drumStreak','drumBand','bandPeriod','starve','wet'].map(D)}
        <H>Streaks and the band belong to the plate, before the stack — so a starved patch in the pink plate goes green-ish, not grey. Wet-on-wet: a later drum transfers less onto an oily sheet, which is why swapping two inks changes the overprint.</H>
        <Sech>The run</Sech>
        {['pull','pressRun'].map(D)}
        <H>Which sheet off the run this is. Pull 0 is the idealised print; pull 1 is the first sheet off a cold drum and prints light; as the run goes the miss opens, the master wears, and the feed tires carry ink onto the head of the sheet.</H>
        <Sech>Split fountain</Sech>
        <InkRow label="Second ink on a drum" value={el.fountainTo} onChange={v=>update({fountainTo:v})} autoTitle="Off — one ink per drum" />
        {el.fountainTo && <React.Fragment>
          <RUI.Slider label="Which drum" val={(el.fountainPlate!=null?el.fountainPlate:1)+1} min={1} max={n} step={1} onChange={v=>update({fountainPlate:v-1})} />
          <RUI.Slider label="Blend angle" val={el.fountainAngle||0} min={0} max={360} step={5} onChange={v=>update({fountainAngle:v})} suffix="°" />
          <RUI.Slider label="Blend width" val={el.fountainSoft!=null?el.fountainSoft:1} min={0.1} max={3} step={0.05} onChange={v=>update({fountainSoft:v})} />
          <H>One drum loaded with two inks that blend across it — the colour changes with where you are on the sheet, not with what the picture is doing. The blend widens with every pull.</H>
        </React.Fragment>}
        <Sech>Tone transfer</Sech>
        {['gain','linear','floor','ceiling','solidity','floodCap'].map(D)}
        {pared
          ? <H>Dot gain is what the press adds back (ISO 12647-3: a 50 % dot prints at 76 %). The floor is where the master has no hole; the ceiling what a master can carry; solidity how completely ink covers where it lands.</H>
          : <H>Dot gain is what the press adds back (ISO 12647-3: a 50 % dot prints at 76 %); a compensated RIP pulls the plate down by as much. Straight to press is the darkened, closed-up print of an uncompensated file. The floor is where the master has no hole; the ceiling what a master can carry; solidity how completely ink covers where it lands. Flood cap is design advice about big floods — off by default.</H>}
      </React.Fragment>;
  if(!fold) return <React.Fragment><Sech>The press</Sech>{body}</React.Fragment>;
  return (
    <RUI.Fold id="ph-sep-press" title="The press" dirty={RUI.dirtyCount(el, PRESS_DIRTY_KEYS, dirtyBase)}
      hint={<React.Fragment>A riso misses register because the <b>paper</b> moves. Each plate gets its own miss — a shift, a fraction of a degree, a shear that opens down the sheet, a stretch along the feed. A dual-drum press lays the first two plates in one pass, so those two register tight.</React.Fragment>}>
      {body}
    </RUI.Fold>
  );
}

/* ---- PROOF — one plate at a time ------------------------------------- */
function ProofFold({ el, update, plates, fold=true }){
  const body = <React.Fragment>
    <RUI.Chips options={[{v:-1,l:'The print'}].concat((plates||[]).map((k,i)=>({v:i,l:'Plate '+(i+1)+' · '+inkTitle(k)})))}
      value={el.proofPlate!=null?el.proofPlate:-1} onChange={v=>update({ proofPlate: v<0?null:v })} />
    <RUI.Chips label="Show as" options={[{v:false,l:'In its ink'},{v:true,l:'Greyscale'}]} value={!!el.proofGrey} onChange={v=>update({proofGrey:v})} />
  </React.Fragment>;
  if(!fold) return <React.Fragment><Sech>Proof</Sech>{body}</React.Fragment>;
  return (
    <RUI.Fold id="ph-sep-proof" title="Proof" badge={el.proofPlate!=null && el.proofPlate>=0 ? 'plate '+(el.proofPlate+1) : null}>
      {body}
      <H>One plate at a time — the sheet a shop pulls to check a separation. Greyscale is the file you would hand them, one per drum.</H>
    </RUI.Fold>
  );
}

const PressPanels = { configure };
/* ---- THE RISO VOICE ---------------------------------------------------
   Newsprint, Dot + line and Cut (riso-press.js voiceRender, 19.12.26): the
   texture comes from the picture, the colour from its tone. One Colour row —
   the photo's own colours, or a tone ramp (four fitted to Donald's own
   pieces, eight more of 29.12.26) — then each treatment's dials, at the lab's ranges and names. While
   a ramp is on it owns the inks, so each host's Main ink stands down. No
   press physics, no proof, no added wear: the voice prints its own way.
   `plates` — what Photo colour separates onto (the host resolves it). */
const VOICE_COLOURS = [
  {v:'photo',  l:'Photo',    t:'The photo\'s own colours, separated onto the plates.'},
  {v:'dusk',   l:'Dusk',     t:'Maroon darks into coral lights — ink, purple, red, yellow.'},
  {v:'infra',  l:'Infrared', t:'Navy in the deepest tenth, a hard jump to hot pink, then peach to cream — ink, blue, pink, yellow.'},
  {v:'neon',   l:'Neon',     t:'Navy and magenta into red — ink, blue, pink, red.', warn:'Pink + red'},
  {v:'pastel', l:'Pastel',   t:'Plum darks, pale aqua lights — purple, pink, blue, yellow.'},
  /* 29.12.26 — these jump: neighbouring tones land in different colours */
  {v:'heat',   l:'Heat',     t:'Black into red into amber, then bare paper — ink, red, amber.'},
  {v:'ice',    l:'Ice',      t:'Deep violet, clear blue, white — ink, purple, blue.'},
  {v:'taxi',   l:'Taxi',     t:'Black on solid yellow — ink, yellow.'},
  {v:'duel',   l:'Duel',     t:'Blue darks against hot pink — two inks, blue and pink.'},
  {v:'candy',  l:'Candy',    t:'Four flat colours in turn: blue, pink, yellow, pale blue — purple, blue, pink, yellow.'},
  {v:'jungle', l:'Jungle',   t:'Green shadows, yellow light — ink, blue, green, yellow.'},
  {v:'negative', l:'Negative', t:'Turned over: amber shadows, violet-black light — ink, purple, pink, amber.'},
  {v:'golden', l:'Golden',   t:'Violet darks into orange and amber — purple, red, amber.'}
];
const VOICE_NAMES = { news:'Newsprint', dotline:'Dot + line', cut:'Cut' };
const vnum = (v,d)=> v!=null ? v : d;
/* the ramp as a strip of colour, dark → light, by the same linear-light
   multiply the press uses — so the chip shows what the tones will print */
function rampCss(key, paperHex){
  const RP = window.RISO && window.RISO.press, r = RP && RP.RAMPS && RP.RAMPS[key];
  if(!r) return null;
  const ph = paperHex || '#fffbf1';   // cream, unless the host prints on another light sheet
  const cream = [1,3,5].map(j=>Math.pow(parseInt(ph.slice(j,j+2),16)/255,2.2));
  const stops = [];
  for(let i=0;i<=8;i++){
    const t=i/8, cov=RP.rampAt(r,t), T=[1,1,1];
    for(const k in cov){ const m=cov[k]; if(!(m>0)) continue;
      const c=(RP.PAL&&RP.PAL[k]) || PALETTE[k]; if(!c) continue;
      const rgb=[1,3,5].map(j=>parseInt(c.slice(j,j+2),16)/255);
      for(let j=0;j<3;j++){ const ink=Math.pow(rgb[j],2.2), tr=Math.min(1,Math.max(0.015, ink/cream[j])); T[j]*=1-m*(1-tr); } }
    const col=T.map((x,j)=>Math.round(255*Math.pow(cream[j]*x,1/2.2)));
    stops.push('rgb('+col.join(',')+') '+Math.round(t*100)+'%');
  }
  return 'linear-gradient(90deg,'+stops.join(',')+')';
}

/* a ramp's strip of colour in front of its name */
function RampChip({ k, l, paperHex }){
  return <React.Fragment><span style={{ display:'inline-block', width:24, height:12, marginRight:5, verticalAlign:'-2px', background:rampCss(k, paperHex)||'#888', boxShadow:'inset 0 0 0 1px rgba(0,0,0,.18)' }} />{l}</React.Fragment>;
}
function ColourRow({ el, update, plates, paperHex }){
  const cur = el.ramp && el.ramp!=='photo' ? el.ramp : 'photo';
  const opts = VOICE_COLOURS.map(o=>({ v:o.v, t:o.t, l: o.v!=='photo' ? <RampChip k={o.v} l={o.l} paperHex={paperHex} />
    : <React.Fragment><span style={{ display:'inline-flex', marginRight:5, verticalAlign:'-2px' }}>{(plates||[]).slice(0,4).map((k,i)=>
        <span key={i} style={{ width:6, height:12, background:PALETTE[k]||'#888' }} />)}</span>{o.l}</React.Fragment> }));
  const def = VOICE_COLOURS.find(x=>x.v===cur);
  return <React.Fragment>
    <RUI.Chips label="Colour" options={opts} value={cur} onChange={v=>update({ ramp:v })} />
    {def && <H><b>{def.l}</b> — {def.t}{def.warn && <React.Fragment> ⚠ <b>{def.warn}</b> is a pair the guidance advises against; this ramp is built on it — use it knowingly.</React.Fragment>}</H>}
  </React.Fragment>;
}

/* Photo colour's plates: Auto (the accent and its partner, as the press
   resolves them) or your own, as the separation's Plates picker */
function PlatesRow({ el, update, plates }){
  const RP = window.RISO && window.RISO.press;
  const custom = Array.isArray(el.inks) && el.inks.length>0;
  const list = custom ? el.inks : plates;
  const setPlate = (i,v)=>{ const arr=list.slice(); arr[i]=v; update({ inks:arr }); };
  const dropPlate = (i)=>{ const arr=list.slice(); arr.splice(i,1); update({ inks:arr }); };
  const warn = RP && RP.NEVER_PAIR ? RP.NEVER_PAIR.filter(p=>list.indexOf(p[0])>=0 && list.indexOf(p[1])>=0) : [];
  return <React.Fragment>
    <RUI.Chips label="Plates" options={[{v:false,l:'Auto'},{v:true,l:'Custom'}]} value={custom} onChange={v=>update({ inks: v ? plates.slice() : null })} />
    {custom
      ? <React.Fragment>
          {list.map((k,i)=>(
            <React.Fragment key={i}>
              <div className={cls('lab')}>Plate {i+1} <span className="val">{inkTitle(k)}</span></div>
              <div className={cls('swatches')}>
                {INK_CHOICES.map(a=>(<div key={a} className={cls('sw')+(k===a?' on':'')} title={inkTitle(a)} style={{ background:PALETTE[a] }} onClick={()=>setPlate(i,a)} />))}
                {list.length>1 && <div className={cls('sw')} title="Remove this plate" style={{ border:'1.5px solid '+RUI.swatchBorder()+'', display:'flex', alignItems:'center', justifyContent:'center', fontSize:10, color:'#cdbfae' }} onClick={()=>dropPlate(i)}>✕</div>}
              </div>
            </React.Fragment>
          ))}
          {list.length<4 && RP && <button className={cls('addrow')} onClick={()=>update({ inks: list.concat([RP.PARTNER[list[list.length-1]]||'blue']) })}>+ Add a plate</button>}
        </React.Fragment>
      : <H><b>{list.map(inkTitle).join(' + ')}</b> — the photo separated onto the main ink and its partner.</H>}
    {warn.length>0 && <H>⚠ <b>{warn.map(p=>inkTitle(p[0])+' + '+inkTitle(p[1])).join(', ')}</b> — near-tonal pairs the guidance advises against.</H>}
  </React.Fragment>;
}

/* ---- THE VOICE AT PLAY (29.12.26) --------------------------------------
   Swing, a second colour, the big moves and the seeded graphics
   (riso-press.js PLAY_DEFAULTS), and Deal, which picks the lot from one
   number. All of it works on a tone ramp: on Photo colour the engine
   stands these down, so the panel says so instead of showing dead dials. */
const PLAY_KEYS = ['swing','ramp2','duet','duetAngle','duetAt','gfx','gfxSeed','gfxAct','jump','massFlat','massInk','stepRepeat','plateOff','plateAngle'];
/* how many of them are on — the hosts' "changed" badges */
function playCount(el){
  if(!VOICE_NAMES[el.treatment] || !el.ramp || el.ramp==='photo') return 0;
  return [el.swing>0, el.duet && el.duet!=='none', el.gfx && el.gfx!=='none', bigMoveOf(el)!=='none'].filter(Boolean).length;
}
const GFX_NAMES = { window:'Window', columns:'Columns', sun:'Sun', rings:'Rings', horizon:'Horizon', blocks:'Blocks', curtain:'Curtain' };
const ACT_OPTS = [{v:'auto',l:'Mixed',t:'Each shape does its own thing, dealt with the layout'},{v:'ramp2',l:'Other colour',t:'The second colour inside every shape'},
  {v:'turn',l:'Turned over',t:'Light for dark'},{v:'big',l:'Big dots'},{v:'grey',l:'Grey photo'},{v:'one',l:'One ink'}];
/* the big moves are one choice: each changes the whole print */
const BIG_MOVES = [{v:'none',l:'None'},{v:'jump',l:'Enormous dots',t:'The ground behind goes to enormous dots'},{v:'flat',l:'Flat light',t:'The lightest area prints as one solid ink'},
  {v:'repeat',l:'Repeat ×4',t:'The picture four times, each in the next colour'},{v:'plate',l:'Plate off',t:'One ink printed a long way out of register'}];
const BIG_PATCH = { none:{}, jump:{ jump:48 }, flat:{ massFlat:'light' }, repeat:{ stepRepeat:4 }, plate:{ plateOff:0.07 } };
function bigMoveOf(el){ return el.stepRepeat>1 ? 'repeat' : el.jump>0 ? 'jump' : (el.massFlat && el.massFlat!=='none') ? 'flat' : el.plateOff>0 ? 'plate' : 'none'; }
const rampInks = k=>{ const RP=press(), r=RP && RP.RAMPS[k]; return r ? r.inks : []; };

function PlayPanel({ el, update, paperHex }){
  const RP = press(); if(!RP || !RP.mateOf) return null;
  if(!el.ramp || el.ramp==='photo') return <H>Swing, a second colour and the graphics need one of the colour ramps above; Photo prints plain.</H>;
  const duet = el.duet||'none', gfx = el.gfx||'none', big = bigMoveOf(el), two = duet!=='none' || gfx!=='none' || big==='repeat';
  const auto = RP.mateOf(el.ramp, 0), r2 = el.ramp2 && RP.RAMPS[el.ramp2] ? el.ramp2 : auto;
  const inks = rampInks(el.ramp).concat(rampInks(r2));
  /* a ramp that is itself pink + red already says so on its own row */
  const clash = two && inks.indexOf('pink')>=0 && inks.indexOf('red')>=0 && !RP.RAMPS[el.ramp].pair;
  const S = (k,l,min,max,step,def,suffix)=>
    <RUI.Slider label={l} val={vnum(el[k],def)} min={min} max={max} step={step} suffix={suffix} onChange={v=>update({[k]:v})} />;
  return <React.Fragment>
    <RUI.Chips label="Second colour" options={[{v:'none',l:'None'},{v:'cut',l:'Hard cut',t:'The second colour takes over across a straight cut'},{v:'mass',l:'Behind',t:'One colour behind, one in front, split by the picture'}]}
      value={duet} onChange={v=>update({ duet:v })} />
    {two && <RUI.Chips label="In" value={el.ramp2 && RP.RAMPS[el.ramp2] ? el.ramp2 : null} onChange={v=>update({ ramp2:v })}
      options={[{v:null, l:'Auto', t:(VOICE_COLOURS.find(o=>o.v===auto)||{}).l}].concat(VOICE_COLOURS.filter(o=>o.v!=='photo' && o.v!==el.ramp).map(o=>({ v:o.v, t:o.t, l:<RampChip k={o.v} l={o.l} paperHex={paperHex} /> })))} />}
    {clash && <H>⚠ <b>Pink + red</b> meet across these two colours, a pair the guidance advises against — use it knowingly.</H>}
    {duet==='cut' && S('duetAngle','Cut angle',-90,90,5,90,'°')}
    {duet==='cut' && S('duetAt','Cut at',0.1,0.9,0.02,0.5)}
    <div className={cls('sech')}>Swing</div>
    {S('swing','Swing',0,1,0.05,0)}
    <RUI.Chips label="Big move" options={BIG_MOVES} value={big}
      onChange={v=>update(Object.assign({ jump:0, massFlat:'none', stepRepeat:1, plateOff:0 }, BIG_PATCH[v]))} />
    {big==='jump' && S('jump','Dots',30,90,2,48,'px')}
    {big==='plate' && S('plateOff','How far',0.02,0.15,0.01,0.07)}
    {big==='plate' && S('plateAngle','Which way',0,350,10,20,'°')}
    <div className={cls('sech')}>Graphics</div>
    <RUI.Chips label="Layout" options={[{v:'none',l:'None'}].concat(RP.GFX_LAYOUTS.map(k=>({ v:k, l:GFX_NAMES[k]||k })))} value={gfx} onChange={v=>update({ gfx:v })} />
    {gfx!=='none' && <React.Fragment>
      <RUI.Chips label="Inside" options={ACT_OPTS} value={el.gfxAct||'auto'} onChange={v=>update({ gfxAct:v })} />
      <button type="button" className={cls('addrow')} style={{marginBottom:14}} onClick={()=>update({ gfxSeed:1+Math.floor(Math.random()*9999) })}>Shuffle the shapes</button>
    </React.Fragment>}
    {playCount(el)>0 && <React.Fragment>
      <RUI.Chips label="Calm under text" options={[{v:true,l:'On'},{v:false,l:'Off'}]} value={el.textZone!==false} onChange={v=>update({ textZone:v })} />
      <H>Where bare type sits over the photo, the picture under it prints in its darkest inks (its palest, under dark type) so the words read.</H>
    </React.Fragment>}
  </React.Fragment>;
}

/* DEAL — one number picks a whole look: treatment, colours, swing and
   graphics. `presets`: the host's treatment baselines, applied when the deal
   changes the treatment, as clicking it would. What's kept (`dealKeep`) and
   the number live on the photo, so a deal can be typed back in. */
const DEAL_KEEP = [{v:'print',l:'Treatment'},{v:'colour',l:'Colour'},{v:'swing',l:'Swing'},{v:'graphics',l:'Graphics'}];
function dealPatch(el, seed, presets){
  const RP = press(), keep = el.dealKeep||[], has = k=>keep.indexOf(k)>=0;
  const voice = !!VOICE_NAMES[el.treatment], ramp = voice && el.ramp && !!RP.RAMPS[el.ramp];
  const cur = Object.assign({ treatment:el.treatment, ramp:el.ramp }, RP.PLAY_DEFAULTS);
  PLAY_KEYS.forEach(k=>{ if(el[k]!=null) cur[k]=el[k]; });
  /* there is nothing to keep from a treatment or a colour the voice hasn't got */
  const got = RP.deal(seed, { print:has('print')&&voice, colour:has('colour')&&ramp, swing:has('swing')&&voice, graphics:has('graphics')&&voice }, cur);
  return Object.assign({}, got.treatment!==el.treatment ? (presets||{})[got.treatment] : null, got, { look:null, dealSeed:seed });
}
/* the number, typed whole: a deal goes out on Enter or on leaving the field,
   not on every digit */
function DealNo({ value, onGo }){
  const [txt, setTxt] = React.useState(null);
  const done = ()=>{ const n = Math.round(parseFloat(txt)); setTxt(null); if(txt!=null && n>0 && n!==value) onGo(n); };
  return <label className={cls('num')}><span>Deal no.</span>
    <input type="number" min={1} step={1} placeholder="type one" value={txt!=null ? txt : (value||'')} onChange={e=>setTxt(e.target.value)} onBlur={done}
      onKeyDown={e=>{ if(e.key==='Enter'){ e.preventDefault(); done(); } }} /></label>;
}
function DealRow({ el, update, presets }){
  const RP = press(); if(!RP || !RP.deal) return null;
  const go = seed=>update(dealPatch(el, seed, presets));
  return <React.Fragment>
    <Sech>Deal</Sech>
    <button type="button" className={cls('addrow')} style={{marginBottom:12}} onClick={()=>go(1+Math.floor(Math.random()*9999))}>Deal a look</button>
    <RUI.Chips multi label="Keep" options={DEAL_KEEP} value={el.dealKeep||[]} onChange={v=>update({ dealKeep:v })} />
    <DealNo value={el.dealSeed} onGo={go} />
    {playCount(el)>0 && <button type="button" className={cls('addrow')} style={{marginTop:12}} onClick={()=>update(Object.assign({}, RP.PLAY_DEFAULTS, { dealSeed:null }))}>Take it all off</button>}
    <H>Each deal is a whole look from one number: treatment, colours, swing and graphics. <b>Keep</b> holds a part while the rest changes. Undo brings the last one back.</H>
  </React.Fragment>;
}

function VoicePanel({ el, update, t, plates, paperHex, note }){
  const S = (k,l,min,max,step,def,suffix)=>
    <RUI.Slider label={l} val={vnum(el[k],def)} min={min} max={max} step={step} suffix={suffix} onChange={v=>update({[k]:v})} />;
  const photo = !el.ramp || el.ramp==='photo';
  return <React.Fragment>
    <ColourRow el={el} update={update} plates={plates} paperHex={paperHex} />
    {photo && <PlatesRow el={el} update={update} plates={plates} />}
    <PlayPanel el={el} update={update} paperHex={paperHex} />
    <div className={cls('sech')}>{VOICE_NAMES[t]||t}</div>
    {t==='news' && <React.Fragment>
      {S('nwCell','Dot size',4,28,0.5,8)}
      {S('nwSoft','Soften',0,24,0.5,7)}
      {S('nwUnder','Picture under',0,1,0.05,0.4)}
      {S('nwSplit','Split',0,1,0.05,0)}
      <RUI.Chips label="Dots" options={[{v:'follow',l:'Follow'},{v:'round',l:'Round'}]} value={el.nwDots||'follow'} onChange={v=>update({nwDots:v})} />
      <RUI.Chips label="Key" options={[{v:'sharp',l:'Sharp'},{v:'dots',l:'In the dots'}]} value={el.nwKey||'sharp'} onChange={v=>update({nwKey:v})} />
      <RUI.Chips label="Under" options={[{v:'ink',l:'Ink'},{v:'photo',l:'Photo'},{v:'paper',l:'None'}]} value={el.nwUnderSrc||'ink'} onChange={v=>update({nwUnderSrc:v})} />
      <H>A blurred copy goes through a colour halftone and prints over the picture. <b>Round</b>: every dot a clean circle, one per cell. <b>Key sharp</b>: the darkest ink skips the dots and prints the detail in a fine screen. <b>Split</b>: the lights keep big soft dots, the darks go fine and sharp.</H>
    </React.Fragment>}
    {t==='dotline' && <React.Fragment>
      {S('dlCell','Dot size',6,48,0.5,14)}
      {S('dlSoft','Soften',2,48,1,9)}
      {S('dlLine','Line',0.6,4,0.1,1.3)}
      {S('dlDetail','Detail',2,40,1,14)}
      {S('dlClean','Clean',0,14,0.5,5)}
      {S('dlShadow','Shadows',0,0.5,0.01,0.2)}
      <RUI.Chips label="Dots" options={[{v:'tone',l:'Tone'},{v:'benday',l:'Ben-Day'}]} value={el.dlDots||'tone'} onChange={v=>update({dlDots:v})} />
      <H>Light and mass become big colour dots, edges an ink drawing, the deepest shadows filled solid in ink. <b>Clean</b> smooths the picture before the line is drawn. <b>Ben-Day</b> prints flat areas of same-size dots, like a comic.</H>
    </React.Fragment>}
    {t==='cut' && <React.Fragment>
      {S('ctFlat','Flatten',2,16,0.5,7)}
      {S('ctSteps','Steps',1,4,1,2)}
      {S('ctEdges','Edges',0,1,0.05,0.45)}
      {S('ctCell','Screen',3,14,0.5,6)}
      <RUI.Chips label="Between" options={[{v:'dot',l:'Dots'},{v:'line',l:'Lines'},{v:'flat',l:'Flat'}]} value={el.ctBetween||'dot'} onChange={v=>update({ctBetween:v})} />
      <H>The photo painted flat, into a few steps per ink, with an ink edge. The in-between steps print as dots, as a line screen, or as a flat tint.</H>
    </React.Fragment>}
    {note && <H>{note}</H>}
  </React.Fragment>;
}

export {
  PressPanels, STOCK_LABEL, SEP_SCREENS, PRESS_DIALS, PRESS_DIRTY_KEYS,
  PressStock, PressDial, PressFold, ProofFold, InkRow,
  VoicePanel, VOICE_COLOURS, VOICE_NAMES, rampCss,
  PLAY_KEYS, playCount, DealRow, dealPatch,
};
