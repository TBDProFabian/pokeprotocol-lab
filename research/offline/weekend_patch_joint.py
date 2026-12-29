"""Fail-closed repair for the exact two-Mega/no-bench joint-pruning defect.

This touches the heuristic only, before a choice is submitted to Showdown.
Re-expand the already legal per-slot choices if pruning eliminated every legal
joint; score them with the same evaluator. Do not issue default/pass or relax
native evidence rules. No battle rules or turn resolution are modified.
"""
import hashlib
import json
from pathlib import Path

SOURCE=Path('champions-lab/src/engine/policy/heuristic.ts')
MANIFEST=Path('reports/offline/discovery/joint-repair.json')
OLD='\t\tconst joints = jointActions(model.view, pruned);'
NEW='''\t\tlet joints = jointActions(model.view, pruned);
\t\t// POKEPROTOCOL_JOINT_PRUNING_V1: if independent top-k pruning removed
\t\t// every legal joint (e.g. both slots keep only Mega actions), expand the
\t\t// original enumerated legal actions before any native submission.
\t\tif (!joints.length) joints = jointActions(model.view, perSlot);
\t\tif (!joints.length) throw new Error('no legal joint from complete action enumeration');'''

def transform(text):
    if text.count(OLD)!=1:
        raise ValueError('pinned joint-pruning anchor changed')
    return text.replace(OLD,NEW,1)

def main():
    raw=SOURCE.read_bytes()
    updated=transform(raw.decode()).encode()
    SOURCE.write_bytes(updated)
    MANIFEST.parent.mkdir(parents=True,exist_ok=True)
    record=dict(repair='joint-pruning-v1',scope='heuristic only; preserve native legality and original scoring',
                before=hashlib.sha256(raw).hexdigest(),after=hashlib.sha256(updated).hexdigest())
    with MANIFEST.open('x') as out:
        json.dump(record,out,sort_keys=True)
    print(json.dumps(record,sort_keys=True))
if __name__=='__main__':
    main()
