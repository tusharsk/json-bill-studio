"""Render the web studio's approved template using the same calculator as the CLI."""

import json
from pathlib import Path

from jinja2 import Environment, FileSystemLoader, select_autoescape

from .standard import build_standard_context

_TEMPLATE = Environment(
    loader=FileSystemLoader(Path(__file__).parent),
    autoescape=select_autoescape(["html", "xml"]),
    trim_blocks=True,
    lstrip_blocks=True,
).get_template("standard.html")


def render_order(source: str) -> str:
    order = json.loads(source)
    if not isinstance(order, dict):
        raise ValueError("Invoice data must be a JSON object.")

    invoice_number = order.get("invoice_number")
    if not isinstance(invoice_number, str) or not invoice_number.strip():
        raise ValueError('Enter an "invoice_number" as text. The website does not use your local counter.')

    company = order.get("company", {})
    seller = order.get("seller", {})
    if not isinstance(company, dict) or not isinstance(seller, dict):
        raise ValueError('"company" and "seller" must be JSON objects.')
    seller_name = seller.get("name", company.get("name"))
    if not isinstance(seller_name, str) or not seller_name.strip():
        raise ValueError('Enter your business name in "company.name".')

    items = order.get("items")
    if not isinstance(items, list) or not items or not all(isinstance(item, dict) for item in items):
        raise ValueError('Add at least one line item as an object in "items".')

    defaults = {"billing": {"tax_mode": "cgst_sgst", "tax_rate": "18.0"}}
    context = build_standard_context(order, defaults, invoice_number)
    return json.dumps({
        "html": _TEMPLATE.render(**context),
        "total": context["currency"] + context["totals"]["grand_total_fmt"],
        "item_count": len(context["line_items"]),
    }, ensure_ascii=False)
