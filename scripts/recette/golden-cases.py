#!/usr/bin/env python3
"""Turn the golden-source recette doc (exported as Markdown) into docs/recette/cases-golden.json.

The doc is the source: https://claude.ai/artifact/6sSS8ssec6tc8Uv3ReZTtg . Never edit the JSON by hand.
  python3 -I scripts/recette/golden-cases.py <export.md> docs/recette/cases-golden.json
"""
import json
import os, re, sys, datetime, tempfile

SKILLS = {
    '0': ['recette-kybernos'], 'A': ['chasse-bugs-ui', 'ux-bug-hunter', 'webapp-testing'], 'B': ['recette-kybernos'],
    'C': ['dsh-update-recette'], 'D': ['recette-kybernos', 'preuve-parcours-ui'], 'E': ['recette-kybernos'], 'F': ['recette-kybernos'],
    'G': ['recette-kybernos', 'break-ui'], 'H': ['dsh-local-recette', 'dsh-update-recette', 'chasse-bugs-ui'], 'I': ['recette-kybernos'],
    'J': ['recette-kybernos'], 'K': ['dsh-update-recette', 'dsh-local-recette', 'plugin-bug-hunter'], 'L': ['recette-kybernos', 'chasse-bugs-ui'],
    'M': ['ux-bug-hunter', 'ui-homogeneity-audit', 'chasse-bugs-ui'], 'N': ['recette-kybernos'], 'O': ['recette-kybernos', 'preuve-parcours-ui'],
    'P': ['recette-kybernos'], 'Q': ['recette-kybernos'], 'R': ['recette-kybernos'], 'S': ['recette-kybernos', 'preuve-parcours-ui'],
    'T': ['recette-kybernos', 'plugin-bug-hunter'], 'U': ['recette-kybernos'], 'V': ['dsh-update-recette', 'dsh-local-recette'], 'W': ['recette-kybernos'],
    'X': ['recette-kybernos', 'preuve-parcours-ui'], 'Y': ['recette-kybernos', 'break-ui'], 'Z': ['recette-kybernos', 'chasse-bugs-ui', 'webapp-testing'],
}
RUNNER = {'AUTO': 'agent', 'MILED': 'owner', 'PROD-LECTURE': 'prod-read', 'ABSENT': 'absent'}


def cells(line):
    return [x.strip() for x in re.split(r'(?<!\\)\|', line.strip()[1:].removesuffix('|'))]


def retired(path):
    """Ids retired from the suite: the golden source keeps them, the generated file skips them."""
    try:
        lines = open(path, encoding='utf-8').read().splitlines()
    except FileNotFoundError:
        return set()
    return {l.split('\t')[0].strip() for l in lines if l.strip() and not l.startswith('#')}


def main(src, dst):
    md = open(src, encoding='utf-8').read()
    gone = retired(os.path.join(os.path.dirname(dst), 'cases-golden-retired.txt'))
    cases, phase, title, k, m = [], None, None, 0, 0
    header = []
    lines = md.splitlines()
    for i, line in enumerate(lines):
        if not line.startswith('|'):
            header = []
        # The golden source writes its phases as `### Phase X · title` (H3); older copies used H2.
        # Accept both, and end a phase at any heading of the same depth or shallower.
        h = re.match(r'^#{2,3} Phase ([0-9A-Z]+) · (.*)', line)
        if h:
            phase, title = h.group(1), h.group(2)
            continue
        if re.match(r'^#{1,3} ', line):
            phase = None
            continue
        if not phase or not line.startswith('|'):
            continue
        c = cells(line)
        if all(re.fullmatch(r':?-+:?', v) for v in c):
            continue
        if i+1 < len(lines) and re.match(r'^\|\s*:?-+', lines[i+1]):
            header = c
            continue
        explicit = re.fullmatch(r'[0-9A-Z]+\.\d+[a-z]?', c[0])
        if explicit:
            if len(c) != len(header) or header.count('Qui') != 1 or len(c) < 4:
                raise ValueError(f'{c[0]}: ambiguous columns at line {i+1}')
            row = dict(zip(header, c))
            d = {'id': c[0], 'step': row['Étape'], 'expect': row.get('Résultat attendu') or row.get('Attendu'), 'who': row['Qui']}
            if not d['expect']:
                raise ValueError(f'{c[0]}: missing expected result')
            if 'À regarder' in row:
                d['look'] = row['À regarder']
            cases.append(d)
        elif phase == 'K' and header[:2] == ['Famille', 'Plugin'] and len(c) >= 4:
            k += 1
            cases.append({'id': f'K.{k}', 'step': f'Plugin {c[1]} ({c[0]}) : contrôle de base puis test propre : {c[2]}',
                          'expect': 'Contrôle de base OK et test propre OK', 'also': c[3], 'who': 'ABSENT' if c[3] == 'ABSENT' else 'AUTO'})
        elif phase == 'M' and header[:2] == ['Groupe', 'Page'] and len(c) >= 3:
            m += 1
            cases.append({'id': f'M.{m}', 'step': f'Settings › {c[1]} ({c[0]}) : grille des 10 points, FR et EN, 1440 et 375 px, clair et sombre',
                          'expect': 'Note sur 10, aides tronquées listées avec leur texte complet attendu', 'look': c[2], 'who': 'AUTO'})
        else:
            continue
        cases[-1]['phase'], cases[-1]['phase_title'] = phase, title
    skipped = [c for c in cases if c['id'] in gone]
    cases = [c for c in cases if c['id'] not in gone]
    for c in cases:
        c['skills'] = SKILLS.get(c['phase'], [])
        if c['who'] not in RUNNER:
            raise ValueError(f"{c['id']}: invalid Qui")
        c['runner'] = RUNNER[c['who']]
    ids = [c['id'] for c in cases]
    if not ids or len(ids) != len(set(ids)):
        raise ValueError('empty suite or duplicate step id')
    if os.path.exists(dst):
        with open(dst, encoding='utf-8') as previous:
            old = json.load(previous)['cases']
        lost = {item['id'] for item in old} - set(ids) - gone
        if lost:
            raise ValueError(f'G-LOSS: {len(lost)} missing IDs; first: {sorted(lost)[:5]}')
        steps = {item['id']: item['step'] for item in cases + skipped}
        for item in old:
            key = item['id']
            if key.startswith(('K.', 'M.')) and key in steps and steps[key] != item['step']:
                raise ValueError(f'G-LOSS: review positional ID {key} before replacing the suite')
    out = {'source': 'https://claude.ai/artifact/6sSS8ssec6tc8Uv3ReZTtg', 'title': 'Recette complète Kybernos / Kaby (golden source)',
           'generated': datetime.date.today().isoformat(),
           'rule': 'Generated from the golden-source doc; never edit by hand. Step ids never change. Regenerate after each doc update.',
           'count': len(cases), 'retired': len(skipped), 'cases': cases}
    with tempfile.NamedTemporaryFile('w', encoding='utf-8', dir=os.path.dirname(os.path.abspath(dst)), delete=False) as tmp:
        json.dump(out, tmp, ensure_ascii=False, indent=1)
    os.replace(tmp.name, dst)
    print(len(cases), 'cases ->', dst, '(%d retired)' % len(skipped))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
