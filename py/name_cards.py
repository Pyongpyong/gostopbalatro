"""
prune_cards.py가 만든 card_r{행}_c{열}_{원본id}.svg 파일들에 실제 화투 월/종류
이름을 붙여 다시 저장한다. 월/종류 배열은 사용자가 직접 확인한 값이다
(row6 col5~8은 사용자 확인에 따라 12월로 처리):

1월 광,띠(홍단),피,피 | 7월  열,띠(초단),피,피
2월 열(새),띠(홍단),피,피 | 8월  광,열(새),피,피
3월 광,띠(홍단),피,피 | 9월  열,띠(청단),피,피
4월 열(새),띠(초단),피,피 | 10월 열,띠(청단),피,피
5월 열,띠(초단),피,피 | 11월 광,피(쌍피),피,피
6월 열,띠(청단),피,피 | 12월 광,열,띠,피(쌍피)
"""

import shutil
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
SRC_SVG_DIR = ROOT_DIR / "py" / "output" / "cards_svg_pruned"
SRC_PNG_DIR = ROOT_DIR / "py" / "output" / "cards_png_pruned"
OUT_SVG_DIR = ROOT_DIR / "py" / "output" / "cards_named_svg"
OUT_PNG_DIR = ROOT_DIR / "py" / "output" / "cards_named_png"

# 열(row) 1~6 = 1~6월(칸 1~4) / 7~12월(칸 5~8)
MONTH_TYPES: dict[int, list[str]] = {
    1: ["gwang", "tti_hongdan", "pi", "pi"],
    2: ["yeol_sae", "tti_hongdan", "pi", "pi"],
    3: ["gwang", "tti_hongdan", "pi", "pi"],
    4: ["yeol_sae", "tti_chodan", "pi", "pi"],
    5: ["yeol", "tti_chodan", "pi", "pi"],
    6: ["yeol", "tti_cheongdan", "pi", "pi"],
    7: ["yeol", "tti_chodan", "pi", "pi"],
    8: ["gwang", "yeol_sae", "pi", "pi"],
    9: ["yeol", "tti_cheongdan", "pi", "pi"],
    10: ["yeol", "tti_cheongdan", "pi", "pi"],
    11: ["gwang", "pi_ssang", "pi", "pi"],
    12: ["gwang", "yeol", "tti", "pi_ssang"],
}


def month_and_type(row: int, col: int) -> tuple[int, str]:
    """1-based (row, col) -> (월, 종류 슬러그). row1~6, col1~8."""
    month = row if col <= 4 else row + 6
    type_idx = (col - 1) % 4
    types = MONTH_TYPES[month]
    slug = types[type_idx]
    if slug == "pi":
        # 같은 월에 평피가 2장이면 순번을 붙여 구분
        prior_pi = types[:type_idx].count("pi")
        slug = f"pi_{prior_pi + 1}"
    return month, slug


def main():
    OUT_SVG_DIR.mkdir(parents=True, exist_ok=True)
    OUT_PNG_DIR.mkdir(parents=True, exist_ok=True)

    svg_files = sorted(SRC_SVG_DIR.glob("card_r*_c*_*.svg"))
    if not svg_files:
        raise SystemExit(f"{SRC_SVG_DIR}에 파일이 없습니다. 먼저 prune_cards.py를 실행하세요.")

    for svg_path in svg_files:
        # 파일명: card_r01_c01_<원본id>.svg
        stem = svg_path.stem
        parts = stem.split("_")
        row = int(parts[1][1:])
        col = int(parts[2][1:])

        month, slug = month_and_type(row, col)
        new_name = f"{month:02d}_{slug}"

        shutil.copy2(svg_path, OUT_SVG_DIR / f"{new_name}.svg")

        png_path = SRC_PNG_DIR / (svg_path.stem + ".png")
        if png_path.exists():
            shutil.copy2(png_path, OUT_PNG_DIR / f"{new_name}.png")

        print(f"[row {row:02d}, col {col:02d}] {svg_path.name} -> {new_name}.svg")

    print(f"\nSVG: {OUT_SVG_DIR.relative_to(ROOT_DIR)}")
    print(f"PNG: {OUT_PNG_DIR.relative_to(ROOT_DIR)}")


if __name__ == "__main__":
    main()
