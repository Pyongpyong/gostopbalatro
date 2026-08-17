"""
assets/card.svg는 48장 화투 카드가 8열 x 6행 격자로 그려진 Inkscape 작업 파일이다.
각 카드 칸을 감싸는 rect는 문서 내 위치에 따라 부모 group의 transform이 달라서
원본 width/height 속성값이 제각각이지만, 누적 transform을 적용한 "실제 렌더링
크기"는 전부 약 293.86 x 472.45로 동일하다. 이 크기를 기준으로 rect를 찾고,
격자 위치(행/열)를 계산해 카드 한 장씩 잘라 SVG + PNG 미리보기로 저장한다.

주의: card.svg에는 편집 이력으로 남은 중복/미사용 rect도 섞여 있어(예: 캔버스
왼쪽 바깥의 좌표가 음수인 스크래치 영역), 실제 8x6 격자에 속하지 않는 후보는
걸러낸다.
"""

from pathlib import Path

import cairosvg
from lxml import etree

import svgutil

ROOT_DIR = Path(__file__).resolve().parent.parent
SRC_SVG = ROOT_DIR / "assets" / "card.svg"
OUT_SVG_DIR = ROOT_DIR / "py" / "output" / "cards_svg"
OUT_PNG_DIR = ROOT_DIR / "py" / "output" / "cards_png"

# 카드 한 장의 실제(누적 transform 적용) 렌더링 크기
CARD_W = 293.865
CARD_H = 472.452
SIZE_TOL = 1.0

GRID_COLS = 8
GRID_ROWS = 6

DEDUPE_BUCKET = 15  # 완전히 겹친 중복 rect를 하나로 묶기 위한 버킷(유저 유닛)
PREVIEW_WIDTH_PX = 300
CROP_PADDING = 12  # stroke가 잘리지 않도록 bbox에 더할 여백(칸 사이 간격보다 작아야 함)


def find_card_cell_rects(root: etree._Element, parent_map: dict):
    """실제 렌더링 크기가 카드 한 장(293.865 x 472.452)과 일치하는 rect만 반환한다."""
    results = []
    for r in root.iter(f"{{{svgutil.SVG_NS}}}rect"):
        if svgutil.is_inside_defs(r, parent_map):
            continue  # clipPath 정의 등, 실제로 화면에 그려지지 않는 rect는 제외
        bbox = svgutil.absolute_bbox(r, parent_map)
        if bbox is None:
            continue
        w = bbox[2] - bbox[0]
        h = bbox[3] - bbox[1]
        if abs(w - CARD_W) > SIZE_TOL or abs(h - CARD_H) > SIZE_TOL:
            continue
        results.append({"id": r.get("id"), "bbox": bbox})
    return results


def dedupe_by_position(cells: list[dict]) -> list[dict]:
    clusters: dict[tuple[int, int], list[dict]] = {}
    for c in cells:
        key = (round(c["bbox"][0] / DEDUPE_BUCKET), round(c["bbox"][1] / DEDUPE_BUCKET))
        clusters.setdefault(key, []).append(c)
    # 동일 위치에 중복된 rect가 여러 개면 문서에 먼저 등장한 것을 대표로 사용
    return [members[0] for members in clusters.values()]


