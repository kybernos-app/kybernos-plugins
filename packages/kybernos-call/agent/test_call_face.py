"""The face of a call, against stand-ins with the signatures of the real plugins.

The Anam stand-in copies what livekit-plugins-anam 1.8.3 declares (`PersonaConfig(name, avatarId, ...)`, a keyword-only
`AvatarSession`), so a wrong argument name fails here. It does not prove the real service accepts the call.

Standard library only:  python3 agent/test_call_face.py
"""

from __future__ import annotations

import asyncio
import json
import os
import sys
import unittest
from dataclasses import dataclass
from typing import Any

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from call_face import start_face  # noqa: E402
from call_meta import parse_job_metadata  # noqa: E402


@dataclass
class PersonaConfig:
    name: str
    avatarId: str
    avatarModel: Any = None
    directorNotes: Any = None


class AnamSession:
    started: list = []

    def __init__(self, *, persona_config, session_options=None, api_url=None, api_key=None,
                 avatar_participant_identity=None, avatar_participant_name=None, conn_options=None):
        self.persona_config = persona_config

    async def start(self, agent_session, room, *, livekit_url=None, livekit_api_key=None, livekit_api_secret=None):
        AnamSession.started.append((self, agent_session, room))


class LiveAvatarSession:
    started: list = []

    def __init__(self, *, avatar_id, video_quality="medium", is_sandbox=False):
        self.options = (avatar_id, video_quality, is_sandbox)

    async def start(self, agent_session, room):
        LiveAvatarSession.started.append((self, agent_session, room))


class FakeAnam:
    PersonaConfig = PersonaConfig
    AvatarSession = AnamSession


class FakeLiveAvatar:
    AvatarSession = LiveAvatarSession


PLUGINS = {"anam": FakeAnam, "liveavatar": FakeLiveAvatar}


def meta(**fields):
    return parse_job_metadata(json.dumps({"mode": "video", **fields}), {})


class Face(unittest.TestCase):
    def setUp(self):
        AnamSession.started = []
        LiveAvatarSession.started = []
        self.said: list = []
        self.loaded: list = []

    def run_face(self, call, env, load=None):
        def default_load(name):
            self.loaded.append(name)
            return PLUGINS[name]

        return asyncio.run(start_face(call, "SESSION", "ROOM", env, lambda *p: self.said.append(" ".join(map(str, p))), load or default_load))

    def test_anam_takes_the_avatar_id_under_the_plugin_name(self):
        avatar = self.run_face(meta(avatarProvider="anam", avatarId="av-per-call", name="Nora"), {"ANAM_API_KEY": "k", "ANAM_AVATAR_ID": "av-env"})
        self.assertIsNotNone(avatar, self.said)
        self.assertEqual((avatar.persona_config.name, avatar.persona_config.avatarId), ("Nora", "av-per-call"))
        self.assertEqual(AnamSession.started, [(avatar, "SESSION", "ROOM")])
        self.assertEqual(LiveAvatarSession.started, [])

    def test_anam_falls_back_to_the_default_id(self):
        avatar = self.run_face(meta(avatarProvider="anam"), {"ANAM_API_KEY": "k", "ANAM_AVATAR_ID": "av-env"})
        self.assertEqual(avatar.persona_config.avatarId, "av-env")

    def test_anam_without_key_or_id_is_a_voice_call_and_loads_nothing(self):
        self.assertIsNone(self.run_face(meta(avatarProvider="anam", avatarId="a"), {}))
        self.assertIsNone(self.run_face(meta(avatarProvider="anam"), {"ANAM_API_KEY": "k"}))
        self.assertEqual(self.loaded, [])

    def test_anam_that_cannot_start_leaves_a_voice_call(self):
        def missing(name):
            raise ImportError(name)

        class Refusing(AnamSession):
            async def start(self, agent_session, room, **kw):
                raise RuntimeError("401")

        class Broken(FakeAnam):
            AvatarSession = Refusing

        env = {"ANAM_API_KEY": "k"}
        self.assertIsNone(self.run_face(meta(avatarProvider="anam", avatarId="a"), env, missing))
        self.assertIn("not installed", self.said[-1])
        self.assertIsNone(self.run_face(meta(avatarProvider="anam", avatarId="a"), env, lambda name: Broken))
        self.assertIn("401", self.said[-1])

    def test_liveavatar_uses_the_per_call_id_even_without_a_default_one(self):
        avatar = self.run_face(meta(avatarProvider="liveavatar", avatarId="per-call"), {"LIVEAVATAR_API_KEY": "k"})
        self.assertIsNotNone(avatar, self.said)
        self.assertEqual(avatar.options, ("per-call", "medium", False))
        self.assertEqual(LiveAvatarSession.started, [(avatar, "SESSION", "ROOM")])

    def test_liveavatar_with_the_default_id_and_no_provider_named(self):
        avatar = self.run_face(meta(), {"LIVEAVATAR_API_KEY": "k", "LIVEAVATAR_AVATAR_ID": "wayne", "LIVEAVATAR_QUALITY": "high", "LIVEAVATAR_SANDBOX": "1"})
        self.assertEqual(avatar.options, ("wayne", "high", True))

    def test_no_face_when_none_is_wanted_or_configured(self):
        env = {"LIVEAVATAR_API_KEY": "k", "LIVEAVATAR_AVATAR_ID": "wayne", "ANAM_API_KEY": "k", "ANAM_AVATAR_ID": "a"}
        self.assertIsNone(self.run_face(meta(avatarProvider="none"), env))
        self.assertIsNone(self.run_face(parse_job_metadata(json.dumps({"mode": "voice"}), {}), env))
        self.assertIsNone(self.run_face(meta(), {"LIVEAVATAR_API_KEY": "k"}))
        self.assertIsNone(self.run_face(meta(), {"LIVEAVATAR_AVATAR_ID": "wayne"}))
        self.assertEqual(self.loaded, [])

    def test_an_id_made_of_dots_is_refused(self):
        for bad in (".", "..", "...", "abc\n"):
            self.assertEqual(meta(avatarProvider="anam", avatarId=bad).avatar_id, "", repr(bad))
        self.assertEqual(meta(avatarProvider="anam", avatarId="a.b").avatar_id, "a.b")


if __name__ == "__main__":
    unittest.main()
