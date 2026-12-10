"""python -m unittest test_voxcpm_engine (from tts_server/, with its venv).

10 Dec 2026: every Liam take was joined to the voice prompt's last word ("...came after it.Density is"), and the takes'
first words were where the narration slipped. The prompt now ends in a space."""
import glob
import os
import tempfile
import unittest

import numpy as np

from voxcpm_engine import VoxCPMEngine, joinable_prompt

PROMPT = "And yet, somehow, it changed everything that came after it."


class FakeModel:
    def __init__(self):
        self.calls = []

    def generate(self, **kwargs):
        self.calls.append(kwargs)
        return np.zeros(4800, dtype=np.float32)


class JoinTest(unittest.TestCase):
    def test_prompt_ends_in_one_space(self):
        self.assertEqual(joinable_prompt(PROMPT), PROMPT + " ")
        self.assertEqual(joinable_prompt(PROMPT + "  \n"), PROMPT + " ")

    def test_synth_sends_the_spaced_prompt(self):
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f:
            ref = f.name
        try:
            eng = VoxCPMEngine(ref_voice_path=ref, prompt_text=PROMPT, device="cpu")
            eng._model = FakeModel()
            eng.synth("Density is the upside I'd defend.")
            kw = eng._model.calls[0]
            self.assertEqual(kw["prompt_text"], PROMPT + " ")
            self.assertEqual(kw["prompt_wav_path"], ref)
            self.assertEqual(kw["text"], "Density is the upside I'd defend.")
        finally:
            os.unlink(ref)

    def test_first_word_of_a_take_keeps_its_word_start(self):
        snaps = glob.glob(os.path.expanduser("~/.cache/huggingface/hub/models--openbmb--VoxCPM2/snapshots/*"))
        if not snaps:
            self.skipTest("VoxCPM 2 is not downloaded")
        from transformers import LlamaTokenizerFast

        from voxcpm.model.utils import mask_multichar_chinese_tokens

        tok = LlamaTokenizerFast.from_pretrained(snaps[0])
        wrap = mask_multichar_chinese_tokens(tok)
        for take in ["Density is the upside I'd defend.", "Flagship, a team at Capcom.", "Turtle Rock is the clearest answer.", "Number 5 settles it."]:
            alone = tok.convert_ids_to_tokens(list(wrap(take)))
            # VoxCPM 2 continues from prompt_text + text (VoxCPM2Model._generate_with_prompt_cache).
            joined = tok.convert_ids_to_tokens(list(wrap(joinable_prompt(PROMPT) + take)))
            self.assertEqual(joined[-len(alone):], alone, take)


if __name__ == "__main__":
    unittest.main()
