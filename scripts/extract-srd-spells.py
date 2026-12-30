"""Generate attributed spell index from official CC BY 4.0 SRD 5.2.1, pages 33–82.
No descriptions or non-SRD content. Run with the exact PDF linked in NOTICE.md.
"""
import collections,json,pathlib,re,subprocess,sys
source=subprocess.check_output(['pdftotext','-f','33','-l','82','-raw',sys.argv[1],'-'],text=True)
entries=collections.defaultdict(list);cls=None;level=None
for line in source.splitlines():
 line=line.strip()
 if m:=re.fullmatch(r'(Bard|Cleric|Druid|Paladin|Ranger|Sorcerer|Warlock|Wizard) Spell List',line):cls=m[1];level=None
 elif m:=re.fullmatch(r'(?:Cantrips \(Level (0) (\w+) Spells\)|Level ([1-9]) (\w+) Spells)',line):level=int(m[1] or m[3]);cls=m[2] or m[4]
 elif cls and level is not None and (m:=re.fullmatch(r'(.+?) (Abjuration|Conjuration|Divination|Enchantment|Evocation|Illusion|Necromancy|Transmutation) (—|[CRM](?:,\s*[CRM])*)',line)):entries[m[1]].append((cls,level,m[2],m[3]))
counts=collections.Counter(row[0] for rows in entries.values() for row in rows)
assert counts=={'Bard':129,'Cleric':109,'Druid':124,'Paladin':38,'Ranger':48,'Sorcerer':137,'Warlock':72,'Wizard':216}
assert len(entries)==337
lines=['//! Generated SRD 5.2.1 spell index. CC BY 4.0; see NOTICE.md.','use super::SpellDef;','use crate::Class;', '''macro_rules! spell {
    (name: $name:literal, level: $level:literal, school: $school:literal, concentration: $concentration:literal, ritual: $ritual:literal, material: $material:literal, classes: $classes:expr $(,)?) => {
        SpellDef {
            name: $name, level: $level, concentration: $concentration, ritual: $ritual,
            #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
            classes: $classes,
            #[cfg(all(target_arch = "wasm32", feature = "web-catalog-assets"))]
            classes_mask: super::class_mask($classes),
            #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
            school: $school,
            #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
            material: $material,
        }
    };
}''','pub static SPELLS:&[SpellDef]=&[']
for name,rows in sorted(entries.items(),key=lambda x:x[0].casefold()):
 assert len(set(r[1:] for r in rows))==1 and len(set(r[0] for r in rows))==len(rows),name
 _,level,school,flags=rows[0]
 quote=lambda s:json.dumps(s,ensure_ascii=False)
 classes=', '.join('Class::'+r[0] for r in rows)
 lines.append(f'spell! {{ name: {quote(name)}, level: {level}, school: {quote(school)}, concentration: {str("C" in flags).lower()}, ritual: {str("R" in flags).lower()}, material: {str("M" in flags).lower()}, classes: &[{classes}] }},')
lines.append('];')
path=pathlib.Path(__file__).resolve().parents[1]/'crates/rules/src/spellcasting/catalog.rs'
path.parent.mkdir(exist_ok=True);path.write_text('\n'.join(lines)+'\n')
subprocess.run(['rustfmt','--edition','2024',str(path)],check=True)
