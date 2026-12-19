#!/usr/bin/env python3
"""
Локальный сервер для сайта «Сетевой Экзамен» с офлайн-распознаванием речи (faster-whisper).
Работает в Яндекс Браузере, Chrome, Edge и Firefox — без Google Speech API и без API-ключей.

Запуск:
    python server.py
Переменные окружения (необязательно):
    EXAM_PORT=8765
    WHISPER_MODEL=base   (tiny | base | small | medium)
"""

import io
import json
import os
import sys
import tempfile
import threading
import webbrowser
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
PORT = int(os.environ.get("EXAM_PORT", "8765"))
HOST = "127.0.0.1"
MODEL_NAME = os.environ.get("WHISPER_MODEL", "base")
MAX_AUDIO_BYTES = 25 * 1024 * 1024

NETWORK_PROMPT = (
    "Экзамен по дисциплине Компьютерные сети. Термины: "
    "PAN, LAN, MAN, WAN, Интернет, ISP, OSI, TCP/IP, PDU, HTTP, HTTPS, DNS, hosts, DHCP, DORA, "
    "SMTP, POP3, IMAP, Telnet, SSH, RSA, VTY, FTP, TFTP, SFTP, "
    "повторитель, концентратор, хаб, мост, коммутатор, ASIC, маршрутизатор, шлюз, "
    "витая пара, UTP, FTP, оптоволокно, одномодовое, многомодовое, RJ-45, 8P8C, CSMA/CD, CSMA/CA, "
    "VLAN, access, trunk, 802.1Q, Native VLAN, TPID, VID, STP, RSTP, PVST+, BPDU, Root Bridge, "
    "EtherChannel, Port-channel, LACP, PAgP, active, passive, desirable, auto, "
    "статическая маршрутизация, динамическая маршрутизация, IGP, EGP, RIP, EIGRP, OSPF, BGP, "
    "AD, метрика, area 0, DR, BDR, LSA, LSDB, SPF, Successor, Feasible Successor, "
    "NAT, PAT, Overload, NAPT, inside local, inside global, outside local, outside global, "
    "ACL, standard, extended, wildcard, permit, deny, MAC, IPv4, IPv6, ARP, CIDR, VLSM, Wi-Fi, 802.11, WPA2, AES."
)

_model_lock = threading.Lock()
_model = None
_model_error = None
_model_loading = False


def load_model_async():
    global _model, _model_error, _model_loading
    with _model_lock:
        if _model is not None or _model_loading:
            return
        _model_loading = True
    try:
        from faster_whisper import WhisperModel
        print(f"[Whisper] Загрузка модели '{MODEL_NAME}' (при первом запуске скачается один раз)...")
        m = WhisperModel(MODEL_NAME, device="cpu", compute_type="int8")
        with _model_lock:
            _model = m
            _model_error = None
        print(f"[Whisper] Модель '{MODEL_NAME}' готова! Диктовка работает во всех браузерах.")
    except Exception as exc:
        with _model_lock:
            _model_error = str(exc)
        print(f"[Whisper] Ошибка загрузки модели: {exc}")
    finally:
        with _model_lock:
            _model_loading = False


def ensure_model():
    with _model_lock:
        if _model is not None:
            return _model, None
        err = _model_error
    if err and not _model_loading:
        # Повторная попытка только при явном вызове
        pass
    load_model_async()
    with _model_lock:
        return _model, _model_error


def decode_audio_to_f32_16k(audio_path: str):
    """Декодирует webm/ogg/mp4/wav через PyAV в моно float32 16 кГц для faster-whisper (совместимо с PyAV 19+)."""
    import av
    import numpy as np

    chunks = []
    resampler = av.audio.resampler.AudioResampler(format="flt", layout="mono", rate=16000)
    with av.open(audio_path) as container:
        if not container.streams.audio:
            return np.zeros(0, dtype=np.float32)
        stream = container.streams.audio[0]
        for frame in container.decode(stream):
            for resampled in resampler.resample(frame):
                arr = resampled.to_ndarray()
                chunks.append(arr.reshape(-1))
        for resampled in resampler.resample(None):
            arr = resampled.to_ndarray()
            chunks.append(arr.reshape(-1))
    if not chunks:
        return np.zeros(0, dtype=np.float32)
    return np.concatenate(chunks).astype(np.float32, copy=False)


class ExamHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(BASE_DIR), **kwargs)

    def log_message(self, fmt, *args):
        # Тихий лог только для API и ошибок
        if self.path.startswith("/api/") or (len(args) >= 2 and str(args[1]).startswith(("4", "5"))):
            super().log_message(fmt, *args)

    def _send_json(self, payload, status=HTTPStatus.OK):
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if self.path.split("?")[0] == "/api/health":
            with _model_lock:
                ready = _model is not None
                loading = _model_loading
                err = _model_error
            self._send_json({
                "ok": True,
                "engine": "faster-whisper",
                "model": MODEL_NAME,
                "ready": ready,
                "loading": loading,
                "error": err,
            })
            return
        return super().do_GET()

    def do_POST(self):
        if self.path.split("?")[0] != "/api/transcribe":
            self._send_json({"ok": False, "error": "Not found"}, HTTPStatus.NOT_FOUND)
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_json({"ok": False, "error": "Invalid Content-Length"}, HTTPStatus.BAD_REQUEST)
            return

        if length <= 0:
            self._send_json({"ok": False, "error": "Пустой аудиофайл"}, HTTPStatus.BAD_REQUEST)
            return
        if length > MAX_AUDIO_BYTES:
            self._send_json({"ok": False, "error": "Запись слишком большая (макс. 25 МБ)"}, HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
            return

        data = self.rfile.read(length)
        ctype = (self.headers.get("Content-Type") or "").lower()
        ext = ".webm"
        if "ogg" in ctype:
            ext = ".ogg"
        elif "mp4" in ctype or "m4a" in ctype or "aac" in ctype:
            ext = ".mp4"
        elif "wav" in ctype:
            ext = ".wav"

        with _model_lock:
            model = _model
            loading = _model_loading
            err = _model_error

        if model is None:
            if loading:
                self._send_json(
                    {"ok": False, "error": "Модель распознавания ещё загружается — подождите пару секунд и повторите."},
                    HTTPStatus.SERVICE_UNAVAILABLE,
                )
            else:
                self._send_json(
                    {"ok": False, "error": f"Модель не загружена: {err or 'неизвестная ошибка'}"},
                    HTTPStatus.INTERNAL_SERVER_ERROR,
                )
            return

        tmp_path = None
        try:
            with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as tf:
                tf.write(data)
                tmp_path = tf.name

            audio_np = decode_audio_to_f32_16k(tmp_path)
            if audio_np.size < 1600:  # < 0.1 сек
                self._send_json({"ok": True, "text": ""})
                return

            segments, _info = model.transcribe(
                audio_np,
                language="ru",
                beam_size=1,
                best_of=1,
                vad_filter=True,
                vad_parameters={"min_silence_duration_ms": 400},
                condition_on_previous_text=False,
                initial_prompt=NETWORK_PROMPT,
            )
            text = " ".join(seg.text.strip() for seg in segments if seg.text.strip()).strip()
            self._send_json({"ok": True, "text": text})
        except Exception as exc:
            self._send_json({"ok": False, "error": f"Не удалось расшифровать аудио: {exc}"}, HTTPStatus.INTERNAL_SERVER_ERROR)
        finally:
            if tmp_path and os.path.exists(tmp_path):
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass


def main():
    url = f"http://{HOST}:{PORT}/"
    no_open = "--no-open" in sys.argv
    print("=" * 60)
    print(f"  Сетевой Экзамен — локальный сервер ({url})")
    print(f"  Локальное распознавание речи: faster-whisper ({MODEL_NAME})")
    print("  Работает в Яндекс Браузере, Chrome, Edge и Firefox!")
    print("  Для остановки нажмите Ctrl+C.")
    print("=" * 60)

    threading.Thread(target=load_model_async, daemon=True).start()

    server = ThreadingHTTPServer((HOST, PORT), ExamHandler)
    if not no_open:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nСервер остановлен.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
