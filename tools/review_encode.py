# Rebuild real-time video from a review recording: frame timestamps (wall clock) times K = content time.
# usage: python3 tools/review_encode.py <dir> <out.mp4> [fps=30] [startMark] [endMark]
import json, subprocess, sys, os
d, out = sys.argv[1], sys.argv[2]
fps = int(sys.argv[3]) if len(sys.argv) > 3 else 30
meta = json.load(open(os.path.join(d, 'frames.json')))
K, fr = meta['K'], meta['frames']
t0 = fr[0]['ts']
lst = os.path.join(d, 'list.txt')
with open(lst, 'w') as f:
    f.write('ffconcat version 1.0\n')
    for a, b in zip(fr, fr[1:]):
        f.write(f"file 'frames/{a['file']}'\nduration {max(0.001, (b['ts'] - a['ts']) * K):.5f}\n")
    f.write(f"file 'frames/{fr[-1]['file']}'\nduration 1.0\nfile 'frames/{fr[-1]['file']}'\n")
vf = f"fps={fps},scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p"
subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-vf', vf, '-c:v', 'libx264', '-crf', '20', '-preset', 'slow', '-movflags', '+faststart', out], check=True)
span = (fr[-1]['ts'] - t0)
gaps = sorted(((b['ts'] - a['ts']) * K for a, b in zip(fr, fr[1:])), reverse=True)
print(json.dumps({'frames': len(fr), 'content_secs': round(span * K, 1), 'avg_fps': round(len(fr) / (span * K), 1), 'worst_gaps_ms': [round(g * 1000) for g in gaps[:5]], 'marks': [(m['m'], round((m['ts'] - t0) * K, 1)) for m in meta['marks']]}))
