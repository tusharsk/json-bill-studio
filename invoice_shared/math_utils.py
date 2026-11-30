"""Decimal math, number/date formatting, and amount-in-words helpers."""

from __future__ import annotations

import datetime as dt
import re
from decimal import Decimal, ROUND_FLOOR, ROUND_HALF_DOWN, ROUND_HALF_UP
from typing import Any

TWOPLACES = Decimal("0.01")
QTY_PREFIX_RE = re.compile(r"^\d+(?:\.\d+)?\s*x\s+", re.IGNORECASE)


def d(value: Any, default: str = "0") -> Decimal:
    if value is None or value == "":
        return Decimal(default)
    if isinstance(value, Decimal):
        return value
    cleaned = str(value).strip().replace(",", "")
    if not cleaned:
        return Decimal(default)
    return Decimal(cleaned)


def q2(value: Decimal, mode: str = "half_up") -> Decimal:
    rounding_map = {
        "half_up": ROUND_HALF_UP,
        "half_down": ROUND_HALF_DOWN,
        "floor": ROUND_FLOOR,
    }
    return value.quantize(TWOPLACES, rounding=rounding_map.get(mode, ROUND_HALF_UP))


def q2_up(value: Decimal) -> Decimal:
    return value.quantize(TWOPLACES, rounding=ROUND_HALF_UP)


def q2_down(value: Decimal) -> Decimal:
    return value.quantize(TWOPLACES, rounding=ROUND_HALF_DOWN)


def fmt_dec2(value: Decimal) -> str:
    return f"{q2_up(value):.2f}"


def fmt_raw2(value: Decimal) -> str:
    return f"{value:.2f}"


def fmt_item_gross(value: Decimal) -> str:
    q = q2_up(value)
    if q == q.to_integral_value():
        return str(int(q))
    return f"{q:.2f}"


def fmt_qty(qty: Decimal) -> str:
    if qty == qty.to_integral_value():
        return str(int(qty))
    return f"{qty.normalize():f}"


def format_number(value: Decimal, numbering_system: str = "indian", decimals: int = 2) -> str:
    system = numbering_system.lower().strip()
    if system == "plain":
        return f"{q2_up(value):.{decimals}f}" if decimals == 2 else f"{value:.{decimals}f}"

    neg = value < 0
    val = abs(q2_up(value)) if decimals == 2 else abs(value)
    s = f"{val:.{decimals}f}"
    int_part, dec_part = s.split(".") if "." in s else (s, "")

    if system == "indian" and len(int_part) > 3:
        last3 = int_part[-3:]
        rest = int_part[:-3]
        groups: list[str] = []
        while len(rest) > 2:
            groups.append(rest[-2:])
            rest = rest[:-2]
        if rest:
            groups.append(rest)
        int_fmt = ",".join(reversed(groups)) + "," + last3
    else:
        int_fmt = f"{int(int_part):,}"

    prefix = "-" if neg else ""
    return f"{prefix}{int_fmt}.{dec_part}" if dec_part else f"{prefix}{int_fmt}"


_ONES = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen",
]
_TENS = [
    "", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety",
]


def _two_digits_words(n: int) -> str:
    if n == 0:
        return ""
    if n < 20:
        return _ONES[n]
    tens, rem = divmod(n, 10)
    return _TENS[tens] + (f" {_ONES[rem]}" if rem else "")


def _three_digits_words(n: int) -> str:
    if n == 0:
        return ""
    hundreds, rem = divmod(n, 100)
    parts: list[str] = []
    if hundreds:
        parts.append(f"{_ONES[hundreds]} Hundred")
    if rem:
        parts.append(_two_digits_words(rem))
    return " ".join(parts)


