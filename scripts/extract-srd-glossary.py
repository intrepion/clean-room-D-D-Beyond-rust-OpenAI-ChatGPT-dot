"""Generate the complete SRD 5.2.1 Rules Glossary (pp. 176–191).

Use the official CC BY 4.0 PDF identified in NOTICE.md. Preserve source
wording and PDF line breaks, identify real entry headings by font/position,
and retain old independently authored quick summaries and bookmark keys.
"""
import html,json,pathlib,re,subprocess,sys,tempfile
root=pathlib.Path(__file__).resolve().parents[1]
pdf=sys.argv[1]
raw=subprocess.check_output(['pdftotext','-raw','-f','176','-l','191',pdf,'-'],text=True).split('\f')
with tempfile.TemporaryDirectory(prefix='wl-glossary-') as temp:
    path=pathlib.Path(temp)/'glossary'
    subprocess.run(['pdftohtml','-xml','-hidden','-i','-f','176','-l','191',pdf,str(path)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    xml=path.with_suffix('.xml').read_text()
fonts={int(i):int(n) for i,n in re.findall(r'<fontspec id="(\d+)" size="(\d+)"',xml)}
headings=[]
for m in re.finditer(r'<page number="(\d+)"[^>]*>(.*?)</page>',xml,re.S):
    page=int(m[1])
    for a,t in re.findall(r'<text ([^>]+)>(.*?)</text>',m[2],re.S):
        font=int(re.search(r'font="(\d+)"',a)[1])
        if fonts[font]==18:
            headings.append((page,html.unescape(re.sub('<[^>]+>','',t)).strip()))
assert len(headings)==155 and len({h for _,h in headings})==155
assert headings[0]==(176,'Ability Check') and headings[-1]==(191,'Weapon Attack')
# Page headers are not content. The two repeated table headings are printed
# after their actual entry headings; take the first exact match on that page.
lines=[]
for page,part in enumerate(raw[:16],176):
    for line in part.splitlines():
        line=line.strip()
        if line and not re.fullmatch(r'(?:System Reference Document 5\.2\.1 \d+|\d+\s+System Reference Document 5\.2\.1)',line):
            lines.append((page,line))
starts=[]
for page,heading in headings:
    i=next(i for i,(p,l) in enumerate(lines) if p==page and l==heading)
    starts.append(i)
assert starts==sorted(set(starts))
summaries=json.loads((root/'scripts/srd-rule-summaries.json').read_text())
old={r['key']:r for r in summaries}
def slug(heading):
    return re.sub(r'[^a-z0-9]+','-',heading.lower()).strip('-')
aliases={'D20 Test':'d20-checks','Death Saving Throw':'death-saves','Advantage':'advantage'}
rows=[]
for idx,(page,heading) in enumerate(headings):
    term,_,tag=heading.partition(' [')
    key=aliases.get(term,slug(term))
    end=starts[idx+1] if idx+1<len(starts) else len(lines)
    body=lines[starts[idx]+1:end]
    assert body and body[-1][0]>=page,heading
    text='\n'.join(l for p,l in body)
    quick=old.pop(key,None)
    rows.append(dict(key=key,name=quick['name'] if quick else term,text=(quick['text']+'\n\nSRD glossary:\n'+text if quick else text),term=term,category=tag.rstrip(']') if tag else 'Rule',page=page,end_page=body[-1][0]))
assert not old,old
assert len({r['key'] for r in rows})==155
by_term={r['term'].casefold():r['key'] for r in rows}
for r in rows:
    related=[]
    for link in re.findall(r'“([^”\n]+)”',r['text']):
        term=link.casefold().strip('.,')
        key=by_term.get(term) or by_term.get(term.removesuffix('s'))
        if key and key!=r['key'] and key not in related:related.append(key)
    r['related']=related
out=['//! Generated complete licensed SRD 5.2.1 glossary. See NOTICE.md.','use crate::library::Rule;','macro_rules! rule {', '''    ($key:literal, $name:literal, $text:literal, $term:literal, $category:literal, $page:literal, $end:literal, $related:expr) => {
        Rule {
            key: $key,
            #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
            name: $name,
            #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
            text: $text,
            #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
            term: $term,
            #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
            category: $category,
            #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
            page: $page,
            #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
            end_page: $end,
            #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
            related: $related,
        }
    };
}''','pub const RULES: &[Rule] = &[']
quote=lambda s:json.dumps(s,ensure_ascii=False)
for r in rows:
    args=[quote(r[k]) for k in ['key','name','text','term','category']]+[str(r['page']),str(r['end_page']),'&['+', '.join(quote(k) for k in r['related'])+']']
    out.append('    rule!('+', '.join(args)+'),')
out.append('];')
path=root/'crates/rules/src/rule_catalog.rs'
path.write_text('\n'.join(out)+'\n')
subprocess.run(['rustfmt','--edition','2024',str(path)],check=True)
(root/'web/reference/srd-glossary-index.json').write_text(json.dumps([dict(key=r['key'],term=r['term'],page=r['page'],end_page=r['end_page'],category=r['category']) for r in rows],ensure_ascii=False,separators=(',',':'))+'\n')
print(len(rows),'licensed glossary entries;',sum(len(r['related']) for r in rows),'related links')
