# Prototype classifier

engine.py implements deterministic English category patterns, simple negation suppression, explicit citizen-hint fallback, and rule-support confidence. No trained model or image recognition is used. main.py exposes the bounded /classify contract; a future NLP model can replace the engine while retaining response provenance and warnings.
