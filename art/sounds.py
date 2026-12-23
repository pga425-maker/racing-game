# 시험차 소리 파일 만들기 (녹음 없음, 전부 계산). 실행: python art/sounds.py
# 8기통의 폭발 순서 → 배기관 울림 → 흡기, 기계 소리를 더해서 회전수별 반복 소리를 만든다.
# 한 바퀴가 정확히 반복되게 계산해서 이어지는 곳에서 툭 소리가 나지 않는다.
import os, subprocess, tempfile
import numpy as np, soundfile as sf

SR = 44100
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src", "assets", "sounds")
RPMS = [1000, 1700, 2600, 3700, 5000, 6400, 8000]
FIRE = [0, 1, 1, 0, 1, 0, 0, 1]  # 터지는 순서대로 왼쪽(0) / 오른쪽(1) 배기관
HEADER = [.58, .74, .62, .81, .66, .55, .78, .70]  # 기통마다 다른 배기관 길이(m)
C = 510.0  # 뜨거운 배기가스 속 소리 빠르기

def lp(f, fc, n=1): return 1 / (1 + 1j * f / fc) ** n
def hp(f, fc, n=1): return (1j * f / fc / (1 + 1j * f / fc)) ** n
def peak(f, fc, q, g): return 1 + g * (1j * f * fc / q) / (fc * fc - f * f + 1j * f * fc / q)
def pipe(f, L, r, fc):  # 끝이 열린 관: 되돌아온 소리가 겹쳐 울린다
    back = r * lp(f, fc) * np.exp(-2j * np.pi * f * 2 * L / C)
    return np.exp(-2j * np.pi * f * L / C) / (1 + back)

def engine(rpm, load, seed):
    rng = np.random.default_rng(seed)
    cycles = max(12, round(1.5 * rpm / 120))
    n = round(cycles * 120 / rpm * SR)
    per = n / cycles  # 폭발 한 바퀴(크랭크 두 바퀴)의 칸 수
    f = np.fft.rfftfreq(n, 1 / SR)
    t = np.arange(n)
    banks, noise_env, intake = [np.zeros(n), np.zeros(n)], np.zeros(n), np.zeros(n)
    jitter = .022 if load else .09
    if rpm < 1300: jitter += .05
    tone = 1 + rng.normal(0, .06, 8)  # 기통마다 조금씩 다른 세기
    deg = per / 720
    for c in range(cycles):
        for k in range(8):
            a = tone[k] * (1 + rng.normal(0, jitter))
            at = (c + k / 8) * per + rng.normal(0, .25 if load else .9) * deg + HEADER[k] / C * SR
            x = (t - at) % n
            rise, fall = max(4 * deg, 5), 26 * deg + .0007 * SR
            blow = (1 - np.exp(-x / rise)) * np.exp(-x / fall)
            push = np.where(x < 200 * deg, np.sin(np.pi * x / (200 * deg)) ** 2, 0)
            p = a * (blow * (1.0 if load else .42) + push * (.22 if load else .3))
            banks[FIRE[k]] += p
            noise_env += np.maximum(p, 0) ** 1.3
            y = (t - at + 150 * deg) % n
            intake -= a * np.where(y < 230 * deg, np.abs(np.sin(np.pi * y / (230 * deg))) ** 1.5, 0)
    white = np.fft.rfft(rng.normal(0, 1, n))
    hiss = np.fft.irfft(white * hp(f, 500) * lp(f, 5200, 2), n)
    hiss = hiss / hiss.std() * noise_env / noise_env.max()
    L, R = (np.fft.rfft(b - b.mean()) for b in banks)
    drive = 1.0 if load else .55
    out = 0
    for near, far, length, det in ((L, R, 1.95, 1.0), (R, L, 2.12, .97)):
        src = near + .3 * far * np.exp(-2j * np.pi * f * .0016)
        src = src / np.sqrt(n) + np.fft.rfft(hiss) / np.sqrt(n) * (.13 if load else .07) * np.abs(banks[0]).std() * 2
        x = np.fft.irfft(src * pipe(f, .62 * det, .45, 2600) * pipe(f, length, .58, 1500) * hp(f, 45), n)
        x = x / x.std()
        x = np.tanh(x * drive * 1.1 + .22) - np.tanh(.22)  # 세게 밀릴수록 거칠어진다
        out = out + x
    X = np.fft.rfft(out)
    X = X * hp(f, 95) * peak(f, 125, 1.2, .8) * peak(f, 310, 1.6, .7) * peak(f, 900, 1.4, .55 if load else .2) * peak(f, 2300, 1.1, .8 if load else .15)
    X = X * lp(f, 6500 if load else 2600, 2)
    ex = np.fft.irfft(X, n); ex /= ex.std()
    # 흡기: 밟을 때만 크게
    I = np.fft.rfft(np.tanh(intake / intake.std() * .9))
    I = I * hp(f, 120) * peak(f, 210, 2.5, 2.2) * peak(f, 460, 3, 2.0) * peak(f, 1150, 3, 1.2) * lp(f, 2200, 2)
    inn = np.fft.irfft(I, n); inn /= inn.std()
    # 기계 소리: 체인과 밸브
    whine = np.zeros(n)
    for order, g in ((17, 1), (34, .5), (23, .5)):
        whine += g * np.sin(2 * np.pi * order * 2 * cycles * t / n + order)
    tick = np.fft.irfft(np.fft.rfft(rng.normal(0, 1, n) * (((t / per * 16) % 1) < .12)) * hp(f, 1800, 2) * lp(f, 7000), n)
    mech = whine / whine.std() * .02 + tick / tick.std() * (.03 if rpm < 1300 else .02)
    x = ex + inn * (.5 if load else .1) + mech
    x /= np.sqrt(np.mean(x ** 2))
    return x, cycles

