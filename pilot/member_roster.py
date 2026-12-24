"""Decode the untrusted SSH enrollment of one Business computer. Public keys only, no secret, file or socket here.

decode(data, computer, workspace) returns (members, keys):
  members  [{person, uid}] as accepted by member_runtime.check_members;
  keys     {person: public blob} as accepted by member_access.check_keys.
The caller gets computer and workspace from its own trusted source, never from data.
This is not an authorization: it only proves that the document is well formed and meant for this computer.
Every failure raises member_linux.Rejected('roster'), never the original error or any part of the data.
"""
import json
from base64 import b64decode, b64encode
from uuid import UUID

from member_access import KINDS, check_keys
from member_linux import Rejected, require
from member_runtime import check_members

CODE = 'roster'
LIMIT = 8192


def unique(pairs):
    result = dict(pairs)
    require(len(result) == len(pairs), CODE)
    return result


def check_identity(value):
    require(type(value) is str and str(UUID(value)) == value and UUID(value).int, CODE)


def public_blob(line):
    require(type(line) is str, CODE)
    # Exactly two fields: a comment, an option or any other whitespace is refused.
    kind, encoded = line.split(' ')
    require(kind in KINDS, CODE)
    blob = b64decode(encoded, validate=True)
    # The round trip refuses missing padding and non-zero trailing bits.
    require(b64encode(blob).decode() == encoded, CODE)
    name = kind.encode()
    require(blob.startswith(len(name).to_bytes(4, 'big') + name), CODE)
    return blob


def parse(data, computer, workspace):
    require(type(data) is bytes and len(data) <= LIMIT, CODE)
    for value in (computer, workspace):
        check_identity(value)
    # Decoded here: json.loads would also guess UTF-16 and UTF-32 from bytes.
    state = json.loads(data.decode('ascii'), object_pairs_hook=unique)
    require(type(state) is dict and set(state) == {'version', 'computer', 'workspace', 'members'}, CODE)
    # The type too, because 1 == True == 1.0.
    require(type(state['version']) is int and state['version'] == 1, CODE)
    require(state['computer'] == computer and state['workspace'] == workspace, CODE)
    rows = state['members']
    require(type(rows) is list and len(rows) == 3, CODE)
    for row in rows:
        require(type(row) is dict and set(row) == {'person', 'uid', 'publicKey'}, CODE)
    members = [{'person': row['person'], 'uid': row['uid']} for row in rows]
    check_members(members)
    require(len({computer, workspace, *(member['person'] for member in members)}) == 5, CODE)
    keys = {row['person']: public_blob(row['publicKey']) for row in rows}
    check_keys(keys)
    return members, keys


def decode(data, computer, workspace):
    try:
        return parse(data, computer, workspace)
    except Exception:
        pass
    # Raised outside the handler, so that the original error is not kept as context.
    raise Rejected(CODE)
