"""Time-of-day and academic-calendar context scoring in Asia/Kolkata."""
from __future__ import annotations

from datetime import datetime
import json
import os
from pathlib import Path
import re
from zoneinfo import ZoneInfo

_DEFAULT_CALENDAR_PATH = Path(__file__).resolve().with_name('calendar.json')
IST = ZoneInfo('Asia/Kolkata')


def load_calendar() -> dict:
    custom = os.environ.get('ACADEMIC_CALENDAR_PATH', '').strip()
    path = Path(custom) if custom else _DEFAULT_CALENDAR_PATH
    with path.open(encoding='utf-8') as f:
        return json.load(f)


def _parse_hhmm(hhmm: str) -> int:
    h, m = hhmm.split(':')
    return int(h) * 60 + int(m)


def _parse_timestamp(created_at: str | None) -> datetime:
    if not created_at:
        return datetime.now(IST)
    try:
        iso = created_at.replace('Z', '+00:00')
        dt = datetime.fromisoformat(iso)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=IST)
        return dt.astimezone(IST)
    except ValueError:
        return datetime.now(IST)


def evaluate_time_context(
    category: str,
    text: str,
    created_at: str | None = None,
    location_type: str | None = None,
) -> list[tuple[str, float, str]]:
    cal = load_calendar()
    dt = _parse_timestamp(created_at)
    date_str = dt.strftime('%Y-%m-%d')
    minutes = dt.hour * 60 + dt.minute
    weekday = dt.weekday()  # 0=Mon .. 6=Sun

    holidays = set(cal.get('holidays', []))
    is_holiday = date_str in holidays

    low_text = (text or '').lower()
    low_cat = (category or '').lower()
    is_hostel_loc = (location_type or '').lower() == 'hostel' or bool(re.search(r'\b(?:hostel|mess|warden)\b', f'{low_cat} {low_text}'))

    factors: list[tuple[str, float, str]] = []

    # 1. Hostel/mess water, power, or security issues during night window (22:00 - 06:00 IST)
    night = cal.get('hostelNightWindow', {'start': '22:00', 'end': '06:00'})
    night_start = _parse_hhmm(night['start'])
    night_end = _parse_hhmm(night['end'])
    in_night = (minutes >= night_start or minutes < night_end) if night_start > night_end else (night_start <= minutes < night_end)
    if in_night and is_hostel_loc and re.search(
        r'\b(?:water|paani|pani|power|electricity|bijli|light|security|guard|lock|gate|medical)\b|पानी|बिजली|सुरक्षा',
        f'{low_cat} {low_text}',
        re.IGNORECASE | re.UNICODE,
    ):
        factors.append((
            'Hostel night window',
            0.14,
            f'Reported at {dt.strftime("%H:%M")} IST during hostel night hours ({night["start"]}–{night["end"]}).',
        ))

    # 2. Exam week boost for academic/exam/IT/AV/HVAC
    exam_week_name = None
    for ew in cal.get('examWeeks', []):
        if ew['start'] <= date_str <= ew['end']:
            exam_week_name = ew['name']
            break

    exam_relevant = any(k in low_cat for k in ('exam', 'erp', 'wi-fi', 'projector', 'electrical', 'ac', 'email'))
    if exam_week_name and exam_relevant:
        factors.append((
            'Academic exam week',
            0.12,
            f'Submitted during {exam_week_name} ({date_str}).',
        ))

    # 3. Lecture hours boost (Mon-Sat 08:30-17:00 IST, non-holiday)
    lec = cal.get('lectureHours', {'days': [0, 1, 2, 3, 4, 5], 'start': '08:30', 'end': '17:00'})
    in_lecture = (
        not is_holiday
        and weekday in lec.get('days', [0, 1, 2, 3, 4, 5])
        and _parse_hhmm(lec['start']) <= minutes <= _parse_hhmm(lec['end'])
    )
    lecture_relevant = any(k in low_cat for k in ('projector', 'wi-fi', 'erp', 'electrical', 'ac', 'computer lab'))
    if in_lecture and lecture_relevant and not is_hostel_loc:
        factors.append((
            'Active lecture hours',
            0.06,
            f'Submitted at {dt.strftime("%H:%M")} IST during scheduled lecture hours.',
        ))

    return factors
