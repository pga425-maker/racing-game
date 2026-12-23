# 시험차 소리 파일 만들기. 실행: python art/sounds.py
# 재료는 AI(Stable Audio 3 small sfx)로 만들어 고른 art/takes/의 소리다. 만드는 법은 docs/assets.md에 있다.
# 엔진: AI가 만든 V8 가속(pull), 감속(lift), 공회전(idle)을 바퀴 단위로 잘라 회전수별로 다시 잇는다.
#       AI 소리에 모자란 거친 고음만 실제 V8 녹음(art/recordings/v8.wav, CC0)에서 조금 얹는다.
import os
import numpy as np, soundfile as sf
from scipy.interpolate import CubicSpline
from scipy.signal import fftconvolve

SR = 44100
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "src", "assets", "sounds")
RPMS = [750, 1150, 1750, 2600, 3500, 4500, 5700]  # src/audio/car-sound.js와 같게
N = 2048  # 한 바퀴(폭발 여덟 번)를 나눈 칸 수

def read(name, folder="takes", ext=".flac"):
    x, sr = sf.read(os.path.join(HERE, folder, name + ext), always_2d=True)
    return x.mean(1), sr

def lp(f, fc, n=1): return 1 / (1 + 1j * f / fc) ** n
def hp(f, fc, n=1): return (1j * f / fc / (1 + 1j * f / fc)) ** n
def shelf(f, fc, db): g = 10 ** (db / 20); return (g + (f / fc) ** 2) / (1 + (f / fc) ** 2)
def bell(f, fc, octaves, db): return 10 ** (db / 20 * np.exp(-(np.log2(np.maximum(f, 1) / fc) / octaves) ** 2))
def filt(x, sr, fn):
    f = np.fft.rfftfreq(len(x), 1 / sr)
    return np.fft.irfft(np.fft.rfft(x) * fn(f), len(x))
def rms(x): return np.sqrt(np.mean(x ** 2))
def resample(x, n):  # 끝과 처음이 이어진 소리의 길이 바꾸기
    X = np.fft.rfft(x); m = n // 2 + 1
    Y = np.zeros(m, complex); k = min(m, len(X)); Y[:k] = X[:k]
    return np.fft.irfft(Y, n) * n / len(x)

def save(name, x, sr=SR, level=None, top=.95):
    if level: x = x / rms(x) * level
    if np.abs(x).max() > top: x = np.tanh(x / top) * top
    sf.write(os.path.join(OUT, name + ".wav"), x, sr, subtype="PCM_16")

# ---------- 엔진 ----------
# 엔진이 1초에 도는 빠르기(rpm/120)를 일정한 간격으로 적은 곡선. 이웃한 바퀴가 가장 닮게 찾은 값
PULL = (.25, [7.284, 8.006, 10.671, 12.027, 13.884, 15.815, 17.301, 19.371, 21.632, 24.741, 25.482])
LIFT = (.2, [27.558, 27.348, 24.235, 22.005, 19.256, 17.037, 14.464, 13.148, 11.268, 8.638])
REAL = [31.5877, 1.5433, .0723, -2.6587, -.8202, -2.2116, -1.0275, -1.251, -.4583, -.2292]  # 실제 녹음(체비쇼프 다항식)

def cut_cycles(x, sr, speed):
    """소리 → [바퀴 수, N]과 바퀴마다의 rpm. 회전수가 변하는 것을 펴서 모든 바퀴의 길이를 같게 한다"""
    t = np.arange(len(x)) / sr; v = speed(t); ph = np.cumsum(v) / sr
    m = int(ph[-1] - ph[0]); g = ph[0] + np.arange(m * N) / N
    y = np.interp(np.interp(g, ph, t), t, x).reshape(m, N)
    size = np.log(np.sqrt((y ** 2).mean(1))); size = np.exp(np.polyval(np.polyfit(np.arange(m), size, 3), np.arange(m)))
    return y / size[:, None], np.interp(ph[0] + np.arange(m) + .5, ph, v) * 120

