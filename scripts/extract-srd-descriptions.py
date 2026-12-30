"""Extract spell descriptions from official CC BY 4.0 SRD 5.2.1 PDF, pp 107–175.
Preserves source line breaks, strips PDF page headers. No non-SRD content.
"""
import re,json,pathlib,subprocess,sys
root=pathlib.Path(__file__).resolve().parents[1]
names=set(re.findall(r'name: "([^"]+)"',(root/'crates/rules/src/spellcasting/catalog.rs').read_text()))
lines=subprocess.check_output(['pdftotext','-raw','-f','107','-l','176',sys.argv[1],'-'],text=True).splitlines()
headers=[]
for i,line in enumerate(lines[:-1]):
 if line in names and re.match(r'(Level [1-9] |(?:Abjuration|Conjuration|Divination|Enchantment|Evocation|Illusion|Necromancy|Transmutation) Cantrip)',lines[i+1]):headers.append((i,line))
assert len(headers)==len(names)==337 and {n for _,n in headers}==names
end=next(i for i,l in enumerate(lines) if l=='Rules Glossary')
result={}
for i,(start,name) in enumerate(headers):
 stop=headers[i+1][0] if i+1<len(headers) else end
 raw=[l for l in lines[start+1:stop] if not re.match(r'^(?:System Reference Document 5\.2\.1 \d+|\d+\s+System Reference Document 5\.2\.1)$',l.strip())]
 text='\n'.join(raw).strip()
 assert 'Casting Time:' in text and 'Range:' in text and ('Components:' in text or 'Component:' in text) and 'Duration:' in text,name
 result[name]=text
# PDF page 131 stores the left-column stat block after the right-column
# Fireball text, and page 132 stores Find the Path's final sentence early.
# Rejoin the verified source fragments without losing the printed stat block.
stat_marker="\nOtherworldly Steed\n"
fireball,steed=result["Fireball"].split(stat_marker)
ending="face a choice of paths along the way there, you know\nwhich path is the most direct."
assert result["Find Steed"].endswith("\n"+ending)
assert result["Find the Path"].endswith("Whenever you")
result["Fireball"]=fireball
result["Find Steed"]=result["Find Steed"].removesuffix("\n"+ending)+stat_marker+steed
result["Find the Path"]+="\n"+ending
path=root/'web/reference/srd-spells.json';path.parent.mkdir(parents=True,exist_ok=True)
path.write_text(json.dumps({'source':'SRD 5.2.1, CC BY 4.0, pp. 107–175','spells':result},ensure_ascii=False,separators=(',',':'))+'\n')
