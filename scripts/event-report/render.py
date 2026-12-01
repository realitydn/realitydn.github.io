"""Renders the event report as one self-contained HTML page per language.

Three panels behind a tab bar (this week, the last 30 days, all time). With JavaScript
off the panels simply stack, so every figure is in the HTML for readers and crawlers.
Charts are SVG with their numbers also written out in text. The only scripting is the
tab bar and the Day/Night toggle.

Styling: the REALITY Year 2 tokens (assets/reality-tokens.css, rev 6.10.26, from the
reality-brand skill) plus assets/report.css. Reading surfaces are cream tickets in both
themes; the page, headings and navigation are the theme's ink or paper.
"""

import html
import json
import re
from datetime import date
from pathlib import Path

from report import BUCKETS, DOW
from strings import STRINGS, t

HERE = Path(__file__).parent
SITE = 'https://realitydn.com'
VIEWS = ('week', 'month', 'all')
DEFAULT_VIEW = 'month'

DAY_CLASS = {'Monday': 'd-mon', 'Tuesday': 'd-tue', 'Wednesday': 'd-wed', 'Thursday': 'd-thu',
             'Friday': 'd-fri', 'Saturday': 'd-sat', 'Sunday': 'd-sun'}


def _asset(name):
    return (HERE / 'assets' / name).read_text(encoding='utf-8')


def tokens_css():
    css = re.sub(r'/\*.*?\*/', '', _asset('reality-tokens.css'), flags=re.S)
    return re.sub(r'\n\s*\n+', '\n', css).strip()


def wordmark():
    svg = re.sub(r'<!--.*?-->', '', _asset('reality-wordmark.svg'), flags=re.S)
    svg = re.sub(r'\s*\n\s*', '\n', svg).strip()
    svg = svg.replace('#0d0905', 'currentColor').replace('#0D0905', 'currentColor')
    return svg.replace('role="img" aria-label="REALITY"', 'aria-hidden="true" focusable="false"', 1)


def esc(s):
    return html.escape(str(s), quote=True)


