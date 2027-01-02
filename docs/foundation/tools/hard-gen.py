#!/usr/bin/env python3
"""Сотни выдуманных клиентов и работ (трудный пример «hundreds»). Зерно фиксировано: один запуск = один и тот же файл.
Запуск: python3 docs/foundation/tools/hard-gen.py [клиентов=400] > /tmp/hundreds.json
Деньги — целые центы; поля — как в apps/mobile/src/data/types.ts. В приложение не загружается."""
import json, random, sys
from datetime import datetime, timedelta

SEED = 5689
rnd = random.Random(SEED)
N = int(sys.argv[1]) if len(sys.argv) > 1 else 400
TODAY = datetime(2027, 1, 2, 20, 0)
FIRST = "Ada Boris Clara Dmitri Elena Felix Greta Hugo Ines Jonas Kira Leon Mila Nils Olga Pavel Rosa Stefan Tanya Victor".split()
LAST = "Amberfield Brookvale Cinderby Dunmore Elmquist Farthing Glasswell Hollowell Ironwood Juniper Kettleby Larkspur Millstone Northgate Oakhurst Pennywhistle".split()
STREET = "Invented Sample Placeholder Fiction Nowhere Pretend Imaginary Mockingbird Example Makebelieve".split()
CITY = ["Maple Harbor", "Cedar Flats", "Port Example", "Fictown"]
WORK = ["Fence repair", "Interior paint", "Gutter replacement", "Deck rebuild", "Drywall patch", "Faucet install", "Roof check"]


def iso(days):
    return (TODAY + timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%SZ")


db = {k: [] for k in ("customers", "properties", "estimates", "jobs", "visits", "invoices", "payments")}
for i in range(1, N + 1):
    cid = f"c{i}"
    cust = {"id": cid, "name": f"{rnd.choice(FIRST)} {rnd.choice(LAST)}", "phone": f"(213) 555-01{rnd.randrange(100):02d}",
            "sourceId": "src-1", "balanceCents": 0, "status": "active"}
    db["customers"].append(cust)
    pid = f"p{i}"
    db["properties"].append({"id": pid, "customerId": cid, "address": f"{rnd.randrange(1, 9999)} {rnd.choice(STREET)} St",
                             "city": rnd.choice(CITY), "stories": rnd.choice([1, 1, 2])})
    for k in range(rnd.choice([0, 1, 1, 2, 3])):
        eid, title, cents = f"e{i}-{k}", rnd.choice(WORK), rnd.randrange(80, 9000) * 100
        status = rnd.choice(["draft", "sent", "sent", "approved", "approved", "declined"])
        age = rnd.randrange(1, 200)
        est = {"id": eid, "customerId": cid, "propertyId": pid, "title": title, "totalCents": cents, "status": status}
        if status != "draft":
            est["sentAt"] = iso(-age)
        db["estimates"].append(est)
        if status != "approved":
            continue
        jid = f"j{i}-{k}"
        jstatus = rnd.choice(["unscheduled", "scheduled", "in_progress", "done", "done"])
        db["jobs"].append({"id": jid, "propertyId": pid, "customerId": cid, "title": title, "status": jstatus,
                           "amountCents": cents, "estimateId": eid})
        if jstatus in ("scheduled", "in_progress"):
            working = jstatus == "in_progress"
            db["visits"].append({"id": f"v{i}-{k}", "jobId": jid, "techId": rnd.choice(["tech-1", "tech-2", "tech-3", None]),
                                 "start": iso(0 if working else rnd.randrange(1, 30)), "durationMin": rnd.choice([60, 120, 240]),
                                 "step": "working" if working else "scheduled", "scope": [title], "checklist": [], "photos": [], "amountDueCents": 0})
        if jstatus == "done":
            paid = rnd.choice([cents, cents, cents // 2, 0])
            due = (TODAY + timedelta(days=14 - age)).strftime("%Y-%m-%d")
            db["invoices"].append({"id": f"i{i}-{k}", "customerId": cid, "jobId": jid, "totalCents": cents, "paidCents": paid,
                                   "payState": "paid" if paid == cents else "partial" if paid else "unpaid", "dueDate": due})
            cust["balanceCents"] += cents - paid
            if paid:
                db["payments"].append({"id": f"pay{i}-{k}", "invoiceId": f"i{i}-{k}", "customerId": cid, "amountCents": paid,
                                       "method": rnd.choice(["cash", "check", "zelle", "card"]), "at": iso(-rnd.randrange(0, age))})

json.dump(db, sys.stdout, ensure_ascii=False, separators=(",", ":"))
print(" ".join(f"{k}={len(v)}" for k, v in db.items()), file=sys.stderr)
