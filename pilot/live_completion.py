"""Normalize a single untrusted non-stream chat completion into safe DSH SSE."""
import json
import re

from deepinfra_preflight import INPUT, OUTPUT
from shared_chat import TOOL

# Only confirmations of preparation, never a claim of sending or downloading.
_READY = re.compile(
    r'(?:(?:Le|Votre) )?(?:rapport|fichier|document)(?: CSV)?(?: privé)? '
    r'(?:(?:est )?(?:prêt(?: à être (?:consulté|téléchargé))?|disponible|téléchargeable)'
    r'|(?:a été |est )?(?:préparé|généré|créé)(?: et est maintenant disponible)?)'
    r'[.!]?', re.IGNORECASE)


def normalize(reply, followup: bool, model: str):
    """Return (SSE bytes, prompt tokens, completion tokens), never raw errors."""
    try:
        return _validate(reply, followup, model)
    except (AttributeError, IndexError, KeyError, TypeError, ValueError, RecursionError, PermissionError):
        raise PermissionError('live completion rejected') from None


def _validate(reply, followup, model):
    if (type(followup) is not bool or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}', model)
            or reply['model'] != model or reply['object'] != 'chat.completion'
            or not isinstance(reply['choices'], list)):
        raise PermissionError()
    choice, = reply['choices']
    message = choice['message']
    if (type(choice['index']) is not int or choice['index'] != 0 or message['role'] != 'assistant'
            or message.get('function_call') is not None or message.get('refusal')):
        raise PermissionError()
    usage = {k: reply['usage'][k] for k in ('prompt_tokens', 'completion_tokens', 'total_tokens')}
    prompt, completion = usage['prompt_tokens'], usage['completion_tokens']
    if (any(type(n) is not int for n in usage.values()) or not 1 <= prompt <= INPUT
            or not 1 <= completion <= OUTPUT or usage['total_tokens'] != prompt + completion):
        raise PermissionError()
    reason, content = choice['finish_reason'], message.get('content')
    if followup:
        if (reason != 'stop' or message.get('tool_calls') not in (None, [])
                or len(content) > 80 or not _READY.fullmatch(content)):
            raise PermissionError()
        delta = dict(role='assistant', content=content)
    else:
        if reason != 'tool_calls' or content not in (None, '') or not isinstance(message['tool_calls'], list):
            raise PermissionError()
        call, = message['tool_calls']
        fn = call['function']
        if (call['type'] != 'function' or fn['name'] != TOOL or call['id'] == 'call_synthetic'
                or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_-]{0,79}', call['id'])
                or not isinstance(fn['arguments'], str) or json.loads(fn['arguments']) != {}):
            raise PermissionError()
        delta = dict(role='assistant', tool_calls=[dict(index=0, type='function', id=call['id'],
                     function=dict(name=TOOL, arguments='{}'))])
    # Never relay arbitrary fields, reasoning or provider metadata.
    base = dict(id='chatcmpl-pilot', object='chat.completion.chunk', created=0, model=model)
    chunks = [dict(base, choices=[dict(index=0, delta=delta, finish_reason=None)]),
              dict(base, choices=[dict(index=0, delta={}, finish_reason=reason)]),
              dict(base, choices=[], usage=usage)]
    data = b''.join(b'data: ' + json.dumps(chunk, ensure_ascii=False).encode() + b'\n\n' for chunk in chunks)
    return data + b'data: [DONE]\n\n', prompt, completion
