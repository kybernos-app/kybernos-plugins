"""Tests for pilot.live_completion.normalize (pure, no network or services)."""
import copy
import json
import unittest

import live_completion


def usage(prompt=100, completion=20, total=None):
    return {
        "prompt_tokens": prompt,
        "completion_tokens": completion,
        "total_tokens": prompt + completion if total is None else total,
    }


def tool_call_reply(
    call_id="call_real_deepseek_01",
    name="business_projects_report",
    arguments="{}",
    content=None,
    finish_reason="tool_calls",
    model="deepseek-chat",
    tool_type="function",
    extra_message=None,
    extra_choice=None,
):
    message = {
        "role": "assistant",
        "content": content,
        "tool_calls": [
            {
                "id": call_id,
                "type": tool_type,
                "function": {"name": name, "arguments": arguments},
            }
        ],
    }
    if extra_message:
        message.update(extra_message)
    choice = {
        "index": 0,
        "message": message,
        "finish_reason": finish_reason,
    }
    if extra_choice:
        choice.update(extra_choice)
    return {
        "id": "chatcmpl-deepseek-real",
        "object": "chat.completion",
        "created": 1700000000,
        "model": model,
        "choices": [choice],
        "usage": usage(),
    }


def text_reply(content, finish_reason="stop", model="deepseek-chat", extra_message=None):
    message = {"role": "assistant", "content": content}
    if extra_message:
        message.update(extra_message)
    return {
        "id": "chatcmpl-deepseek-real",
        "object": "chat.completion",
        "created": 1700000000,
        "model": model,
        "choices": [
            {
                "index": 0,
                "message": message,
                "finish_reason": finish_reason,
            }
        ],
        "usage": usage(),
    }


def parse_sse(data):
    assert isinstance(data, bytes)
    text = data.decode("utf-8")
    assert text.endswith("data: [DONE]\n\n")
    frames = []
    done = 0
    for block in text.split("\n\n"):
        if not block:
            continue
        assert block.startswith("data: "), "frame prefix"
        payload = block[6:]
        if payload == "[DONE]":
            done += 1
            continue
        frames.append(json.loads(payload))
    assert done == 1
    return frames, text


