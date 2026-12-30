"""Extract attributed SRD 5.2.1 monster stat blocks and conservative roll hints (pp. 258–364)."""
import html
import json
import pathlib
import re
import subprocess
import sys

source = subprocess.check_output(['pdftotext', '-f', '258', '-l', '364', '-raw', sys.argv[1], '-'], text=True)
lines = [x.strip() for x in source.splitlines() if x.strip() and not re.fullmatch(r'(?:System Reference Document 5\.2\.1 \d+|\d+\s+System Reference Document 5\.2\.1)', x.strip())]
starts = [i for i, x in enumerate(lines) if re.fullmatch(r'AC (\d+)\s+Initiative ([+−-]\d+) \(\d+\)', x)]
# Poppler's XML preserves title sizes and bold-italic feature labels. The SRD
# contains a few malformed XML inline tags; read only individual text elements.
xml = subprocess.check_output(['pdftohtml', '-f', '258', '-l', '364', '-xml', '-i', '-stdout', sys.argv[1]], text=True)
fonts, headings, blocks = {}, set(), []
active = None
feature = None
def plain(value):
    return html.unescape(re.sub(r'<[^>]+>', '', value)).strip()
for line in xml.splitlines():
    f = re.search(r'<fontspec id="(\d+)" size="(\d+)"', line)
    if f:
        fonts[f[1]] = int(f[2])
    t = re.search(r'<text [^>]*font="(\d+)">(.*?)</text>', line)
    if not t:
        continue
    size, markup = fonts[t[1]], t[2]
    value = plain(markup)
    if size >= 23:
        if size > 23:
            headings.add(value)
        active = feature = None
    elif re.match(r'\s*<b>CR\s*</b>', markup):
        active = []
        blocks.append((value, active))
        feature = None
    elif active is not None:
        # Sections like Actions, Bonus Actions, Reactions and Traits.
        if size == 18 or re.fullmatch(r'(?:Traits|Actions|Bonus Actions|Reactions|Legendary Actions)', value):
            feature = None
        else:
            label = re.match(r'\s*<i><b>(.*?)</b>', re.sub(r'</b></i>\s*<i><b>', ' ', markup))
            if label and plain(label[1]):
                feature = [plain(label[1]).rstrip('.'), value]
                active.append(feature)
            elif feature is not None:
                feature[1] += ' ' + value
assert len(blocks) == len(starts) == 330

def hints(features):
    result = []
    for name, text in features:
        # The text is always available, even for complex mechanics not parsed.
        # Dice buttons are component rolls only; no target/effect adjudication.
        name = name.strip()
        if not name or len(name) > 100:
            continue
        text = re.sub(r'\s+', ' ', text.replace('−', '-').replace('–', '-'))
        attack = re.search(r'\bAttack Roll:\s*([+-]\d+)', text)
        dice = []
        for count, sides, bonus in re.findall(r'\b\d+\s*\(\s*(\d+)d(\d+)(?:\s*([+-]\s*\d+))?\s*\)', text):
            item = [int(count), int(sides), int(bonus.replace(' ', '')) if bonus else 0]
            if 1 <= item[0] <= 20 and item[1] in [4, 6, 8, 10, 12, 20, 100] and abs(item[2]) <= 100 and item not in dice:
                dice.append(item)
        resource = re.search(r'\((\d+)/Day(?:, or \d+/Day in Lair)?\)', name)
        recharge = re.search(r'\(Recharge ([4-6])(?:[-–]6)?\)', name)
        entry = {'name': name}
        if attack and -100 <= int(attack[1]) <= 100:
            entry['attack'] = int(attack[1])
        if dice:
            entry['dice'] = dice
        if resource and 1 <= int(resource[1]) <= 20:
            entry['limit'] = int(resource[1])
        if recharge:
            entry['limit'] = 1
            entry['recharge'] = int(recharge[1])
        if len(entry) > 1:
            result.append(entry)
    return result

rows = []
for pos, i in enumerate(starts):
    ac, initiative = re.fullmatch(r'AC (\d+)\s+Initiative ([+−-]\d+) \(\d+\)', lines[i]).groups()
    hp = re.match(r'HP (\d+)', lines[i+1])[1]
    stop = starts[pos+1]-2 if pos+1 < len(starts) else len(lines)
    while stop > i and lines[stop-1] in headings:
        stop -= 1
    end = next(j for j in range(i+2, stop) if lines[j].startswith('CR '))
    cr, a, b = re.match(r'CR (\S+) \((?:XP ([\d,]+)|([\d,]+) XP)', lines[end]).groups()
    # Independently align the formatted feature data with the raw CR record.
    assert re.sub(r'\s+', '', blocks[pos][0]) == re.sub(r'\s+', '', lines[end]), (lines[i-2], blocks[pos][0], lines[end])
    xp = a or b
    stats = '\n'.join(lines[i:stop])
    features = hints(blocks[pos][1])
    legendary = re.search(r'Legendary Action Uses:\s*(\d+)', stats)
    if legendary:
        features.append({'name': 'Legendary action uses (base)', 'limit': int(legendary[1])})
    rows.append(dict(name=lines[i-2], kind=lines[i-1], ac=int(ac), hp=int(hp), initiative=int(initiative.replace('−', '-')), cr=cr, xp=int(xp.strip(',').replace(',', '')), stats=stats, features=features))
assert len(rows) == len({r['name'] for r in rows}) == 330
root = pathlib.Path(__file__).resolve().parents[1]
dest = root/'web/reference/srd-creatures.json'
dest.parent.mkdir(parents=True, exist_ok=True)
dest.write_text(json.dumps(sorted(rows, key=lambda r: r['name'].casefold()), ensure_ascii=False, separators=(',', ':'))+'\n')
names = sorted(r['name'] for r in rows)
rust = root/'crates/rules/src/creature_names.rs'
rust.write_text("""//! Generated canonical names from the attributed SRD index.
const fn ranges<const N: usize>(names: &[&str; N]) -> [(u16, u16); N] {
    let mut result = [(0, 0); N];
    let mut offset = 0usize;
    let mut i = 0;
    while i < N {
        let end = offset + names[i].len();
        assert!(end <= u16::MAX as usize);
        result[i] = (offset as u16, end as u16);
        offset = end;
        i += 1;
    }
    result
}
macro_rules! names {
    ($($name:literal),+ $(,)?) => {
        const TEXT: &str = concat!($($name),+);
        const RANGES: &[(u16, u16)] = &ranges(&[$($name),+]);
    };
}
names!(
""" + "".join("    " + json.dumps(name, ensure_ascii=False) + ",\n" for name in names) + """);
pub(crate) fn contains(name: &str) -> bool {
    RANGES
        .binary_search_by(|&(start, end)| TEXT[usize::from(start)..usize::from(end)].cmp(name))
        .is_ok()
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn indexed_names_round_trip() {
        assert_eq!(ranges(std::hint::black_box(&["é", "abc", ""])), [(0,2),(2,5),(5,5)]);
        assert_eq!(RANGES.len(), 330);
        for &(start, end) in RANGES {
            assert!(contains(&TEXT[usize::from(start)..usize::from(end)]));
        }
        for missing in ["", "Abolep", "aboleth", "Aboleth ", "ZZZZ"] {
            assert!(!contains(missing));
        }
    }
}
""")
subprocess.run(['rustfmt','--edition','2024',str(rust)],check=True)
