# 엑셀 손익 모델 생성(AC-63): 입력 칸(노란색)과 식 칸(살아 있는 엑셀 식)을 나눔. 시나리오 3개 시트.
# 지표 4개를 Python으로 같은 식을 계산해 out/js_results.json(시뮬레이터)과 비교한다.
import json, sys, pathlib
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side

root = pathlib.Path(__file__).resolve().parent.parent
cfg = json.loads((root / "site/config/defaults.json").read_text(encoding="utf-8"))
js = json.loads((root / "out/js_results.json").read_text(encoding="utf-8"))
H = cfg["hours"]
YEL = PatternFill("solid", fgColor="FFF4CC"); GRN = PatternFill("solid", fgColor="E6F4EA"); BLU = PatternFill("solid", fgColor="E8F0FE")
B = Font(bold=True); thin = Side(style="thin", color="DDDDDD")

wb = Workbook(); wb.remove(wb.active)
readme = wb.create_sheet("읽어 보기")
for r, t in enumerate([
    "피크 레디 GPU 클라우드 — 손익 모델 (개인 PoC · 공개 자료와 가정으로 만든 계산 · 실제 요금 · 계약 아님)",
    "노란 칸 = 입력(가정 또는 공개 자료), 파란 칸 = 식. 노란 칸을 바꾸면 모든 결과가 다시 계산됩니다.",
    "식의 정본은 시뮬레이터 engine.js이며, 이 파일은 같은 식의 사본입니다(ADR-0001).",
    "가동률 하한 · 최소 보장료는 식을 직접 풀어 계산합니다(시뮬레이터와 같은 결과).",
    f"보안 단가 출처: {cfg['security']['source']}",
], 1):
    readme.cell(r, 1, t)
readme.column_dimensions["A"].width = 120

labels = cfg["labels"]
order = ["poolGpus", "customers", "price", "costRatio", "resaleRatio", "resaleUtil", "fee", "creditCostRatio", "overlapProb",
         "otherRegionSpare", "hyperPrice", "fx", "coldFulfill", "needGpus", "peakHours", "revenuePerHour"]

def build(sheet, inp):
    ws = wb.create_sheet(sheet)
    ws["A1"] = f"시나리오: {sheet}"; ws["A1"].font = Font(bold=True, size=13)
    ws.append([]); ws.append(["입력", "값", "단위", "배지"])
    for c in ws[3]: c.font = B
    ref = {}
    for k in order:
        name, unit = labels[k]
        ws.append([name, inp[k], unit, cfg["badges"][k]])
        r = ws.max_row; ref[k] = f"$B${r}"; ws.cell(r, 2).fill = YEL
    ws.append(["데이터 위치(국내만/한일/일본만)", inp["location"], "", "사용자 선택"]); loc = f"$B${ws.max_row}"; ws.cell(ws.max_row, 2).fill = YEL
    ws.append(["한 달 시간", H, "시간", "고정"]); hrs = f"$B${ws.max_row}"
    ws.append([]); ws.append(["계산", "값", "식"]);
    for c in ws[ws.max_row]: c.font = B
    R = ref
    rows = [
        ("spare", "다른 리전 여유", f'=IF({loc}="국내만",0,{R["otherRegionSpare"]})'),
        ("short", "부족 비율", f'=MAX(0,1-({R["poolGpus"]}+{{spare}})/(2*{R["needGpus"]}))'),
        ("fulfill", "보장 이행률", f'=1-{R["overlapProb"]}*{{short}}'),
        ("pu", "고객 1곳 몰림 사용액($)", f'={R["needGpus"]}*{R["peakHours"]}*{R["price"]}'),
        ("pool", "대기 묶음 원가($)", f'={R["poolGpus"]}*{hrs}*{R["price"]}*{R["costRatio"]}'),
        ("resale0", "되팔기 수입(되팔림 100% 기준, $)", f'={R["poolGpus"]}*MAX(0,{hrs}-{R["customers"]}*{R["peakHours"]})*{R["price"]}*{R["resaleRatio"]}'),
        ("resale", "평소 되팔기 수입($)", f'={{resale0}}*{R["resaleUtil"]}'),
        ("feeRev", "보장료 수입($)", f'={R["customers"]}*{R["fee"]}'),
        ("credit", "크레딧 사용 원가($)", f'={R["customers"]}*MAX(0,{R["fee"]}-{{pu}})*{R["creditCostRatio"]}'),
        ("refund", "보장 반환($)", f'={{short}}*{R["overlapProb"]}*{R["customers"]}*{R["fee"]}'),
        ("profit", "월 손익($)", '={feeRev}+{resale}-{pool}-{credit}-{refund}'),
        ("minUtil", "대기 묶음 가동률 하한", '=IF({feeRev}-{pool}-{credit}-{refund}>=0,0,IF({resale0}+{feeRev}-{pool}-{credit}-{refund}<0,"불가",-({feeRev}-{pool}-{credit}-{refund})/{resale0}))'),
        ("gap", "보장료로 메울 돈($)", '={pool}-{resale}'),
        ("minFee", "최소 보장료($)", f'=IF({{gap}}<=0,0,IF({{gap}}/({R["customers"]}*(1-{{short}}*{R["overlapProb"]}))<={{pu}},{{gap}}/({R["customers"]}*(1-{{short}}*{R["overlapProb"]})),({{gap}}-{R["customers"]}*{{pu}}*{R["creditCostRatio"]})/({R["customers"]}*(1-{R["creditCostRatio"]}-{{short}}*{R["overlapProb"]}))))'),
        ("guar", "고객: 대형 CSP 용량 확보($)", f'={R["needGpus"]}*{hrs}*{R["hyperPrice"]}'),
        ("cold", "고객: 대형 CSP 확보 없음($, 보장 없음)", f'={R["needGpus"]}*{R["peakHours"]}*{R["hyperPrice"]}'),
        ("ours", "고객: 지원 회사($)", f'={R["fee"]}+MAX(0,{{pu}}-{R["fee"]})'),
        ("saving", "고객 절감률", '=1-{ours}/{guar}'),
        ("lossOurs", "장애 1시간 손실 — 지원 회사(원)", f'={R["revenuePerHour"]}*(1-{{fulfill}})'),
        ("lossCold", "장애 1시간 손실 — 확보 없음(원)", f'={R["revenuePerHour"]}*(1-{R["coldFulfill"]})'),
    ]
    addr = {}
    for key, name, f in rows:
        ws.append([name, None, ""]); r = ws.max_row; addr[key] = f"$B${r}"
    for key, name, f in rows:
        r = int(addr[key].split("$")[-1])
        formula = f.format(**addr) if "{" in f.replace("{{", "").replace("}}", "") or "{" in f else f
        ws.cell(r, 2, formula); ws.cell(r, 2).fill = BLU; ws.cell(r, 3, formula.lstrip("=")[:120])
    ws.column_dimensions["A"].width = 38; ws.column_dimensions["B"].width = 16; ws.column_dimensions["C"].width = 70; ws.column_dimensions["D"].width = 50
    return ws, addr

