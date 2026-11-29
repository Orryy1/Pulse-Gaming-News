"""Build an offline narration and footage review from a Pulse longform asset manifest."""
import argparse
import hashlib
import html
import json
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit


def source_link(asset, offset):
    url = asset.get("sourceUrl") or ""
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        return ""
    seconds = float(asset.get("startSeconds") or 0) + offset
    if parts.hostname in ("www.youtube.com", "youtube.com", "youtu.be"):
        query = dict(parse_qsl(parts.query))
        query["t"] = str(max(0, int(seconds)))
        url = urlunsplit(parts._replace(query=urlencode(query)))
    return f'<a target="_blank" rel="noopener noreferrer" href="{html.escape(url, quote=True)}">Open source</a>'


def build(manifest, title):
    raw = manifest.read_bytes()
    assets = json.loads(raw)
    plan = assets["longPlan"]
    fps = plan["fps"]
    clip_files = assets.get("longPlanVisualInputs", {}).get("files")
    clips_by_file = {clip["file"]: clip for clip in assets["clips"]}
    rows = []
    esc = html.escape
    for n, shot in enumerate(plan["shots"]):
        start, end = shot["start"] / fps, shot["end"] / fps
        words = " ".join(w["text"] for w in assets["words"] if start <= w["start"] < end)
        media = shot["media"]
        group = {"clip": "clips", "image": "images"}.get(media["type"])
        if group == "clips" and clip_files is not None:
            asset = clips_by_file.get(clip_files[media["index"]], {})
        else:
            asset = assets[group][media["index"]] if group else {}
        label = asset.get("label") or asset.get("file") or media["type"]
        reason = asset.get("reason") or ""
        weak = "scene index:" in reason.lower() and "(confidence 0.3)" in reason
        source = source_link(asset, media.get("from", 0) / fps)
        rows.append(f'<article data-weak="{int(weak)}"><header>Shot {n+1} · {start:.2f}–{end:.2f}s</header>'
                    f'<p>{esc(words) or "No spoken words start here."}</p><b>{esc(label)}</b> {source}'
                    f'<details><summary>Selection evidence</summary>{esc(reason) or "No recorded reason."}</details>'
                    f'<label>Editorial decision <select><option>Unreviewed</option><option>Keep</option>'
                    f'<option>Replace</option><option>Check rights</option></select></label>'
                    f'<label>Correction or replacement source <input></label></article>')
    digest = hashlib.sha256(raw).hexdigest()
    return TEMPLATE.replace("{{KEY}}", digest).replace("{{COUNT}}", str(len(rows))).replace(
        "{{TITLE}}", esc(title)).replace("{{ROWS}}", "\n".join(rows))


TEMPLATE = """<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>{{TITLE}}</title><style>*{box-sizing:border-box}body{margin:36px auto;padding:0 20px;max-width:880px;background:#101919;color:#e9f1ed;font:17px/1.5 system-ui}header,summary,a{color:#a7e1ca}article{padding:20px 0;border-bottom:1px solid #506362}p{font-size:20px}label{display:block;margin:10px 0}button,select,input{padding:7px;font:inherit}input{width:min(400px,100%)}button{cursor:pointer}</style>
<h1>{{TITLE}}</h1><p>{{COUNT}} planned shots. Times refer to the shot plan. Source links open the recorded asset. Check the final export separately.</p>
<label>Show <select id="filter"><option>All shots</option><option>Low-confidence selections</option><option>Marked for replacement</option></select></label>
<button id="save">Export editorial decisions</button> <span role="status" id="status"></span>
<main>{{ROWS}}</main><script>
const key='pulse-shot-review-{{KEY}}';
const cards=[...document.querySelectorAll('article')];
const statusEl=document.querySelector('#status');
const filter=document.querySelector('#filter');
const state=()=>cards.map((el,i)=>({shot:i+1,decision:el.querySelector('select').value,note:el.querySelector('input').value}));
function refresh(){for(const el of cards)el.hidden=(filter.selectedIndex===1&&el.dataset.weak!=='1')||(filter.selectedIndex===2&&el.querySelector('select').value!=='Replace')}
try{const saved=JSON.parse(localStorage.getItem(key)||'[]');for(const s of saved){const el=cards[s.shot-1];if(el){el.querySelector('select').value=s.decision;el.querySelector('input').value=s.note}}}catch{statusEl.textContent='Use Export to keep a copy of your decisions.'}
document.querySelector('main').addEventListener('input',()=>{try{localStorage.setItem(key,JSON.stringify(state()));statusEl.textContent='Saved on this device.'}catch{statusEl.textContent='Export to save your decisions.'}refresh()});
filter.onchange=refresh;
document.querySelector('#save').onclick=()=>{const a=document.createElement('a');const url=URL.createObjectURL(new Blob([JSON.stringify({manifest:'{{KEY}}',shots:state()},null,2)],{type:'application/json'}));a.href=url;a.download='pulse-editorial-decisions.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
</script></html>"""


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--title", default="Pulse shot review")
    args = parser.parse_args()
    args.output.write_text(build(args.manifest, args.title), encoding="utf-8")
