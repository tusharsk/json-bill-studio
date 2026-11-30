"""Brand-neutral Decimal calculator shared by the CLI and the website."""

from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP
from typing import Any

from .math_utils import (
    QTY_PREFIX_RE,
    amount_to_words,
    d,
    fmt_dec2,
    fmt_qty,
    format_number,
    format_place_of_supply,
    parse_invoice_date,
    q2_up,
)


def build_standard_context(
    order_data: dict[str, Any],
    defaults: dict[str, Any],
    invoice_number: str,
    assets_uri: str = "",
) -> dict[str, Any]:
    company = {**defaults.get("company", {}), **order_data.get("company", {}), **order_data.get("seller", {})}
    billing = {**defaults.get("billing", {}), **order_data.get("billing_overrides", {})}

    currency_symbol = str(order_data.get("currency_symbol", billing.get("currency_symbol", "₹")))
    currency_code = str(order_data.get("currency_code", billing.get("currency_code", "INR")))
    numbering_system = str(order_data.get("numbering_system", billing.get("numbering_system", "indian")))
    words_style = str(order_data.get("words_style", billing.get("words_style", "indian_rupees")))

    order_number = str(order_data.get("order_number") or order_data.get("order_id") or "ORD-1001")
    dates = parse_invoice_date(order_data.get("date"))

    cust_raw = order_data.get("customer", {})
    raw_pos = str(
        cust_raw.get("place_of_supply")
        or order_data.get("place_of_supply")
        or billing.get("place_of_supply", "")
    )
    pos_spaced, pos_compact = format_place_of_supply(raw_pos) if raw_pos else ("", "")

    customer = {
        "name": str(cust_raw.get("name", "Customer")),
        "phone": str(cust_raw.get("phone", "")),
        "email": str(cust_raw.get("email", "")),
        "address": str(cust_raw.get("address") or cust_raw.get("delivery_address") or ""),
        "gstin": str(cust_raw.get("gstin") or cust_raw.get("tax_id") or ""),
        "tax_id": str(cust_raw.get("tax_id") or cust_raw.get("gstin") or ""),
        "place_of_supply": pos_spaced,
        "place_of_supply_compact": pos_compact,
        "extra": cust_raw.get("extra", {}),
    }

    raw_items = order_data.get("items", [])
    if not raw_items:
        raise ValueError("At least one item is required to generate an invoice.")

    tax_mode = str(order_data.get("tax_mode", billing.get("tax_mode", "cgst_sgst"))).lower()
    default_tax_rate = d(order_data.get("tax_rate", billing.get("tax_rate", "0")))
    cgst_rate = d(order_data.get("cgst_rate", billing.get("cgst_rate", default_tax_rate / Decimal("2"))))
    sgst_rate = d(order_data.get("sgst_rate", billing.get("sgst_rate", default_tax_rate / Decimal("2"))))
    igst_rate = d(order_data.get("igst_rate", billing.get("igst_rate", default_tax_rate)))

    processed_items: list[dict[str, Any]] = []
    subtotal_gross = Decimal("0")
    item_discounts_sum = Decimal("0")
    subtotal_net = Decimal("0")
    total_qty = Decimal("0")
    per_item_tax_total = Decimal("0")

    has_code = False
    has_unit = False
    has_item_discount = False
    has_item_tax = tax_mode == "per_item"

    # Optional proportional distribution of bill-level discount if items have no explicit discount
    bill_discount_flat = d(order_data.get("discount", 0))
    bill_discount_pct = d(order_data.get("discount_percent", 0))

    for raw in raw_items:
        qty = d(raw.get("qty", raw.get("quantity", 1)), "1")
        rate = d(raw.get("rate", raw.get("price", raw.get("unit_price", 0))))
        gross = q2_up(d(raw["gross_value"])) if raw.get("gross_value") not in (None, "") else q2_up(qty * rate)
        item_disc = q2_up(d(raw.get("discount", 0)))
        if raw.get("discount_percent"):
            item_disc += q2_up(gross * d(raw["discount_percent"]) / Decimal("100"))

        net_amt = max(Decimal("0.00"), q2_up(gross - item_disc))
        item_tax_rate = d(raw.get("tax_rate", 0))
        item_tax_amt = Decimal("0.00")
        if tax_mode == "per_item" and item_tax_rate > 0:
            has_item_tax = True
            item_tax_amt = q2_up(net_amt * item_tax_rate / Decimal("100"))
            per_item_tax_total += item_tax_amt

        line_total = net_amt + item_tax_amt
        subtotal_gross += gross
        item_discounts_sum += item_disc
        subtotal_net += net_amt
        total_qty += qty

        code = str(raw.get("code") or raw.get("hsn") or raw.get("sku") or "")
        unit = str(raw.get("unit") or "")
        if code:
            has_code = True
        if unit:
            has_unit = True
        if item_disc > 0:
            has_item_discount = True

        name = str(raw.get("name", "Item")).strip()
        particulars = name if QTY_PREFIX_RE.match(name) else f"{fmt_qty(qty)} x {name}"

        processed_items.append(
            {
                "name": name,
                "particulars": particulars,
                "description": str(raw.get("description", "")),
                "code": code,
                "unit": unit,
                "qty": qty,
                "qty_fmt": fmt_qty(qty),
                "rate": rate,
                "rate_fmt": format_number(rate, numbering_system),
                "gross": gross,
                "gross_fmt": format_number(gross, numbering_system),
                "discount": item_disc,
                "discount_fmt": format_number(item_disc, numbering_system),
                "net": net_amt,
                "net_fmt": format_number(net_amt, numbering_system),
                "tax_rate": item_tax_rate,
                "tax_rate_fmt": f"{fmt_qty(item_tax_rate)}%" if item_tax_rate else "-",
                "tax_amount": item_tax_amt,
                "tax_amount_fmt": format_number(item_tax_amt, numbering_system),
                "amount": line_total,
                "amount_fmt": format_number(line_total, numbering_system),
            }
        )

    if bill_discount_pct > 0:
        bill_discount_amount = q2_up(subtotal_net * bill_discount_pct / Decimal("100")) + q2_up(bill_discount_flat)
        discount_label = f"Discount ({fmt_qty(bill_discount_pct)}%)"
    else:
        bill_discount_amount = q2_up(bill_discount_flat)
        discount_label = "Discount"

    extra_charges_total = Decimal("0.00")
    extra_charge_lines: list[dict[str, Any]] = []
    for key, label in (
        ("delivery_charge", "Delivery Charge"),
        ("packaging_charge", "Packaging Charge"),
        ("shipping", "Shipping / Handling"),
        ("service_charge", "Service Charge"),
    ):
        val = q2_up(d(order_data.get(key, billing.get(key, 0))))
        if val > 0:
            extra_charges_total += val
            extra_charge_lines.append(
                {"key": key, "label": label, "amount": val, "amount_fmt": format_number(val, numbering_system)}
            )

    taxable_amount = max(Decimal("0.00"), subtotal_net - bill_discount_amount + extra_charges_total)

    tax_lines: list[dict[str, Any]] = []
    total_tax = Decimal("0.00")

    if tax_mode == "single" and default_tax_rate > 0:
        amt = q2_up(taxable_amount * default_tax_rate / Decimal("100"))
        label = str(order_data.get("tax_label") or billing.get("tax_label") or f"Tax ({fmt_qty(default_tax_rate)}%)")
        tax_lines.append({"label": label, "amount": amt, "amount_fmt": format_number(amt, numbering_system)})
        total_tax += amt
    elif tax_mode == "cgst_sgst":
        if cgst_rate > 0:
            c_amt = q2_up(taxable_amount * cgst_rate / Decimal("100"))
            tax_lines.append(
                {"label": f"CGST ({fmt_qty(cgst_rate)}%)", "amount": c_amt, "amount_fmt": format_number(c_amt, numbering_system)}
            )
            total_tax += c_amt
        if sgst_rate > 0:
            s_amt = q2_up(taxable_amount * sgst_rate / Decimal("100"))
            tax_lines.append(
                {"label": f"SGST ({fmt_qty(sgst_rate)}%)", "amount": s_amt, "amount_fmt": format_number(s_amt, numbering_system)}
            )
            total_tax += s_amt
    elif tax_mode == "igst" and igst_rate > 0:
        i_amt = q2_up(taxable_amount * igst_rate / Decimal("100"))
        tax_lines.append(
            {"label": f"IGST ({fmt_qty(igst_rate)}%)", "amount": i_amt, "amount_fmt": format_number(i_amt, numbering_system)}
        )
        total_tax += i_amt
    elif tax_mode == "per_item" and per_item_tax_total > 0:
        tax_lines.append(
            {"label": "Total Item Tax", "amount": per_item_tax_total, "amount_fmt": format_number(per_item_tax_total, numbering_system)}
        )
        total_tax += per_item_tax_total

    raw_grand_total = taxable_amount + total_tax
    enable_round_off = bool(order_data.get("enable_round_off", billing.get("enable_round_off", False)))
    if enable_round_off:
        rounded_total = raw_grand_total.quantize(Decimal("1"), rounding=ROUND_HALF_UP)
        round_off = q2_up(rounded_total - raw_grand_total)
        grand_total = q2_up(rounded_total)
    else:
        round_off = Decimal("0.00")
        grand_total = q2_up(raw_grand_total)

    amount_paid = q2_up(d(order_data.get("amount_paid", 0)))
    balance_due = max(Decimal("0.00"), q2_up(grand_total - amount_paid))

    round_sign = "+" if round_off > 0 else ("-" if round_off < 0 else "")
    round_off_fmt = (
        f"{round_sign}{currency_symbol}{format_number(abs(round_off), numbering_system)}"
        if round_off != 0
        else "0.00"
    )

    bill = {
        "title": str(order_data.get("title", billing.get("title", "TAX INVOICE"))),
        "invoice_number": invoice_number,
        "order_number": order_number,
        "date": dates["human"],
        "date_dmy": dates["dmy_slash"],
        "date_iso": dates["iso"],
        "due_date": str(order_data.get("due_date", "")),
        "payment_status": str(order_data.get("payment_status", billing.get("payment_status", ""))),
        "payment_method": str(order_data.get("payment_method", billing.get("payment_method", ""))),
        "notes": str(order_data.get("notes", billing.get("notes", ""))),
        "extra": order_data.get("extra", {}),
    }

    totals = {
        "has_code": has_code,
        "has_unit": has_unit,
        "has_item_discount": has_item_discount,
        "has_item_tax": has_item_tax,
        "total_qty": total_qty,
        "total_qty_fmt": fmt_qty(total_qty),
        "subtotal_gross": subtotal_gross,
        "subtotal_gross_fmt": format_number(subtotal_gross, numbering_system),
        "subtotal": subtotal_net,
        "subtotal_fmt": format_number(subtotal_net, numbering_system),
        "discount_amount": bill_discount_amount,
        "discount_fmt": format_number(bill_discount_amount, numbering_system),
        "discount_label": discount_label,
        "extra_charge_lines": extra_charge_lines,
        "extra_charges_total": extra_charges_total,
        "taxable_amount": taxable_amount,
        "taxable_fmt": format_number(taxable_amount, numbering_system),
        "tax_lines": tax_lines,
        "total_tax": total_tax,
        "total_tax_fmt": format_number(total_tax, numbering_system),
        "round_off": round_off,
        "round_off_fmt": round_off_fmt,
        "grand_total": grand_total,
        "grand_total_fmt": format_number(grand_total, numbering_system),
        "grand_total_plain": fmt_dec2(grand_total),
        "amount_paid": amount_paid,
        "amount_paid_fmt": format_number(amount_paid, numbering_system),
        "balance_due": balance_due,
        "balance_due_fmt": format_number(balance_due, numbering_system),
        "amount_in_words": amount_to_words(grand_total, style=words_style, currency_code=currency_code),
    }

    bank = {**defaults.get("bank_details", {}), **order_data.get("bank_details", {})}
    terms = order_data.get("terms", billing.get("terms", []))
    signatory = str(order_data.get("authorized_signatory", billing.get("authorized_signatory", "Authorized Signatory")))

    return {
        "assets_uri": assets_uri,
        "company": company,
        "customer": customer,
        "bill": bill,
        "order_number": order_number,
        "invoice_number": invoice_number,
        "dates": dates,
        "line_items": processed_items,
        "totals": totals,
        "currency": currency_symbol,
        "currency_code": currency_code,
        "bank": bank,
        "terms": terms,
        "signatory": signatory,
        "custom": {**defaults.get("custom", {}), **order_data.get("custom", {})},
    }
