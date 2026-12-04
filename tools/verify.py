# 독립 검산: engine.js를 보지 않고 data-model.md 3절 식을 Python으로 다시 써서 JS 결과와 대조(AC-62)
# 풀이가 필요한 값(가동률 하한 · 최소 보장료 배수)은 식을 풀지 않고 이분법으로 찾는다.
import json, sys, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
cfg = json.loads((root / "site/config/defaults.json").read_text(encoding="utf-8"))
js = json.loads((root / "out/js_results.json").read_text(encoding="utf-8"))
H = 720
grades = {g["id"]: g for g in cfg["grades"]}
rpos = {r["id"]: r for r in cfg["rpos"]}

def spare(i):
    if i["location"] == "국내만":
        return i["spareDomNodes"], i["spareDomGpus"]
    return i["spareJpNodes"], i["spareJpGpus"]

def risk(i, k):
    sn, sg = spare(i)
    pairs = [(i["poolNodes"] + sn, i["needNodes"]), (i["poolGpus"] + sg, i["needGpus"])]
    pairs = [(have, need) for have, need in pairs if need > 0]
    short = max([max(0.0, 1 - have / (2 * need)) for have, need in pairs], default=0.0)
    out = min([min(1.0, have / (k * need)) for have, need in pairs], default=1.0) if k > 0 else 1.0
    return short, out

def calc(i, k=None, u=None, m=1.0):
    k = i["customers"] if k is None else k
    u = i["resaleUtil"] if u is None else u
    g = grades[i["grade"]]
    node = i["nodePriceKrw"] / i["fx"]
    hourly = i["poolNodes"] * node + i["poolGpus"] * i["gpuPrice"]
    pool = hourly * H * i["costRatio"]
    resale = 0.0 if g["alwaysOn"] else hourly * max(0, H - k * i["peakHours"]) * u * i["resaleRatio"]
    fee = (i["needNodes"] * i["feeNode"] + i["needGpus"] * i["feeGpu"]) * g["mult"] * rpos[i["rpo"]]["mult"] * m
    pu = (i["needNodes"] * node + i["needGpus"] * i["gpuPrice"]) * i["peakHours"]
    cr = 0.0 if g["alwaysOn"] else i["creditCostRatio"]
    credit = k * max(0.0, fee - pu) * cr
    short, out = risk(i, k)
    refund = k * fee * (i["overlapProb"] * short + i["outageProb"] * (1 - out))
    return dict(pool=pool, resale=resale, feeRev=k * fee, fee=fee, credit=credit, refund=refund,
                profit=k * fee + resale - pool - credit - refund, short=short, out=out, pu=pu)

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
    ok = (a is None and b is None) if (a is None or b is None) else abs(a - b) <= eps
    if not ok:
        fails += 1; print(f"  FAIL {name}: py={a} js={b}")

sec = cfg["security"]; sc = sec["scale"]
menu_cost = {"ddos": (10000 + 6670 * sc["ips"]) * sc["days"] + 45000, "waf": 430 * H, "captcha": sc["captchaCalls"] * 0.1,
             "ids": 97 * H * sc["servers"], "vaccine": 27000 * sc["servers"], "kms": 1000 * sc["keys"], "siem": 500000,
             "rehearsal": 500000 / 3}

for s in cfg["scenarios"]:
    i = js[s["id"]]["input"]; r = js[s["id"]]["result"]; c = calc(i)
    co, cu = r["company"], r["customer"]
    print(f"[{s['name']}] 월 손익 py ${c['profit']:,.2f} / js ${co['profit']:,.2f}")
    for a, b in [("pool", "poolCost"), ("resale", "resaleRevenue"), ("feeRev", "feeRevenue"), ("credit", "creditCost"), ("refund", "refund"), ("profit", "profit"), ("fee", "fee1")]:
        cmp(b, c[a], co[b])
    cmp("peakShort", c["short"], r["guarantee"]["peakShort"], 1e-9)
    cmp("outageFulfill", c["out"], r["guarantee"]["outageFulfill"], 1e-9)
    be = next((k for k in range(1, 51) if calc(i, k=k)["profit"] >= 0), None)
    cmp("breakEven", be, co["breakEvenCustomers"], 0)
    if grades[i["grade"]]["alwaysOn"]: mu = None
    elif calc(i, u=0)["profit"] >= 0: mu = 0.0
    elif calc(i, u=1)["profit"] < 0: mu = None
    else: mu = bisect(lambda x: calc(i, u=x)["profit"], 0, 1)
    cmp("minUtil", mu, co["minUtil"], 1e-6)
    mf = 0.0 if calc(i, m=0)["profit"] >= 0 else bisect(lambda x: calc(i, m=x)["profit"], 0, 1000)
    cmp("minFeeMult", mf, co["minFeeMult"], 1e-6)
    sn = [(i["needNodes"], i["poolNodes"]), (i["needGpus"], i["poolGpus"])]
    sales = max([i["customers"] * n / p for n, p in sn if n > 0])
    cmp("salesMultiple", sales, co["salesMultiple"], 1e-9)
    hh = i["needNodes"] * i["hyperNodePrice"] + i["needGpus"] * i["hyperGpuPrice"]
    ours = c["fee"] + max(0, c["pu"] - c["fee"])
    cmp("guaranteed", hh * H, cu["guaranteed"]); cmp("cold", hh * i["peakHours"], cu["cold"])
    cmp("ours", ours, cu["ours"]); cmp("saving", 1 - ours / (hh * H), cu["saving"], 1e-9)
    if i["lossPerHour"] is None:
        checks += 1
        if cu["outageLoss"] is not None: fails += 1; print("  FAIL outageLoss: 공공은 null이어야 함")
    else:
        cmp("lossOurs", i["lossPerHour"] * (1 - c["out"]), cu["outageLoss"]["ours"])
    for it in r["security"]["items"]: cmp("menu " + it["id"], menu_cost[it["id"]], it["cost"])
    cmp("secTotal", menu_cost["ddos"] + menu_cost["waf"] + menu_cost["captcha"], r["security"]["total"])
    left = 0.0 if grades[i["grade"]]["alwaysOn"] else max(0, c["fee"] - c["pu"]) * i["fx"]
    cmp("creditLeft", left, r["security"]["creditLeftKrw"])
    print(f"  보장료 ${c['fee']:,.2f} · 최소 배수 {mf:.3f} · 손익분기 {be}곳 · 가동률 하한 {mu if mu is None else round(mu*100,2)}% · 절감률 {(1-ours/(hh*H))*100:.1f}% · 장애 이행률 {c['out']*100:.0f}%")

print(f"검산 {checks}개, 차이 {fails}건")
sys.exit(1 if fails else 0)
