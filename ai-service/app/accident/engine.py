"""Content-dependent motion screening, not a trained accident classifier.

The web client decodes the uploaded video to bounded grayscale samples. A future
server decoder/trained detector can replace this interface without changing review.
"""
import base64
import math

VERSION = 'motion-screen-1.0'

def screen_video(frames, duration):
    pixels = [list(base64.b64decode(frame['pixels'], validate=True)) for frame in frames]
    if any(len(frame) != 576 for frame in pixels):
        raise ValueError('Each sample must contain 32 x 18 grayscale pixels.')
    times = [frame['time'] for frame in frames]
    if any(not math.isfinite(t) or t < 0 or t > duration for t in times) or any(a >= b for a, b in zip(times, times[1:])):
        raise ValueError('Frame timestamps must increase within the video duration.')
    motion = [0.0]
    for before, after in zip(pixels, pixels[1:]):
        # Remove uniform illumination changes; do not flag a simple scene fade.
        shifts = [b - a for a, b in zip(before, after)]
        offset = sorted(shifts)[len(shifts) // 2]
        motion.append(sum(min(255, abs(shift - offset)) for shift in shifts) / (576 * 255))
    events = []
    for index in range(1, len(motion)):
        baseline = sum(motion[max(0, index - 4):index]) / min(4, index)
        change = max(0.0, motion[index] - baseline)
        score = min(1.0, 3.5 * motion[index] + 4.0 * change)
        if motion[index] >= .035 and score >= .30:
            candidate = {'time': round(times[index], 3), 'score': round(score, 3), 'motion': round(motion[index], 4),
                         'reason': 'Abrupt spatial motion change. Traffic, camera motion or scene edits can also cause this signal.'}
            if events and candidate['time'] - events[-1]['time'] <= 2:
                if candidate['score'] > events[-1]['score']:
                    events[-1] = candidate
            else:
                events.append(candidate)
    return {'method': 'grayscale_motion_heuristic', 'version': VERSION, 'trainedModel': False,
            'label': 'Prototype Detection', 'events': sorted(events, key=lambda item: -item['score'])[:8],
            'framesAnalyzed': len(frames), 'duration': duration,
            'summary': 'Motion candidates require human review.' if events else 'No motion candidate exceeded the prototype threshold. This does not establish that the video is safe.',
            'limitations': ['Scores measure a motion heuristic, not accident probability or validated accuracy.',
                           'No vehicle, injury or collision recognition is performed.',
                           'Sparse frames can miss brief incidents; inspect the original video.']}
