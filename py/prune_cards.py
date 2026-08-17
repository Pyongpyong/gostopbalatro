"""
extract_cards.py가 만드는 카드별 SVG는 원본 문서 전체(약 2.6MB, defs 포함)를
그대로 복사하고 viewBox만 카드 한 칸으로 좁힌 것이라 48장 합쳐 120MB가 넘는다.
이 스크립트는 카드별 크롭 영역과 겹치지 않는 도형(path/rect/circle/ellipse/
line/polyline/polygon)을 실제로 제거해서 파일 크기를 줄인다.

안전 규칙:
- <defs> 내부(클립패스, 그라디언트 정의 등)는 절대 건드리지 않는다 — 다른 곳에서
  참조할 수 있어서 카드 하나만 봐서는 필요 여부를 판단할 수 없다.
- 문서 어디선가 <use xlink:href="#id">로 참조되는 요소와 그 하위 요소는 절대
  지우지 않는다.
- 도형의 bounding box 계산은 항상 "실제보다 작지 않게"(베지어는 컨트롤 포인트,
  호는 반지름만큼 여유) 계산해서, 애매한 경우 지우지 않고 남기는 쪽으로 치우친다.
- 잘라내고 남은 빈 <g>(자식이 하나도 안 남은 그룹)는 정리한다.
"""

from pathlib import Path

import cairosvg
from lxml import etree

import svgutil
from extract_cards import CROP_PADDING, ROOT_DIR, SRC_SVG, find_48_cards

OUT_SVG_DIR = ROOT_DIR / "py" / "output" / "cards_svg_pruned"
OUT_PNG_DIR = ROOT_DIR / "py" / "output" / "cards_png_pruned"

PRUNE_TAGS = {"path", "rect", "circle", "ellipse", "line", "polyline", "polygon"}
PRUNE_MARGIN = 40  # 카드 crop 영역 바깥이라도 이만큼은 여유를 두고 남긴다
PREVIEW_WIDTH_PX = 300


def qlocal(el) -> str:
    return etree.QName(el).localname


def collect_protected_ids(root: etree._Element) -> set[str]:
    """<use>로 참조되는 요소와 그 하위 요소의 id는 모두 보존 대상이다."""
    href_targets = set()
    for el in root.iter():
        href = el.get("{http://www.w3.org/1999/xlink}href") or el.get("href")
        if href and href.startswith("#"):
            href_targets.add(href[1:])

    protected: set[str] = set()
    for el in root.iter():
        if el.get("id") in href_targets:
            for sub in el.iter():
                sub_id = sub.get("id")
                if sub_id:
                    protected.add(sub_id)
    return protected


def compute_bboxes(root: etree._Element, parent_map: dict) -> dict[str, svgutil.BBox]:
    bboxes = {}
    for tag in PRUNE_TAGS:
        for el in root.iter(f"{{{svgutil.SVG_NS}}}{tag}"):
            if svgutil.is_inside_defs(el, parent_map):
                continue
            el_id = el.get("id")
            if not el_id:
                continue
            bbox = svgutil.absolute_bbox(el, parent_map)
            if bbox is not None:
                bboxes[el_id] = bbox
    return bboxes


