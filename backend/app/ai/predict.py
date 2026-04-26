from functools import lru_cache

import torch
from transformers import BertTokenizer

from app.ai.model import load_model

DEVICE = "cuda" if torch.cuda.is_available() else "cpu"


@lru_cache(maxsize=1)
def get_tokenizer():
    return BertTokenizer.from_pretrained("bert-base-uncased")


@lru_cache(maxsize=1)
def get_model():
    return load_model(device=DEVICE)


def heuristic_override(text: str):
    normalized = text.lower()

    if any(phrase in normalized for phrase in ["already reported", "same incident", "duplicate complaint", "again reporting"]):
        return {"prediction": "duplicate", "confidence": 0.91, "source": "heuristic"}

    if any(phrase in normalized for phrase in ["false complaint", "fake case", "prank", "just testing"]):
        return {"prediction": "false", "confidence": 0.87, "source": "heuristic"}

    return None


def predict(text: str):
    if not text or not text.strip():
        return {"prediction": "original", "confidence": 0.5, "source": "empty-input"}

    override = heuristic_override(text)
    if override:
        return override

    tokenizer = get_tokenizer()
    model = get_model()

    encoded = tokenizer(
        text,
        return_tensors="pt",
        truncation=True,
        padding="max_length",
        max_length=128,
    )

    input_ids = encoded["input_ids"].to(DEVICE)
    attention_mask = encoded["attention_mask"].to(DEVICE)

    with torch.no_grad():
        logits = model(input_ids=input_ids, attention_mask=attention_mask)
        probabilities = torch.softmax(logits, dim=1)
        malicious_score = float(probabilities[0][1].item())

    prediction = "malicious" if malicious_score >= 0.5 else "original"
    confidence = malicious_score if prediction == "malicious" else 1 - malicious_score

    return {
        "prediction": prediction,
        "confidence": round(confidence, 4),
        "source": "lstm-bert",
    }
