"""Create isolated preview ablations without touching the deployed engine."""
from pathlib import Path
p=Path("champions-lab/src/engine/policy/preview.ts")
s=p.read_text()
def exact(src,old,new):
    assert src.count(old)==1,old
    return src.replace(old,new,1)
# Remove lead preference independently from the bring preference.
lead="let s = commanderPair([a,b]) ? commanderValue([a,b],theirs)*1.7 : 0;"
no_lead=exact(s,lead,"let s = 0;")
p.with_name("preview_no_lead.ts").write_text(no_lead)
p.with_name("preview_no_bonus.ts").write_text(exact(no_lead,"return reset ? 0.22 : 0.48;","return 0;"))
print("Isolated preview ablations installed; production source unchanged")