def engine_parts():
    out = []
    for name, (step, v) in (("pull", PULL), ("lift", LIFT)):
        x, sr = read(name); x = filt(x, sr, lambda f: hp(f, 32, 2))
        curve = CubicSpline(np.arange(len(v)) * step, np.log(v)); out.append(cut_cycles(x, sr, lambda t: np.exp(curve(t))))
    x, sr = read("v8", "recordings", ".wav"); x = filt(x, sr, lambda f: hp(f, 40, 2))[int(.01 * sr):int(1.14 * sr)]
    real, _ = cut_cycles(x, sr, lambda t: np.polynomial.chebyshev.chebval(np.linspace(-1, 1, len(t)), REAL))
    return (*out, real[3:28])

def chain(p, count, rng):
    """녹음 조각을 몇 바퀴씩 골라 count바퀴짜리 고리로 잇는다"""
    out = np.zeros(count * N); pos = 0
    while pos < count:
        size = min(int(rng.integers(5, 10)), count - pos)
        if count - pos - size < 3: size = count - pos
        s = rng.integers(0, len(p) - size)
        w = np.ones((size + 1) * N); r = np.linspace(0, 1, N, endpoint=False)
        w[:N] = r; w[-N:] = 1 - r
        out[(pos * N + np.arange(len(w))) % len(out)] += p[s:s + size + 1].reshape(-1) * w
        pos += size
    return out

def envelope(x, sr):
    """소리의 대략적인 음색 곡선(약 1/3 옥타브로 뭉갬)"""
    f = np.fft.rfftfreq(len(x), 1 / sr); P = np.abs(np.fft.rfft(x)) ** 2
    c = 2 ** np.arange(np.log2(40), np.log2(15000), 1 / 6)
    e = [P[(f > k / 2 ** .25) & (f < k * 2 ** .25)].mean() for k in c]
    return np.log2(c), np.log(np.convolve(np.pad(e, 1, "edge"), (.25, .5, .25), "valid")) / 2
def at(env, f): return np.interp(np.log2(np.maximum(f, 1)), *env)

def shape(x, want, amount, sr=SR, lo=-1.6, hi=1.9):
    """x의 음색을 want 곡선 쪽으로 amount만큼 옮긴다"""
    f = np.fft.rfftfreq(len(x), 1 / sr)
    return np.fft.irfft(np.fft.rfft(x) * np.exp(np.clip(amount * (at(want, f) - at(envelope(x, sr), f)), lo, hi)), len(x))

