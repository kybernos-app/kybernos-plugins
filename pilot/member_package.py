"""Build the guest supervisor layer offline. Never execute the supplied site adapter."""
import ast
import io
import os
import stat
import tarfile
from pathlib import Path

from member_entry import FILES, FLAGS, MAX_BYTES, ROOT

SOURCE = Path(__file__).resolve().parent
ADAPTER = 'business_bindings.py'
UNIT = 'kybernos-business.service'


def source(path):
    with os.fdopen(os.open(path, FLAGS | os.O_NONBLOCK), 'rb') as stream:
        info = os.fstat(stream.fileno())
        if (not stat.S_ISREG(info.st_mode) or info.st_uid not in (0, os.geteuid()) or
                info.st_mode & 0o022 or info.st_nlink != 1 or not 0 < info.st_size <= MAX_BYTES):
            raise ValueError('unsafe source')
        data = stream.read(MAX_BYTES + 1)
        if len(data) != info.st_size:
            raise ValueError('source changed')
        return data


def layer(adapter):
    """Return a deterministic uncompressed tar for a trusted, offline image builder."""
    if Path(adapter).name != ADAPTER:
        raise ValueError('site adapter required')
    result = io.BytesIO()
    with tarfile.open(fileobj=result, mode='w', format=tarfile.USTAR_FORMAT) as archive:
        for name in (*FILES, UNIT):
            data = source(adapter if name == ADAPTER else SOURCE / name)
            if name != UNIT:
                tree = ast.parse(data, filename=name)
                compile(tree, name, 'exec')
                if name == ADAPTER and not any(isinstance(n, ast.FunctionDef) and n.name == 'bindings'
                                               for n in tree.body):
                    raise ValueError('bindings required')
            parent = 'etc/systemd/system' if name == UNIT else str(ROOT.relative_to('/'))
            item = tarfile.TarInfo(f'{parent}/{name}')
            item.size, item.mode = len(data), 0o644
            archive.addfile(item, io.BytesIO(data))
    return result.getvalue()


if __name__ == '__main__':
    import sys
    try:
        if len(sys.argv) != 3 or not sys.flags.dont_write_bytecode:
            raise ValueError()
        payload = layer(sys.argv[1])
        with open(sys.argv[2], 'xb', opener=lambda path, flags: os.open(path, flags, 0o600)) as output:
            output.write(payload)
    except Exception:
        sys.exit('Guest layer refused; verify adapter, inputs and new output path.')
