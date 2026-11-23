import sys,re
from pathlib import Path
src=Path(sys.argv[1]).read_text(encoding='utf-8'); out=Path(sys.argv[2])
lines=src.split('\n'); i=0; n=0
while i<len(lines):
    m=re.match(r'^## FILE: (\S+)\s*$',lines[i])
    if m:
        j=i+1
        while not lines[j].startswith('~~~~'): j+=1
        k=j+1
        while lines[k].strip()!='~~~~': k+=1
        p=out/m.group(1); assert '..' not in m.group(1)
        p.parent.mkdir(parents=True,exist_ok=True)
        p.write_text('\n'.join(lines[j+1:k])+'\n',encoding='utf-8'); n+=1; i=k
    i+=1
print(n,'files')
