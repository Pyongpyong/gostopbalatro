"""card.svg 분석/가공에 쓰는 공통 유틸리티: 2D affine transform 합성과
도형별(로컬 좌표계) bounding box 계산."""

import math
import re

from lxml import etree

SVG_NS = "http://www.w3.org/2000/svg"

Matrix = tuple[float, float, float, float, float, float]
IDENTITY: Matrix = (1, 0, 0, 1, 0, 0)

BBox = tuple[float, float, float, float]  # (minx, miny, maxx, maxy)


def mat_mul(m1: Matrix, m2: Matrix) -> Matrix:
    a1, b1, c1, d1, e1, f1 = m1
    a2, b2, c2, d2, e2, f2 = m2
    return (
        a1 * a2 + c1 * b2,
        b1 * a2 + d1 * b2,
        a1 * c2 + c1 * d2,
        b1 * c2 + d1 * d2,
        a1 * e2 + c1 * f2 + e1,
        b1 * e2 + d1 * f2 + f1,
    )


def apply(m: Matrix, x: float, y: float) -> tuple[float, float]:
    a, b, c, d, e, f = m
    return (a * x + c * y + e, b * x + d * y + f)


def parse_transform(t: str | None) -> Matrix:
    if not t:
        return IDENTITY
    result = IDENTITY
    for m in re.finditer(r"(matrix|translate|scale|rotate|skewX|skewY)\(([^)]*)\)", t):
        name = m.group(1)
        args = [float(x) for x in re.split(r"[,\s]+", m.group(2).strip()) if x]
        if name == "matrix":
            mm = tuple(args)  # type: ignore[assignment]
        elif name == "translate":
            tx = args[0]
            ty = args[1] if len(args) > 1 else 0
            mm = (1, 0, 0, 1, tx, ty)
        elif name == "scale":
            sx = args[0]
            sy = args[1] if len(args) > 1 else sx
            mm = (sx, 0, 0, sy, 0, 0)
        elif name == "rotate":
            ang = math.radians(args[0])
            cos, sin = math.cos(ang), math.sin(ang)
            if len(args) == 3:
                cx, cy = args[1], args[2]
                mm = mat_mul(
                    mat_mul((1, 0, 0, 1, cx, cy), (cos, sin, -sin, cos, 0, 0)),
                    (1, 0, 0, 1, -cx, -cy),
                )
            else:
                mm = (cos, sin, -sin, cos, 0, 0)
        else:  # skewX / skewY 등은 이 문서에서 안 쓰여서 항등행렬로 처리
            mm = IDENTITY
        result = mat_mul(result, mm)
    return result


def build_parent_map(root: etree._Element) -> dict:
    return {child: parent for parent in root.iter() for child in parent}


def cumulative_transform(el: etree._Element, parent_map: dict) -> Matrix:
    chain = []
    cur = el
    while cur is not None:
        chain.append(cur.get("transform"))
        cur = parent_map.get(cur)
    chain.reverse()
    m = IDENTITY
    for t in chain:
        m = mat_mul(m, parse_transform(t))
    return m


def is_inside_defs(el: etree._Element, parent_map: dict) -> bool:
    cur = el
    while cur in parent_map:
        cur = parent_map[cur]
        if etree.QName(cur).localname == "defs":
            return True
    return False


# ---------------------------------------------------------------------------
# 도형별 로컬(자기 자신의 transform 적용 전) bounding box
# ---------------------------------------------------------------------------

_NUM_RE = re.compile(r"[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?")


def _floats(s: str) -> list[float]:
    return [float(x) for x in _NUM_RE.findall(s)]


