"""
VoxCPM 2 wrapper.

Loads the model once at startup, exposes synth() that returns a mono float32
PCM array at the model's native 16 kHz sample rate.

Voice modes:
  - default (no reference): VoxCPM 2 picks a generic voice on each session.
    Surprisingly listenable, useful for getting started without any setup.
  - reference cloning (REF_VOICE_PATH set): the model conditions on the clip
    so the output matches that timbre and prosody. 6-30 s of clean speech is
    plenty. Do NOT use audio of an ElevenLabs stock voice as the reference -
    that is a ToS violation.

Pacing: VoxCPM 2's default voice synthesizes at ~50 WPM, which is well below
the 130-140 WPM Pulse Gaming targets. We post-process with librosa's phase
vocoder (pitch-preserving) so we can stretch up to ~2.5x without chipmunk
artifacts. The pipeline-supplied speaking_rate is multiplied by BASE_SPEED
(env, default 1.0) so the operator can set a global pace floor.
"""

import logging
import threading
import os
from pathlib import Path
from typing import Optional

import librosa
import numpy as np
import torch

log = logging.getLogger("voxcpm")


def joinable_prompt(prompt_text: str) -> str:
    """The prompt's words as VoxCPM continues from them: ending in one space.

    10 Dec 2026 (the Zelda ranking, ep_20261210_1449428c): VoxCPM 2 reads prompt_text + text as one string, with nothing
    between them, so every take began "...came after it.Density is". The tokenizer then gives the take's first word no
    word start ("it", ".", "D", "ensity" where the word alone is "_D", "ensity"), and that first word is where Liam
    slipped: "Number" left out, "Flagship" garbled to "Fjep Ship", a stray syllable before "Density" and "Turtle Rock".
    """
    return prompt_text.rstrip() + " "


class VoxCPMEngine:
    SAMPLE_RATE = 16_000  # placeholder: load() sets the real output rate (48 kHz for VoxCPM 2)

    def __init__(
        self,
        model_path: Optional[str] = None,
        ref_voice_path: Optional[str] = None,
        device: str = "cuda",
        voice_prompt: Optional[str] = None,
        prompt_text: Optional[str] = None,
        cfg_value: float = 2.0,
        inference_timesteps: int = 20,
    ):
        self.device = device if torch.cuda.is_available() else "cpu"
        self.ref_voice_path = ref_voice_path or None
        self.prompt_text = prompt_text or voice_prompt or None
        self.cfg_value = float(cfg_value)
        self.inference_timesteps = int(inference_timesteps)
        self._model = None
        self._model_path = model_path or "openbmb/VoxCPM2"
        # Multiplied with the per-call speaking_rate. 4 Dec 2026: the old "50 WPM, use 2.6" was measured on audio
        # labelled 16 kHz that was really 48 kHz (three times too slow); the clone's natural pace needs 1.0.
        self.base_speed = float(os.getenv("BASE_SPEED", "1.0"))
        self._load_lock = threading.Lock()

    def load(self):
        """Lazy-load model on first synth call (one loader at a time, so prewarm and a first take never load twice)."""
        if self._model is not None:
            return
        with self._load_lock:
            if self._model is None:
                self._load_locked()

    def _load_locked(self):

        log.info(f"Loading VoxCPM 2 from {self._model_path} on {self.device}...")
        try:
            from voxcpm import VoxCPM

            # The VoxCPM library handles device placement internally via its
            # device kwarg - .to() is not exposed and not needed.
            # Disable ModelScope zipenhancer denoiser by default (requires gated
            # ModelScope auth and is unnecessary for studio-clean reference clips).
            load_denoiser = os.getenv("VOXCPM_LOAD_DENOISER", "false").lower() in ("1", "true", "yes")
            self._model = VoxCPM.from_pretrained(
                self._model_path,
                device=self.device,
                load_denoiser=load_denoiser,
            )
            # 4 Dec 2026: VoxCPM 2 decodes at 48 kHz (audio_vae out_sample_rate), not the 16 kHz it encodes at.
            # Labelled 16 kHz, every take played three times too slow and low: the Mac's narration check heard
            # "I am" and "I love you" on repeat, and base_speed had been raised to hide the slowness.
            self.SAMPLE_RATE = int(getattr(self._model.tts_model, "sample_rate", self.SAMPLE_RATE))
            log.info(f"VoxCPM 2 loaded (load_denoiser={load_denoiser}, output {self.SAMPLE_RATE} Hz).")
        except ImportError as e:
            raise RuntimeError(
                "voxcpm package not installed. Run setup.bat first.\n"
                f"Original error: {e}"
            )
        except Exception as e:
            raise RuntimeError(f"Failed to load VoxCPM 2: {e}")

    @torch.inference_mode()
    def synth(
        self,
        text: str,
        speaking_rate: float = 1.0,
        seed: Optional[int] = None,  # noqa: ARG002 - VoxCPM 2 has no seed param
    ) -> np.ndarray:
        """
        Generate speech for the given text.

        Returns:
          numpy float32 array, mono, shape (n_samples,), at SAMPLE_RATE
        """
        self.load()

        kwargs = {
            "text": text,
            "cfg_value": self.cfg_value,
            "inference_timesteps": self.inference_timesteps,
        }
        if self.ref_voice_path and Path(self.ref_voice_path).exists():
            kwargs["reference_wav_path"] = str(self.ref_voice_path)
            if self.prompt_text:
                kwargs["prompt_wav_path"] = str(self.ref_voice_path)
                kwargs["prompt_text"] = joinable_prompt(self.prompt_text)
            log.debug(f"Cloning from reference: {self.ref_voice_path}")

        audio = self._model.generate(**kwargs)

        # Coerce to mono float32 numpy
        if isinstance(audio, torch.Tensor):
            audio = audio.detach().cpu().float().numpy()
        if audio.ndim > 1:
            audio = audio.mean(
                axis=0 if audio.shape[0] < audio.shape[1] else 1
            )
        audio = audio.astype(np.float32)

        effective_rate = speaking_rate * self.base_speed
        if abs(effective_rate - 1.0) > 1e-3:
            audio = self._time_stretch(audio, effective_rate)
        return audio

    @staticmethod
    def _time_stretch(audio: np.ndarray, rate: float) -> np.ndarray:
        """Pitch-preserving time-stretch via librosa's phase vocoder. Sounds
        natural up to ~2.5x; beyond that artifacts become audible."""
        if abs(rate - 1.0) < 1e-3 or len(audio) < 2:
            return audio
        return librosa.effects.time_stretch(audio, rate=rate).astype(np.float32)
