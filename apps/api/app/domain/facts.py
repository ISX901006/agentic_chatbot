"""Typed view of knowledge/facts.json, the single source of truth for
deterministic fact checks (layer 3)."""

from __future__ import annotations

from pathlib import Path

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel


class _Model(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="ignore")


class Battery(_Model):
    anc_on_hours: float
    anc_on_with_case_hours: float
    anc_off_hours: float

    def figures(self) -> set[float]:
        return {self.anc_on_hours, self.anc_on_with_case_hours, self.anc_off_hours}


class ModelFacts(_Model):
    name: str
    aliases: list[str]
    price_usd: float
    battery: Battery
    case_features: list[str]


class SharedFacts(_Model):
    chip: str
    ip_rating: str
    weight_per_earbud_grams: float
    bluetooth: str
    quick_charge_minutes: float
    quick_charge_hours: float
    recycled_content_percent: float
    fiber_based_packaging_percent: float
    features: list[str]


class FactTable(_Model):
    version: str
    product: str
    currency: str
    models: dict[str, ModelFacts]
    shared: SharedFacts

    def all_battery_figures(self) -> set[float]:
        return {f for m in self.models.values() for f in m.battery.figures()}


def load_fact_table(path: Path) -> FactTable:
    return FactTable.model_validate_json(path.read_text("utf-8"))