class Page:
    def __init__(self, p, loc, urls):
        self.p, self.loc, self.urls = p, loc, urls
        self.S = STRINGS[loc]
        self.groups = {m['key']: m['group'] for m in p['mix']}

    def _(self, key, **kw):
        return t(self.loc, key, **kw)

    # formatting -------------------------------------------------------
    def n(self, v):
        s = f'{v:,}' if isinstance(v, int) else f'{v:,.1f}'.rstrip('0').rstrip('.')
        if self.loc == 'vi':
            s = s.replace(',', '\0').replace('.', ',').replace('\0', '.')
        return s

    def pct(self, v):
        s = f'{v:+.0f}%'
        return s.replace('-', '−')

    @staticmethod
    def dmy(iso):
        d = date.fromisoformat(iso)
        return f'{d.day}.{d.month}.{str(d.year)[2:]}'

    @staticmethod
    def dm(iso):
        d = date.fromisoformat(iso)
        return f'{d.day}.{d.month}'

    def month(self, d):
        return f"{self.S['months_short'][d.month - 1]} ’{str(d.year)[2:]}"

    def mlabel(self, ym):
        return self.month(date(int(ym[:4]), int(ym[5:7]), 1))

    def name(self, c):
        return c['name'][self.loc]

    def group(self, key):
        g = self.groups[key]
        if self.loc == 'vi':
            return g.get('nameViLong', g['nameVi'])
        return g.get('nameLong', g['name'])

    def runs(self, n):
        return self._('times_one') if n == 1 else self._('times', n=self.n(n))

    # pieces -----------------------------------------------------------
    def section(self, ident, title, note, body):
        note_html = f'<p class="s-note">{note}</p>' if note else ''
        return (f'<section class="section" id="{ident}" aria-labelledby="{ident}-h">\n'
                f'<h2 id="{ident}-h">{esc(title)}</h2>\n<div class="s-rule"></div>\n'
                f'{note_html}\n{body}\n</section>')

    def series_ticket(self, c, facts, size='tk-sm'):
        tag, href = ('a', f' href="{esc(c["url"])}"') if c.get('url') else ('div', '')
        lines = ''.join(f'<span class="st-fact">{f}</span>' for f in facts if f)
        return (f'<{tag} class="tk {size} st" data-cat="{c["group"]}"{href}>'
                f'<span class="st-cat"><i class="mk"></i>{esc(self.group(c["group"]))}</span>'
                f'<span class="st-name">{esc(self.name(c))}</span>{lines}</{tag}>')

    def series_link(self, c):
        name = esc(self.name(c))
        return f'<a href="{esc(c["url"])}">{name}</a>' if c.get('url') else name

    # charts -----------------------------------------------------------
    def line_chart(self, roll, span, window_start=None, height_cls=''):
        xs = [date.fromisoformat(d) for d, _v in roll]
        ys = [v for _d, v in roll]
        top = max(ys) or 1
        step = next(s for s in (5, 10, 25, 50, 100, 250) if top / s <= 5)
        hi = (top // step + 1) * step
        t0, t1 = xs[0], xs[-1]
        days = max((t1 - t0).days, 1)
        W, H = 1000, 300

        def px(d):
            return (d - t0).days / days * W

        def py(v):
            return H - v / hi * H

        pts = ' '.join(f'{px(d):.1f},{py(v):.1f}' for d, v in zip(xs, ys))
        grid = ''.join(f'<line x1="0" y1="{py(v):.1f}" x2="{W}" y2="{py(v):.1f}" class="gl"/>'
                       for v in range(step, hi + 1, step))
        ylab = ''.join(f'<span class="ylab" style="top:{py(v) / H * 100:.2f}%">{self.n(v)}</span>'
                       for v in range(step, hi, step))
        months, cur = [], date(t0.year, t0.month, 1)
        while cur <= t1:
            if cur > t0 and cur.month in (1, 4, 7, 10):
                minor = ' xlab-q' if cur.month in (4, 10) else ''  # hidden on a narrow phone
                months.append(f'<span class="xlab{minor}" style="left:{px(cur) / W * 100:.2f}%">'
                              f'{esc(self.month(cur))}</span>')
            cur = date(cur.year + (cur.month == 12), cur.month % 12 + 1, 1)
        win = ''
        if window_start:
            win = (f'<span class="win" style="left:{px(date.fromisoformat(window_start)) / W * 100:.2f}%">'
                   f'<span class="vh">{esc(self._("line_key_window"))}</span></span>')
        alt = self._('growth_alt', span=span, n0=ys[0], d0=self.dmy(roll[0][0]),
                     n1=ys[-1], d1=self.dmy(roll[-1][0]))
        svg = (f'<svg class="line" viewBox="0 0 {W} {H}" preserveAspectRatio="none" aria-hidden="true">'
               f'{grid}<polygon class="area" points="0,{H} {pts} {W},{H}"/>'
               f'<polyline class="ln" points="{pts}"/></svg>')
        now = (f'<span class="now" style="left:{px(xs[-1]) / W * 100:.2f}%;top:{py(ys[-1]) / H * 100:.2f}%">'
               f'<span class="now-n">{self.n(ys[-1])}</span></span>')
        return (f'<figure class="tk tk-lg chart" role="img" aria-label="{esc(alt)}">'
                f'<div class="plot {height_cls}">{svg}{ylab}{win}{now}</div>'
                f'<div class="xaxis">{"".join(months)}</div></figure>')

    @staticmethod
    def mini_line(values):
        if not values or max(values) == 0:
            return ''
        hi, W, H = max(values), 300, 40
        step = W / max(len(values) - 1, 1)
        pts = ' '.join(f'{i * step:.1f},{H - v / hi * (H - 4) - 2:.1f}' for i, v in enumerate(values))
        return (f'<svg class="mini" viewBox="0 0 {W} {H}" preserveAspectRatio="none" aria-hidden="true">'
                f'<polyline points="{pts}"/></svg>')

    def trend(self, values, months, title):
        """A small line with its own scale; the first and last values are also written out."""
        if len(values) < 2:
            return ''
        hi, lo = max(values), min(values)
        rng = max(hi - lo, 1)
        W, H = 300, 90
        step = W / (len(values) - 1)

        def py(v):
            return 6 + (H - 12) * (1 - (v - lo) / rng)

        pts = ' '.join(f'{i * step:.1f},{py(v):.1f}' for i, v in enumerate(values))
        alt = self._('trend_alt', title=title, first=f'{values[0]}%', m0=self.mlabel(months[0]),
                     last=f'{values[-1]}%', m1=self.mlabel(months[-1]))
        return (f'<figure class="trend" role="img" aria-label="{esc(alt)}"><div class="tplot">'
                f'<svg viewBox="0 0 {W} {H}" preserveAspectRatio="none" aria-hidden="true">'
                f'<line x1="0" y1="{py(hi):.1f}" x2="{W}" y2="{py(hi):.1f}" class="gl"/>'
                f'<line x1="0" y1="{py(lo):.1f}" x2="{W}" y2="{py(lo):.1f}" class="gl"/>'
                f'<polyline class="ln" points="{pts}"/></svg>'
                f'<span class="ylab" style="top:{py(hi) / H * 100:.1f}%">{hi}%</span>'
                f'<span class="ylab" style="top:{py(lo) / H * 100:.1f}%">{lo}%</span></div>'
                f'<div class="taxis"><span>{esc(self.mlabel(months[0]))}</span>'
                f'<span>{esc(self.mlabel(months[-1]))}</span></div></figure>')

    # panels -----------------------------------------------------------
    def headline(self, key):
        v = self.p['views'][key]
        unit = self._('unit_' + key)
        chips = ''
        for label, base, d in ((self._('vs_prev_' + key), v['previous'], v['vs_previous']),
                               (self._('vs_year_' + key), v['year_ago'], v['vs_year_ago']),
                               (self._('vs_base_' + key), v['baseline'], v['vs_baseline'])):
            if d is None:
                delta = '<span class="cd-n">—</span>'
            elif round(d) == 0:
                delta = '<span class="cd-n">±0%</span>'
            else:
                up = d >= 0
                delta = (f'<span class="cd-g {"up" if up else "down"}" aria-hidden="true">'
                         f'{"▲" if up else "▼"}</span><span class="vh">{self._("up" if up else "down")}</span>'
                         f'<span class="cd-n">{self.pct(d)}</span>')
            chips += (f'<div class="tk tk-sm chip"><dd class="chip-d">{delta}</dd>'
                      f'<dt class="chip-l">{esc(label)}</dt>'
                      f'<dd class="chip-b">{esc(self._("chip_base", n=self.n(base)))}</dd></div>')
        count = self.n(v['count'])
        return f'''<div class="headline-block">
  <p class="big-line"><span class="big" data-val="{count}">{count}</span>
  <span class="big-unit">{unit}</span></p>
  <p class="span">{self.dm(v['start'])} – {self.dmy(v['end'])} · {esc(self._('distinct_series_n', n=v['distinct']))}</p>
  <dl class="chips">{chips}</dl>
</div>'''

    def headline_all(self):
        p = self.p
        total = self.n(p['total'])
        rows = [
            (self.n(p['series']), self._('stat_series')),
            (self.n(p['months_count']), self._('stat_months')),
            (self.n(round(p['per_week90'])), self._('stat_week90')),
            (self.n(p['running']), self._('stat_running')),
            (self.n(p['repeated']), self._('stat_repeated')),
            (self.n(p['one_offs']), self._('stat_once')),
        ]
        cells = ''.join(f'<div class="tk tk-sm stat"><dt class="stat-l">{esc(l)}</dt>'
                        f'<dd class="stat-n">{v}</dd></div>' for v, l in rows)
        return f'''<div class="headline-block">
  <p class="big-line"><span class="big" data-val="{total}">{total}</span>
  <span class="big-unit">{self._('unit_all')}</span></p>
  <p class="span">{self.dmy(p['opened'])} – {self.dmy(p['cutoff'])} · {esc(self._('weeks_n', n=self.n(p['weeks'])))}</p>
  <dl class="stats">{cells}</dl>
</div>'''

    def line(self, key, ident):
        if key == 'all':
            roll, span, start, note = self.p['rolling'], 30, None, 'line_note_all'
        else:
            v = self.p['views'][key]
            roll, span, start, note = v['rolling'], v['span'], v['start'], 'line_note_' + key
        if key == 'week':
            read = self._('line_read_week', n=self.n(roll[-1][1]), d=self.dmy(roll[-1][0]))
        else:
            read = self._('growth_read', d0=self.dmy(roll[0][0]), n0=self.n(roll[0][1]),
                          d1=self.dmy(roll[-1][0]), n1=self.n(roll[-1][1]))
        body = self.line_chart(roll, span, start) + f'<p class="s-read">{esc(read)}</p>'
        return self.section(ident, self._('growth_title'), esc(self._(note)), body)

    def agenda(self):
        days = self.p['week']
        cols = ''
        for d in days:
            items = ''.join(
                f'<li data-cat="{c["group"]}"><span class="ag-t">{esc(c["time"] or "—")}</span>'
                f'<i class="mk"></i><span>{esc(self.name(c))}</span></li>' for c in d['events'])
            cols += (f'<div class="tk tk-sm ag {DAY_CLASS[d["dow"]]}"><h3 class="ag-h"><i class="dot"></i>'
                     f'{esc(self.S["days_short"][d["dow"]])} {self.dm(d["date"])}'
                     f'<span class="ag-n">{len(d["events"])}</span></h3><ul>{items}</ul></div>')
        return self.section('week-agenda', self._('agenda_title'), esc(self._('agenda_note')),
                            f'<div class="agenda">{cols}</div>')

    def mix(self, key, ident, thin_at):
        rows = self.p['views'][key]['mix']
        out = ''
        for r in rows:
            idx, cnt = r['index'], r['count']
            if not idx or not cnt:
                bar, label, cls = '', self._('mix_none'), 'thin'
            else:
                dev = max(-100, min(100, idx - 100))
                side = 'over' if dev >= 0 else 'under'
                bar = f'<span class="ix-bar ix-{side}" style="width:{abs(dev) / 2:.1f}%"></span>'
                label, cls = str(idx), ('thin' if cnt < thin_at else '')
            out += (f'<div class="ix-row" data-cat="{r["key"]}"><div class="ix-name"><i class="mk"></i>'
                    f'{esc(self.group(r["key"]))}</div><div class="ix-count">{cnt}</div>'
                    f'<div class="ix-track">{bar}</div><div class="ix-idx {cls}">{label}</div></div>')
        ranked = [r for r in rows if r['index'] and r['count'] >= thin_at]
        read = ''
        if len(ranked) >= 2:
            over = max(ranked, key=lambda r: r['index'])
            under = min(ranked, key=lambda r: r['index'])
            read = self._('mix_read', over=self.group(over['key']), over_n=over['index'],
                          under=self.group(under['key']), under_n=under['index'])
            absent = [self.group(r['key']) for r in rows if r['count'] == 0 and r['key'] != 'other']
            if absent:
                read += self._('mix_read_absent', list=', '.join(absent))
            read = f'<p class="s-read">{esc(read)}</p>'
        head = (f'<div class="ix-head"><div>{esc(self._("mix_col_cat"))}</div>'
                f'<div>{esc(self._("mix_col_events"))}</div><div class="ix-scale">'
                f'<span>{esc(self._("mix_scale_half"))}</span><span>{esc(self._("mix_scale_normal"))}</span>'
                f'<span>{esc(self._("mix_scale_double"))}</span></div><div>{esc(self._("mix_col_index"))}</div></div>')
        body = f'<div class="tk tk-lg ix">{head}{out}</div>{read}'
        return self.section(ident, self._('mix_title'), esc(self._('mix_note', n=thin_at)), body)

    def movement(self, key, ident):
        v = self.p['views'][key]
        empty = self._('move_empty_week' if key == 'week' else 'move_empty_month')

        def col(title, note, items):
            inner = (f'<ul class="mv-list">{"".join(items)}</ul>' if items
                     else f'<p class="mv-empty">{esc(empty)}</p>')
            return (f'<div class="tk tk-sm mv-col"><h3>{esc(title)}</h3>'
                    f'<p class="mv-note">{esc(note)}</p>{inner}</div>')

        debut = [f'<li data-cat="{c["group"]}"><i class="mk"></i><span class="mv-name">{self.series_link(c)}</span>'
                 f'<span class="mv-meta">{esc(self._("move_first", d=self.dm(c["first"]), runs=self.runs(c["runs"])))}</span></li>'
                 for c in v['debut']]
        ret = [f'<li data-cat="{c["group"]}"><i class="mk"></i><span class="mv-name">{self.series_link(c)}</span>'
               f'<span class="mv-meta">{esc(self._("move_away", d=c["away"], runs=self.runs(c["runs"])))}</span></li>'
               for c in v['returning']]
        body = (f'<div class="mv">{col(self._("move_debut"), self._("move_debut_note"), debut)}'
                f'{col(self._("move_return"), self._("move_return_note"), ret)}</div>')
        return self.section(ident, self._('move_title'), None, body)

    def bars(self, items):
        peak = max((c['runs'] for c in items), default=1)
        return '<div class="tk tk-lg tp">' + ''.join(
            f'<div class="tp-row" data-cat="{c["group"]}"><div class="tp-name"><i class="mk"></i>'
            f'{self.series_link(c)}</div><div class="tp-track"><span style="width:{c["runs"] / peak * 100:.0f}%">'
            f'</span></div><div class="tp-n">{self.n(c["runs"])}</div></div>' for c in items) + '</div>'

    def grid(self, grid, top, ident, title, note, caption, open_call):
        peak = max(max(v.values()) for v in grid.values()) or 1
        name_at = max(3, round(peak * 0.12))
        head = ''.join(f'<th scope="col" class="{DAY_CLASS[d]}"><i class="dot"></i>'
                       f'<abbr title="{esc(self.S["days"][d])}">{esc(self.S["days_short"][d])}</abbr></th>'
                       for d in DOW)
        rows = ''
        for b in BUCKETS:
            cells = ''
            for d in DOW:
                n = grid[d][b]
                if not n:
                    label = f'<span class="g-open">{esc(self._("open_label"))}</span>' if open_call else ''
                    cells += f'<td class="{DAY_CLASS[d]}{" open" if open_call else ""}">{label}</td>'
                    continue
                shade = 14 + n / peak * 46
                lead = top[d][b]
                lead_html = (f'<span class="g-top">{esc(self.name(lead))}</span>'
                             if lead and n >= name_at else '')
                cells += (f'<td class="{DAY_CLASS[d]}" style="--shade:{shade:.0f}%">'
                          f'<span class="g-n">{self.n(n)}</span>{lead_html}</td>')
            rows += (f'<tr><th scope="row" class="band">{esc(self._("band_" + b))}'
                     f'<span class="band-h">{esc(self._("band_hours_" + b))}</span></th>{cells}</tr>')
        body = (f'<div class="tk tk-lg grid-wrap"><table class="slots">'
                f'<caption class="vh">{esc(caption)}</caption>'
                f'<thead><tr><td></td>{head}</tr></thead><tbody>{rows}</tbody></table></div>')
        if open_call:
            home = '/vn/' if self.loc == 'vi' else '/'
            slots = self.p['open_slots']
            if slots:
                chips = ''.join(f'<li class="{DAY_CLASS[d]}"><i class="dot"></i>{esc(self.S["days_short"][d])} · '
                                f'{esc(self._("band_" + b).lower())}</li>' for d, b in slots)
                inner = f'<p>{esc(self._("open_body"))}</p><ul class="chips-open">{chips}</ul>'
            else:
                inner = f'<p>{esc(self._("open_none"))}</p>'
            body += (f'<aside class="tk tk-lg opencall" aria-labelledby="{ident}-open">'
                     f'<h3 id="{ident}-open">{esc(self._("open_title"))}</h3>{inner}'
                     f'<a class="btn action" href="{home}#proposal">{esc(self._("open_cta"))}</a></aside>')
        return self.section(ident, title, esc(note), body)

    def regulars(self):
        regs = self.p['regulars']
        out = ''
        for d in DOW:
            day = [r for r in regs if r['dow'] == d]
            if not day:
                continue
            cards = ''.join(self.series_ticket(r, [
                ' · '.join(x for x in (self._('cadence_' + r['cadence']), r['time']) if x),
                ' · '.join((self._('since', d=self.dmy(r['first'])), self.runs(r['runs']))),
            ]) for r in day)
            out += (f'<div class="day {DAY_CLASS[d]}"><h3 class="day-h"><i class="dot"></i>'
                    f'{esc(self.S["days"][d])}</h3><div class="st-grid">{cards}</div></div>')
        return self.section('regulars', self._('regulars_title'),
                            esc(self._('regulars_note', n=len(regs))), out)

    def categories(self):
        p = self.p
        total = p['total'] or 1
        live = [m for m in p['mix'] if m['events']]
        bar = ''.join(f'<span class="seg" data-cat="{m["key"]}" style="flex:{m["events"]} 1 0"></span>'
                      for m in live)
        cards = ''
        for c in p['cat_panels']:
            share = round(c['events'] / total * 100)
            tops = ''.join(f'<li><span>{self.series_link(s)}</span><span class="cm-n">{self.n(s["runs"])}</span></li>'
                           for s in c['top'])
            facts = ''.join(f'<div><dd class="cf-n">{v}</dd><dt class="cf-l">{esc(self._(k))}</dt></div>' for v, k in (
                (self.n(c['last30']), 'cat_last30'), (c['index'] if c['index'] else '—', 'cat_index'),
                (self.n(c['distinct']), 'cat_distinct'), (self.n(c['once']), 'cat_once')))
            cards += f'''<article class="tk tk-sm cm" data-cat="{c['key']}">
  <h3 class="tk-top"><span>{esc(self.group(c['key']))}</span><span>{esc(self._('mix_share', p=share if share else '<1'))}</span></h3>
  <div class="cm-body"><p class="cm-count">{self.n(c['events'])}</p>{self.mini_line(c['monthly'])}
  <dl class="cf">{facts}</dl><ul class="cm-top">{tops}</ul></div>
</article>'''
        body = (f'<div class="tk tk-sm mixbar" role="img" aria-label="{esc(self._("mix_alt", total=self.n(p["total"])))}">{bar}</div>'
                f'<div class="cm-grid">{cards}</div>')
        return self.section('categories', self._('cat_title'), esc(self._('cat_note')), body)

    def structure(self):
        s = self.p['structure']
        months = s['months']
        if not months:
            return ''
        churn, conc, surv = s['churn'], s['conc'], s['surv']
        latest = months[-1]
        cm = [m for m in months if m in churn]
        bars = ''
        for m in cm:
            vet, deb = churn[m]['veteran_pct'], churn[m]['debut_pct']
            bars += (f'<div class="sb" title="{esc(self.mlabel(m))}"><span class="sb-deb" style="height:{deb}%"></span>'
                     f'<span class="sb-vet" style="height:{vet}%"></span></div>')
        axis = ''.join(f'<span>{esc(self.S["months_short"][int(m[5:7]) - 1][:1] if len(cm) > 12 else self.mlabel(m))}</span>'
                       for m in cm)
        churn_card = f'''<article class="tk tk-sm card card-wide">
  <h3>{esc(self._('churn_title'))}</h3><p class="card-note">{esc(self._('churn_note'))}</p>
  <div class="legend"><span><i class="lg-deb"></i>{esc(self._('churn_legend_debut'))}</span>
  <span><i class="lg-mid"></i>{esc(self._('churn_legend_mid'))}</span>
  <span><i class="lg-vet"></i>{esc(self._('churn_legend_vet'))}</span></div>
  <div class="stack" aria-hidden="true">{bars}</div><div class="m-axis" aria-hidden="true">{axis}</div>
  <p class="card-read">{esc(self._('churn_read', vet=churn[latest]['veteran_pct'], deb=churn[latest]['debut_pct'], month=self.mlabel(latest)))}</p>
</article>''' if latest in churn else ''
        conc_m = [m for m in months if m in conc]
        conc_v = [conc[m]['top_share'] for m in conc_m]
        conc_card = f'''<article class="tk tk-sm card">
  <h3>{esc(self._('conc_title'))}</h3><p class="card-note">{esc(self._('conc_note'))}</p>
  {self.trend(conc_v, conc_m, self._('conc_title'))}
  <dl class="cs"><div><dd class="cs-n">{conc_v[-1]}%</dd><dt class="cs-l">{esc(self._('conc_now', month=self.mlabel(conc_m[-1])))}</dt></div>
  <div><dd class="cs-n">{conc_v[0]}%</dd><dt class="cs-l">{esc(self._('conc_start'))}</dt></div>
  <div><dd class="cs-n">{conc[conc_m[-1]]['distinct']}</dd><dt class="cs-l">{esc(self._('conc_distinct', month=self.mlabel(conc_m[-1])))}</dt></div></dl>
</article>''' if len(conc_m) >= 2 else ''
        surv_m = sorted(surv)
        surv_v = [surv[m]['rate'] for m in surv_m]
        surv_card = f'''<article class="tk tk-sm card">
  <h3>{esc(self._('surv_title'))}</h3><p class="card-note">{esc(self._('surv_note'))}</p>
  {self.trend(surv_v, surv_m, self._('surv_title'))}
  <dl class="cs"><div><dd class="cs-n">{round(sum(surv_v) / len(surv_v))}%</dd><dt class="cs-l">{esc(self._('surv_avg'))}</dt></div>
  <div><dd class="cs-n">{sum(surv[m]['debuts'] for m in surv_m)}</dd><dt class="cs-l">{esc(self._('surv_judged'))}</dt></div>
  <div><dd class="cs-n">{sum(surv[m]['survived'] for m in surv_m)}</dd><dt class="cs-l">{esc(self._('surv_kept'))}</dt></div></dl>
</article>''' if len(surv_m) >= 2 else ''
        body = f'<div class="struct">{churn_card}{conc_card}{surv_card}</div>'
        return self.section('structure', self._('struct_title'), esc(self._('struct_note')), body)

    def method(self):
        m = self.p['method']
        rows = [(self._('method_period'), f"{self.dmy(m['start'])} – {self.dmy(m['end'])}"),
                (self._('method_raw'), self.n(m['raw'])), (self._('method_excluded'), self.n(m['excluded'])),
                (self._('method_dupes'), self.n(m['dupes'])), (self._('method_unique'), self.n(m['unique'])),
                (self._('method_series'), self.n(m['series'])), (self._('method_recurring'), self.n(m['recurring']))]
        table = ('<table class="appendix">' + ''.join(
            f'<tr><th scope="row">{esc(k)}</th><td>{esc(v)}</td></tr>' for k, v in rows) + '</table>')
        body = f'<div class="tk tk-sm method"><p>{esc(self._("method_note"))}</p>{table}</div>'
        return self.section('method', self._('method_title'), None, body)

    def panels(self):
        p = self.p
        return {
            'week': '\n'.join([
                self.headline('week'), self.agenda(), self.line('week', 'week-line'),
                self.mix('week', 'week-mix', 4), self.movement('week', 'week-new')]),
            'month': '\n'.join([
                self.headline('month'), self.line('month', 'month-line'),
                self.mix('month', 'month-mix', 8), self.movement('month', 'month-new'),
                self.section('month-top', self._('top_title'), esc(self._('top_note')),
                             self.bars(p['views']['month']['top'])),
                self.grid(p['grid'], p['grid_top'], 'month-grid', self._('when_title'),
                          self._('when_note'), self._('when_caption'), True)]),
            'all': '\n'.join([
                self.headline_all(), self.line('all', 'all-line'), self.regulars(), self.categories(),
                self.grid(p['grid_all'], p['grid_all_top'], 'all-grid', self._('grid_title_all'),
                          self._('grid_note_all'), self._('grid_caption_all'), False),
                self.structure(),
                self.section('most-run', self._('most_title'), esc(self._('most_note')),
                             self.bars(p['most_run_25'])),
                self.method()]),
        }

    # page -------------------------------------------------------------
    def jsonld(self, title, desc):
        p, url = self.p, self.urls[self.loc]
        data = {'@context': 'https://schema.org', '@graph': [
            {'@type': 'WebPage', '@id': url + '#page', 'url': url, 'name': title,
             'description': desc, 'inLanguage': self.S['html_lang'], 'dateModified': p['cutoff'],
             'isPartOf': {'@id': SITE + '/#website'}, 'about': {'@id': SITE + '/#business'},
             'mainEntity': {'@id': self.urls['stats'] + '#dataset'}},
            {'@type': 'Dataset', '@id': self.urls['stats'] + '#dataset',
             'name': self._('dataset_name'), 'description': self._('dataset_description'),
             'url': url, 'inLanguage': self.S['html_lang'], 'isAccessibleForFree': True,
             'creator': {'@id': SITE + '/#business'}, 'dateModified': p['cutoff'],
             'temporalCoverage': f"{p['opened']}/{p['cutoff']}",
             'spatialCoverage': {'@type': 'Place', 'name': 'REALITY, 86 Mai Thúc Lân, Đà Nẵng'},
             'variableMeasured': ['events held', 'events in the last 30 days', 'series running',
                                  'events by category'],
             'distribution': [{'@type': 'DataDownload', 'encodingFormat': 'application/json',
                               'contentUrl': self.urls['stats']}]},
        ]}
        return json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')

    def render(self):
        p, loc = self.p, self.loc
        total = self.n(p['total'])
        title = self._('doc_title', total=total, opened=self.dmy(p['opened']))
        desc = self._('meta_description', total=total, opened=self.dmy(p['opened']),
                      last30=self.n(p['last30']), series=self.n(p['series']))
        lead = self._('lead_every' if p['active_days'] >= 30 else 'lead', opened=self.dmy(p['opened']),
                      total=total, last30=self.n(p['last30']), active_days=p['active_days'],
                      series=self.n(p['series']), running=p['running'])
        url = self.urls[loc]
        home = '/vn/' if loc == 'vi' else '/'
        names = {'en': 'English', 'vi': 'Tiếng Việt'}
        paths = {'en': '/event-report/', 'vi': '/event-report/vn/'}
        langs = ''.join(
            f'<span class="lang is-on" aria-current="page">{names[c]}</span>' if c == loc else
            f'<a class="lang" href="{paths[c]}" hreflang="{c}" lang="{c}">{names[c]}</a>'
            for c in ('en', 'vi'))
        tabs = ''.join(
            f'<button class="tab{" is-on" if k == DEFAULT_VIEW else ""}" role="tab" id="tab-{k}" '
            f'aria-controls="view-{k}" aria-selected="{"true" if k == DEFAULT_VIEW else "false"}" '
            f'data-view="{k}" type="button">{esc(self._("tab_" + k))}</button>' for k in VIEWS)
        panels = self.panels()
        views = ''.join(
            f'<div class="view" id="view-{k}" data-view="{k}" role="tabpanel" aria-labelledby="tab-{k}">'
            f'<h2 class="vh">{esc(self._("tab_" + k))}</h2>{panels[k]}</div>' for k in VIEWS)
        # The site's build (scripts/site-bar.mjs, from PR #29) injects the shared top bar and
        # hides this page's own header by selector: `.masthead .top-row`, `.masthead
        # .wordmark-row` and `#theme-toggle`. Keep those names, or the page shows two headers.
        return f'''<!DOCTYPE html>
<html lang="{self.S['html_lang']}" data-theme="light">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{esc(title)}</title>
<meta name="description" content="{esc(desc)}">
<link rel="canonical" href="{url}">
<link rel="alternate" hreflang="en" href="{self.urls['en']}">
<link rel="alternate" hreflang="vi" href="{self.urls['vi']}">
<link rel="alternate" hreflang="x-default" href="{self.urls['en']}">
<link rel="alternate" type="application/json" href="{self.urls['stats']}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="REALITY">
<meta property="og:url" content="{url}">
<meta property="og:title" content="{esc(self._('og_title'))}">
<meta property="og:description" content="{esc(desc)}">
<meta property="og:image" content="{SITE}/images/og-card.png">
<meta property="og:locale" content="{'vi_VN' if loc == 'vi' else 'en_US'}">
<link rel="icon" href="/favicon.svg?v=ink-square" type="image/svg+xml">
<link rel="icon" href="/favicon.ico?v=ink-square" sizes="any">
<meta name="theme-color" content="#fffbf1">
<script>
(function(){{var r=document.documentElement;r.className+=' js';try{{var t=localStorage.getItem('reality-theme');
if(!t&&window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches)t='dark';
if(t==='dark'){{r.setAttribute('data-theme','dark');
var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content','#0a0703');}}}}catch(e){{}}}})();
</script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@100;200;500;600;700;800&family=Montserrat+Alternates:wght@600&family=Space+Grotesk:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
{tokens_css()}
{_asset('report.css')}
</style>
<script type="application/ld+json">{self.jsonld(title, desc)}</script>
</head>
<body>
<button class="theme-toggle" id="theme-toggle" type="button"
 data-to-dark="{esc(self._('to_dark'))}" data-to-light="{esc(self._('to_light'))}"
 aria-label="{esc(self._('to_dark'))}" title="{esc(self._('to_dark'))}">{ICON_MOON}{ICON_SUN}</button>
<div class="wrap">
<header class="masthead">
  <div class="top-row">
    <a class="wordmark-box" href="{home}" aria-label="{esc(self._('home_label'))}">{wordmark()}</a>
    <nav class="langs" aria-label="{esc(self._('lang_label'))}">{langs}</nav>
  </div>
  <p class="kicker">{esc(self._('kicker'))}</p>
  <h1 class="vh">{esc(title)}</h1>
  <p class="lead">{esc(lead)}</p>
  <div class="tabs" role="tablist" aria-label="{esc(self._('tabs_label'))}">{tabs}</div>
</header>
<main>
{views}
</main>
<footer class="footer">
  <p class="f-addr">86 Mai Thúc Lân, Đà Nẵng · <a href="{home}">realitydn.com</a></p>
  <p class="f-meta">{esc(self._('footer_method'))}</p>
  <p class="f-meta">{esc(self._('footer_updated', d=self.dmy(p['cutoff'])))}
  <a href="/event-report/stats.json" type="application/json">{esc(self._('footer_data'))}</a></p>
</footer>
</div>
<script>{JS}</script>
</body>
</html>
'''


def page(p, loc, urls):
    return Page(p, loc, urls).render()


ICON_MOON = ('<svg class="ti ti-moon" width="18" height="18" viewBox="0 0 24 24" fill="none" '
             'stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter" '
             'aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/></svg>')
ICON_SUN = ('<svg class="ti ti-sun" width="18" height="18" viewBox="0 0 24 24" fill="none" '
            'stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter" '
            'aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 '
            '11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4 1.4-1.4"/></svg>')

JS = """
(function(){
  var tabs=document.querySelectorAll('.tab'),views=document.querySelectorAll('.view');
  function show(name,focus,keepHash){
    tabs.forEach(function(t){
      var on=t.dataset.view===name;
      t.classList.toggle('is-on',on);t.setAttribute('aria-selected',on?'true':'false');
      t.tabIndex=on?0:-1;if(on&&focus)t.focus();
    });
    views.forEach(function(v){v.classList.toggle('is-off',v.dataset.view!==name);});
    if(!keepHash){try{history.replaceState(null,'','#'+name);}catch(e){}}
  }
  var names=['week','month','all'],start='';
  try{start=(location.hash||'').slice(1);}catch(e){}
  // A deep link to a section (#regulars) opens the panel that holds it.
  var target=start&&document.getElementById(start),inView=target&&target.closest&&target.closest('.view');
  show(names.indexOf(start)>-1?start:(inView?inView.dataset.view:'month'),false,!!inView);
  if(inView){target.scrollIntoView();}
  tabs.forEach(function(t,i){
    t.addEventListener('click',function(){show(t.dataset.view);});
    t.addEventListener('keydown',function(e){
      var d=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;
      if(d){e.preventDefault();show(names[(i+d+names.length)%names.length],true);}
    });
  });
})();
(function(){
  var root=document.documentElement,btn=document.getElementById('theme-toggle');
  var meta=document.querySelector('meta[name="theme-color"]');
  function set(mode,animate){
    if(animate){root.classList.add('theme-settling');
      setTimeout(function(){root.classList.remove('theme-settling');},700);}
    root.setAttribute('data-theme',mode);
    if(meta)meta.setAttribute('content',mode==='dark'?'#0a0703':'#fffbf1');
    var label=mode==='dark'?btn.dataset.toLight:btn.dataset.toDark;
    btn.setAttribute('aria-label',label);btn.setAttribute('title',label);
  }
  // Same key as realitydn.com, so a choice made on the site carries over.
  set(root.getAttribute('data-theme')==='dark'?'dark':'light',false);
  btn.addEventListener('click',function(){
    var mode=root.getAttribute('data-theme')==='dark'?'light':'dark';
    set(mode,true);
    try{localStorage.setItem('reality-theme',mode);}catch(e){}
  });
})();
""".strip()