def assign_grid_positions(cells: list[dict]) -> list[dict]:
    """x/y 좌표를 8열 x 6행 격자의 (row, col) 인덱스로 변환한다.

    편집 이력으로 남은 격자 밖 좌표(예: 캔버스 왼쪽의 음수 스크래치 영역)는
    걸러내고, 실제 8x6 격자에 속하는 48개만 남긴다.
    """
    # 편집 이력으로 남은 스크래치 사본들은 전부 x<0 영역(메인 격자보다 한참
    # 왼쪽)에 몰려있고, 메인 격자와의 간격이 카드 폭보다 훨씬 커서 x 기준으로만
    # 걸러내도 충분히 분리된다.
    cells = [c for c in cells if c["bbox"][0] >= 0]

    xs = sorted({round(c["bbox"][0]) for c in cells})
    ys = sorted({round(c["bbox"][1]) for c in cells})

    def group_into_bins(values: list[int]) -> list[float]:
        bins: list[list[int]] = []
        for v in values:
            if bins and v - bins[-1][-1] < CARD_W * 0.5:
                bins[-1].append(v)
            else:
                bins.append([v])
        bins.sort(key=lambda b: sum(b) / len(b))
        return [sum(b) / len(b) for b in bins]

    col_centers = group_into_bins(xs)
    row_centers = group_into_bins(ys)

    def nearest_index(value: float, centers: list[float]) -> int | None:
        best_i, best_d = None, None
        for i, c in enumerate(centers):
            d = abs(value - c)
            if best_d is None or d < best_d:
                best_i, best_d = i, d
        if best_d is not None and best_d < CARD_W * 0.5:
            return best_i
        return None

    placed = []
    for c in cells:
        col = nearest_index(c["bbox"][0], col_centers)
        row = nearest_index(c["bbox"][1], row_centers)
        if col is None or row is None:
            continue  # 8x6 격자에 정렬되지 않는 스크래치 영역 rect
        placed.append({**c, "row": row, "col": col})
    return placed


def find_48_cards(root: etree._Element, parent_map: dict) -> list[dict]:
    """card.svg에서 48장 카드 각각의 id/bbox/row/col을 찾아 반환한다."""
    cells = find_card_cell_rects(root, parent_map)
    cells = dedupe_by_position(cells)
    placed = assign_grid_positions(cells)
    placed.sort(key=lambda c: (c["row"], c["col"]))
    return placed


def make_cropped_svg(original_root: etree._Element, bbox: tuple[float, float, float, float]) -> bytes:
    x0, y0, x1, y1 = bbox
    x0 -= CROP_PADDING
    y0 -= CROP_PADDING
    w = (x1 - x0) + CROP_PADDING
    h = (y1 - y0) + CROP_PADDING

    new_root = etree.fromstring(etree.tostring(original_root))
    new_root.set("viewBox", f"{x0} {y0} {w} {h}")
    new_root.set("width", str(w))
    new_root.set("height", str(h))
    return etree.tostring(new_root, xml_declaration=True, encoding="utf-8")


def main():
    OUT_SVG_DIR.mkdir(parents=True, exist_ok=True)
    OUT_PNG_DIR.mkdir(parents=True, exist_ok=True)

    parser = etree.XMLParser(huge_tree=True)
    tree = etree.parse(str(SRC_SVG), parser)
    root = tree.getroot()
    parent_map = svgutil.build_parent_map(root)

    placed = find_48_cards(root, parent_map)
    print(f"8x6 격자에 정렬된 카드: {len(placed)}개")
    if len(placed) != GRID_ROWS * GRID_COLS:
        print(f"경고: 예상 개수({GRID_ROWS * GRID_COLS})와 다릅니다. 격자 밖 rect가 섞였을 수 있습니다.")

    for c in placed:
        row, col = c["row"], c["col"]
        name = f"card_r{row + 1:02d}_c{col + 1:02d}_{c['id']}"
        svg_bytes = make_cropped_svg(root, c["bbox"])

        svg_path = OUT_SVG_DIR / f"{name}.svg"
        svg_path.write_bytes(svg_bytes)

        png_path = OUT_PNG_DIR / f"{name}.png"
        cairosvg.svg2png(bytestring=svg_bytes, write_to=str(png_path), output_width=PREVIEW_WIDTH_PX)

        print(f"[row {row + 1:02d}, col {col + 1:02d}] id={c['id']:<20} -> {svg_path.relative_to(ROOT_DIR)}")

    print(f"\nSVG: {OUT_SVG_DIR.relative_to(ROOT_DIR)}")
    print(f"PNG 미리보기: {OUT_PNG_DIR.relative_to(ROOT_DIR)}")


if __name__ == "__main__":
    main()
