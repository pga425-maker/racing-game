# 글로 써서 AI(Stable Audio 3 small sfx)로 게임 소리의 재료를 만든다. music-sfx 스킬의 연결 프로그램과 작업 순서를 쓴다.
# 먼저 ComfyUI를 켠다(docs/assets.md). 실행: python art/ai_sounds.py [이름 ...]  결과: .tools/takes/이름-번호.flac
import os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
SKILL = os.path.expanduser("~/.claude/skills/music-sfx")
OUT = os.path.join(HERE, "..", ".tools", "takes")
URL = "http://127.0.0.1:8188"
sys.path.insert(0, os.path.join(SKILL, "scripts"))
import comfy_client as comfy

# 이름: (길이 초, 몇 개, 글)
SOUNDS = {
    "idle": (8, 4, "Big American V8 muscle car engine idling, deep lumpy exhaust burble, close microphone at the tailpipe, steady, dry, outdoors"),
    "low": (8, 4, "Big American V8 muscle car engine held at constant low RPM, deep heavy exhaust rumble, close microphone at the tailpipe, steady, dry"),
    "mid": (8, 4, "Big American V8 muscle car engine held at constant medium RPM under load, deep growling exhaust, close microphone at the tailpipe, steady, dry"),
    "high": (8, 4, "Big American V8 race car engine held at constant high RPM under full throttle, loud deep roaring exhaust, close microphone, steady, dry"),
    "rev": (8, 4, "Big American V8 muscle car accelerating hard from low to high RPM in one gear, full throttle, deep loud exhaust roar, onboard microphone at the tailpipe"),
    "sweep": (10, 8, "Big American V8 muscle car, one long slow continuous acceleration from idle to redline at full throttle, deep loud exhaust roar, close microphone at the tailpipe, dry"),
    "decel": (10, 4, "Big American V8 muscle car at high RPM, throttle closed, long slow engine braking down to idle, deep burbling exhaust, close microphone at the tailpipe, dry"),
    "skid": (8, 6, "Continuous sustained car tire screech on dry asphalt, long steady high rubber squeal without pause, close microphone at the tire, no engine, no music, dry"),
    "slide": (8, 4, "Continuous rubber tire sliding sideways on rough asphalt, steady gritty friction hiss and low rumble without pause, close microphone, no engine, dry"),
    "squeal": (6, 4, "Car tires screeching continuously on dry asphalt during a long drift, close microphone, no engine"),
    "scrub": (6, 3, "Rubber car tires scrubbing and sliding on rough asphalt, low gritty friction noise, close microphone, no engine"),
    "road": (8, 3, "Car tires rolling fast on asphalt highway, constant low road noise, no engine"),
    "wind": (10, 3, "Strong wind rushing past a fast car at high speed, constant low roaring air noise, no engine"),
    "pop": (3, 6, "Single loud exhaust backfire bang from a race car, deep short explosive pop, close microphone, dry"),
    "blowoff": (3, 4, "Turbo blow-off valve releasing compressed air, one short sharp whoosh, close microphone, dry"),
    "boost": (6, 3, "Nitrous rocket thruster burning, constant deep roaring jet flame, close microphone"),
}

def main():
    names = sys.argv[1:] or list(SOUNDS)
    jobs = []
    for name in names:
        secs, count, text = SOUNDS[name]
        for i in range(count):
            wf = comfy.load_workflow(os.path.join(SKILL, "workflows", "sfx_stable_audio_3.api.json"))
            wf["25"]["inputs"]["ckpt_name"] = "stable_audio_3_small_sfx.safetensors"
            wf["6"]["inputs"]["text"] = text
            wf["11"]["inputs"]["seconds"] = secs
            wf["3"]["inputs"]["seed"] = 100 + i
            wf["57"] = {"class_type": "SaveAudio", "inputs": {"audio": ["12", 0], "filename_prefix": f"{name}-{i}"}}
            jobs.append((f"{name}-{i}", comfy.submit(URL, wf)))
    tmp = os.path.join(OUT, "tmp")
    for name, pid in jobs:
        t = time.time(); r = comfy.wait(URL, [pid], 900, .5)[0]
        if r["status"] != "done": print(name, r["status"], r.get("messages")); continue
        for f in comfy.fetch(URL, pid, tmp): os.replace(f, os.path.join(OUT, name + os.path.splitext(f)[1]))
        print(name, f"{time.time() - t:.1f}초", flush=True)

if __name__ == "__main__":
    main()
