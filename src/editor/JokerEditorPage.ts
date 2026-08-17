import type { CardCategory } from "../types/card";
import type { JokerAction, JokerCondition, JokerDefinition, JokerRarity } from "../types/joker";

const RARITIES: JokerRarity[] = ["common", "uncommon", "rare"];
const ACTIONS: JokerAction[] = [
  "add_base",
  "add_mult",
  "mult_mult",
  "add_trigger",
  "add_money",
  "add_hand_count",
  "add_discard_count",
];
const TRIGGERS = ["on_hand_scored", "on_card_scored", "on_stage_start", "copy_adjacent"];
const CATEGORIES: CardCategory[] = ["gwang", "tti", "yeol", "pi"];
// handEvaluator.ts가 실제로 채택하는 ruleId 값 — 조건(ruleIds) 입력 시 참고용으로 화면에 보여준다.
const KNOWN_RULE_IDS = [
  "gwang5", "gwang4", "gwang3", "godori", "hongdan", "cheongdan", "chodan",
  "yeol-group", "tti-group", "pi-group", "bomb", "chongtong", "ssangwol", "fullhouse", "yeolcha", "high-card",
];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

let stylesInjected = false;
function injectStyles(): void {
  if (stylesInjected) return;
  stylesInjected = true;
  const style = document.createElement("style");
  style.textContent = `
    .joker-editor { min-height: 100%; padding: 24px 32px 80px; color: #e8e8f0; font-family: -apple-system, "Malgun Gothic", sans-serif; }
    .je-header { display: flex; align-items: baseline; gap: 16px; margin-bottom: 16px; }
    .je-title { margin: 0; font-size: 24px; color: #ffd166; }
    .je-back { color: #8ab4ff; text-decoration: none; font-size: 14px; }
    .je-back:hover { text-decoration: underline; }
    .je-toolbar { display: flex; align-items: center; gap: 12px; margin-bottom: 20px; }
    .je-btn { border: none; border-radius: 6px; padding: 9px 16px; font-size: 14px; font-weight: 700; cursor: pointer; }
    .je-btn-primary { background: #3a3560; color: #fff; }
    .je-btn-primary:hover { background: #47408a; }
    .je-btn-save { background: #ffd166; color: #2a1e08; }
    .je-btn-save:hover { background: #ffdd8a; }
    .je-btn-danger { background: #5a2020; color: #ffb3b3; align-self: flex-start; }
    .je-btn-danger:hover { background: #732929; }
    .je-status { font-size: 13px; color: #8a8a99; }
    .je-status-error { color: #ff6b6b; }
    .je-list { display: flex; flex-direction: column; gap: 14px; max-width: 920px; }
    .je-row { background: #17141f; border: 1px solid #2c2740; border-radius: 10px; padding: 16px 18px; }
    .je-row-top { display: flex; gap: 12px; align-items: flex-end; flex-wrap: wrap; }
    .je-field { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: #9a94b3; }
    .je-field-label { font-size: 12px; color: #9a94b3; }
    .je-input, .je-textarea { background: #0f0f18; border: 1px solid #3a3552; color: #e8e8f0; border-radius: 5px; padding: 6px 8px; font-size: 13px; font-family: inherit; }
    .je-input:focus, .je-textarea:focus { outline: none; border-color: #ffd166; }
    .je-textarea { width: 100%; resize: vertical; margin-top: 10px; box-sizing: border-box; }
    .je-effect { margin-top: 12px; padding-top: 12px; border-top: 1px dashed #2c2740; }
    .je-effect-grid { display: flex; gap: 12px; align-items: flex-end; flex-wrap: wrap; }
    .je-condition { margin-top: 12px; padding: 10px 12px; background: #100e18; border-radius: 6px; display: flex; gap: 14px; flex-wrap: wrap; align-items: flex-end; }
    .je-checkgroup { display: flex; gap: 10px; }
    .je-checklabel { display: flex; align-items: center; gap: 4px; font-size: 13px; color: #d8d8e2; }
    .je-hint { font-size: 12px; color: #756fa0; margin: 6px 0 0; }
  `;
  document.head.appendChild(style);
}

export class JokerEditorPage {
  private jokers: JokerDefinition[] = [];
  private listEl!: HTMLElement;
  private statusEl!: HTMLElement;

  async init(): Promise<void> {
    injectStyles();
    const mount = document.getElementById("app");
    if (!mount) throw new Error("#app 마운트 지점을 찾을 수 없습니다");
    mount.innerHTML = "";
    mount.style.overflow = "auto";

    const root = el("div", "joker-editor");
    mount.appendChild(root);

    const header = el("div", "je-header");
    header.appendChild(el("h1", "je-title", "조커 에디터"));
    const backLink = el("a", "je-back", "← 게임으로 돌아가기");
    backLink.href = "/";
    header.appendChild(backLink);
    root.appendChild(header);

    const toolbar = el("div", "je-toolbar");
    const addBtn = el("button", "je-btn je-btn-primary", "+ 새 조커 추가");
    addBtn.onclick = () => this.addJoker();
    const saveBtn = el("button", "je-btn je-btn-save", "저장 → data/jokers.json");
    saveBtn.onclick = () => void this.save();
    this.statusEl = el("span", "je-status");
    toolbar.append(addBtn, saveBtn, this.statusEl);
    root.appendChild(toolbar);

    this.listEl = el("div", "je-list");
    root.appendChild(this.listEl);

    await this.load();
  }

