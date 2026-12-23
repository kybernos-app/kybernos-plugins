"""Exercise the locked HTTP contract without ever opening a socket."""
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from email.message import Message
import json
import secrets
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

import dev_inspection as dev
from test_dev_chat import Rehearsal


class Response:
    def __init__(self, value=None, status=200, raw=None):
        self.status = status
        self.headers = Message()
        self.headers['Content-Type'] = 'application/json; charset=utf-8'
        self.raw = json.dumps(value).encode() if raw is None else raw

    def read(self, size):
        return self.raw[:size]


class Inspection(unittest.TestCase):
    def setUp(self):
        self.source = Rehearsal()
        self.binding = dev.Binding(self.source.owner, self.source.space, str(uuid4()))
        self.device = 'kyd_' + secrets.token_urlsafe(32)
        self.now = datetime.now(timezone.utc).replace(microsecond=0)
        mock = patch.object(dev, 'HTTPSConnection')
        self.connect = mock.start()
        self.addCleanup(mock.stop)
        self.conn = self.connect.return_value

    def stamp(self, **diff):
        return (self.now + timedelta(**diff)).isoformat().replace('+00:00', 'Z')

    def documents(self):
        workspaces, status, models, keys, catalog = deepcopy(self.source.data)
        del workspaces['actor']
        catalog.update(total=len(catalog['models']), next_cursor=None)
        workspaces['workspaces'][0]['created_at'] = self.stamp(days=-60)
        session = dict(current=True, kind='device', id=self.binding.device,
                       created_at=self.stamp(seconds=-10), expires_at=self.stamp(minutes=10))
        return [dict(id=self.binding.account, mfa=True), dict(sessions=[session]),
                workspaces, status, models, keys, catalog, dict(rows=[], truncated=False), deepcopy(workspaces)]

    def inspect(self, docs):
        self.conn.getresponse.side_effect = [d if isinstance(d, (Response, Exception)) else Response(d) for d in docs]
        return dev.inspect_device(self.device, self.binding)

    def denied(self, docs):
        with self.assertRaises(PermissionError) as error:
            self.inspect(docs)
        self.assertIsNone(error.exception.__context__)
        self.assertNotIn(self.device, str(error.exception))

    def test_scoped_gets_only_with_full_history_and_expiring_receipt(self):
        receipt = self.inspect(self.documents())
        self.assertEqual(receipt.pin, self.source.run.pin)
        self.assertNotIn(self.device, repr(receipt))
        self.assertEqual(self.connect.call_count, 9)
        self.assertEqual(self.conn.close.call_count, 9)
        prefix = '/v1/workspaces/' + self.binding.space + '/llm/'
        paths = ['/v1/me', '/v1/sessions', '/v1/workspaces'] + [prefix + path for path in
                 ('byok','byok/models','byok/credentials','models','usage')] + ['/v1/workspaces']
        for connection, request, path in zip(self.connect.call_args_list, self.conn.request.call_args_list, paths):
            self.assertEqual(connection.args, ('kybernos-dev-server.fly.dev',))
            self.assertTrue(0 < connection.kwargs['timeout'] <= 5)
            method, url = request.args
            self.assertEqual((method, urlsplit(url).path), ('GET', path))
            self.assertNotIn(self.device, url)
            self.assertEqual(request.kwargs['headers']['Authorization'], 'Bearer ' + self.device)
            if path.endswith('/usage'):
                self.assertEqual(parse_qs(urlsplit(url).query),
                                 {'group_by':['detail'], 'from':[self.stamp(days=-60,seconds=-1)]})
        self.assertTrue(receipt.matches(self.inspect(self.documents())))
        docs = self.documents()
        docs[5]['credentials'][0]['updated_at'] = 'another-revision'
        self.assertFalse(receipt.matches(self.inspect(docs)))
        with patch.object(dev.time, 'monotonic', return_value=receipt.observed + dev.TTL):
            self.assertFalse(receipt.matches(receipt))

    def test_no_retry_redirect_or_raw_errors(self):
        for reply in [Response(status=x) for x in (301,302,307,401,403,429,500,503)] + [
                TimeoutError(self.device), ConnectionResetError(self.device),
                Response(raw=b'{' + b' ' * dev.MAX_BYTES + b'}'), Response(raw=b'{"id":1,"id":1}')]:
            self.connect.reset_mock()
            self.denied([reply])
            self.assertEqual(self.conn.request.call_count, 1)
            self.assertEqual(self.conn.close.call_count, 1)

    def test_principal_before_workspace_reads(self):
        for index, value in [(0, dict(id=str(uuid4()), mfa=True)), (0,dict(id=self.source.owner)),
                             (1,dict(sessions=[])), (2,dict(workspaces=[]))]:
            docs = self.documents()
            docs[index] = value
            self.connect.reset_mock()
            self.denied(docs)
            self.assertEqual(self.conn.request.call_count, index + 1)
        docs = self.documents()
        docs[2]['workspaces'][0]['created_at'] = self.stamp(days=-401)
        self.denied(docs)

    def test_no_account_or_api_key_as_device(self):
        for token in ('', 'kyk_' + secrets.token_urlsafe(32), 'session', self.device + '\n'):
            with self.assertRaises(PermissionError): dev.inspect_device(token, self.binding)
        self.connect.assert_not_called()

    def test_revocation_requires_same_token_and_401_not_204(self):
        observation = self.inspect(self.documents())
        self.connect.reset_mock()
        with self.assertRaises(PermissionError): dev.confirm_revoked('kyd_' + secrets.token_urlsafe(32), observation)
        self.connect.assert_not_called()
        for status in (200,204,302,403,429,503):
            self.conn.getresponse.side_effect = [Response(status=status)]
            with self.assertRaises(PermissionError): dev.confirm_revoked(self.device, observation)
        self.conn.getresponse.side_effect = [Response(status=401)]
        self.assertIsNone(dev.confirm_revoked(self.device, observation))
        self.assertTrue(all(call.args == ('GET','/v1/me') for call in self.conn.request.call_args_list))

    def test_rejects_bool_int_confusion(self):
        for *path, field, value in (
            (0, 'mfa', 1), (1, 'sessions', 0, 'current', 1), (2, 'workspaces', 0, 'personal', 0),
            (3, 'allowed', 1), (3, 'custom_endpoints', 1), (4, 'models', 0, 'enabled', 1),
            (4, 'models', 0, 'deployments', 0, 'enabled', 1), (5, 'credentials', 0, 'usable', 1),
            (5, 'credentials', 0, 'disabled', 0), (7, 'truncated', 0),
        ):
            with self.subTest(path=path, field=field):
                docs = node = self.documents()
                for key in path:
                    node = node[key]
                node[field] = value
                self.denied(docs)

    def test_rejects_incomplete_or_foreign_team(self):
        for change in ({'id': None}, {'created_at': None}, {'role': 'member'}, {'personal': True}):
            docs = self.documents()
            team = dict(docs[2]['workspaces'][0], **change)
            docs[2], docs[8] = {'workspaces': [team]}, {'workspaces': [dict(team)]}
            self.denied(docs)

    def test_rejects_membership_drift(self):
        for change in ({'id': 'foreign-team'}, {'role': 'member'}, {'role':'admin'}):
            docs = self.documents()
            docs[8] = {'workspaces': [dict(docs[2]['workspaces'][0], **change)]}
            self.denied(docs)

    def test_rejects_stale_or_revoked_device(self):
        for change in ({'expires_at': self.stamp(seconds=-1)}, {'current': False}, {'kind': 'browser'},
                       {'created_at': self.stamp(minutes=-11)}, {'id': str(uuid4())}):
            docs = self.documents()
            docs[1]['sessions'][0].update(change)
            self.denied(docs)

    def test_rejects_deployment_substitution_and_unaccepted_catalog(self):
        for change in ({'total': 2}, {'total': True}, {'next_cursor': 'more'}):
            docs = self.documents()
            docs[6].update(change)
            self.denied(docs)
        for field in ('credential_id', 'upstream_model'):
            docs = self.documents()
            docs[4]['models'][0]['deployments'][0][field] = 'substituted'
            self.denied(docs)
        for acceptance in ('pending', None):
            docs = self.documents()
            docs[6]['models'][0]['provider']['providers'][0]['acceptance'] = acceptance
            self.denied(docs)

    def test_refuses_synthetic_or_non_json_metadata(self):
        for field, value in [('X-Pilot-Engine','fixture'), ('Content-Type','text/html'), ('Content-Encoding','gzip')]:
            docs = self.documents()
            response = Response(docs[0])
            del response.headers[field]
            response.headers[field] = value
            docs[0] = response
            self.denied(docs)

    def test_rejects_zero_priced_or_truncated_activity(self):
        for change in ({'rows': [{'cost_usd':'0', 'calls':1, 'prompt_tokens':12, 'completion_tokens':1}]},
                       {'rows': None}, {'truncated': True}, {'next_cursor':'another-page'}):
            docs = self.documents()
            docs[7].update(change)
            self.denied(docs)
