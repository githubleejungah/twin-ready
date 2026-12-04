# 엑셀 손익 모델 생성(AC-63) — 2판. 입력 칸(노란색)과 식 칸(살아 있는 엑셀 식)을 나눔. 시나리오 3개 시트.
# 지표 4개를 Python 사본 식으로 계산해 out/js_results.json(시뮬레이터)과 비교한다.
import json, sys, pathlib
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill

root = pathlib.Path(__file__).resolve().parent.parent
cfg = json.loads((root / "site/config/defaults.json").read_text(encoding="utf-8"))
js = json.loads((root / "out/js_results.json").read_text(encoding="utf-8"))
H = cfg["hours"]
YEL = PatternFill("solid", fgColor="FFF4CC"); BLU = PatternFill("solid", fgColor="E8F0FE")
B = Font(bold=True)
grades = {g["id"]: g for g in cfg["grades"]}; rpos = {r["id"]: r for r in cfg["rpos"]}

wb = Workbook(); wb.remove(wb.active)
readme = wb.create_sheet("읽어 보기")
for r, t in enumerate([
    "트윈 레디 — 멈추지 않는 이중화 · 몰림 대비 클라우드 · 손익 모델 (개인 PoC · 공개 자료와 가정으로 만든 계산 · 실제 요금 · 계약 아님)",
    "노란 칸 = 입력(가정 또는 공개 자료), 파란 칸 = 식. 노란 칸을 바꾸면 모든 결과가 다시 계산됩니다.",
    "식의 정본은 시뮬레이터 engine.js이며, 이 파일은 같은 식의 사본입니다(ADR-0001). 손익분기 고객 수는 시뮬레이터에서 봅니다.",
    "등급: 1시간 복구(두 곳 동시 운영, 상시 가동=1) · 12시간 복구(대기 운영, 상시 가동=0). 상시 가동이면 되팔기 0 · 크레딧 원가 0.",
    f"보안 단가 출처: {cfg['security']['source']}",
], 1):
    readme.cell(r, 1, t)
readme.column_dimensions["A"].width = 120

labels = cfg["labels"]
order = list(labels.keys())