class PositiveTests(unittest.TestCase):
    def test_tool_call_first_response(self):
        reply = tool_call_reply(
            call_id="call_real_deepseek_01",
            extra_message={
                "reasoning_content": "private reasoning that must not be emitted",
                "reasoning": "another private thought",
            },
        )
        snapshot = copy.deepcopy(reply)
        sse, prompt, completion = live_completion.normalize(reply, False, "deepseek-chat")
        self.assertEqual(reply, snapshot)
        self.assertEqual((prompt, completion), (100, 20))
        frames, text = parse_sse(sse)
        self.assertNotIn("private reasoning", text)
        self.assertNotIn("another private thought", text)
        tool_chunks = []
        finish_reasons = []
        usages = []
        for frame in frames:
            self.assertEqual(frame["model"], "deepseek-chat")
            self.assertEqual(frame["object"], "chat.completion.chunk")
            if "usage" in frame:
                usages.append(frame["usage"])
            for choice in frame["choices"]:
                if choice.get("finish_reason"):
                    finish_reasons.append(choice["finish_reason"])
                for call in choice.get("delta", {}).get("tool_calls", []):
                    tool_chunks.append(call)
        self.assertEqual(len(tool_chunks), 1)
        self.assertEqual(tool_chunks[0]["id"], "call_real_deepseek_01")
        self.assertNotEqual(tool_chunks[0]["id"], "call_synthetic")
        self.assertEqual(tool_chunks[0]["type"], "function")
        self.assertEqual(tool_chunks[0]["function"]["name"], "business_projects_report")
        self.assertEqual(tool_chunks[0]["function"]["arguments"], "{}")
        self.assertIn("tool_calls", finish_reasons)
        self.assertEqual(
            usages,
            [{"prompt_tokens": 100, "completion_tokens": 20, "total_tokens": 120}],
        )

    def test_tool_call_accepts_whitespace_object_arguments_and_empty_content(self):
        reply = tool_call_reply(arguments=" { } \n", content="")
        sse, prompt, completion = live_completion.normalize(reply, False, "deepseek-chat")
        frames, text = parse_sse(sse)
        self.assertEqual((prompt, completion), (100, 20))
        calls = []
        for frame in frames:
            for choice in frame["choices"]:
                calls.extend(choice.get("delta", {}).get("tool_calls", []))
        self.assertEqual(calls[0]["function"]["arguments"], "{}")
        self.assertNotIn('"content"', text)

    def test_tool_call_preserves_safe_generated_id_characters(self):
        for call_id in [
            "call_0_deepseek-abc123",
            "call_abcDEF_0123456789",
            "c" * 80,
        ]:
            reply = tool_call_reply(call_id=call_id)
            sse, _, _ = live_completion.normalize(reply, False, "deepseek-chat")
            frames, _ = parse_sse(sse)
            emitted = []
            for frame in frames:
                for choice in frame["choices"]:
                    emitted.extend(choice.get("delta", {}).get("tool_calls", []))
            self.assertEqual(emitted[0]["id"], call_id)

    def test_text_confirmation_variations_preserved_exactly(self):
        variations = [
            "Rapport prêt.",
            "Le rapport CSV est prêt.",
            "Le rapport est prêt.",
            "Votre rapport est prêt.",
            "Le rapport a été préparé.",
            "Le rapport a été généré et est maintenant disponible.",
            "Le document est prêt.",
            "Le fichier CSV est prêt!",
            "Le rapport privé est prêt",
            "Le rapport CSV est prêt à être consulté.",
            "Le rapport est prêt à être téléchargé.",
        ]
        for content in variations:
            with self.subTest(content=content):
                reply = text_reply(
                    content,
                    extra_message={
                        "reasoning_content": "reasoning must be discarded",
                        "reasoning": "also discarded",
                    },
                )
                sse, prompt, completion = live_completion.normalize(reply, True, "deepseek-chat")
                self.assertEqual((prompt, completion), (100, 20))
                frames, text = parse_sse(sse)
                self.assertNotIn("reasoning must be discarded", text)
                self.assertNotIn("also discarded", text)
                self.assertNotIn("tool_calls", text)
                assembled = ""
                finish = []
                usages = []
                for frame in frames:
                    if "usage" in frame:
                        usages.append(frame["usage"])
                    for choice in frame["choices"]:
                        delta = choice.get("delta", {})
                        if isinstance(delta.get("content"), str):
                            assembled += delta["content"]
                        if choice.get("finish_reason"):
                            finish.append(choice["finish_reason"])
                self.assertEqual(assembled, content)
                self.assertIn("stop", finish)
                self.assertEqual(
                    usages,
                    [{"prompt_tokens": 100, "completion_tokens": 20, "total_tokens": 120}],
                )

    def test_text_response_accepts_empty_tool_list(self):
        reply = text_reply("Rapport prêt.", extra_message={"tool_calls": []})
        sse, _, _ = live_completion.normalize(reply, True, "deepseek-chat")
        frames, text = parse_sse(sse)
        self.assertIn("Rapport prêt.", text)


