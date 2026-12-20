"""The format of a task's success and failure criteria.

    {"schema_version": 1, "rule": {"type": "custom_event", "name": "order_placed",
        "properties": [{"name": "product_ids", "match": "contains", "value": "p9"}]}}

Rules:
- url_matches            a page of the attempt has this address
- interaction_occurred   a click, change or submit on this selector, for tasks where the
                         action itself is the goal: a submit does not prove it worked
- custom_event           the site reported this with BehaviorLens.track()
- all, any               every rule, or at least one

`schema_version` lets a later format be told apart from criteria already stored.
"""

import re
from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StrictBool,
    StrictFloat,
    StrictInt,
    StringConstraints,
    field_validator,
    model_validator,
)

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2048)]
Name = Annotated[str, StringConstraints(pattern=r"^[a-z][a-z0-9_]{0,63}$")]
PROPERTY_NAME_PATTERN = re.compile(r"^[a-z][a-z0-9_]{0,63}$")

# Keep in step with BLOCKED_PROPERTY_TOKENS in recorder/src/core/track.js.
# Checked against underscore-separated tokens so compound keys like first_name or
# user_email are refused without blocking innocent words like shipping_method.
BLOCKED_PROPERTY_TOKENS = (
    "email",
    "phone",
    "mobile",
    "name",
    "username",
    "user",
    "address",
    "street",
    "city",
    "zip",
    "postal",
    "password",
    "passwd",
    "secret",
    "token",
    "card",
    "cvv",
    "ssn",
    "ip",
    "dob",
    "birth",
    "birthday",
)
PropertyCode = Annotated[str, StringConstraints(strict=True, pattern=r"^[A-Za-z0-9_.:-]{1,64}$")]


class _Strict(BaseModel):
    # A misspelled field is an error, not a rule that silently checks less.
    model_config = ConfigDict(extra="forbid")


class UrlMatches(_Strict):
    type: Literal["url_matches"]
    # path: "/order/42", without the site and the query string; url: the whole address.
    part: Literal["path", "url"] = "path"
    match: Literal["equals", "starts_with", "contains"]
    value: Text


class InteractionOccurred(_Strict):
    type: Literal["interaction_occurred"]
    interaction: Literal["click", "change", "submit"]
    # Exactly as the recorder describes the element, such as [data-testid="add-to-cart"].
    selector: Text


class PropertyMatch(_Strict):
    name: str
    # contains: the property is a list that includes the value.
    match: Literal["equals", "contains"]
    value: PropertyCode | StrictBool | StrictInt | StrictFloat

    @field_validator("name")
    @classmethod
    def _valid_name(cls, value: str) -> str:
        if not PROPERTY_NAME_PATTERN.match(value):
            raise ValueError(
                "Property names are lower-case letters, digits and underscores, such as item_id."
            )
        if any(part in BLOCKED_PROPERTY_TOKENS for part in value.split("_")):
            raise ValueError("Personal fields such as email, name or phone are never recorded.")
        return value

    @field_validator("value")
    @classmethod
    def _recordable(cls, value: str | bool | int | float) -> str | bool | int | float:
        if isinstance(value, str) and re.search(r"\d{7}", value):
            raise ValueError("Values with 7 or more digits in a row are never recorded.")
        return value


class CustomEvent(_Strict):
    type: Literal["custom_event"]
    name: Name
    # Every one must match, in the same event.
    properties: list[PropertyMatch] = Field(default_factory=list, max_length=10)


class AllRules(_Strict):
    type: Literal["all"]
    rules: list["Rule"] = Field(min_length=1, max_length=20)


class AnyRule(_Strict):
    type: Literal["any"]
    rules: list["Rule"] = Field(min_length=1, max_length=20)


Rule = Annotated[
    UrlMatches | InteractionOccurred | CustomEvent | AllRules | AnyRule,
    Field(discriminator="type"),
]


class Criteria(_Strict):
    schema_version: Literal[1] = 1
    rule: Rule

    @model_validator(mode="after")
    def _check_flat(self) -> "Criteria":
        if isinstance(self.rule, AllRules | AnyRule) and any(
            isinstance(child, AllRules | AnyRule) for child in self.rule.rules
        ):
            raise ValueError("Criteria cannot contain nested groups.")
        return self
