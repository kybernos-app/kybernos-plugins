#!/usr/bin/env python3
"""Live bench worker: rejoue la boucle de face_card.py (ws handler) sans LiveKit.

Pour chaque chunk audio : _chunk() (inference lite) puis encodage libx264
exactement comme face_card.py:155-161 (veryfast / zerolatency / baseline /
crf 19 / 2500k). Chronometre gen, enc, total et CPU par chunk.
Sortie : lignes CHUNK JSON + une ligne SUMMARY JSON.
Usage: python3 live_bench_worker.py <label> <models_dir> <src_dir> <png> <wav>
"""
import json
import resource
import sys
import time
import wave

sys.path.insert(0, "/workspace")
from face_card import CardCore  # noqa: E402


def cpu_s():
    r = resource.getrusage(resource.RUSAGE_SELF)
    return r.ru_utime + r.ru_stime


def main():
    label, models_dir, src_dir, png, wav_path = sys.argv[1:6]
    sys.path.insert(0, src_dir)
    core = CardCore()
    t_load = time.monotonic()
    core.load_model(models_dir, src_dir=src_dir)
    load_s = time.monotonic() - t_load

    core._prepare(png, False)

    import fractions

    import av
    import numpy as np
    import torch

    h, w = core.params["height"], core.params["width"]
    enc = av.CodecContext.create("libx264", "w")
    enc.width, enc.height, enc.pix_fmt = w, h, "yuv420p"
    enc.framerate = 25
    enc.time_base = fractions.Fraction(1, 25)
    enc.options = {"preset": "veryfast", "tune": "zerolatency", "profile": "baseline",
                   "g": "50", "keyint_min": "50", "crf": "19", "bf": "0",
                   "maxrate": "2500k", "bufsize": "2500k"}
    enc_pts = [0]
    enc.open()

    with wave.open(wav_path) as wf:
        sr = wf.getframerate()
        nch = wf.getnchannels()
        raw = wf.readframes(wf.getnframes())
    pcm = np.frombuffer(raw, dtype=np.int16)
    if nch > 1:
        pcm = pcm[::nch]
    slice_samples = core.slice_samples
    chunk_audio_s = slice_samples / sr
    n_chunks = (len(pcm) + slice_samples - 1) // slice_samples

    rows = []
    t_wall = time.monotonic()
    cpu0 = cpu_s()
    for k in range(n_chunks):
        take = pcm[k * slice_samples:(k + 1) * slice_samples].astype(np.float32) / 32768.0
        if len(take) < slice_samples:
            take = np.concatenate([take, np.zeros(slice_samples - len(take), dtype=np.float32)])
        c0 = time.monotonic()
        u0 = cpu_s()
        frames = core._chunk(take)
        t1 = time.monotonic()
        u1 = cpu_s()
        n_frames = 0
        for fr in frames:
            vf = av.VideoFrame.from_ndarray(np.ascontiguousarray(fr), format="rgb24")
            vf.pts = enc_pts[0]
            enc_pts[0] += 1
            for _pk in enc.encode(vf):
                n_frames += 1
        t2 = time.monotonic()
        u2 = cpu_s()
        row = {
            "k": k,
            "gen_s": round(t1 - c0, 3),
            "enc_s": round(t2 - t1, 3),
            "total_s": round(t2 - c0, 3),
            "chunk_audio_s": round(chunk_audio_s, 3),
            "realtime_x": round(chunk_audio_s / max(t2 - c0, 1e-9), 3),
            "cpu_gen_s": round(u1 - u0, 3),
            "cpu_enc_s": round(u2 - u1, 3),
            "frames_out": n_frames,
        }
        rows.append(row)
        print("CHUNK " + json.dumps(row), flush=True)

    for _pk in enc.encode(None):
        pass
    wall = time.monotonic() - t_wall
    steady = rows[2:] or rows
    xs = sorted(r["realtime_x"] for r in steady)
    med_x = xs[len(xs) // 2] if xs else 0
    summary = {
        "label": label,
        "load_s": round(load_s, 1),
        "wall_s": round(wall, 1),
        "n_chunks": n_chunks,
        "chunk_audio_s": round(chunk_audio_s, 3),
        "slice_frames": core.slice_frames,
        "steady_median_realtime_x": med_x,
        "steady_min_realtime_x": min(xs) if xs else 0,
        "cpu_total_s": round(cpu_s() - cpu0, 1),
        "cuda_max_gb": round(torch.cuda.max_memory_allocated() / 1e9, 2),
        "rss_gb": round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1e6, 2),
        "params": {"h": h, "w": w, "tgt_fps": core.params.get("tgt_fps")},
    }
    print("SUMMARY " + json.dumps(summary), flush=True)


if __name__ == "__main__":
    main()
