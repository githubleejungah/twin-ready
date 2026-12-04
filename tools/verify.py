# 독립 검산: engine.js를 보지 않고 data-model.md 3절 식을 Python으로 다시 써서 JS 결과와 대조(AC-62)
import json, sys, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
cfg = json.loads((root / "site/config/defaults.json").read_text(encoding="utf-8"))
js = json.loads((root / "out/js_results.json").read_text(encoding="utf-8"))
H = 720

def calc(i, k=None, u=None, f=None):
    k = i["customers"] if k is None else k
    u = i["resaleUtil"] if u is None else u
    f = i["fee"] if f is None else f
    spare = 0 if i["location"] == "국내만" else i["otherRegionSpare"]
    short = max(0.0, 1 - (i["poolGpus"] + spare) / (2 * i["needGpus"]))
    pool = i["poolGpus"] * H * i["price"] * i["costRatio"]
    resale = i["poolGpus"] * max(0, H - k * i["peakHours"]) * u * i["price"] * i["resaleRatio"]
    pu = i["needGpus"] * i["peakHours"] * i["price"]
    credit = k * max(0.0, f - pu) * i["creditCostRatio"]
    refund = short * i["overlapProb"] * k * f
    return dict(pool=pool, resale=resale, fee=k * f, credit=credit, refund=refund,
                profit=k * f + resale - pool - credit - refund, short=short,
                fulfill=1 - i["overlapProb"] * short, pu=pu)

def bisect(fn, lo, hi, n=200):
    for _ in range(n):
        mid = (lo + hi) / 2
        if fn(mid) < 0: lo = mid
        else: hi = mid
    return hi

fails = 0; checks = 0
def cmp(name, a, b, eps=0.01):
    global fails, checks
    checks += 1
    if a is None or b is None:
        ok = a is None and b is None
    else:
        ok = abs(a - b) <= eps
    if not ok:
        fails += 1; print(f"  FAIL {name}: py={a} js={b}")

sec = cfg["security"]; sc = sec["scale"]
menu_cost = {"ddos": (10000 + 6670 * sc["ips"]) * sc["days"] + 45000, "waf": 430 * H, "captcha": sc["captchaCalls"] * 0.1,
             "ids": 97 * H * sc["servers"], "vaccine": 27000 * sc["servers"], "kms": 1000 * sc["keys"], "siem": 500000}

for s in cfg["scenarios"]:
    i = dict(cfg["input"]); i.update({k: s[k] for k in ["needGpus", "peakHours", "revenuePerHour", "location"]})
    r = js[s["id"]]; c = calc(i)
    print(f"[{s['name']}] 월 손익 py ${c['profit']:,.2f} / js ${r['company']['profit']:,.2f}")
    cmp("poolCost", c["pool"], r["company"]["poolCost"]); cmp("resale", c["resale"], r["company"]["resaleRevenue"])
    cmp("feeRevenue", c["fee"], r["company"]["feeRevenue"]); cmp("creditCost", c["credit"], r["company"]["creditCost"])
    cmp("refund", c["refund"], r["company"]["refund"]); cmp("profit", c["profit"], r["company"]["profit"])
    cmp("fulfill", c["fulfill"], r["guarantee"]["fulfill"], 1e-9)
    # 손익분기 고객 수 — 하나씩 세어 봄
    be = next((k for k in range(1, 51) if calc(i, k=k)["profit"] >= 0), None)
    cmp("breakEven", be, r["company"]["breakEvenCustomers"], 0)
    # 가동률 하한 — 이분법(식을 풀지 않고)
    if calc(i, u=0)["profit"] >= 0: mu = 0.0
    elif calc(i, u=1)["profit"] < 0: mu = None
    else: mu = bisect(lambda x: calc(i, u=x)["profit"], 0, 1)
    cmp("minUtil", mu, r["company"]["minUtil"], 1e-6)
    # 최소 보장료 — 이분법
    mf = bisect(lambda x: calc(i, f=x)["profit"], 0, 100000)
    cmp("minFee", mf, r["company"]["minFee"])
    # 고객
    g = i["needGpus"] * H * i["hyperPrice"]; ours = i["fee"] + max(0, c["pu"] - i["fee"])
    cmp("guaranteed", g, r["customer"]["guaranteed"]); cmp("cold", i["needGpus"] * i["peakHours"] * i["hyperPrice"], r["customer"]["cold"])
    cmp("ours", ours, r["customer"]["ours"]); cmp("saving", 1 - ours / g, r["customer"]["saving"], 1e-9)
    cmp("lossOurs", i["revenuePerHour"] * (1 - c["fulfill"]), r["customer"]["outageLoss"]["ours"])
    # 보안 메뉴
    for it in r["security"]["items"]: cmp("menu " + it["id"], menu_cost[it["id"]], it["cost"])
    tot = menu_cost["ddos"] + menu_cost["waf"] + menu_cost["captcha"]
    cmp("secTotal", tot, r["security"]["total"]); cmp("creditLeft", max(0, i["fee"] - c["pu"]) * i["fx"], r["security"]["creditLeftKrw"])
    print(f"  최소 보장료 ${mf:,.2f} · 손익분기 {be}곳 · 가동률 하한 {mu if mu is None else round(mu*100,2)}% · 절감률 {(1-ours/g)*100:.1f}%")

print(f"검산 {checks}개, 차이 {fails}건")
sys.exit(1 if fails else 0)