class DenialTests(unittest.TestCase):
    def denied(self, reply, followup=False, model="deepseek-chat", sensitive=()):
        with self.assertRaises(PermissionError) as caught:
            live_completion.normalize(reply, followup, model)
        message = str(caught.exception)
        self.assertEqual(message, "live completion rejected")
        for value in sensitive:
            self.assertNotIn(value, message)
        return caught.exception

    def test_reply_and_model_shape(self):
        self.denied(None)
        self.denied([])
        self.denied("text")
        self.denied({}, False)
        self.denied(tool_call_reply(model="deepseek-other"), False, "deepseek-chat")
        self.denied(tool_call_reply(model="DeepSeek-Chat"), False, "deepseek-chat")
        self.denied(tool_call_reply(model="bad model"), False, "bad model")
        self.denied(tool_call_reply(model="deepseek-chat"), False, "x" * 129)

    def test_choices_must_be_exactly_one_at_index_zero(self):
        base = tool_call_reply()
        for value in [None, {}, "x", []]:
            reply = copy.deepcopy(base)
            reply["choices"] = value
            self.denied(reply)
        reply = copy.deepcopy(base)
        reply["choices"].append(copy.deepcopy(reply["choices"][0]))
        self.denied(reply)
        reply = copy.deepcopy(base)
        reply["choices"][0] = "not a choice"
        self.denied(reply)
        reply = copy.deepcopy(base)
        reply["choices"][0]["index"] = 1
        self.denied(reply)
        reply = copy.deepcopy(base)
        reply["choices"][0]["index"] = True
        self.denied(reply)

    def test_finish_reason_and_role_are_required(self):
        self.denied(tool_call_reply(finish_reason="stop"), False)
        self.denied(tool_call_reply(finish_reason="length"), False)
        self.denied(text_reply("Rapport prêt.", finish_reason="tool_calls"), True)
        self.denied(text_reply("Rapport prêt.", finish_reason="length"), True)
        self.denied(text_reply("Rapport prêt.", finish_reason=None), True)
        reply = tool_call_reply()
        reply["choices"][0]["message"]["role"] = "user"
        self.denied(reply, False)
        reply = text_reply("Rapport prêt.")
        reply["choices"][0]["message"]["role"] = "system"
        self.denied(reply, True)

    def test_usage_must_be_real_positive_and_bounded(self):
        base_tool = tool_call_reply()
        base_text = text_reply("Rapport prêt.")
        for base, followup in [(base_tool, False), (base_text, True)]:
            for value in [None, {}, "usage", [], {"prompt_tokens": 10, "completion_tokens": 2}]:
                reply = copy.deepcopy(base)
                reply["usage"] = value
                self.denied(reply, followup)
        bad_usages = [
            {"prompt_tokens": 0, "completion_tokens": 2, "total_tokens": 2},
            {"prompt_tokens": -1, "completion_tokens": 2, "total_tokens": 1},
            {"prompt_tokens": 10, "completion_tokens": 0, "total_tokens": 10},
            {"prompt_tokens": 10, "completion_tokens": -2, "total_tokens": 8},
            {"prompt_tokens": 4097, "completion_tokens": 2, "total_tokens": 4099},
            {"prompt_tokens": 10, "completion_tokens": 513, "total_tokens": 523},
            {"prompt_tokens": 10, "completion_tokens": 2, "total_tokens": 11},
            {"prompt_tokens": 10, "completion_tokens": 2, "total_tokens": 13},
            {"prompt_tokens": 10.0, "completion_tokens": 2, "total_tokens": 12},
            {"prompt_tokens": True, "completion_tokens": 2, "total_tokens": 3},
            {"prompt_tokens": 10, "completion_tokens": 2, "total_tokens": True},
            {"prompt_tokens": "10", "completion_tokens": 2, "total_tokens": 12},
            {"prompt_tokens": 10, "completion_tokens": "2", "total_tokens": 12},
            {"prompt_tokens": 10, "completion_tokens": 2, "total_tokens": None},
        ]
        for bad in bad_usages:
            reply = copy.deepcopy(base_tool)
            reply["usage"] = bad
            self.denied(reply, False)
            reply = copy.deepcopy(base_text)
            reply["usage"] = bad
            self.denied(reply, True)
        # Exact upper bounds are accepted.
        ok = tool_call_reply()
        ok["usage"] = usage(4096, 512)
        _, prompt, completion = live_completion.normalize(ok, False, "deepseek-chat")
        self.assertEqual((prompt, completion), (4096, 512))

    def test_first_response_rejects_missing_other_legacy_visible_or_unsafe_calls(self):
        cases = []
        reply = tool_call_reply()
        del reply["choices"][0]["message"]["tool_calls"]
        cases.append(reply)
        for value in [None, {}, "calls", []]:
            reply = tool_call_reply()
            reply["choices"][0]["message"]["tool_calls"] = value
            cases.append(reply)
        reply = tool_call_reply()
        reply["choices"][0]["message"]["tool_calls"].append(
            copy.deepcopy(reply["choices"][0]["message"]["tool_calls"][0])
        )
        cases.append(reply)
        cases.append(tool_call_reply(name="other_tool"))
        cases.append(tool_call_reply(arguments='{"client":"acme"}'))
        cases.append(tool_call_reply(arguments="not json"))
        cases.append(tool_call_reply(arguments="[]"))
        cases.append(tool_call_reply(arguments=123))
        cases.append(tool_call_reply(tool_type="custom"))
        cases.append(tool_call_reply(call_id=""))
        cases.append(tool_call_reply(call_id="call id with space"))
        cases.append(tool_call_reply(call_id='call"quote'))
        cases.append(tool_call_reply(call_id="call<script>"))
        cases.append(tool_call_reply(call_id="call\nnewline"))
        cases.append(tool_call_reply(call_id="-leading-punctuation"))
        cases.append(tool_call_reply(call_id="a" * 81))
        cases.append(tool_call_reply(call_id="call_synthetic"))
        cases.append(tool_call_reply(call_id="not:roundtrippable"))
        cases.append(tool_call_reply(content="Je prépare le rapport."))
        cases.append(tool_call_reply(content=["visible text"]))
        reply = tool_call_reply()
        reply["choices"][0]["message"]["function_call"] = {
            "name": "business_projects_report",
            "arguments": "{}",
        }
        cases.append(reply)
        reply = tool_call_reply()
        del reply["choices"][0]["message"]["tool_calls"][0]["function"]
        cases.append(reply)
        for reply in cases:
            self.denied(reply, False, sensitive=("call id", "acme", "Je prépare"))

    def test_followup_rejects_tools_legacy_text_and_leaks(self):
        cases = [
            text_reply(
                "Rapport prêt.",
                extra_message={
                    "tool_calls": [
                        {
                            "id": "call_x",
                            "type": "function",
                            "function": {
                                "name": "business_projects_report",
                                "arguments": "{}",
                            },
                        }
                    ]
                },
            ),
            text_reply(
                "Rapport prêt.",
                extra_message={
                    "function_call": {
                        "name": "business_projects_report",
                        "arguments": "{}",
                    }
                },
            ),
            text_reply(None),
            text_reply(["Rapport prêt."]),
            text_reply(42),
            text_reply("Voici le CSV:\nstatus,count\nplanned,1\n"),
            text_reply("Le rapport CSV est prêt. https://example.test/report"),
            text_reply("Le rapport est prêt: /tmp/x/file.csv"),
            text_reply("Le rapport a été envoyé."),
            text_reply("Le rapport a été téléchargé."),
            text_reply("Le rapport de Jean est prêt."),
            text_reply("Le rapport est prêt pour le client 123"),
            text_reply("Le rapport est prêt. status count"),
            text_reply("Le rapport est prêt et contient 42 lignes."),
            text_reply("The report is ready."),
            text_reply("Rapport prêt.\n"),
            text_reply("  Rapport prêt."),
            text_reply("Rapport prêt.."),
            text_reply("Rapport prêt !"),
            text_reply("Le rapport " + "est prêt et " * 12 + "prêt."),
            text_reply(""),
            text_reply("Prêt."),
            text_reply("Bonjour."),
        ]
        for reply in cases:
            self.denied(
                reply,
                True,
                sensitive=("status,count", "https://", "/tmp", "Jean", "client 123", "42"),
            )

    def test_reasoning_never_leaks_and_errors_are_not_sensitive(self):
        leak = "SECRET_REASONING_AND_ARGUMENT"
        reply = tool_call_reply(arguments='{"' + leak + '":')
        caught = self.denied(reply, False, sensitive=(leak, "SECRET", "call_"))
        self.assertEqual(str(caught), "live completion rejected")
        reply = text_reply(
            "Rapport prêt.",
            extra_message={"reasoning_content": leak, "reasoning": leak},
        )
        sse, _, _ = live_completion.normalize(reply, True, "deepseek-chat")
        self.assertNotIn(leak.encode("utf-8"), sse)
        reply = tool_call_reply(
            extra_message={"reasoning_content": leak, "reasoning": leak}
        )
        sse, _, _ = live_completion.normalize(reply, False, "deepseek-chat")
        self.assertNotIn(leak.encode("utf-8"), sse)
        reply = text_reply(leak)
        self.denied(reply, True, sensitive=(leak, "SECRET"))

    def test_text_without_tool_never_invents_a_call(self):
        sse, _, _ = live_completion.normalize(text_reply("Rapport prêt."), True, "deepseek-chat")
        self.assertNotIn(b"tool_calls", sse)
        self.assertNotIn(b"call_synthetic", sse)


if __name__ == "__main__":
    unittest.main()
