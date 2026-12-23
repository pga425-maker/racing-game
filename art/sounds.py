# 시험차 소리 파일 만들기. 실행: python art/sounds.py
# 재료는 art/recordings/의 실제 녹음(전부 CC0). 출처는 docs/assets.md에 있다.
# 엔진: V8 녹음을 크랭크 두 바퀴씩 잘라 회전수별로 다시 잇는다. 한 바퀴가 딱 맞게 이어져 끊기지 않는다.
import os
import numpy as np, soundfile as sf

SR = 44100
HERE = os.path.dirname(os.path.abspath(__file__))
REC = os.path.join(HERE, "recordings")
OUT = os.path.join(HERE, "..", "src", "assets", "sounds")
RPMS = [750, 1150, 1750, 2600, 3500, 4500, 5700]  # src/audio/car-sound.js와 같게
N = 2048  # 한 바퀴(폭발 여덟 번)를 나눈 칸 수

def read(name):
    x, sr = sf.read(os.path.join(REC, name + ".wav"), always_2d=True)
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
# 녹음 속 엔진의 회전 빠르기 곡선(rpm/120, 체비쇼프 다항식). 배음에 에너지가 가장 모이게 찾은 값
SPEED = [31.5877, 1.5433, .0723, -2.6587, -.8202, -2.2116, -1.0275, -1.251, -.4583, -.2292]

def cut_cycles():
    """V8 녹음 → [바퀴 수, N]. 회전수가 오르는 것을 펴서 모든 바퀴의 길이를 같게 한다"""
    x, sr = read("v8")
    x = filt(x, sr, lambda f: hp(f, 40, 2))[int(.01 * sr):int(1.14 * sr)]
    t = np.arange(len(x)) / sr
    ph = np.cumsum(np.polynomial.chebyshev.chebval(np.linspace(-1, 1, len(x)), SPEED)) / sr
    y = np.interp(np.interp(ph[0] + np.arange(28 * N) / N, ph, t), t, x).reshape(28, N)[3:]
    size = np.sqrt((y ** 2).mean(1)); size = np.polyval(np.polyfit(np.arange(25), size, 3), np.arange(25))
    return y / size[:, None]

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

FIRE = [0, 1, 1, 0, 1, 0, 0, 1]
def pulses(rpm, count, rng):
    """낮은 회전수에서 폭발 하나하나가 들리게 하는 '두두둥'"""
    n = count * N; sr = N * rpm / 120; t = np.arange(n); out = np.zeros(n)
    f = np.fft.rfftfreq(n, 1 / sr); hit = np.zeros((2, n))
    tone = 1 + rng.normal(0, .12, 8)
    for i in range(count * 8):
        x = (t - i * N / 8 - rng.normal(0, N / 500)) % n
        a = tone[i % 8] * (1 + rng.normal(0, .1))
        hit[FIRE[i % 8]] += a * (1 - np.exp(-x / (N * .008))) * np.exp(-x / (N * .03 + .0025 * sr))
    for b, (h, L) in enumerate(zip(hit, (2.3, 2.6))):
        r = .62 * lp(f, 900) * np.exp(-2j * np.pi * f * 2 * L / 500)
        out += np.fft.irfft(np.fft.rfft(h - h.mean()) / (1 + r), n)
    return out / rms(out)