def build(sheet, inp):
    ws = wb.create_sheet(sheet)
    ws["A1"] = f"시나리오: {sheet}"; ws["A1"].font = Font(bold=True, size=13)
    ws.append([]); ws.append(["입력", "값", "단위", "배지"])
    for c in ws[3]: c.font = B
    R = {}
    def add(key, name, val, unit, badge):
        ws.append([name, val, unit, badge]); r = ws.max_row; R[key] = f"$B${r}"; ws.cell(r, 2).fill = YEL
    for k in order:
        name, unit = labels[k]
        add(k, name, inp[k], unit, cfg["badges"][k])
    g = grades[inp["grade"]]; rp = rpos[inp["rpo"]]
    add("loc", "데이터 위치(국내만/한일/일본만)", inp["location"], "", "사용자 선택")
    add("gmult", f"등급 배수 — {g['name']}", g["mult"], "배", "가정")
    add("always", "상시 가동(1=예, 0=아니오)", 1 if g["alwaysOn"] else 0, "", "등급에서")
    add("target", "장애 이행률 목표", g["target"], "비율", "가정")
    add("rmult", f"RPO 배수 — {rp['name']}", rp["mult"], "배", "가정")
    ws.append(["한 달 시간", H, "시간", "고정"]); R["H"] = f"$B${ws.max_row}"
    ws.append([]); ws.append(["계산", "값", "식"])
    for c in ws[ws.max_row]: c.font = B
    rows = [
        ("node", "노드 1시간 단가($)", "={nodePriceKrw}/{fx}"),
        ("spN", "다른 리전 여유 노드", '=IF({loc}="국내만",{spareDomNodes},{spareJpNodes})'),
        ("spG", "다른 리전 여유 GPU", '=IF({loc}="국내만",{spareDomGpus},{spareJpGpus})'),
        ("shN", "몰림 부족 — 노드", "=IF({needNodes}>0,MAX(0,1-({poolNodes}+{spN})/(2*{needNodes})),0)"),
        ("shG", "몰림 부족 — GPU", "=IF({needGpus}>0,MAX(0,1-({poolGpus}+{spG})/(2*{needGpus})),0)"),
        ("short", "몰림 부족 비율(큰 값)", "=MAX({shN},{shG})"),
        ("peakF", "몰림 이행률", "=1-{overlapProb}*{short}"),
        ("oN", "장애 이행 — 노드", "=IF({needNodes}>0,MIN(1,({poolNodes}+{spN})/({customers}*{needNodes})),1)"),
        ("oG", "장애 이행 — GPU", "=IF({needGpus}>0,MIN(1,({poolGpus}+{spG})/({customers}*{needGpus})),1)"),
        ("out", "장애 이행률(작은 값)", "=MIN({oN},{oG})"),
        ("hourly", "대기 묶음 1시간 단가($)", "={poolNodes}*{node}+{poolGpus}*{gpuPrice}"),
        ("pool", "대기 묶음 원가($)", "={hourly}*{H}*{costRatio}"),
        ("resale0", "되팔기 수입(되팔림 100% 기준, $)", "=IF({always}=1,0,{hourly}*MAX(0,{H}-{customers}*{peakHours})*{resaleRatio})"),
        ("resale", "평소 되팔기 수입($)", "={resale0}*{resaleUtil}"),
        ("fee1", "고객 1곳 보장료($)", "=({needNodes}*{feeNode}+{needGpus}*{feeGpu})*{gmult}*{rmult}"),
        ("feeRev", "보장료 수입($)", "={customers}*{fee1}"),
        ("pu", "고객 1곳 몰림 사용액($)", "=({needNodes}*{node}+{needGpus}*{gpuPrice})*{peakHours}"),
        ("cr", "크레딧 원가 비율(상시 가동이면 0)", "=IF({always}=1,0,{creditCostRatio})"),
        ("credit", "크레딧 사용 원가($)", "={customers}*MAX(0,{fee1}-{pu})*{cr}"),
        ("rr", "반환 비율", "={overlapProb}*{short}+{outageProb}*(1-{out})"),
        ("refund", "보장 반환($)", "={customers}*{fee1}*{rr}"),
        ("profit", "월 손익($)", "={feeRev}+{resale}-{pool}-{credit}-{refund}"),
        ("base", "되팔기 빼고 손익($)", "={feeRev}-{pool}-{credit}-{refund}"),
        ("minUtil", "대기 묶음 가동률 하한", '=IF({always}=1,"상시 가동",IF({base}>=0,0,IF({resale0}+{base}<0,"불가",-{base}/{resale0})))'),
        ("gap", "보장료로 메울 돈($)", "={pool}-{resale}"),
        ("minFeeMult", "최소 보장료 배수", "=IF({gap}<=0,0,IF({gap}/({customers}*{fee1}*(1-{rr}))*{fee1}<={pu},{gap}/({customers}*{fee1}*(1-{rr})),({gap}-{customers}*{cr}*{pu})/({customers}*{fee1}*(1-{rr}-{cr}))))"),
        ("sales", "판매 배수", "=MAX(IF({needNodes}>0,{customers}*{needNodes}/{poolNodes},0),IF({needGpus}>0,{customers}*{needGpus}/{poolGpus},0))"),
        ("hh", "고객 필요량 대형 CSP 1시간($)", "={needNodes}*{hyperNodePrice}+{needGpus}*{hyperGpuPrice}"),
        ("guar", "고객: 대형 CSP 다른 리전 상시 확보($)", "={hh}*{H}"),
        ("cold", "고객: 대형 CSP 확보 없음($, 보장 없음)", "={hh}*{peakHours}"),
        ("ours", "고객: 지원 회사($)", "={fee1}+MAX(0,{pu}-{fee1})"),
        ("saving", "고객 절감률", "=1-{ours}/{guar}"),
        ("lossOurs", "장애 1시간 손실 — 지원 회사(원)", '=IF(ISBLANK({lossPerHour}),"기준 충족 여부",{lossPerHour}*(1-{out}))'),
        ("lossCold", "장애 1시간 손실 — 확보 없음(원)", '=IF(ISBLANK({lossPerHour}),"기준 충족 여부",{lossPerHour}*(1-{coldFulfill}))'),
        ("ok", "장애 이행률 목표 충족", '=IF({out}>={target},"통과","위험")'),
    ]
    for key, name, f in rows:
        ws.append([name, None, ""]); R[key] = f"$B${ws.max_row}"
    for key, name, f in rows:
        r = int(R[key].split("$")[-1]); formula = f.format(**R)
        ws.cell(r, 2, formula); ws.cell(r, 2).fill = BLU; ws.cell(r, 3, formula.lstrip("=")[:150])
    ws.column_dimensions["A"].width = 40; ws.column_dimensions["B"].width = 16; ws.column_dimensions["C"].width = 80; ws.column_dimensions["D"].width = 50