def py_metrics(i):
    spare = 0 if i["location"] == "국내만" else i["otherRegionSpare"]
    short = max(0, 1 - (i["poolGpus"] + spare) / (2 * i["needGpus"]))
    pu = i["needGpus"] * i["peakHours"] * i["price"]
    pool = i["poolGpus"] * H * i["price"] * i["costRatio"]
    r0 = i["poolGpus"] * max(0, H - i["customers"] * i["peakHours"]) * i["price"] * i["resaleRatio"]
    fee = i["customers"] * i["fee"]; credit = i["customers"] * max(0, i["fee"] - pu) * i["creditCostRatio"]
    refund = short * i["overlapProb"] * i["customers"] * i["fee"]
    base = fee - pool - credit - refund
    mu = 0 if base >= 0 else (None if r0 + base < 0 else -base / r0)
    g = i["needGpus"] * H * i["hyperPrice"]; ours = i["fee"] + max(0, pu - i["fee"])
    def prof(k):
        r = i["poolGpus"] * max(0, H - k * i["peakHours"]) * i["price"] * i["resaleRatio"] * i["resaleUtil"]
        return k * i["fee"] + r - pool - k * max(0, i["fee"] - pu) * i["creditCostRatio"] - short * i["overlapProb"] * k * i["fee"]
    be = next((k for k in range(1, 51) if prof(k) >= 0), None)
    return {"breakEven": be, "minUtil": mu, "saving": 1 - ours / g, "fulfill": 1 - i["overlapProb"] * short}

fails = 0
for s in cfg["scenarios"]:
    inp = dict(cfg["input"]); inp.update({k: s[k] for k in ["needGpus", "peakHours", "revenuePerHour", "location"]})
    build(s["name"], inp)
    m = py_metrics(inp); r = js[s["id"]]
    jm = {"breakEven": r["company"]["breakEvenCustomers"], "minUtil": r["company"]["minUtil"], "saving": r["customer"]["saving"], "fulfill": r["guarantee"]["fulfill"]}
    for k in m:
        a, b = m[k], jm[k]
        ok = (a is None and b is None) or (a is not None and b is not None and abs(a - b) < 1e-9)
        if not ok: fails += 1; print("FAIL", s["name"], k, a, b)
    print(f"{s['name']}: 지표 4개 엑셀식(파이썬 사본) = 시뮬레이터 {'일치' if fails == 0 else '불일치'}")

sec = wb.create_sheet("보안 메뉴")
sec.append(["기본 보안(항상 켜짐 · 0원)", ", ".join(cfg["security"]["base"])])
sec.append([]); sec.append(["메뉴", "상품", "공식 단가", "예시 월 비용(원)"])
sc = cfg["security"]["scale"]
cost = {"ddos": (10000 + 6670 * sc["ips"]) * sc["days"] + 45000, "waf": 430 * H, "captcha": sc["captchaCalls"] * 0.1, "ids": 97 * H * sc["servers"], "vaccine": 27000 * sc["servers"], "kms": 1000 * sc["keys"], "siem": 500000}
for m in cfg["security"]["menu"]:
    sec.append([m["name"], m["product"], m["unit"], cost[m["id"]]])
sec.append([]); sec.append(["출처", cfg["security"]["source"]])
for col, w in zip("ABCD", (24, 40, 60, 18)): sec.column_dimensions[col].width = w

out = root / "out" / "피크레디_손익모델.xlsx"
wb.save(out); print("wrote", out)
sys.exit(1 if fails else 0)