  private async load(): Promise<void> {
    this.setStatus("불러오는 중...");
    try {
      const res = await fetch("/api/jokers", { cache: "no-store" });
      if (!res.ok) throw new Error(`서버 응답 ${res.status}`);
      this.jokers = (await res.json()) as JokerDefinition[];
      this.renderList();
      this.setStatus(`${this.jokers.length}개 불러옴`);
    } catch (err) {
      this.setStatus(`불러오기 실패: ${errMsg(err)} — npm run dev로 개발 서버를 켠 상태여야 합니다`, true);
    }
  }

  private async save(): Promise<void> {
    const ids = new Set<string>();
    for (const j of this.jokers) {
      if (!j.id.trim()) return this.setStatus("id가 비어있는 조커가 있습니다", true);
      if (ids.has(j.id)) return this.setStatus(`id가 중복됩니다: ${j.id}`, true);
      ids.add(j.id);
      if (!j.name.trim()) return this.setStatus(`이름이 비어있는 조커가 있습니다 (id: ${j.id})`, true);
    }

    this.setStatus("저장 중...");
    try {
      const res = await fetch("/api/jokers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(this.jokers),
      });
      const data = (await res.json()) as { ok: boolean; count?: number; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error ?? `서버 응답 ${res.status}`);
      this.setStatus(`저장됨 (${data.count}개) — data/jokers.json`);
    } catch (err) {
      this.setStatus(`저장 실패: ${errMsg(err)}`, true);
    }
  }

  private setStatus(text: string, isError = false): void {
    this.statusEl.textContent = text;
    this.statusEl.classList.toggle("je-status-error", isError);
  }

  private addJoker(): void {
    this.jokers.push({
      id: `j_new_${Date.now().toString(36)}`,
      name: "새 조커",
      description: "",
      rarity: "common",
      effect: { trigger: "on_hand_scored", action: "add_mult", value: 1 },
    });
    this.renderList();
  }

  private deleteJoker(index: number): void {
    const joker = this.jokers[index];
    if (!confirm(`"${joker.name || joker.id}" 조커를 삭제할까요? (저장 버튼을 눌러야 파일에 반영됩니다)`)) return;
    this.jokers.splice(index, 1);
    this.renderList();
  }

  private renderList(): void {
    this.listEl.innerHTML = "";
    this.jokers.forEach((joker, index) => {
      this.listEl.appendChild(this.buildRow(joker, index));
    });
  }

  private buildRow(joker: JokerDefinition, index: number): HTMLElement {
    const row = el("div", "je-row");

    const top = el("div", "je-row-top");
    top.appendChild(this.textField("id", joker.id, (v) => (joker.id = v)));
    top.appendChild(this.textField("이름", joker.name, (v) => (joker.name = v)));
    top.appendChild(this.selectField("희귀도", RARITIES, joker.rarity, (v) => (joker.rarity = v as JokerRarity)));
    const deleteBtn = el("button", "je-btn je-btn-danger", "삭제");
    deleteBtn.onclick = () => this.deleteJoker(index);
    top.appendChild(deleteBtn);
    row.appendChild(top);

    row.appendChild(this.textAreaField("효과 설명(화면에 표시되는 문구)", joker.description, (v) => (joker.description = v)));

    const effectSection = el("div", "je-effect");
    row.appendChild(effectSection);
    const renderEffect = () => {
      effectSection.innerHTML = "";
      effectSection.appendChild(this.buildEffectFields(joker, renderEffect));
    };
    renderEffect();

    return row;
  }

  private buildEffectFields(joker: JokerDefinition, rerender: () => void): HTMLElement {
    const wrap = el("div");

    const grid = el("div", "je-effect-grid");
    grid.appendChild(
      this.selectField("발동 시점", TRIGGERS, joker.effect.trigger, (v) => {
        // 트리거가 바뀌면 이전 effect와 형태가 달라지므로 그 트리거의 기본값으로 새로 만든다.
        if (v === "copy_adjacent") {
          joker.effect = { trigger: "copy_adjacent", direction: "left" };
        } else if (v === "on_stage_start") {
          joker.effect = { trigger: "on_stage_start", action: "add_hand_count", value: 1 };
        } else {
          joker.effect = { trigger: v as "on_hand_scored" | "on_card_scored", action: "add_mult", value: 1 };
        }
        rerender();
      }),
    );
    wrap.appendChild(grid);

    if (joker.effect.trigger === "copy_adjacent") {
      const copyEffect = joker.effect;
      grid.appendChild(
        this.selectField("방향", ["left", "right"], copyEffect.direction, (v) => {
          copyEffect.direction = v as "left" | "right";
        }),
      );
      wrap.appendChild(el("p", "je-hint", "인접한 조커의 효과를 그대로 대신 발동합니다(복제 대상이 또 다른 복제 조커면 무시됩니다)."));
      return wrap;
    }

    const effect = joker.effect;
    grid.appendChild(this.selectField("동작", ACTIONS, effect.action, (v) => (effect.action = v as JokerAction)));
    grid.appendChild(this.numberField("값", effect.value, (v) => (effect.value = v)));

    if (effect.trigger === "on_stage_start") {
      wrap.appendChild(
        el(
          "p",
          "je-hint",
          "on_stage_start는 스테이지 시작 시 조건 없이 항상 1회 발동합니다. add_hand_count/add_discard_count/add_money 동작만 의미가 있습니다.",
        ),
      );
      return wrap;
    }

    if (effect.trigger === "on_hand_scored") {
      grid.appendChild(
        this.numberField("파괴 확률 (0~1, 0이면 파괴 없음)", effect.destroyChance ?? 0, (v) => {
          effect.destroyChance = v > 0 ? v : undefined;
        }),
      );
    }

    const condition: JokerCondition = effect.condition ?? {};
    const syncCondition = () => {
      const hasAny = !!(condition.category?.length || condition.months?.length || condition.ruleIds?.length || condition.cardPosition);
      effect.condition = hasAny ? condition : undefined;
    };

    const condWrap = el("div", "je-condition");
    condWrap.appendChild(el("span", "je-field-label", "발동 조건 (비우면 항상 발동)"));

    if (effect.trigger === "on_card_scored") {
      const catWrap = el("div", "je-checkgroup");
      CATEGORIES.forEach((cat) => {
        const label = el("label", "je-checklabel");
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = !!condition.category?.includes(cat);
        cb.onchange = () => {
          const set = new Set(condition.category ?? []);
          if (cb.checked) set.add(cat);
          else set.delete(cat);
          condition.category = set.size > 0 ? Array.from(set) : undefined;
          syncCondition();
        };
        label.append(cb, document.createTextNode(cat));
        catWrap.appendChild(label);
      });
      condWrap.appendChild(this.field("카드 범주", catWrap));

      condWrap.appendChild(
        this.csvField("월 (1~12, 쉼표 구분)", condition.months?.join(", "), (v) => {
          const nums = v
            .split(",")
            .map((s) => Number(s.trim()))
            .filter((n) => Number.isFinite(n) && n >= 1 && n <= 12);
          condition.months = nums.length > 0 ? nums : undefined;
          syncCondition();
        }),
      );

      condWrap.appendChild(
        this.selectField("카드 위치", ["(무관)", "first", "last"], condition.cardPosition ?? "(무관)", (v) => {
          condition.cardPosition = v === "(무관)" ? undefined : (v as "first" | "last");
          syncCondition();
        }),
      );
    }

    condWrap.appendChild(
      this.csvField(`족보 ruleId (쉼표 구분, 예: ${KNOWN_RULE_IDS.slice(0, 3).join(", ")}...)`, condition.ruleIds?.join(", "), (v) => {
        const ids = v
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        condition.ruleIds = ids.length > 0 ? ids : undefined;
        syncCondition();
      }),
    );

    wrap.appendChild(condWrap);
    return wrap;
  }

  private field(label: string, inputEl: HTMLElement): HTMLElement {
    const wrap = el("label", "je-field");
    wrap.appendChild(el("span", "je-field-label", label));
    wrap.appendChild(inputEl);
    return wrap;
  }

  private textField(label: string, value: string, onChange: (v: string) => void): HTMLElement {
    const input = document.createElement("input");
    input.type = "text";
    input.className = "je-input";
    input.value = value;
    input.oninput = () => onChange(input.value);
    return this.field(label, input);
  }

  private textAreaField(label: string, value: string, onChange: (v: string) => void): HTMLElement {
    const ta = document.createElement("textarea");
    ta.className = "je-textarea";
    ta.rows = 2;
    ta.value = value;
    ta.oninput = () => onChange(ta.value);
    return this.field(label, ta);
  }

  private numberField(label: string, value: number, onChange: (v: number) => void): HTMLElement {
    const input = document.createElement("input");
    input.type = "number";
    input.step = "any";
    input.className = "je-input";
    input.value = String(value);
    input.oninput = () => onChange(Number(input.value) || 0);
    return this.field(label, input);
  }

  private selectField(label: string, options: string[], value: string, onChange: (v: string) => void): HTMLElement {
    const select = document.createElement("select");
    select.className = "je-input";
    options.forEach((opt) => {
      const o = document.createElement("option");
      o.value = opt;
      o.textContent = opt;
      if (opt === value) o.selected = true;
      select.appendChild(o);
    });
    select.onchange = () => onChange(select.value);
    return this.field(label, select);
  }

  private csvField(label: string, value: string | undefined, onChange: (v: string) => void): HTMLElement {
    const input = document.createElement("input");
    input.type = "text";
    input.className = "je-input";
    input.placeholder = "비우면 조건 없음";
    input.value = value ?? "";
    input.oninput = () => onChange(input.value);
    return this.field(label, input);
  }
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