def prune_tree_for_card(
    root_copy: etree._Element,
    card_bbox: svgutil.BBox,
    bboxes: dict[str, svgutil.BBox],
    protected_ids: set[str],
) -> None:
    target = (
        card_bbox[0] - PRUNE_MARGIN,
        card_bbox[1] - PRUNE_MARGIN,
        card_bbox[2] + PRUNE_MARGIN,
        card_bbox[3] + PRUNE_MARGIN,
    )

    parent_map = svgutil.build_parent_map(root_copy)

    to_remove = []
    for tag in PRUNE_TAGS:
        for el in root_copy.iter(f"{{{svgutil.SVG_NS}}}{tag}"):
            if svgutil.is_inside_defs(el, parent_map):
                continue
            el_id = el.get("id")
            if not el_id or el_id in protected_ids:
                continue
            bbox = bboxes.get(el_id)
            if bbox is None:
                continue  # bbox를 못 구한 요소는 안전하게 남겨둔다
            if not svgutil.bbox_intersects(bbox, target):
                to_remove.append(el)

    for el in to_remove:
        parent = el.getparent()
        if parent is not None:
            parent.remove(el)

    # 자식이 없어진 <g>를 정리한다 (defs 내부, id 보호 대상은 건드리지 않음).
    # 그룹을 지우면 조상 그룹도 비었을 수 있으므로 더 이상 지울 게 없을 때까지 반복한다.
    changed = True
    while changed:
        changed = False
        pass_parent_map = svgutil.build_parent_map(root_copy)
        for g in list(root_copy.iter(f"{{{svgutil.SVG_NS}}}g")):
            if svgutil.is_inside_defs(g, pass_parent_map):
                continue
            if g.get("id") in protected_ids:
                continue
            if len(g) == 0:
                parent = g.getparent()
                if parent is not None:
                    parent.remove(g)
                    changed = True


def make_pruned_svg(
    original_root: etree._Element,
    card_bbox: svgutil.BBox,
    bboxes: dict[str, svgutil.BBox],
    protected_ids: set[str],
) -> bytes:
    x0, y0, x1, y1 = card_bbox
    x0 -= CROP_PADDING
    y0 -= CROP_PADDING
    w = (x1 - x0) + CROP_PADDING
    h = (y1 - y0) + CROP_PADDING

    root_copy = etree.fromstring(etree.tostring(original_root))
    prune_tree_for_card(root_copy, card_bbox, bboxes, protected_ids)

    root_copy.set("viewBox", f"{x0} {y0} {w} {h}")
    root_copy.set("width", str(w))
    root_copy.set("height", str(h))
    return etree.tostring(root_copy, xml_declaration=True, encoding="utf-8")


def main():
    OUT_SVG_DIR.mkdir(parents=True, exist_ok=True)
    OUT_PNG_DIR.mkdir(parents=True, exist_ok=True)

    parser = etree.XMLParser(huge_tree=True)
    tree = etree.parse(str(SRC_SVG), parser)
    root = tree.getroot()
    parent_map = svgutil.build_parent_map(root)

    print("보호 대상 id(<use> 참조) 수집 중...")
    protected_ids = collect_protected_ids(root)
    print(f"보호 대상: {len(protected_ids)}개")

    print("전체 도형 bounding box 계산 중...")
    bboxes = compute_bboxes(root, parent_map)
    print(f"bbox 계산된 도형: {len(bboxes)}개")

    cards = find_48_cards(root, parent_map)
    print(f"카드 {len(cards)}장 프루닝 시작\n")

    total_before = 0
    total_after = 0
    for c in cards:
        row, col = c["row"], c["col"]
        name = f"card_r{row + 1:02d}_c{col + 1:02d}_{c['id']}"
        svg_bytes = make_pruned_svg(root, c["bbox"], bboxes, protected_ids)

        svg_path = OUT_SVG_DIR / f"{name}.svg"
        svg_path.write_bytes(svg_bytes)

        png_path = OUT_PNG_DIR / f"{name}.png"
        cairosvg.svg2png(bytestring=svg_bytes, write_to=str(png_path), output_width=PREVIEW_WIDTH_PX)

        size_kb = len(svg_bytes) / 1024
        total_after += len(svg_bytes)
        print(f"[row {row + 1:02d}, col {col + 1:02d}] {size_kb:7.1f} KB -> {svg_path.relative_to(ROOT_DIR)}")

    print(f"\n프루닝 후 SVG 총합: {total_after / 1024 / 1024:.1f} MB (48장)")
    print(f"SVG: {OUT_SVG_DIR.relative_to(ROOT_DIR)}")
    print(f"PNG 미리보기: {OUT_PNG_DIR.relative_to(ROOT_DIR)}")


if __name__ == "__main__":
    main()
