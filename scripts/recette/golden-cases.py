#!/usr/bin/env python3
"""Compile reviewed Markdown test data. Never execute steps or treat them as permissions."""
import collections
import json
import os
from pathlib import Path
import re
import sys
import tempfile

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

STATES = ('active', 'pending_env', 'roadmap', 'retired')
TIERS = ('P0-smoke', 'P1-money-sec', 'P2-e2e', 'P3-deep')


def cells(line):
    return [s.strip().replace(r'\|', '|') for s in re.split(r'(?<!\\)\|', line[1:-1])]


def compile_suite(src):
    ledger = src.with_name('cases-golden-retired.txt')
    retired = set()
    if ledger.exists():
        for line in ledger.read_text(encoding='utf8').splitlines():
            if line and not line.startswith('#'):
                key, reason = line.split('\t', 1)
                if key in retired or not reason.strip():
                    raise ValueError(f'Invalid retirement: {key}')
                retired.add(key)
    rows = {}
    phase = None
    header = []
    for n, line in enumerate(src.read_text(encoding='utf8').splitlines(), 1):
        if not line.startswith('|'):
            header = []
            if line.startswith('#'):
                section = re.fullmatch(r'#{2,3} Phase ([A-Z0-9]+) · (.+)', line)
                phase, title = section.groups() if section else (None, None)
            continue
        if not phase or not line.endswith('|'):
            raise ValueError(f'Invalid table at line {n}')
        values = cells(line)
        if not header:
            header = values
            if len(set(header)) != len(header) or not {'ID', 'Étape', 'Attendu', 'Qui'} <= set(header):
                raise ValueError(f'Invalid header at line {n}')
            continue
        if len(values) != len(header):
            raise ValueError(f'Column count at line {n}')
        if all(re.fullmatch(r':?-+:?', v) for v in values):
            continue
        row = dict(zip(header, values))
        key, who = row['ID'], row['Qui']
        if key in rows or not re.fullmatch(phase + r'\.\d+[a-z]?', key):
            raise ValueError(f'Duplicate or misplaced ID {key}')
        if who not in RUNNER:
            raise ValueError(f'{key}: invalid Qui')
        state = row.get('Lifecycle', 'active')
        tier = row.get('Tier', 'P2-e2e')
        if src.name == 'golden-source.md' and not {'Lifecycle','Tier'} <= set(header):
            raise ValueError(f'{key}: missing lifecycle or tier')
        if state not in STATES or tier not in TIERS or (state == 'retired') != (key in retired):
            raise ValueError(f'{key}: invalid tier, lifecycle or retirement')
        if not row['Étape'] or not row['Attendu'] or (state == 'active' and (who == 'ABSENT' or re.search(r'\[(ATTENTE|À CONSTRUIRE)\]', row['Étape']))):
            raise ValueError(f'{key}: incomplete or unavailable')
        if state == 'active' and re.search(r'\[(ATTENTE|À CONSTRUIRE)\]|Retirée? (le|au) |Ne pas jouer', row['Attendu'], re.I):
            raise ValueError(f'{key}: non-executable expectation')
        case = dict(id=key, phase=phase, phase_title=title, step=row['Étape'], expect=row['Attendu'],
                    who=who, runner=RUNNER[who], lifecycle=state, tier=tier, skills=SKILLS.get(phase, []))
        for column, field in [('À regarder', 'look'), ('Source', 'origin'), ('Package', 'package'), ('Proposal', 'proposal'), ('Condition', 'condition')]:
            if row.get(column):
                case[field] = row[column]
        rows[key] = case
    if not rows or retired - rows.keys():
        raise ValueError('Empty suite or unknown retirement')
    history = src.with_name('golden-legacy-map.json')
    if history.exists():
        required = set(json.loads(history.read_text(encoding='utf8'))['archive_ids'])
        if required - rows.keys():
            raise ValueError('G-LOSS: missing archive IDs')
    active = [r for r in rows.values() if r['lifecycle'] == 'active']
    backlog = [r for r in rows.values() if r['lifecycle'] != 'active']
    return dict(source=src.name, title='Kybernos / Kaby acceptance', schema=2, count=len(active),
                total=len(rows), retired=len(retired), counts=dict(collections.Counter(r['lifecycle'] for r in rows.values())),
                cases=active, backlog=backlog)


def main(src, dst):
    suite = compile_suite(src)
    if dst.exists():
        previous = json.loads(dst.read_text(encoding='utf8'))
        rows = {r['id']: r for r in suite['cases'] + suite['backlog']}
        old = previous['cases'] + previous.get('backlog', [])
        lost = {r['id'] for r in old} - rows.keys()
        if lost:
            raise ValueError(f'G-LOSS: {len(lost)} missing IDs; first: {sorted(lost)[:5]}')
        for item in old:
            key = item['id']
            if key.startswith(('K.', 'M.')) and rows[key]['step'] != item['step']:
                raise ValueError(f'G-LOSS: review positional ID {key} before replacing the suite')
    data = json.dumps(suite, ensure_ascii=False, indent=1) + '\n'
    with tempfile.NamedTemporaryFile('w', encoding='utf8', dir=dst.parent, delete=False) as tmp:
        tmp.write(data)
    os.replace(tmp.name, dst)
    print(suite['total'], suite['counts'])


if __name__ == '__main__':
    main(Path(sys.argv[1]), Path(sys.argv[2]))
