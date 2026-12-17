"""Layer 3a: numeric / unit / price / model claims vs knowledge/facts.json.

Model-aware: a battery or price figure is checked against the model named in
the same sentence (nearest alias). Unknown figures are hard failures, e.g.
"30 hours battery" fails; "up to 5 hours ... Wireless Charging Case" passes.
"""

from __future__ import annotations

import re
from collections.abc import Callable

from app.domain.compliance.text import sentences
from app.domain.facts import FactTable
from app.domain.models import Violation

HOURS = re.compile(r"(\d+(?:\.\d+)?)\s*(?:-\s*)?(?:hours?|hrs?|h)\b", re.IGNORECASE)
USD_PRICE = re.compile(r"(?<![A-Za-z])(?:US\$|USD\s?|\$)\s?(\d+(?:\.\d{1,2})?)")
LOCAL_PRICE = re.compile(r"(?<![A-Za-z])(?:S\$|SGD)\s?\d", re.IGNORECASE)
IP_RATING = re.compile(r"\bIP[0-9X]{2}\b", re.IGNORECASE)
CHIP = re.compile(r"\b([A-Z]\d{1,2})\s+chip\b")
WEIGHT = re.compile(r"(\d+(?:\.\d+)?)\s*(?:g|grams?)\b", re.IGNORECASE)
BLUETOOTH = re.compile(r"Bluetooth\s+(\d(?:\.\d)?)", re.IGNORECASE)
PERCENT = re.compile(r"(\d+(?:\.\d+)?)\s*%\s*(\w+)?", re.IGNORECASE)

Check = Callable[[str, FactTable], list[Violation]]


def _hard(rule: str, message: str, excerpt: str) -> Violation:
    return Violation(rule=rule, severity="hard", message=message, excerpt=excerpt)


def model_in_sentence(sentence: str, facts: FactTable) -> str | None:
    """Key of the model whose alias appears in the sentence (longest alias wins)."""
    lower = sentence.lower()
    best: tuple[int, str] | None = None
    for key, model in facts.models.items():
        for alias in [model.name, *model.aliases]:
            if alias.lower() in lower and (best is None or len(alias) > best[0]):
                best = (len(alias), key)
    return best[1] if best else None


def check_battery(sentence: str, facts: FactTable) -> list[Violation]:
    out: list[Violation] = []
    model_key = model_in_sentence(sentence, facts)
    quick = facts.shared.quick_charge_hours if "minute" in sentence.lower() else None
    for m in HOURS.finditer(sentence):
        value = float(m.group(1))
        if value == quick:
            continue
        allowed = (
            facts.models[model_key].battery.figures() if model_key else facts.all_battery_figures()
        )
        if value not in allowed:
            where = facts.models[model_key].name if model_key else "any AirPods 5 model"
            out.append(_hard("fact_battery", f"{m.group(0)} does not match {where}", sentence))
        elif model_key is None and _differs_by_model(value, facts):
            out.append(
                Violation(
                    rule="fact_battery_model",
                    severity="soft",
                    message=f"{m.group(0)} is model-specific; name the model",
                    excerpt=sentence,
                )
            )
    return out


def _differs_by_model(value: float, facts: FactTable) -> bool:
    return any(value not in m.battery.figures() for m in facts.models.values())


def check_price(sentence: str, facts: FactTable) -> list[Violation]:
    out: list[Violation] = []
    if LOCAL_PRICE.search(sentence):
        out.append(_hard("fact_price_local", "Local (SGD) pricing is not verified", sentence))
    model_key = model_in_sentence(sentence, facts)
    prices = {m.price_usd for m in facts.models.values()}
    for m in USD_PRICE.finditer(sentence):
        value = float(m.group(1))
        expected = facts.models[model_key].price_usd if model_key else None
        if value not in prices or (expected is not None and value != expected):
            out.append(_hard("fact_price", f"{m.group(0)} is not a listed US price", sentence))
    return out


def check_specs(sentence: str, facts: FactTable) -> list[Violation]:
    s = facts.shared
    out: list[Violation] = []
    for m in IP_RATING.finditer(sentence):
        if m.group(0).upper() != s.ip_rating:
            out.append(_hard("fact_ip_rating", f"{m.group(0)} should be {s.ip_rating}", sentence))
    for m in CHIP.finditer(sentence):
        if m.group(1) != s.chip:
            out.append(_hard("fact_chip", f"{m.group(1)} chip should be {s.chip}", sentence))
    for m in WEIGHT.finditer(sentence):
        if float(m.group(1)) != s.weight_per_earbud_grams:
            out.append(_hard("fact_weight", f"{m.group(0)} is not the listed weight", sentence))
    for m in BLUETOOTH.finditer(sentence):
        if m.group(1) != s.bluetooth:
            out.append(_hard("fact_bluetooth", f"Bluetooth {m.group(1)} is wrong", sentence))
    return out


def _expected_percent(word: str, sentence: str, facts: FactTable) -> float | None:
    """Which published percentage a figure refers to (word after % first)."""
    lower = sentence.lower()
    if word.startswith("recycl") or (not word.startswith("fib") and "recycl" in lower):
        return facts.shared.recycled_content_percent
    if word.startswith(("fib", "packag")) or "packaging" in lower:
        return facts.shared.fiber_based_packaging_percent
    return None


def check_percentages(sentence: str, facts: FactTable) -> list[Violation]:
    out: list[Violation] = []
    for m in PERCENT.finditer(sentence):
        expected = _expected_percent((m.group(2) or "").lower(), sentence, facts)
        if expected is None or float(m.group(1)) != expected:
            out.append(_hard("fact_percentage", f"{m.group(0).strip()} is unsupported", sentence))
    return out


CHECKS: tuple[Check, ...] = (check_battery, check_price, check_specs, check_percentages)


def check_facts(text: str, facts: FactTable) -> list[Violation]:
    return [v for sentence in sentences(text) for check in CHECKS for v in check(sentence, facts)]
