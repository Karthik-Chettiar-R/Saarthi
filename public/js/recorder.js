// Microphone capture: live waveform, timer, level analysis, silence trimming,
// 60 s cap and 16 kHz mono WAV encoding. Audio stays in memory only; callers
// must drop it after transcription (or encrypt it if offline).

export class Recorder {
  constructor({ canvas, onTick, maxSeconds = 60, onAutoStop }) {
    this.canvas = canvas; this.onTick = onTick; this.maxSeconds = maxSeconds; this.onAutoStop = onAutoStop;
  }

  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    const Ctx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new Ctx();
    this.src = this.ctx.createMediaStreamSource(this.stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    // ScriptProcessor is deprecated but is the most widely supported option on old Android WebViews.
    this.proc = this.ctx.createScriptProcessor(4096, 1, 1);
    this.chunks = []; this.rms = [];
    this.proc.onaudioprocess = e => {
      const d = e.inputBuffer.getChannelData(0);
      this.chunks.push(new Float32Array(d));
      let s = 0; for (let i = 0; i < d.length; i++) s += d[i] * d[i];
      this.rms.push(Math.sqrt(s / d.length));
    };
    this.src.connect(this.analyser);
    this.src.connect(this.proc);
    this.proc.connect(this.ctx.destination);
    this.startedAt = performance.now();
    this.running = true;
    this._draw();
    this.timer = setInterval(() => {
      const sec = (performance.now() - this.startedAt) / 1000;
      this.onTick?.(sec);
      if (sec >= this.maxSeconds) this.onAutoStop?.();
    }, 250);
  }

  _draw() {
    if (!this.running || !this.canvas) return;
    const c = this.canvas, g = c.getContext('2d');
    const w = c.width = c.clientWidth * devicePixelRatio, h = c.height = c.clientHeight * devicePixelRatio;
    const buf = new Uint8Array(this.analyser.fftSize);
    this.analyser.getByteTimeDomainData(buf);
    g.clearRect(0, 0, w, h);
    const bars = 40, step = Math.floor(buf.length / bars), bw = w / bars;
    g.fillStyle = getComputedStyle(c).color || '#e4572e';
    for (let i = 0; i < bars; i++) {
      let peak = 0;
      for (let j = 0; j < step; j++) peak = Math.max(peak, Math.abs(buf[i * step + j] - 128));
      const bh = Math.max(4 * devicePixelRatio, (peak / 128) * h * 1.6);
      g.fillRect(i * bw + bw * 0.2, (h - bh) / 2, bw * 0.6, Math.min(h, bh));
    }
    this.raf = requestAnimationFrame(() => this._draw());
  }

  // Stops capture and returns { wav: Blob|null, levels, durationSec }.
  async stop(cfg) {
    if (!this.running) return null;
    this.running = false;
    clearInterval(this.timer); cancelAnimationFrame(this.raf);
    try { this.proc.disconnect(); this.src.disconnect(); } catch {}
    this.stream.getTracks().forEach(t => t.stop());
    const rate = this.ctx.sampleRate;
    await this.ctx.close().catch(() => {});
    const levels = analyseLevels(this.rms, cfg);
    const pcm = trimSilence(this.chunks, this.rms, levels, cfg, rate);
    this.chunks = []; // drop raw buffers
    const durationSec = pcm.length / rate;
    const wav = pcm.length ? encodeWav(downsample(pcm, rate, 16000), 16000) : null;
    return { wav, levels, durationSec };
  }

  cancel() { if (this.running) this.stop({ silenceRmsFloor: 0 }); }
}

function percentile(arr, p) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
}

export function analyseLevels(rms, cfg) {
  const noise = percentile(rms, 0.15), speech = percentile(rms, 0.9);
  const snr = speech / Math.max(noise, 1e-4);
  let verdict = 'ok';
  if (speech < cfg.minSpeechRms) verdict = 'too_quiet';
  else if (snr < cfg.minSnr) verdict = 'too_noisy';
  return { noise: +noise.toFixed(4), speech: +speech.toFixed(4), snr: +snr.toFixed(2), verdict };
}

function trimSilence(chunks, rms, levels, cfg, rate) {
  const thr = Math.max(levels.noise * 1.5, cfg.silenceRmsFloor || 0);
  let a = rms.findIndex(r => r > thr), b = rms.length - 1 - [...rms].reverse().findIndex(r => r > thr);
  if (a < 0) return new Float32Array(0);
  const pad = Math.ceil((0.3 * rate) / 4096);
  a = Math.max(0, a - pad); b = Math.min(chunks.length - 1, b + pad);
  const keep = chunks.slice(a, b + 1);
  const out = new Float32Array(keep.reduce((n, c) => n + c.length, 0));
  let o = 0; for (const c of keep) { out.set(c, o); o += c.length; }
  return out;
}

function downsample(buf, from, to) {
  if (from === to) return buf;
  const ratio = from / to, len = Math.floor(buf.length / ratio), out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const s = Math.floor(i * ratio), e = Math.min(buf.length, Math.floor((i + 1) * ratio));
    let sum = 0; for (let j = s; j < e; j++) sum += buf[j];
    out[i] = sum / Math.max(1, e - s);
  }
  return out;
}

function encodeWav(samples, rate) {
  const buf = new ArrayBuffer(44 + samples.length * 2), v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}
