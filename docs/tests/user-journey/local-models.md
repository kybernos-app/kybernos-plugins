# Local models: the scenarios

The Local page (Settings › AI Providers and Models › Providers › Local), mock-up « IA locales » validated 2026-12-19.
People, addresses and documents are invented. Live check on a sandbox, desktop and phone width: `scripts/check-local-models-live.mjs`
(a stand-in Ollama; `--onnx` installs a real 90 MB model, then deletes it). Unit tests beside `packages/kybernos-modeles-locaux`.

| # | Do | Expect |
|---|---|---|
| LM1 | Open the page | One line: the chip, the memory, what is left for models. One filter by use, one list. Ollama or ONNX is a plain tag; one « Recommended » at most per use |
| LM2 | Press each use, then « All » | Only the models of that use; the order does not move |
| LM3 | Install a chat model (Ollama) | Percent on the card, « Installed », and the model is in the picker with no other step |
| LM4 | Install an ONNX model on a computer without Ollama | It installs; no terminal, no window, Ollama is not asked for |
| LM5 | Start a download, leave the page, come back | The download is still shown and can be cancelled |
| LM6 | Cut the network in the middle of an ONNX download for a few seconds | It goes on where it stopped; after four tries the card says the network was lost, with Retry |
| LM7 | A model Ollama does not know, a full disk | Said on the card in words, with Retry; nothing half installed |
| LM8 | Ollama absent, press Install on an Ollama model | Ollama is installed first (Homebrew, winget), then the model; if it cannot be, the card says to download it from ollama.com |
| LM9 | LM Studio installed, server off, then on | One quiet line, then its models among the chat cards with « Use » |
| LM10 | A 8 GB computer | The marked model is too heavy: « Recommended » moves to the largest of the same use that fits |
| LM11 | « More models » | The rest of the catalogue, the search, « Search for new models », the Hugging Face link, the context of the wired models |
| LM12 | Open an ONNX model's panel, « Delete from this computer » | Its files are gone, the card offers Install |
| LM13 | A phone-width screen | The filter scrolls sideways, nothing is wider than the screen, the buttons are at least 32 px high |

Not played: LM4 to LM9 on Windows, LM9 with a real LM Studio.

Golden source: I.80, I.81 (LM Studio: never tried with the real one).