def path_d_bbox(d: str) -> BBox | None:
    """path의 d 속성을 파싱해 로컬 bounding box를 계산한다.

    베지어 곡선은 앵커/컨트롤 포인트를 그대로 bbox에 포함시켜(실제 곡선은
    컨트롤 포인트의 convex hull 안에 있으므로) 항상 실제보다 크거나 같은
    안전한 bbox를 반환한다. 호(arc)도 시작/끝점에 반지름만큼 여유를 더해
    과소평가하지 않도록 한다. 이 함수는 "잘라내도 되는 요소인지" 판단하는
    용도라 완벽히 타이트한 bbox일 필요는 없고, 절대 실제보다 작아지지만
    않으면 된다.
    """
    tokens = re.findall(r"[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?", d)
    if not tokens:
        return None

    pts: list[tuple[float, float]] = []
    i = 0
    cx = cy = 0.0
    start_x = start_y = 0.0
    cmd = None

    def read_floats(n: int) -> list[float] | None:
        nonlocal i
        if i + n > len(tokens):
            return None
        vals = []
        for _ in range(n):
            try:
                vals.append(float(tokens[i]))
            except ValueError:
                return None
            i += 1
        return vals

    while i < len(tokens):
        tok = tokens[i]
        if re.fullmatch(r"[MmLlHhVvCcSsQqTtAaZz]", tok):
            cmd = tok
            i += 1
        if cmd is None:
            break

        relative = cmd.islower()
        c = cmd.upper()

        if c == "M":
            vals = read_floats(2)
            if vals is None:
                break
            x, y = vals
            if relative:
                x += cx
                y += cy
            cx, cy = x, y
            start_x, start_y = cx, cy
            pts.append((cx, cy))
            cmd = "l" if relative else "L"  # 이후 좌표쌍은 암묵적으로 L
        elif c == "L":
            vals = read_floats(2)
            if vals is None:
                break
            x, y = vals
            if relative:
                x += cx
                y += cy
            cx, cy = x, y
            pts.append((cx, cy))
        elif c == "H":
            vals = read_floats(1)
            if vals is None:
                break
            x = vals[0] + cx if relative else vals[0]
            cx = x
            pts.append((cx, cy))
        elif c == "V":
            vals = read_floats(1)
            if vals is None:
                break
            y = vals[0] + cy if relative else vals[0]
            cy = y
            pts.append((cx, cy))
        elif c in ("C", "S"):
            n = 6 if c == "C" else 4
            vals = read_floats(n)
            if vals is None:
                break
            if relative:
                vals = [v + (cx if idx % 2 == 0 else cy) for idx, v in enumerate(vals)]
            for idx in range(0, len(vals), 2):
                pts.append((vals[idx], vals[idx + 1]))
            cx, cy = vals[-2], vals[-1]
        elif c in ("Q", "T"):
            n = 4 if c == "Q" else 2
            vals = read_floats(n)
            if vals is None:
                break
            if relative:
                vals = [v + (cx if idx % 2 == 0 else cy) for idx, v in enumerate(vals)]
            for idx in range(0, len(vals), 2):
                pts.append((vals[idx], vals[idx + 1]))
            cx, cy = vals[-2], vals[-1]
        elif c == "A":
            vals = read_floats(3)
            if vals is None:
                break
            rx, ry, _xrot = vals
            # large-arc-flag / sweep-flag: 한 글자짜리 flag라 공백/콤마 없이
            # 붙어 나올 수 있으므로 별도 처리
            if i < len(tokens) and tokens[i] and tokens[i][0] in "01":
                i += 1  # large-arc-flag
            if i < len(tokens) and tokens[i] and tokens[i][0] in "01":
                i += 1  # sweep-flag
            vals2 = read_floats(2)
            if vals2 is None:
                break
            x, y = vals2
            if relative:
                x += cx
                y += cy
            r = max(abs(rx), abs(ry))
            pts.append((cx - r, cy - r))
            pts.append((cx + r, cy + r))
            pts.append((x - r, y - r))
            pts.append((x + r, y + r))
            cx, cy = x, y
        elif c == "Z":
            cx, cy = start_x, start_y
            pts.append((cx, cy))
        else:
            break

    if not pts:
        return None
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    return (min(xs), min(ys), max(xs), max(ys))


def shape_local_bbox(el: etree._Element) -> BBox | None:
    tag = etree.QName(el).localname
    g = el.get

    def f(name: str, default: float = 0.0) -> float:
        v = g(name)
        return float(v) if v not in (None, "") else default

    if tag == "rect":
        x, y, w, h = f("x"), f("y"), f("width"), f("height")
        return (x, y, x + w, y + h)
    if tag == "circle":
        cx, cy, r = f("cx"), f("cy"), f("r")
        return (cx - r, cy - r, cx + r, cy + r)
    if tag == "ellipse":
        cx, cy, rx, ry = f("cx"), f("cy"), f("rx"), f("ry")
        return (cx - rx, cy - ry, cx + rx, cy + ry)
    if tag == "line":
        x1, y1, x2, y2 = f("x1"), f("y1"), f("x2"), f("y2")
        return (min(x1, x2), min(y1, y2), max(x1, x2), max(y1, y2))
    if tag in ("polyline", "polygon"):
        nums = _floats(g("points") or "")
        if len(nums) < 2:
            return None
        xs = nums[0::2]
        ys = nums[1::2]
        return (min(xs), min(ys), max(xs), max(ys))
    if tag == "path":
        return path_d_bbox(g("d") or "")
    return None


def absolute_bbox(el: etree._Element, parent_map: dict) -> BBox | None:
    local = shape_local_bbox(el)
    if local is None:
        return None
    x0, y0, x1, y1 = local
    m = cumulative_transform(el, parent_map)
    corners = [apply(m, x0, y0), apply(m, x1, y0), apply(m, x0, y1), apply(m, x1, y1)]
    xs = [c[0] for c in corners]
    ys = [c[1] for c in corners]
    return (min(xs), min(ys), max(xs), max(ys))


def bbox_intersects(a: BBox, b: BBox, margin: float = 0.0) -> bool:
    return not (
        a[2] + margin < b[0]
        or a[0] - margin > b[2]
        or a[3] + margin < b[1]
        or a[1] - margin > b[3]
    )
