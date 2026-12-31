"""Conservative screen for voluntary double switches before the first move."""
import json, sys
from collections import Counter
from pathlib import Path

stats=Counter()
for game in json.loads(Path(sys.argv[1]).read_text()):
    side=game['side']
    seen=set()
    turn=0
    for line in game['events']:
        _,kind,*args=line.split('|')
        if kind=='turn':
            turn=int(args[0])
            incoming={}
            before=True
            targets=set()
            continue
        if not turn:
            continue
        if kind=='switch' and before and args[0].startswith(side):
            incoming[args[0]]=args[1]
        if kind=='move':
            if before and len(incoming)==2:
                stats['double switches']+=1
                targets=set(incoming)
            before=False
            if not args[0].startswith(side):
                last=(args[1],args[2] if len(args)>2 else '')
                seen.add((turn,args[1]))
            else:
                last=None
        if kind=='faint' and args[0] in targets:
            stats['incoming fainted']+=1
            targets.remove(args[0])
            if last and last[1]==args[0] and (turn-1,last[0]) in seen:
                stats['previous turn move repeated into fainted target']+=1
                print(game['name'],game['seed'],turn,last)
print(stats)