def int_to_words_indian(n: int, include_and: bool = False) -> str:
    if n == 0:
        return "Zero"
    parts: list[str] = []
    crore, n = divmod(n, 10_000_000)
    lakh, n = divmod(n, 100_000)
    thousand, n = divmod(n, 1_000)
    hundred, rem = divmod(n, 100)

    if crore:
        parts.append(f"{int_to_words_indian(crore, include_and=include_and)} Crore")
    if lakh:
        parts.append(f"{_two_digits_words(lakh)} Lakh")
    if thousand:
        parts.append(f"{_two_digits_words(thousand)} Thousand")
    if hundred:
        parts.append(f"{_ONES[hundred]} Hundred")
    if rem:
        if include_and and parts:
            parts.append(f"and {_two_digits_words(rem)}")
        else:
            parts.append(_two_digits_words(rem))
    return " ".join(parts)


def int_to_words_international(n: int) -> str:
    if n == 0:
        return "Zero"
    scales = ["", "Thousand", "Million", "Billion", "Trillion"]
    parts: list[str] = []
    scale_idx = 0
    while n > 0:
        chunk = n % 1000
        if chunk:
            chunk_words = _three_digits_words(chunk)
            scale = scales[scale_idx]
            parts.append(f"{chunk_words} {scale}".strip())
        n //= 1000
        scale_idx += 1
    return " ".join(reversed(parts))


def amount_to_words(
    amount: Decimal,
    style: str = "indian_rupees",
    currency_code: str = "INR",
) -> str:
    """
    Convert decimal currency amount to words:
    - style='eternal_rupees': 'Three Hundred Seventeen Rupees And Ten Paisa Only'
    - style='indian_rupees': 'Rupees Three Hundred and Seventeen and Ten Paise Only'
    - style='international': 'Dollars Three Hundred Seventeen and Ten Cents Only'
    """
    amt = abs(q2_up(amount))
    whole = int(amt)
    fraction = int((amt - Decimal(whole)) * 100)

    if style == "eternal_rupees":
        words = f"{int_to_words_indian(whole, include_and=False)} Rupees"
        if fraction > 0:
            words += f" And {_two_digits_words(fraction)} Paisa"
        return f"{words} Only"

    currency_names = {
        "INR": ("Rupees", "Paise"),
        "USD": ("Dollars", "Cents"),
        "EUR": ("Euros", "Cents"),
        "GBP": ("Pounds", "Pence"),
    }
    major, minor = currency_names.get(currency_code.upper(), (currency_code.upper(), "Cents"))

    if style == "international":
        whole_words = int_to_words_international(whole)
    else:
        whole_words = int_to_words_indian(whole, include_and=True)

    words = f"{major} {whole_words}"
    if fraction > 0:
        words += f" and {_two_digits_words(fraction)} {minor}"
    return f"{words} Only"


def parse_invoice_date(raw_date: Any) -> dict[str, str]:
    """Return normalized date representations: dmy_slash, iso, dmy_dash, human."""
    if not raw_date:
        parsed = dt.date.today()
    else:
        s = str(raw_date).strip()
        parsed = None
        for fmt in (
            "%Y-%m-%d",
            "%d/%m/%Y",
            "%d-%m-%Y",
            "%Y/%m/%d",
            "%d %b %Y",
            "%d-%b-%Y",
            "%d %B %Y",
        ):
            try:
                parsed = dt.datetime.strptime(s, fmt).date()
                break
            except ValueError:
                continue
        if parsed is None:
            return {"dmy_slash": s, "iso": s, "dmy_dash": s, "human": s}

    return {
        "dmy_slash": parsed.strftime("%d/%m/%Y"),
        "iso": parsed.strftime("%Y-%m-%d"),
        "dmy_dash": parsed.strftime("%d-%m-%Y"),
        "human": parsed.strftime("%d %b %Y"),
    }


def format_place_of_supply(raw_pos: str) -> tuple[str, str]:
    s = re.sub(r"\s+", " ", raw_pos.strip())
    spaced = re.sub(r"\s*\(\s*([^)]+?)\s*\)", r" (\1)", s)
    compact = re.sub(r"\s*\(\s*([^)]+?)\s*\)", r"(\1)", s)
    return spaced, compact
