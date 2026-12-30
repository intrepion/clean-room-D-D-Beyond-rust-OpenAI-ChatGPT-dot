"""Extract attributed SRD 5.2.1 creature combat statistics, pp. 258–364."""
import json,pathlib,re,subprocess,sys
source=subprocess.check_output(['pdftotext','-f','258','-l','364','-raw',sys.argv[1],'-'],text=True)
lines=[x.strip() for x in source.splitlines() if x.strip() and not re.fullmatch(r'(?:System Reference Document 5\.2\.1 \d+|\d+\s+System Reference Document 5\.2\.1)',x.strip())]
starts=[i for i,x in enumerate(lines) if re.fullmatch(r'AC (\d+)\s+Initiative ([+−-]\d+) \(\d+\)',x)]
rows=[]
for pos,i in enumerate(starts):
    ac,initiative=re.fullmatch(r'AC (\d+)\s+Initiative ([+−-]\d+) \(\d+\)',lines[i]).groups()
    hp=re.match(r'HP (\d+)',lines[i+1])[1]
    end=next(j for j in range(i+2,starts[pos+1] if pos+1<len(starts) else len(lines)) if lines[j].startswith('CR '))
    cr,a,b=re.match(r'CR (\S+) \((?:XP ([\d,]+)|([\d,]+) XP)',lines[end]).groups()
    xp=a or b
    rows.append(dict(name=lines[i-2],kind=lines[i-1],ac=int(ac),hp=int(hp),initiative=int(initiative.replace('−','-')),cr=cr,xp=int(xp.strip(',').replace(',','')),stats='\n'.join(lines[i:end+1])))
assert len(rows)==len({r['name'] for r in rows})==330
dest=pathlib.Path(__file__).resolve().parents[1]/'web/public/reference/srd-creatures.json'
dest.write_text(json.dumps(sorted(rows,key=lambda r:r['name'].casefold()),ensure_ascii=False,separators=(',',':'))+'\n')

# Canonical names for validated portable creature bookmarks.
names = sorted(r['name'] for r in rows)
rust = pathlib.Path(__file__).resolve().parents[1] / 'crates/rules/src/creature_names.rs'
rust.write_text("//! Generated canonical names from the attributed SRD index.\n" +
                "pub const CREATURE_NAMES: &[&str] = &[\n" +
                "".join("    " + json.dumps(name, ensure_ascii=False) + ",\n" for name in names) + "];\n")
