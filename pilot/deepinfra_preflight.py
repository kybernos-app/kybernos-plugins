"""Read public metadata only. A quote never grants permission to run inference."""
from decimal import Decimal, InvalidOperation
import json
import subprocess
import sys


MODEL = 'deepseek-ai/DeepSeek-V4.1-Flash'
CARD = 'https://api.deepinfra.com/models/' + MODEL
PLANS = 'https://kybernos-dev-server.fly.dev/v1/plans'
CAP = Decimal('0.01')
CALLS = 2 * 2  # Download and revoked-login scenarios, two completions each.
INPUT = 4096   # Planning assumption, NOT an enforced upstream token limit.
OUTPUT = 512


def public_json(url):
    if url not in (CARD, PLANS):
        raise ValueError('Unexpected public endpoint')
    # No curl profile, credentials, redirects, proxy settings or inference endpoints.
    reply = subprocess.run(['/usr/bin/curl', '-q', '--proto', '=https', '--silent',
                            '--max-time', '15', '--max-filesize', '4000000',
                            '--write-out', '\n%{http_code}', url], check=True,
                           capture_output=True, timeout=18, env={'PATH': '/usr/bin:/bin'})
    raw, status = reply.stdout.rsplit(b'\n', 1)
    if status != b'200' or len(raw) > 4000000:
        raise ValueError('Metadata unavailable')
    return json.loads(raw, parse_float=Decimal)


def quote(card, plans):
    team, = [row for row in plans['plans'] if row['key'] == 'team' and row['kind'] == 'team']
    if not any(isinstance(c['features'], list) and 'byok' in c['features'] for c in team['components']):
        raise ValueError('No published Team BYOK feature')
    if (card['model_name'] != MODEL or card['type'] != 'text-generation'
            or card['deprecated'] not in (None, False) or card['replaced_by'] is not None
            or not {'tools', 'openai'}.issubset(card['tags'])
            or card['max_output_tokens'] < OUTPUT or card['max_tokens'] < INPUT + OUTPUT):
        raise ValueError('Unexpected model or capabilities')
    price = card['pricing']
    if (price['type'] != 'tokens' or price['rate_per_input_token_cache_write'] is not None
            or price['rate_per_explicit_cache_write_token'] is not None):
        raise ValueError('Unsupported pricing')
    incoming, outgoing = price['cents_per_input_token'], price['cents_per_output_token']
    cached = price['rate_per_input_token_cached']
    for rate in (incoming, outgoing, cached):
        if type(rate) not in (Decimal, int) or not 0 <= rate <= 1:
            raise ValueError('Invalid rate')
    if not incoming or not outgoing:
        raise ValueError('Missing base rate')
    # Default tier only. Never count a promotion or a cache hit as a saving.
    total = CALLS * (INPUT * incoming + OUTPUT * outgoing) / Decimal(100)
    if total > CAP:
        raise ValueError('Scenario exceeds the entire run budget')
    return total


def main():
    try:
        total = quote(public_json(CARD), public_json(PLANS))
    except (ValueError, KeyError, TypeError, InvalidOperation, OSError, subprocess.SubprocessError):
        print('STOP: cannot validate the public pricing scenario. No inference.')
        return 2
    print(f'Estimate only: {CALLS} calls at {INPUT} input + {OUTPUT} output tokens each: '
          f'USD {total:f} before discounts; entire run cap USD {CAP}.')
    print('STOP: public data cannot prove a dedicated workspace, a single deployment '
          'or a provider-enforced total. No inference.')
    return 3


if __name__ == '__main__':
    sys.exit(main())
