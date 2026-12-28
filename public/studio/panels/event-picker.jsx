/* ============================================================
   REALITY POSTER STUDIO — event picker
   ============================================================ */
import { searchNorm, eventMatches, feedDayLabel, feedDayIdx, feedTime, seriesDates, leftOutDates } from '../feed.js';
import { DAY_ABBR as AP_DABBR } from '../studio-data.jsx';
/* ---- WP9 event picker — lists upcoming events from the REALITY feed so the
   user can push the current poster's formats onto an event's poster slots.
   Drawn with the shared kit (studio-base.css): the dark modal, .rs-pick rows,
   .rs-input search, .rs-iconbtn buttons. ---- */
function EventPickerModal({ picker, onPick, onClose, onRetry }){
  /* When the poster came off "In queue" (doc.eventRef), that event is pinned
     up top as the obvious one-click send; everything else lists below it.
     ONLY when the ref still names a live upcoming event: a saved template keeps
     the eventRef it was made with, so a weekly series' template can point at an
     instance from months ago. Pinning that sent Modern Jive's new poster to its
     14.07 date — long past, and detached, so the send touched that one row and
     the series kept the old artwork. The feed is loaded `from: today`, so
     "not in picker.events" is exactly "past or gone". */
  const originRef = picker.origin || null;
  const originEv = originRef ? picker.events.find(e=>e.id===originRef.id) : null;
  const origin = originEv ? originRef : null;
  /* "Thu 2.7 · 19:00" — the house date (d.m, no leading zeros), the same
     shape the queue rows print. It used to show the raw ISO "2026-07-02 19:00". */
  const whenOf = iso => {
    const di = feedDayIdx(iso), t = feedTime(iso);
    return ((di!=null ? AP_DABBR[di]+' ' : '') + feedDayLabel(iso) + (t ? ' · '+t : '')).trim();
  };

  /* Search by name. The feed is loaded two months out, so this list is ~300 rows
     deep and the event you want is almost never on screen — scrolling for it was
     the slowest part of a send. Diacritics-blind and token-AND (see
     eventMatches), over both titles, the host and the room code. */
  const [q, setQ] = React.useState('');
  const terms = React.useMemo(()=>{ const n = searchNorm(q).trim(); return n ? n.split(/\s+/) : []; }, [q]);
  const searchRef = React.useRef(null);
  React.useEffect(()=>{ if(!picker.loading){ try{ searchRef.current && searchRef.current.focus(); }catch(e){} } }, [picker.loading]);

  /* seriesId → its upcoming dates, soonest first. Built once so every row can say
     "repeats" without rescanning the feed. */
  const bySeries = React.useMemo(()=>{
    const m = {};
    picker.events.forEach(e=>{ if(e.seriesId && !m[e.seriesId]) m[e.seriesId] = seriesDates(picker.events, e.seriesId); });
    return m;
  }, [picker.events]);
  const datesOf = ev => (ev && ev.seriesId && bySeries[ev.seriesId]) || [];

  /* A one-off event sends on the click, exactly as before. A repeating one stops
     for the scope question first: nothing goes series-wide by accident, and
     nothing silently misses the other dates. */
  const [scopeStep, setScopeStep] = React.useState(null);   // null | the picked feed row
  const [ticked, setTicked] = React.useState([]);           // ids of the special dates that take it too

  /* Escape closes it, like every other dialog (it used to take a click on
     Cancel or the backdrop). Capture phase, so it wins over the search field's
     own Escape-to-clear. */
  React.useEffect(()=>{
    const onKey = (e)=>{ if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return ()=>window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  function choose(ev){
    if(!ev) return;
    if(datesOf(ev).length > 1){ setTicked([]); setScopeStep(ev); }
    else onPick(ev.id, 'one');
  }

  const rest = (origin ? picker.events.filter(e=>e.id!==origin.id) : picker.events)
    .filter(ev=>eventMatches(ev, terms));
  const originHit = !!(origin && eventMatches(originEv, terms));

  /* ---- step 2: this date, or the whole series? ----
     Special dates (a name of their own: the Over-50s night in the bingo series)
     are left out of the series send unless ticked. When the picked date is itself
     special, the series send is "this one and the regular ones": the picked date
     always gets the poster. */
  function renderScope(){
    const dates = datesOf(scopeStep), picked = scopeStep;
    const special = leftOutDates(dates, picked.id);
    const going = dates.filter(d=>special.indexOf(d)<0 || ticked.indexOf(d.id)>=0);
    const regular = going.filter(d=>!d.specialDate).length, n = going.length;
    const parts = [picked.specialDate && 'this one', regular && regular+' regular', ticked.length && ticked.length+' special'].filter(Boolean);
    const label = !special.length && !picked.specialDate ? 'All '+n+' dates'
      : parts.length===1 && regular ? (n===1 ? 'The 1 regular date' : 'All '+n+' regular dates')
      : n+' date'+(n===1?'':'s')+': '+parts.join(', ');
    const list = going.slice(0,8).map(d=>feedDayLabel(d.startsAt)).join(' · ')
      + (n>8 ? '  +'+(n-8)+' more' : '');
    const nameOf = d => d.title_en || d.title_vi || '(untitled)';
    return (
      <React.Fragment>
        <div className="rs-pickhead">{nameOf(picked)}</div>
        <div className="rs-modalsub" style={{ marginBottom:12 }}>{dates.length} upcoming dates.</div>
        <button className={'rs-pick'+(picked.specialDate ? ' hero' : '')} onClick={()=>onPick(picked.id, 'one')}>
          <div className="pt">This date only</div>
          <div className="pm">{whenOf(picked.startsAt)}</div>
        </button>
        {special.length>0 &&
          <div className="rs-modalsub" style={{ margin:'12px 0 6px' }}>
            {special.length===1 ? 'This special date keeps its own poster. Tick it to change it too.'
              : 'These special dates keep their own posters. Tick any to change too.'}
          </div>}
        {special.map(d=>(
          <label key={d.id} className="rs-pick tick">
            <input type="checkbox" checked={ticked.indexOf(d.id)>=0}
              onChange={e=>{ const on = e.target.checked; setTicked(t=>on ? t.concat(d.id) : t.filter(x=>x!==d.id)); }} />
            <span>
              <span className="pt">{nameOf(d)}</span>
              <span className="pm">{whenOf(d.startsAt)}</span>
            </span>
          </label>
        ))}
        <button className={'rs-pick'+(picked.specialDate ? '' : ' hero')} onClick={()=>onPick(picked.id, 'series', ticked)}>
          <div className="pt">{label}</div>
          <div className="pm">{list}</div>
        </button>
        <div className="rs-mini">New dates in this series will get this poster too.</div>
      </React.Fragment>
    );
  }

  /* ---- step 1: pick the event ---- */
  function renderList(){
    const listable = !picker.loading && !picker.err && picker.events.length>0;
    return (
      <React.Fragment>
        {picker.loading && <div className="rs-mini">Loading upcoming events…</div>}
        {!picker.loading && picker.err &&
          <div className="rs-mini err" style={{ display:'flex', alignItems:'center', gap:8 }}>
            <span>{picker.err}</span>
            {onRetry && <button className="rs-iconbtn" onClick={onRetry}>Retry</button>}
          </div>}
        {!picker.loading && !picker.err && picker.events.length===0 && !origin &&
          <div className="rs-mini">No upcoming events in the feed.</div>}
        {listable &&
          <input ref={searchRef} className="rs-input" type="search" value={q} placeholder="Search by name…"
            onChange={e=>setQ(e.target.value)} style={{ marginBottom:10 }} />}
        {!picker.loading && originHit && (
          <React.Fragment>
            <div className="rs-pickhead">This poster’s event</div>
            <button className="rs-pick hero" onClick={()=>choose(originEv)}>
              <div className="pt">{(originEv && (originEv.title_en || originEv.title_vi)) || origin.title || '(untitled)'}</div>
              <div className="pm">{whenOf((originEv && originEv.startsAt) || origin.startsAt)}{originEv && originEv.location && originEv.location.code ? ' · '+originEv.location.code : ''}</div>
              <div className="pm">↳ Send here — this poster was queued for this event.</div>
            </button>
            {rest.length>0 && <div className="rs-pickhead">…or another event</div>}
          </React.Fragment>
        )}
        {!picker.loading && rest.map(ev=>{
          const n = datesOf(ev).length;
          return (
            <button key={ev.id} className="rs-pick" onClick={()=>choose(ev)}>
              <div className="pt">{ev.title_en || ev.title_vi || '(untitled)'}</div>
              <div className="pm">
                {whenOf(ev.startsAt)}{ev.location && ev.location.code ? ' · '+ev.location.code : ''}
                {n>1 ? ' · repeats — '+n+' dates' : ''}
              </div>
            </button>
          );
        })}
        {listable && !rest.length && !originHit &&
          <div className="rs-mini">Nothing matches “{q}”.</div>}
      </React.Fragment>
    );
  }

  return (
    <div className="rs-overlay" onClick={onClose}>
      <div className="rs-modal narrow" onClick={e=>e.stopPropagation()}>
        <div className="rs-modalhead" style={{ marginBottom:4 }}>
          <div className="rs-modaltitle">{scopeStep ? 'Update the series?' : 'Export to event'}</div>
        </div>
        {!scopeStep &&
          <div className="rs-modalsub" style={{ marginBottom:12 }}>
            Sends 4:5 → <b>poster4x5</b>, 9:16 → <b>story</b> and 1:1 → <b>square1x1</b> onto the chosen event.
          </div>}
        {scopeStep ? renderScope() : renderList()}
        <div className="rs-modalfoot">
          {scopeStep &&
            <button className="rs-iconbtn" onClick={()=>setScopeStep(null)}>‹ Back</button>}
          <button className="rs-iconbtn" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

/* ---- the send report — up whenever an "Export to event" didn't land all three
   images, and it STAYS until dismissed. The old outcome was a 1.6s "· 3 failed"
   in the toolbar, and Fun with Math went out with only its feed strip. One line
   per format with what happened; "Retry" re-sends only the missing ones. ---- */
function SendReportModal({ report, onRetry, onClose }){
  React.useEffect(()=>{
    const onKey = (e)=>{ if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return ()=>window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  const sent = report.results.filter(r=>r.ok);
  const missing = report.results.filter(r=>!r.ok);
  const noPoster = missing.some(r=>r.slot==='poster4x5');
  const slow = missing.some(r=>/timed out|reach the app/.test(r.why||''));
  return (
    <div className="rs-overlay" onClick={onClose}>
      <div className="rs-modal narrow" role="alertdialog" aria-labelledby="rs-sendrep-t" onClick={e=>e.stopPropagation()}>
        <div className="rs-modalhead" style={{ marginBottom:4 }}>
          <div className="rs-modaltitle" id="rs-sendrep-t">{sent.length ? 'Only part of the poster went up' : 'The poster didn’t go up'}</div>
        </div>
        <div className="rs-modalsub" style={{ marginBottom:12 }}>
          <b>{report.title}</b> — {sent.length} of {report.results.length} images reached the event.
          {noPoster ? ' Until the 4:5 lands, the event keeps its old poster, or none.' : ''}
        </div>
        {report.results.map(r=>(
          <div key={r.slot} className={'rs-mini'+(r.ok ? '' : ' err')} style={{ display:'flex', gap:8, marginBottom:4 }}>
            <span aria-hidden="true">{r.ok ? '✓' : '✗'}</span>
            <span><b>{r.label}</b> — {r.ok ? 'sent' : r.why}</span>
          </div>
        ))}
        {slow &&
          <div className="rs-mini" style={{ marginTop:10 }}>
            Usually a slow or dropped connection. A retry normally gets through — each image gets a few minutes before it gives up.
          </div>}
        <div className="rs-modalfoot">
          <button className="rs-iconbtn" onClick={onClose}>Close</button>
          {missing.length>0 &&
            <button className="rs-iconbtn on" onClick={onRetry}>Retry the missing {missing.length===1 ? 'one' : missing.length}</button>}
        </div>
      </div>
    </div>
  );
}

export { EventPickerModal, SendReportModal };