def py_metrics(i):
    g = grades[i["grade"]]; node = i["nodePriceKrw"] / i["fx"]
    sn, sg = (i["spareDomNodes"], i["spareDomGpus"]) if i["location"] == "국내만" else (i["spareJpNodes"], i["spareJpGpus"])
    pairs = [(p, n) for p, n in [(i["poolNodes"] + sn, i["needNodes"]), (i["poolGpus"] + sg, i["needGpus"])] if n > 0]
    def prof(k, u=None):
        u = i["resaleUtil"] if u is None else u
        short = max([max(0, 1 - p / (2 * n)) for p, n in pairs], default=0)
        out = min([min(1, p / (k * n)) for p, n in pairs], default=1)
        hourly = i["poolNodes"] * node + i["poolGpus"] * i["gpuPrice"]
        pool = hourly * H * i["costRatio"]
        r0 = 0 if g["alwaysOn"] else hourly * max(0, H - k * i["peakHours"]) * i["resaleRatio"]
        fee = (i["needNodes"] * i["feeNode"] + i["needGpus"] * i["feeGpu"]) * g["mult"] * rpos[i["rpo"]]["mult"]
        pu = (i["needNodes"] * node + i["needGpus"] * i["gpuPrice"]) * i["peakHours"]
        cr = 0 if g["alwaysOn"] else i["creditCostRatio"]
        base = k * fee - pool - k * max(0, fee - pu) * cr - k * fee * (i["overlapProb"] * short + i["outageProb"] * (1 - out))
        return base + r0 * u, base, r0, out, fee, pu
    k = i["customers"]; _, base, r0, out, fee, pu = prof(k)
    mu = None if g["alwaysOn"] else (0 if base >= 0 else (None if r0 + base < 0 else -base / r0))
    hh = i["needNodes"] * i["hyperNodePrice"] + i["needGpus"] * i["hyperGpuPrice"]
    be = next((c for c in range(1, 51) if prof(c)[0] >= 0), None)
    return {"breakEven": be, "minUtil": mu, "saving": 1 - (fee + max(0, pu - fee)) / (hh * H), "outage": out}

fails = 0
for s in cfg["scenarios"]:
    inp = js[s["id"]]["input"]
    build(s["name"], inp)
    m = py_metrics(inp); r = js[s["id"]]["result"]
    jm = {"breakEven": r["company"]["breakEvenCustomers"], "minUtil": r["company"]["minUtil"], "saving": r["customer"]["saving"], "outage": r["guarantee"]["outageFulfill"]}
    bad = 0
    for k in m:
        a, b = m[k], jm[k]
        ok = (a is None and b is None) or (a is not None and b is not None and abs(a - b) < 1e-9)
        if not ok: bad += 1; print("FAIL", s["name"], k, a, b)
    fails += bad
    print(f"{s['name']}: 지표 4개 엑셀식(파이썬 사본) = 시뮬레이터 {'일치' if bad == 0 else '불일치'}")

sec = wb.create_sheet("크레딧 메뉴")
sec.append(["기본 보안(항상 켜짐 · 0원)", ", ".join(cfg["security"]["base"])])
sec.append(["GitHub 연계(기본 포함 · 0원)", ", ".join(f"{g['id']} {g['name']}" for g in cfg["github"])])
sec.append([]); sec.append(["메뉴", "상품", "단가", "예시 월 비용(원)"])
sc = cfg["security"]["scale"]
cost = {"ddos": (10000 + 6670 * sc["ips"]) * sc["days"] + 45000, "waf": 430 * H, "captcha": sc["captchaCalls"] * 0.1, "ids": 97 * H * sc["servers"],
        "vaccine": 27000 * sc["servers"], "kms": 1000 * sc["keys"], "siem": 500000, "rehearsal": round(500000 / 3)}
for m in cfg["security"]["menu"]:
    sec.append([m["name"], m["product"], m["unit"], cost[m["id"]]])
sec.append([]); sec.append(["묶음", ""])
for b in cfg["security"]["bundles"]:
    sec.append([b["name"], " · ".join(next(m["name"] for m in cfg["security"]["menu"] if m["id"] == p) for p in b["picks"])])
sec.append([]); sec.append(["출처", cfg["security"]["source"] + " · 리허설 단가는 가정"])
for col, w in zip("ABCD", (28, 44, 60, 18)): sec.column_dimensions[col].width = w

out = root / "out" / "트윈레디_손익모델.xlsx"
wb.save(out); print("wrote", out)
sys.exit(1 if fails else 0)