def save(name, x, peak_db=None):
    sf.write(os.path.join(OUT, name + ".wav"), np.clip(x, -1, 1), SR, subtype="PCM_16")
    return len(x) / SR

def smooth_noise(n, hz, rng):
    """n칸마다 반복되는 느린 흔들림"""
    f = np.fft.rfftfreq(n, 1 / SR)
    x = np.fft.irfft(np.fft.rfft(rng.normal(0, 1, n)) * np.exp(-(f / hz) ** 2), n)
    return x / x.std()

def pops():
    """배기구 '펑' 세 가지"""
    for i, (hz, dec, bright) in enumerate(((78, .055, 1.0), (96, .04, 1.4), (64, .075, .8))):
        rng = np.random.default_rng(50 + i)
        n = int(.45 * SR); t = np.arange(n) / SR
        body = np.sin(2 * np.pi * (hz * t + 45 * .02 * (1 - np.exp(-t / .02)))) * np.exp(-t / dec)
        crack = np.zeros(n)
        for at, g in ((0, 1), (.011 + .004 * i, .55), (.027 + .006 * i, .3)):
            k = int(at * SR); e = np.exp(-(t[: n - k]) / .009)
            crack[k:] += g * rng.normal(0, 1, n - k) * e
        f = np.fft.rfftfreq(n, 1 / SR)
        crack = np.fft.irfft(np.fft.rfft(crack) * hp(f, 250) * lp(f, 3800 * bright, 2) * peak(f, 700, 1.5, 1.5), n)
        tail = np.fft.irfft(np.fft.rfft(rng.normal(0, 1, n) * np.exp(-t / .1)) * hp(f, 120) * lp(f, 900, 2), n)
        x = np.tanh((body * .8 + crack / np.abs(crack).max() * 1.1 + tail / np.abs(tail).max() * .22) * 1.6)
        x *= np.minimum(1, (n - np.arange(n)) / (.05 * SR))
        save(f"pop{i + 1}", x / np.abs(x).max() * .9)

def screech():
    """타이어 끼익. earshot(tyres/screech, 출처 표시 필요 없음)이 계산한 소리의 음높이를 고르게 펴고, 조각을 겹쳐 반복되게 한다"""
    pieces = []
    with tempfile.TemporaryDirectory() as d:
        for seed in range(3):
            p = os.path.join(d, f"{seed}.wav")
            subprocess.run(["earshot", "make", "car tyres screeching", "--sound", "tyres/screech", "--seed", str(seed), "-o", p], check=True, capture_output=True)
            x, sr = sf.read(p, always_2d=True); x = x[:, 0]
            w = int(.12 * sr); f = np.fft.rfftfreq(w * 4, 1 / sr); band = (f > 700) & (f < 1500)
            at = np.arange(int(.05 * sr), int(1.6 * sr), w // 2)
            power = [np.abs(np.fft.rfft(x[a:a + w] * np.hanning(w), w * 4))[band] ** 2 for a in at]
            mid = [(q * f[band]).sum() / q.sum() for q in power]
            fit = np.polyfit(at + w / 2, mid, 2)
            rate = 1080 / np.polyval(fit, np.arange(int(.05 * sr), int(1.65 * sr)))
            pos = int(.05 * sr) + np.cumsum(rate) * sr / SR
            pos = pos[pos < 1.65 * sr]
            y = np.interp(pos, np.arange(len(x)), x)
            env = np.sqrt(np.convolve(y ** 2, np.hanning(4001) / np.hanning(4001).sum(), "same"))
            pieces.append(y / np.maximum(env, env.max() * .2))
    n = int(3.2 * SR); size = int(.8 * SR); out = np.zeros(n); rng = np.random.default_rng(3)
    win = np.sin(np.pi * (np.arange(size) + .5) / size)
    for k in range(8):
        y = pieces[k % 3]; a = rng.integers(0, len(y) - size)
        out[(np.arange(size) + k * size // 2) % n] += y[a:a + size] * win
    save("screech", out / np.sqrt(np.mean(out ** 2)) * .17)

def job(a):
    i, load = a
    rpm = RPMS[i]
    x, cycles = engine(rpm, load, 10 + i * 2 + load)
    x = x * .2
    if np.abs(x).max() > .97: x = np.tanh(x / .97) * .97
    save(f"engine-{'on' if load else 'off'}-{rpm}", x)
    F = np.abs(np.fft.rfft(x)) ** 2  # 음이 얼마나 또렷한지: 폭발 주기의 배수에 모인 에너지
    return f"{rpm} {'on ' if load else 'off'} 또렷함 {F[cycles::cycles].sum() / F[1:].sum():.2f}, 가장 센 음 {np.argmax(F[1:]) + 1} / {cycles}, 이음매 {abs(x[0] - x[-1]) / np.abs(np.diff(x)).max():.2f}"

def main():
    from multiprocessing import Pool
    os.makedirs(OUT, exist_ok=True)
    with Pool(6) as pool:
        for line in pool.imap(job, [(i, l) for i in range(len(RPMS)) for l in (1, 0)]): print(line)
    pops()
    screech()
    print(sum(os.path.getsize(os.path.join(OUT, p)) for p in os.listdir(OUT)) // 1024, "KB")

if __name__ == "__main__":
    main()
