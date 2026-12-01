"""The face of a call: which provider shows it, and its start.

The provider's plugin is imported only when its face is asked for, so this module loads, and is tested, without LiveKit.
The Anam branch follows livekit-plugins-anam 1.8.3 and has never run against the real service: Settings keeps Anam
unavailable until it has.
"""

from __future__ import annotations

import importlib
from typing import Any, Callable, Mapping


def _load_plugin(name: str) -> Any:
    return importlib.import_module("livekit.plugins." + name)


async def start_face(meta, session, room, env: Mapping[str, str], say: Callable[..., None],
                     load: Callable[[str], Any] = _load_plugin):
    """The started avatar, or None for a voice call.

    A face only on a video call, and only with a key and an avatar id (the call's own, else the default one):
    a voice call costs no face minutes. No provider named means LiveAvatar.
    """
    if meta.mode != "video" or meta.avatar_provider == "none":
        return None
    if meta.avatar_provider == "anam":
        avatar_id = meta.avatar_id or env.get("ANAM_AVATAR_ID", "")
        if not (env.get("ANAM_API_KEY") and avatar_id):
            return None
        try:
            anam = load("anam")
            avatar = anam.AvatarSession(persona_config=anam.PersonaConfig(name=meta.name or "Assistant", avatarId=avatar_id))
            await avatar.start(session, room=room)
        except ImportError:
            say("livekit-plugins-anam is not installed; falling back to voice-only")
            return None
        except Exception as exc:
            say("anam avatar failed; falling back to voice-only:", exc)
            return None
        return avatar
    avatar_id = meta.avatar_id or env.get("LIVEAVATAR_AVATAR_ID", "")
    if not (env.get("LIVEAVATAR_API_KEY") and avatar_id):
        return None
    liveavatar = load("liveavatar")
    avatar = liveavatar.AvatarSession(
        avatar_id=avatar_id,
        video_quality=env.get("LIVEAVATAR_QUALITY", "medium"),
        # Sandbox: free, the Wayne avatar only, ~60 s per session.
        is_sandbox=env.get("LIVEAVATAR_SANDBOX", "0") == "1",
    )
    await avatar.start(session, room=room)
    return avatar