def engine(parts, rpm, load, seed):
    rng = np.random.default_rng(seed)
    count = max(12, round(1.5 * rpm / 120))
    n = round(count * 120 / rpm * SR)
    raw = parts.reshape(-1); src = 3750 / 120 * N
    env = envelope(raw, src)
    q = rpm / 3750
    y = chain(parts, count, rng)
    if not load:  # 발을 떼면 폭발 세기가 들쭉날쭉해진다
        g = 1 + rng.normal(0, .3, count * 8); g = np.interp(np.arange(len(y)) / (N / 8) % len(g), np.arange(len(g) + 1), np.append(g, g[0]))
        y = y * np.clip(g, .3, 1.8)
    x = resample(y, n)
    f = np.fft.rfftfreq(n, 1 / SR)
    keep = np.clip(.8 * (at(env, f) - at(env, f / q)), -1.6, 1.9)  # 음높이만 바뀌고 음색은 덜 바뀌게
    x = np.fft.irfft(np.fft.rfft(x) * np.exp(keep) * lp(f, min(15000, 14000 * q * 1.3), 1), n)
    x /= rms(x)
    low = np.clip((2300 - rpm) / 1500, 0, 1) * .75
    if low:
        p = resample(pulses(rpm, count, rng), n)
        have = envelope(p, SR)
        p = np.fft.irfft(np.fft.rfft(p) * np.exp(np.clip(.5 * (at(env, f) - at(have, f)), -2, 2)) * lp(f, 2200), n); p /= rms(p)
        k = np.fft.irfft(np.fft.rfft(x) * np.conj(np.fft.rfft(p)), n)[:round(n / count)].argmax()
        x = x * (1 - low) + np.roll(p, k) * low
    # 폭발에 맞춰 새는 바람 소리
    power = np.convolve(np.pad(x ** 2, 200, "wrap"), np.hanning(401) / 200, "valid")
    air = filt(rng.normal(0, 1, n), SR, lambda f: hp(f, 900) * lp(f, 4200, 2)); air = air / rms(air) * (power / power.mean()) ** .7
    x = x / rms(x) + air * (.10 if load else .05)
    # 낮고 묵직하게
    x = filt(x, SR, lambda f: hp(f, 32, 2) * shelf(f, 170, 6.5 if load else 5) * bell(f, 95, .7, 3.5) * bell(f, 420, .7, 1.5) * bell(f, 1700, .9, 2))
    # 녹음에 모자란 아주 낮은 울림. 회전에 딱 맞춰 넣는다
    c = 2 * np.pi * count * np.arange(n) / n; beat = 1 + .25 * np.sin(c) + .12 * np.sin(c / count * 3)
    deep = (np.sin(2 * c) * .8 + np.sin(3 * c + 1) * .5 + np.sin(4 * c + .5) * .6 * np.clip(3000 / rpm, .4, 1)) * beat
    x = x / rms(x) + deep / rms(deep) * np.interp(rpm, (900, 2600), (.12, .42)) * (1 if load else .8)
    x = np.tanh(x / rms(x) * (.75 if load else .5) + .12); x -= x.mean()
    x = filt(x, SR, lambda f: hp(f, 30) * (lp(f, 7000) if load else lp(f, 1100) * lp(f, 4000)))
    return x / rms(x)

def job(a):
    parts, i, load = a
    x = engine(parts, RPMS[i], load, 30 + i * 2 + load)
    save(f"engine-{'on' if load else 'off'}-{RPMS[i]}", x, level=.2)
    F = np.abs(np.fft.rfft(x)) ** 2; f = np.fft.rfftfreq(len(x), 1 / SR); k = max(12, round(1.5 * RPMS[i] / 120))
    band = lambda a, b: 10 * np.log10(F[(f >= a) & (f < b)].sum() / F.sum())
    return f"{RPMS[i]} {'on ' if load else 'off'} 또렷함 {F[k::k].sum() / F[1:].sum():.2f}  저음~150 {band(20, 150):.0f}  ~400 {band(150, 400):.0f}  ~1k {band(400, 1000):.0f}  ~3k {band(1000, 3000):.0f}  고음 {band(3000, 20000):.0f}dB  이음매 {abs(x[0] - x[-1]) / np.abs(np.diff(x)).max():.2f}  꼭대기 {np.abs(x).max():.1f}"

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

