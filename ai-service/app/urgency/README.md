# Urgency scoring

engine.py sums configured issue-type, safety, severity, location-activity proxy, similar-report, and accident contributions and caps the score at one. app/rules.json contains weights and priority thresholds. The API returns each contribution and its explanation. Density uses text place hints and actual nearby open report counts, not measured population data.