def swell(x, sr, ms):  # 소리가 순간순간 얼마나 센지
    w = np.hanning(int(sr * ms / 1000) | 1); e = np.sqrt(np.maximum(fftconvolve(np.pad(x ** 2, len(w) // 2, "wrap"), w / w.sum(), "valid"), 0)); return e / rms(e)

def engine(parts, rpm, load, seed):
    (pull, pull_rpm), (lift, lift_rpm), real = parts
    rng = np.random.default_rng(seed); count = max(16, round(2 * rpm / 120)); n = round(count * 120 / rpm * SR)
    rows, speeds = (pull, pull_rpm) if load else (lift[::-1], lift_rpm[::-1])
    a = int(np.clip(np.abs(speeds - rpm).argmin() - 8, 0, len(rows) - 16)); near = rows[a:a + 16]; src = speeds[a:a + 16].mean()
    if not load: near = near[::-1]
    x = resample(chain(near, count, rng), n)
    if rpm > src: x = shape(x, envelope(near.reshape(-1), src / 120 * N), .6)  # 음높이만 오르고 음색은 덜 바뀌게
    x /= rms(x)
    if rpm < 1000:  # 공회전은 AI가 만든 공회전을 그대로 쓰고, 음높이만 맞춘다
        y, sr = read("idle"); y = filt(y, sr, lambda f: hp(f, 40, 2)); env = envelope(y, sr)
        y = np.interp(np.arange(0, len(y) - 1, .72), np.arange(len(y)), y); k = min(n, len(y) - n) if len(y) < 2 * n else n // 4
        k = max(1, min(k, len(y) - n)); r = np.sqrt(np.linspace(0, 1, k)); z = y[:n].copy(); z[:k] = z[:k] * r + y[n:n + k] * r[::-1]
        z = shape(z, env, .5); x = x * .55 + z / rms(z) * .85
    # 실제 녹음의 거친 고음. 폭발에 맞춰 커졌다 작아진다
    q = np.clip(rpm / 3750, .3, 1.3); rasp = resample(chain(real, count, rng), n)
    rasp = filt(rasp, SR, lambda f: hp(f, 650, 3) * lp(f, 5200, 1)); rasp /= rms(rasp)
    k = np.fft.irfft(np.fft.rfft(swell(x, SR, 3)) * np.conj(np.fft.rfft(swell(rasp, SR, 3))), n)[:round(n / count)].argmax()
    x = x / rms(x) + np.roll(rasp, k) * swell(x, SR, 5) ** .8 * (.32 * q ** .5 if load else .10 * q ** .5)
    # 낮고 묵직하게. 회전에 딱 맞춘 아주 낮은 울림을 조금 더한다
    x = filt(x, SR, lambda f: hp(f, 34, 2) * shelf(f, 130, 3) * bell(f, 480, 1, 6) * bell(f, 1100, .9, 4.5))
    c = 2 * np.pi * count * np.arange(n) / n; deep = np.sin(3 * c) + .6 * np.sin(4 * c + 1) + .5 * np.sin(2 * c + 2)
    x = x / rms(x) + deep / rms(deep) * np.interp(rpm, (1000, 2600), (0, .28))
    x = np.tanh(x / rms(x) * (.7 if load else .45) + .1); x -= x.mean()
    x = filt(x, SR, lambda f: hp(f, 30) * (lp(f, 8000) if load else lp(f, 1500) * lp(f, 5000)))
    return x / rms(x)

def job(a):
    parts, i, load = a
    x = engine(parts, RPMS[i], load, 30 + i * 2 + load)
    return i, load, x

def line_up(done):
    """회전수가 바뀌며 소리가 겹칠 때 서로 지우지 않게, 바퀴의 시작을 이웃과 맞춘다"""
    def turn(x, count): return resample(np.fft.irfft(np.fft.rfft(x)[::count][:60], 2048), 2048)
    last = None
    for load, i in [(1, i) for i in range(len(RPMS))] + [(0, i) for i in range(len(RPMS))]:
        x = done[i, load]; count = max(16, round(2 * RPMS[i] / 120)); y = turn(x, count)
        ref = last if load else turn(done[i, 1], count)
        if ref is not None:
            k = np.fft.irfft(np.fft.rfft(ref) * np.conj(np.fft.rfft(y)), 2048).argmax(); x = np.roll(x, round(k / 2048 * len(x) / count)); y = turn(x, count)
        if load: last = y
        done[i, load] = x
        F = np.abs(np.fft.rfft(x)) ** 2; f = np.fft.rfftfreq(len(x), 1 / SR); band = lambda a, b: 10 * np.log10(F[(f >= a) & (f < b)].sum() / F.sum())
        print(f"{RPMS[i]} {'on ' if load else 'off'} {len(x) / SR:.1f}초 또렷함 {F[count::count].sum() / F[1:].sum():.2f} 이웃과 닮음 {np.corrcoef(ref, y)[0, 1] if ref is not None else 1:.2f}  ~150 {band(20, 150):.0f}  ~400 {band(150, 400):.0f}  ~1k {band(400, 1000):.0f}  ~3k {band(1000, 3000):.0f}  고음 {band(3000, 20000):.0f}dB  이음매 {abs(x[0] - x[-1]) / np.abs(np.diff(x)).max():.2f}  꼭대기 {np.abs(x).max():.1f}")
        save(f"engine-{'on' if load else 'off'}-{RPMS[i]}", x, level=.2)

# ---------- 타이어 ----------
def weave(pieces, n, size, seed):
    """조각들을 겹쳐 끝없이 이어지는 소리로. 겹치는 곳은 물결이 맞는 자리를 골라 출렁이지 않게 한다"""
    rng = np.random.default_rng(seed); hop = size // 2; count = n // hop; n = count * hop
    win = np.sin(np.pi * (np.arange(size) + .5) / size) ** 2; out = np.zeros(n)
    for k in range(count):
        idx = (np.arange(size) + k * hop) % n; y = pieces[k % len(pieces)]; best = None
        for a in rng.integers(0, len(y) - size, 160):
            s = y[a:a + size]; c = np.dot(out[idx][:hop], s[:hop])
            if k == count - 1: c += np.dot(out[idx][hop:], s[hop:])
            if best is None or c > best[0]: best = (c, s)
        out[idx] += best[1] * win
    return out

def even(x, sr, sec=.12):
    """크기가 들쭉날쭉한 소리를 고르게"""
    w = np.hanning(int(sec * sr) | 1); e = np.sqrt(np.maximum(fftconvolve(x ** 2, w / w.sum(), "same"), 0)); return x / np.maximum(e, e.max() * .2)

def ring(x, sr, sec):
    """끝을 처음에 겹쳐 끝없이 이어지게"""
    k = int(sec * sr); r = np.sqrt(np.linspace(0, 1, k)); y = x[:-k].copy(); y[:k] = y[:k] * r + x[-k:] * r[::-1]; return y

def tires():
    pieces = []
    for i in range(6):
        x, sr = read(f"skid-{i + 1}"); pieces.append(even(filt(x, sr, lambda f: hp(f, 380, 3) * lp(f, 6500) * bell(f, 750, .6, 5)), sr))
    save("tire-squeal", weave(pieces, int(4 * SR), int(.5 * SR), 1), level=.17)
    pieces = []
    for i in (1, 2):
        x, sr = read(f"slide-{i}"); pieces.append(even(filt(x, sr, lambda f: hp(f, 130, 2) * lp(f, 3000) * bell(f, 1600, .25, -7) * bell(f, 350, 1, 4)), sr, .3))
    save("tire-scrub", weave(pieces, int(4 * SR), int(.8 * SR), 2), level=.17)
    x, sr = read("road"); save("road", resample(ring(even(filt(x, sr, lambda f: hp(f, 50, 2)), sr, .5), sr, .6), round(5 * 32000)), 32000, level=.17)

# ---------- 바람 ----------
def wind():
    x, sr = read("wind"); y = ring(even(filt(x, sr, lambda f: hp(f, 60, 2)), sr, .9), sr, .8)
    save("wind", resample(y, round(len(y) * 32000 / sr)), 32000, level=.17)

# ---------- 배기, 터보, 부스트 ----------
def bangs():
    for i, (take, rate) in enumerate(((4, .85), (5, .95), (6, .78), (2, .9))):
        x, sr = read(f"pop-{take}"); e = swell(x, sr, 5); a = max(0, np.where(e > e.max() * .5)[0][0] - int(.004 * sr)); x = x[a:]  # 터지는 순간부터
        y = np.interp(np.arange(0, len(x) - 1, rate), np.arange(len(x)), x); n = int(.6 * SR); y = np.pad(y, (0, max(0, n - len(y))))[:n]; t = np.arange(n) / SR
        y = filt(y, SR, lambda f: hp(f, 45, 2) * lp(f, 4500)) * np.exp(-t / .16) * np.minimum(1, t / .001) * np.minimum(1, (t[-1] - t) / .1)
        z = np.tanh(y / np.abs(y).max() * 1.6); save(f"pop{i + 1}", z / np.abs(z).max() * .85)
    x, sr = read("blowoff"); x = filt(x, sr, lambda f: hp(f, 1300, 3) * bell(f, 3700, .6, 4)); e = swell(x, sr, 5); a = max(0, np.where(e > e.max() * .3)[0][0] - int(.02 * sr)); x = x[a:a + int(.6 * sr)]; t = np.arange(len(x)) / sr
    x *= np.minimum(1, t / .015) * np.clip((t[-1] - t) / .3, 0, 1) ** 1.5
    save("blowoff", x / np.abs(x).max() * .8, sr)
    x, sr = read("boost"); y = ring(even(filt(x, sr, lambda f: hp(f, 40, 2) * lp(f, 6000) * bell(f, 700, 1.2, 5)), sr, .5), sr, .6); save("boost", resample(y, round(len(y) * 32000 / sr)), 32000, level=.17)

def main():
    from multiprocessing import Pool
    os.makedirs(OUT, exist_ok=True)
    for p in os.listdir(OUT): os.remove(os.path.join(OUT, p))
    parts = engine_parts()
    with Pool(6) as pool: done = {(i, l): x for i, l, x in pool.imap(job, [(parts, i, l) for l in (1, 0) for i in range(len(RPMS))])}
    line_up(done)
    tires(); wind(); bangs()
    print(sum(os.path.getsize(os.path.join(OUT, p)) for p in os.listdir(OUT)) // 1024, "KB")

if __name__ == "__main__":
    main()