def tires():
    pieces, rough = [], []
    for name in ("tire-1", "tire-2"):
        x, sr = read(name)
        x = x[int(.28 * sr):int(1.18 * sr)] if name == "tire-1" else x[int(.02 * sr):int(.95 * sr)]
        w = int(.09 * sr); f = np.fft.rfftfreq(w * 4, 1 / sr); band = (f > 1050) & (f < 1600)
        spots = np.arange(0, len(x) - w, w // 2)
        P = [np.abs(np.fft.rfft(x[a:a + w] * np.hanning(w), w * 4))[band] ** 4 for a in spots]
        mid = [(p * f[band]).sum() / p.sum() for p in P]
        rate = 1130 / np.polyval(np.polyfit(spots + w / 2, mid, 2), np.arange(len(x)))
        pos = np.cumsum(rate) * sr / SR if False else np.interp(np.arange(0, np.sum(1 / rate), sr / SR), np.cumsum(1 / rate), np.arange(len(x)))
        y = np.interp(pos, np.arange(len(x)), x)
        e = np.sqrt(np.convolve(y ** 2, np.hanning(6001) / np.hanning(6001).sum(), "same")); y /= np.maximum(e, e.max() * .25)
        pieces.append(filt(y, SR, lambda f: hp(f, 420, 2) * lp(f, 6500) * bell(f, 1130, .16, 3)))
        rough.append(filt(y, SR, lambda f: hp(f, 260, 2) * lp(f, 3200) * bell(f, 1130, .22, -24) * bell(f, 2260, .2, -14)))
    save("tire-squeal", weave(pieces, int(3.4 * SR), int(.42 * SR), 1), level=.17)
    save("tire-scrub", weave(rough, int(2.6 * SR), int(.3 * SR), 2), level=.17)
    x, sr = read("asphalt"); x = filt(x, sr, lambda f: hp(f, 60, 2)); k = int(.5 * sr); r = np.sqrt(np.linspace(0, 1, k))
    y = x[:-k].copy(); y[:k] = y[:k] * r + x[-k:] * r[::-1]
    save("road", y, sr, level=.17)

# ---------- 바람 ----------
def wind():
    """높낮이별로 따로 일렁이는 바람. 낮은 쪽은 천천히 크게, 높은 쪽은 잘게 흔들린다"""
    sr = 32000; n = 8 * sr; rng = np.random.default_rng(8); f = np.fft.rfftfreq(n, 1 / sr)
    def slow(hz): x = np.fft.irfft(np.fft.rfft(rng.normal(0, 1, n)) * np.exp(-(f / hz) ** 2), n); return x / x.std()
    gust = slow(.5); out = np.zeros(n)
    for i, c in enumerate(55 * 2 ** (np.arange(15) / 2)):
        b = np.fft.irfft(np.fft.rfft(rng.normal(0, 1, n)) * np.exp(-(np.log2(np.maximum(f, 1) / c) / .32) ** 2), n)
        out += b / rms(b) * 10 ** (-(abs(np.log2(c / 260)) ** 1.35) * 3.4 / 20) * np.exp(.20 * gust + .30 * slow(1.2 + .5 * i) + .16 * slow(6 + i))
    save("wind", out, sr, level=.17)

# ---------- 배기, 터보, 부스트 ----------
def bangs():
    for i, (name, rate, thump, dark) in enumerate((("bang-1", .62, 62, 1900), ("bang-2", .72, 74, 2600), ("bang-1", .85, 82, 3000), ("bang-2", .55, 56, 1700))):
        x, sr = read(name)
        if name == "bang-1": x = x[:int(.24 * sr)]  # 두 번째 소리 앞까지만
        y = np.interp(np.arange(0, len(x) - 1, rate * sr / SR), np.arange(len(x)), x); n = int(.55 * SR)
        y = np.pad(y, (0, max(0, n - len(y))))[:n]; t = np.arange(n) / SR
        y = filt(y, SR, lambda f: hp(f, 60, 2) * lp(f, dark, 2) * bell(f, 220, 1, 5)); y *= np.exp(-t / .12); y /= np.abs(y).max()
        body = np.sin(2 * np.pi * (thump * t + .9 * (1 - np.exp(-t / .018)))) * np.exp(-t / .07) * np.minimum(1, t / .002)
        z = np.tanh((y + body * .7) * 1.5) * np.minimum(1, (n - np.arange(n)) / (.08 * SR))
        z[:40] *= np.linspace(0, 1, 40)
        save(f"pop{i + 1}", z / np.abs(z).max() * .85)
    x, sr = read("turbo"); x = x[int(.84 * sr):int(1.56 * sr)]
    x = filt(x, sr, lambda f: hp(f, 1500, 3) * bell(f, 3700, .4, 4)); t = np.arange(len(x)) / sr
    x *= np.minimum(1, t / .03) * np.clip((t[-1] - t) / .3, 0, 1) ** 1.5
    save("blowoff", x / np.abs(x).max() * .8, sr)
    x, sr = read("roar"); y = resample(x, round(len(x) * 32000 / sr))
    save("boost", filt(y, 32000, lambda f: hp(f, 45, 2) * shelf(f, 200, 6) * lp(f, 5000)), 32000, level=.17)

def main():
    from multiprocessing import Pool
    os.makedirs(OUT, exist_ok=True)
    for p in os.listdir(OUT): os.remove(os.path.join(OUT, p))
    parts = cut_cycles()
    print(f"바퀴 {len(parts)}개, 이웃끼리 닮은 정도 {np.mean([np.corrcoef(parts[i], parts[i + 1])[0, 1] for i in range(24)]):.2f}")
    with Pool(6) as pool:
        for line in pool.imap(job, [(parts, i, l) for l in (1, 0) for i in range(len(RPMS))]): print(line)
    tires(); wind(); bangs()
    print(sum(os.path.getsize(os.path.join(OUT, p)) for p in os.listdir(OUT)) // 1024, "KB")

if __name__ == "__main__":
    main()
