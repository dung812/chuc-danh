import { useEffect, useMemo, useRef, useState } from "react";
import { CustomFontNotes, FontAdders } from "../components/FontTools";
import { PlateSvg } from "../components/PlatePreview";
import { QuickTemplates } from "../components/QuickTemplates";
import {
  Check,
  choiceClass,
  cx,
  LockIcon,
  Pill,
  SectionTitle,
  Segmented,
  TextField,
} from "../components/ui";
import { FONT_GROUPS, FONTS, type FontDef, type FontGroup } from "../lib/fonts";
import { useLayoutState } from "../lib/measure";
import { contrastRatio } from "../lib/color";
import { hasOwnBack, mergeBack } from "../lib/back";
import { RANKS, roleSuggestions } from "../lib/suggest";
import { FREE_BG_SWATCHES, FREE_TEXT_SWATCHES } from "../lib/palettes";
import { usePalettes } from "../lib/usePalettes";
import {
  checkCmInput,
  cmText,
  defaultSizeName,
  PRESETS,
  plateSizeMm,
} from "../lib/size";
import type { PlateStyle, PrintMode } from "../lib/types";
import { printNow } from "../lib/actions";
import { duplexEdge, sheetPaper } from "../lib/sheet";
import { MODE_NAMES } from "../lib/export";
import { MAX_COPIES, useStore } from "../store";

export function EditorScreen() {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-stretch min-[960px]:flex-row">
      <ControlPanel />
      <PreviewPane />
    </div>
  );
}

/* ───────────────────────── left panel ───────────────────────── */

function ControlPanel() {
  return (
    <aside className="no-print box-border flex flex-none flex-col gap-[22px] border-r border-line bg-white px-6 py-5 min-[960px]:w-[400px] min-[960px]:overflow-y-auto min-[960px]:overscroll-contain">
      <TypeSection />
      <ContentSection />
      <FontSection />
      <SizeSection />
      <ColorSection />
    </aside>
  );
}

function TypeSection() {
  const type = useStore((s) => s.style.type);
  const patch = useStore((s) => s.patchStyle);
  const btn = (id: PlateStyle["type"], title: string, desc: string) => (
    <button
      type="button"
      aria-pressed={type === id}
      onClick={() => patch({ type: id })}
      className={cx(
        "flex flex-col gap-0.5 rounded-[10px] px-3.5 py-2.5",
        choiceClass(type === id),
      )}
    >
      <span className="text-[14px] font-bold">{title}</span>
      <span className="text-[12px] font-normal text-ink3">{desc}</span>
    </button>
  );
  return (
    <section className="flex flex-col gap-3">
      <SectionTitle>Loại biển</SectionTitle>
      <div role="group" aria-label="Loại biển" className="flex flex-col gap-2">
        {btn(
          "mica",
          "Mica để bàn",
          "Mẫu tiêu chuẩn, in giấy hoặc decal. Chọn bảng màu có sẵn hoặc tự chọn màu.",
        )}
        {btn(
          "bronze",
          "Đồng đế gỗ",
          "Chỉ huy, lãnh đạo cấp cao. Chỉnh màu tự do, xuất file gửi xưởng.",
        )}
      </div>
    </section>
  );
}

function ContentSection() {
  const style = useStore((s) => s.style);
  const content = useStore((s) => s.content);
  const patchStyle = useStore((s) => s.patchStyle);
  const patch = useStore((s) => s.patchContent);
  const recentRoles = useStore((s) => s.recentRoles);
  const rememberRole = useStore((s) => s.rememberRole);
  return (
    <section className="flex flex-col gap-3">
      <SectionTitle>1 · Nội dung</SectionTitle>
      <Segmented
        label="Số dòng chữ"
        value={style.lines}
        onChange={(lines) => patchStyle({ lines })}
        options={[
          { value: 3, label: "3 dòng" },
          { value: 1, label: "1 dòng" },
        ]}
      />
      {style.lines === 3 ? (
        <div className="flex flex-col gap-3">
          <TextField
            id="rank"
            label="Cấp bậc"
            value={content.rank}
            onChange={(rank) => patch({ rank })}
            suggestions={RANKS}
          />
          <TextField
            id="name"
            label="Họ và tên"
            value={content.name}
            onChange={(name) => patch({ name })}
          />
          <TextField
            id="role"
            label="Chức vụ"
            value={content.role}
            onChange={(role) => patch({ role })}
            suggestions={roleSuggestions(recentRoles)}
            onBlur={() => rememberRole(content.role)}
          />
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <TextField
            id="single"
            label="Nội dung (1 dòng)"
            value={content.single}
            onChange={(single) => patch({ single })}
          />
          <QuickTemplates />
        </div>
      )}
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        <Check
          checked={style.upper}
          onChange={() => patchStyle({ upper: !style.upper })}
        >
          Tự động IN HOA
        </Check>
        <Check
          checked={style.autofit}
          onChange={() => patchStyle({ autofit: !style.autofit })}
        >
          Tự co chữ vừa khung
        </Check>
      </div>
      {style.type === "mica" && style.mode === "duplex" && <BackFields />}
    </section>
  );
}

/** "2 mặt": the back page shows the same text, or the text typed here (an empty box takes the front text). */
function BackFields() {
  const style = useStore((s) => s.style);
  const back = useStore((s) => s.backContent);
  const patchStyle = useStore((s) => s.patchStyle);
  const patch = useStore((s) => s.patchBack);
  return (
    <div className="flex flex-col gap-3 rounded-[10px] border border-line bg-surface2 px-3.5 py-3">
      <Check
        checked={!style.backSame}
        onChange={() => patchStyle({ backSame: !style.backSame })}
      >
        Mặt sau có chữ khác mặt trước
      </Check>
      {!style.backSame && (
        <>
          <p className="m-0 text-[12px] leading-normal text-muted">
            Ô nào để trống thì lấy giống mặt trước. Khi in cả danh sách Excel,
            chữ gõ ở đây dùng chung cho mọi người; ô để trống lấy theo từng người.
          </p>
          {style.lines === 3 ? (
            <>
              <TextField id="back-rank" label="Mặt sau · Cấp bậc" value={back.rank} onChange={(rank) => patch({ rank })} suggestions={RANKS} />
              <TextField id="back-name" label="Mặt sau · Họ và tên" value={back.name} onChange={(name) => patch({ name })} />
              <TextField id="back-role" label="Mặt sau · Chức vụ" value={back.role} onChange={(role) => patch({ role })} suggestions={roleSuggestions([])} />
            </>
          ) : (
            <TextField id="back-single" label="Mặt sau · Nội dung (1 dòng)" value={back.single} onChange={(single) => patch({ single })} />
          )}
        </>
      )}
    </div>
  );
}

function FontSection() {
  const fontId = useStore((s) => s.style.fontId);
  const patch = useStore((s) => s.patchStyle);
  const customFonts = useStore((s) => s.customFonts);
  const removeFont = useStore((s) => s.removeFont);
  const selected = customFonts.find((f) => f.id === fontId);
  const groups: FontGroup[] = customFonts.length
    ? ["Font của bạn", ...FONT_GROUPS]
    : FONT_GROUPS;

  const row = (f: FontDef) => {
    const on = f.id === fontId;
    return (
      <div key={f.id} className="flex items-center gap-1.5">
        <button
          type="button"
          aria-pressed={on}
          onClick={() => patch({ fontId: f.id })}
          className={cx(
            "box-border flex h-[46px] min-w-0 flex-1 items-center justify-between gap-3 rounded-[10px] px-3",
            choiceClass(on),
          )}
        >
          <span
            className="whitespace-nowrap text-[17px] leading-tight text-ink"
            style={{ fontFamily: f.family, fontWeight: f.weight }}
          >
            TRẦN VĂN ÂN
          </span>
          <span className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-[12px] font-medium text-ink3">
            <span className="truncate">{f.label}</span>
            {f.isDefault && (
              <span className="rounded-full bg-yellow px-1.5 py-px text-[10px] font-bold text-ink">
                Mặc định
              </span>
            )}
            {f.custom && !f.vietnameseOk && (
              <span className="rounded-full bg-err-bg px-1.5 py-px text-[10px] font-bold text-err-fg">
                Thiếu dấu
              </span>
            )}
          </span>
        </button>
        {f.custom && (
          <button
            type="button"
            onClick={() => removeFont(f.id)}
            aria-label={`Xoá font ${f.label}`}
            title="Xoá font này khỏi máy"
            className="inline-flex size-8 flex-none items-center justify-center rounded-lg border-0 bg-transparent text-[18px] leading-none text-muted hover:bg-err-bg hover:text-err-fg"
          >
            ×
          </button>
        )}
      </div>
    );
  };

  return (
    <section className="flex flex-col gap-3">
      <SectionTitle>2 · Font chữ</SectionTitle>
      <div className="flex max-h-[312px] flex-col gap-1.5 overflow-y-auto rounded-[10px] border border-line bg-surface2 p-1.5">
        {groups.map((g) => (
          <div key={g} className="flex flex-col gap-1.5">
            <div className="px-1.5 pb-0.5 pt-2 text-[11px] font-bold uppercase tracking-[.05em] text-muted">
              {g}
            </div>
            {(g === "Font của bạn"
              ? customFonts
              : FONTS.filter((f) => f.group === g)
            ).map(row)}
          </div>
        ))}
      </div>
      {selected && <CustomFontNotes font={selected} />}
      <FontAdders />
      <p className="m-0 text-[12px] leading-normal text-muted">
        Danh sách hiển thị bằng font tương đương miễn phí. Muốn ra đúng Times
        New Roman, Arial, Trajan... hãy dùng font cài trên máy hoặc tải font.
        App cảnh báo nếu font thiếu dấu tiếng Việt.
      </p>
    </section>
  );
}

function SizeSection() {
  const style = useStore((s) => s.style);
  const patch = useStore((s) => s.patchStyle);
  const setCustom = useStore((s) => s.setCustomSize);
  const saved = useStore((s) => s.savedSizes);
  const saveSize = useStore((s) => s.saveSize);
  const applySaved = useStore((s) => s.applySavedSize);
  const deleteSaved = useStore((s) => s.deleteSavedSize);
  const size = useMemo(() => plateSizeMm(style), [style]);
  const custom = style.presetId === "custom";
  const wText = custom ? style.customW : cmText(size.w);
  const hText = custom ? style.customH : cmText(size.h);
  const wCheck = checkCmInput(wText);
  const hCheck = checkCmInput(hText);
  const valid = wCheck.ok && hCheck.ok;
  const activeSaved = custom
    ? saved.find((z) => z.w === size.w && z.h === size.h)
    : undefined;

  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const startNaming = () => {
    setName(defaultSizeName(size.w, size.h));
    setNaming(true);
  };
  const submit = () => {
    if (
      saveSize(name.trim() || defaultSizeName(size.w, size.h), size.w, size.h)
    )
      setNaming(false);
  };

  const sizeBtn = (on: boolean) =>
    cx(
      "h-9 whitespace-nowrap rounded-lg px-2 text-[13px] font-medium",
      on
        ? "border-[1.5px] border-brand bg-brand-tint text-brand-dark"
        : "border border-field bg-white text-ink",
    );

  return (
    <section className="flex flex-col gap-3">
      <SectionTitle>3 · Kích thước đơn vị</SectionTitle>
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => {
          const on =
            style.presetId === p.id && (p.id !== "custom" || !activeSaved);
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={on}
              onClick={() => patch({ presetId: p.id })}
              className={cx(sizeBtn(on), "flex-[1_1_calc(50%-4px)]")}
            >
              {p.label}
            </button>
          );
        })}
        {saved.map((z) => {
          const on = activeSaved?.id === z.id;
          return (
            <div
              key={z.id}
              className="flex flex-[1_1_calc(50%-4px)] items-center gap-0.5"
            >
              <button
                type="button"
                aria-pressed={on}
                onClick={() => applySaved(z.id)}
                className={cx(sizeBtn(on), "min-w-0 flex-1 truncate")}
                title={defaultSizeName(z.w, z.h)}
              >
                {z.name}
              </button>
              <button
                type="button"
                onClick={() => deleteSaved(z.id)}
                aria-label={`Xoá kích thước ${z.name}`}
                className="inline-flex size-7 flex-none items-center justify-center rounded-lg border-0 bg-transparent text-[16px] leading-none text-muted hover:bg-err-bg hover:text-err-fg"
              >
                ×
              </button>
            </div>
          );
        })}
        <button
          type="button"
          onClick={() => (naming ? setNaming(false) : startNaming())}
          disabled={!valid}
          aria-expanded={naming}
          className="h-9 min-w-0 flex-[1_1_calc(50%-4px)] whitespace-nowrap rounded-lg border-[1.5px] border-dashed border-[#9a958a] bg-white px-2 text-[13px] font-semibold text-brand-dark disabled:opacity-40"
        >
          + Lưu kích thước này
        </button>
      </div>
      {naming && (
        <div className="flex flex-col gap-2 rounded-lg bg-page p-2.5">
          <label
            htmlFor="size-name"
            className="text-[12px] font-medium text-ink2"
          >
            Tên kích thước
          </label>
          <div className="flex gap-2">
            <input
              id="size-name"
              type="text"
              value={name}
              maxLength={40}
              autoFocus
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  submit();
                }
                if (e.key === "Escape") setNaming(false);
              }}
              className="box-border h-9 min-w-0 flex-1 rounded-lg border border-field bg-white px-3 text-[13px]"
            />
            <button
              type="button"
              onClick={submit}
              className="h-9 rounded-lg border-0 bg-brand px-3 text-[13px] font-semibold text-white"
            >
              Lưu
            </button>
            <button
              type="button"
              onClick={() => setNaming(false)}
              className="h-9 rounded-lg border border-field bg-white px-3 text-[13px] font-semibold"
            >
              Huỷ
            </button>
          </div>
        </div>
      )}
      <div className="flex items-start gap-2">
        <div className="flex-1">
          <TextField
            id="wcm"
            label="Rộng (cm)"
            inputMode="decimal"
            value={wText}
            onChange={(v) => setCustom("w", v)}
            error={custom && !wCheck.ok ? wCheck.message : undefined}
          />
        </div>
        <span aria-hidden="true" className="pt-[34px] text-muted">
          ×
        </span>
        <div className="flex-1">
          <TextField
            id="hcm"
            label="Cao (cm)"
            inputMode="decimal"
            value={hText}
            onChange={(v) => setCustom("h", v)}
            error={custom && !hCheck.ok ? hCheck.message : undefined}
          />
        </div>
      </div>
      <p className="m-0 text-[12px] leading-normal text-muted">
        * Kích thước nhỏ 15 × 9 cm là ước lượng. Sửa hai ô số cho đúng chuẩn đơn
        vị rồi bấm "Lưu kích thước này". Danh sách lưu trên máy này. Gõ số có
        dấu phẩy hoặc dấu chấm đều được.
      </p>
    </section>
  );
}

function ColorSection() {
  const style = useStore((s) => s.style);
  const patch = useStore((s) => s.patchStyle);
  const palettes = usePalettes();
  const calibrated = useStore((s) => Object.keys(s.paletteOverrides).length > 0);
  return (
    <section className="flex flex-col gap-3">
      <SectionTitle>4 · Màu sắc</SectionTitle>
      {style.type === "mica" ? (
        <div className="flex flex-col gap-2.5">
          {style.paletteId !== "custom" && (
            <div className="flex items-center gap-2 rounded-lg bg-page px-3 py-2 text-[12px] text-ink3">
              <LockIcon size={14} stroke="#4A463F" />
              {calibrated ? "Bảng màu chuẩn đã chỉnh theo máy in của đơn vị. Viền lấy theo màu chữ." : "Bảng màu chuẩn. Viền lấy theo màu chữ."} Cần màu khác thì chọn "Tuỳ chỉnh".
            </div>
          )}
          {palettes.map((p) => {
            const on = style.paletteId === p.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={on}
                onClick={() => patch({ paletteId: p.id })}
                className={cx(
                  "flex items-center gap-3 rounded-[10px] px-3 py-2.5",
                  choiceClass(on),
                )}
              >
                <span
                  className="relative box-border h-10 w-16 flex-none"
                  style={{ background: p.bg }}
                >
                  <span
                    className="absolute inset-1 box-border flex items-center justify-center text-[19px] font-bold leading-none"
                    style={{
                      border: `1.5px solid ${p.fg}`,
                      color: p.fg,
                      fontFamily: "Anton, Impact, sans-serif",
                    }}
                  >
                    ĐẠI TÁ
                  </span>
                </span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-[13px] font-bold">{p.title}</span>
                  <span className="text-[12px] font-normal text-ink3">
                    {p.desc}
                  </span>
                </span>
              </button>
            );
          })}
          <button
            type="button"
            aria-pressed={style.paletteId === "custom"}
            onClick={() => patch({ paletteId: "custom" })}
            className={cx(
              "flex items-center gap-3 rounded-[10px] px-3 py-2.5",
              choiceClass(style.paletteId === "custom"),
            )}
          >
            <span
              className="relative box-border h-10 w-16 flex-none"
              style={{ background: style.bgColor }}
            >
              <span
                className="absolute inset-1 box-border flex items-center justify-center text-[19px] font-bold leading-none"
                style={{
                  border: `1.5px solid ${style.frameLinked ? style.textColor : style.frameColor}`,
                  color: style.textColor,
                  fontFamily: "Anton, Impact, sans-serif",
                }}
              >
                ĐẠI TÁ
              </span>
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-[13px] font-bold">Tuỳ chỉnh</span>
              <span className="text-[12px] font-normal text-ink3">
                Tự chọn màu nền, màu chữ và màu khung
              </span>
            </span>
          </button>
          {style.paletteId === "custom" && <FreeColors />}
        </div>
      ) : (
        <FreeColors />
      )}
    </section>
  );
}

/** Text, frame and background colours chosen freely (bronze plates and Mica "Tuỳ chỉnh"). */
function FreeColors() {
  const style = useStore((s) => s.style);
  const patch = useStore((s) => s.patchStyle);
  const low = contrastRatio(style.textColor, style.bgColor) < 3;
  const lowFrame =
    !style.frameLinked && contrastRatio(style.frameColor, style.bgColor) < 3;
  return (
    <div className="flex flex-col gap-3.5">
      <SwatchRow
        title="Màu chữ"
        value={style.textColor}
        list={FREE_TEXT_SWATCHES}
        onPick={(textColor) => patch({ textColor })}
      />
      {!style.frameLinked && (
        <SwatchRow
          title="Màu khung"
          value={style.frameColor}
          list={FREE_TEXT_SWATCHES}
          onPick={(frameColor) => patch({ frameColor })}
        />
      )}
      <SwatchRow
        title="Màu nền"
        value={style.bgColor}
        list={FREE_BG_SWATCHES}
        onPick={(bgColor) => patch({ bgColor })}
      />
      <Check
        checked={style.frameLinked}
        onChange={() => patch({ frameLinked: !style.frameLinked })}
      >
        Khung cùng màu chữ
      </Check>
      {(low || lowFrame) && (
        <p
          role="status"
          className="m-0 rounded-lg bg-warn-bg px-3 py-2 text-[12px] leading-normal text-warn-fg"
        >
          {low
            ? "Màu chữ và màu nền gần giống nhau, khi in sẽ khó đọc. Nên chọn màu tương phản hơn."
            : "Màu khung và màu nền gần giống nhau, khung sẽ khó thấy."}
        </p>
      )}
    </div>
  );
}

function SwatchRow({
  title,
  value,
  list,
  onPick,
}: {
  title: string;
  value: string;
  list: [string, string][];
  onPick: (hex: string) => void;
}) {
  const safe = /^#[0-9a-fA-F]{6}$/.test(value)
    ? value.toLowerCase()
    : "#ffffff";
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[13px] font-medium text-ink2">{title}</span>
      <div className="flex flex-wrap items-center gap-2.5">
        {list.map(([c, label]) => {
          const on = value.toLowerCase() === c.toLowerCase();
          return (
            <button
              key={c}
              type="button"
              aria-label={label}
              aria-pressed={on}
              onClick={() => onPick(c)}
              className="size-[30px] flex-none rounded-full border border-field p-0"
              style={{
                background: c,
                boxShadow: on ? "0 0 0 2px #fff, 0 0 0 4px #1F1D1A" : undefined,
              }}
            />
          );
        })}
        <label className="flex items-center gap-2">
          <input
            type="color"
            value={safe}
            onChange={(e) => onPick(e.target.value)}
            aria-label="Chọn màu khác"
            className="size-[30px] cursor-pointer rounded-full border border-field bg-transparent p-0"
          />
          <span className="text-[12px] text-muted">{value.toUpperCase()}</span>
        </label>
      </div>
    </div>
  );
}

/* ───────────────────────── right: preview ───────────────────────── */

const MODES: { value: PrintMode; label: string }[] = (
  ["single", "duplex", "fold", "double"] as const
).map((value) => ({ value, label: MODE_NAMES[value] }));

function PreviewPane() {
  const style = useStore((s) => s.style);
  const content = useStore((s) => s.content);
  const patch = useStore((s) => s.patchStyle);
  const setMode = useStore((s) => s.setMode);
  const tip = useStore((s) => s.tip);
  const toggleTip = useStore((s) => s.toggleTip);
  const go = useStore((s) => s.go);
  const openExport = useStore((s) => s.openExport);
  const copies = useStore((s) => s.copies);
  const setCopies = useStore((s) => s.setCopies);
  const foldLine = useStore((s) => s.export.foldLine);
  const crop = useStore((s) => s.export.crop);
  const bleed = useStore((s) => s.export.bleed);
  const [copiesText, setCopiesText] = useState(String(copies));
  const backContent = useStore((s) => s.backContent);
  const [side, setSide] = useState<"front" | "back">("front");

  const mica = style.type === "mica";
  const mode: PrintMode = mica ? style.mode : "single";
  const fold = mode === "fold";
  // "2 mặt" with a back of its own: the toolbar can show either side
  const ownBack = hasOwnBack(style, mode);
  const showBack = ownBack && side === "back";
  const { layout, ready } = useLayoutState(style, showBack ? mergeBack(content, backContent) : content);
  const paper = sheetPaper(layout.w, layout.h, mode, { foldLine, crop, bleed });

  // The stage fills the space left between the toolbar and the footer; the plate is scaled to fit it.
  const stageRef = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const read = () => setStage({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const totalH = fold ? 2 * layout.h : layout.h;
  const CHROME_W = 48; // stage padding
  const CHROME_H = 48 + 110; // stage padding + caption and note pills below the plate
  const availW = stage ? Math.max(200, stage.w - CHROME_W) : 760;
  const availH = stage ? Math.max(160, stage.h - CHROME_H) : fold ? 540 : 500;
  const pxPerMm = Math.min(Math.min(availW, 900) / layout.w, availH / totalH);

  let hint: string;
  if (!mica)
    hint =
      "Màu hiển thị là mô phỏng. Màu thật do xưởng sơn và ăn mòn. Xuất SVG hoặc PDF vector để gửi xưởng.";
  else if (mode === "fold")
    hint = paper.needsA3
      ? 'Cần giấy A3. Máy in chỉ có A4: dùng "2 trang (dán)".'
      : "1 tờ giấy, ô trên xoay 180°. Gập ở đường giữa rồi dựng lên.";
  else if (mode === "double")
    hint = "Xuất 2 trang giống nhau. In rồi dán lưng vào nhau.";
  else if (mode === "duplex")
    hint = `1 tờ in 2 mặt, hai mặt trùng nhau. Khi in bật "In 2 mặt", chọn "Lật theo cạnh ${duplexEdge(paper, style.flipBack) === "short" ? "ngắn" : "dài"}", rồi cắt theo dấu cắt.`;
  else hint = "Mỗi bảng 1 ô. Cắt rồi lồng vào đế mica.";

  const modeName = MODE_NAMES[mode];
  const footer = mica
    ? `${modeName} · ${paper.label}. Xem trước đúng tỉ lệ.`
    : `Biển đồng · ${paper.label}. Xem trước đúng tỉ lệ.`;

  return (
    <main className="flex min-w-0 flex-1 flex-col min-[960px]:min-h-0">
      <h1 className="sr-only">Soạn từng bảng chức danh</h1>
      <div className="no-print flex flex-wrap items-center gap-4 border-b border-line bg-white px-6 py-3">
        {mica ? (
          <Segmented
            label="Chế độ in"
            value={mode}
            onChange={setMode}
            options={MODES}
            className="w-[440px] max-w-full"
          />
        ) : (
          <span className="rounded-full bg-seg px-2.5 py-1 text-[12px] font-bold">
            Biển đồng · xuất file gửi xưởng
          </span>
        )}
        {ownBack && (
          <Segmented
            label="Xem mặt nào"
            value={side}
            onChange={setSide}
            options={[
              { value: "front", label: "Mặt trước" },
              { value: "back", label: "Mặt sau" },
            ]}
            className="w-[220px] max-w-full"
          />
        )}
        <span className="min-w-[320px] flex-1 text-[13px] text-ink3">
          {hint}
        </span>
        {mica && mode === "duplex" && (
          <Check
            checked={style.flipBack}
            onChange={() => patch({ flipBack: !style.flipBack })}
          >
            Mặt sau bị ngược: xoay mặt sau 180°
          </Check>
        )}
      </div>

      <div
        ref={stageRef}
        className="flex min-h-[460px] flex-1 flex-col items-center overflow-auto bg-stage p-6 min-[960px]:min-h-0"
      >
        <div className="my-auto flex flex-col items-center gap-4">
          <div
            className={cx(
              "relative bg-white shadow-[0_1px_2px_rgba(0,0,0,.12),0_8px_24px_rgba(0,0,0,.10)]",
              !ready && "invisible",
            )}
          >
            <PlateSvg layout={layout} mode={mode} pxPerMm={pxPerMm} />
            {fold && (
              <>
                <span
                  className="absolute left-2 z-[2] rounded-full bg-white/95 px-2 py-0.5 text-[11px] font-semibold text-ink"
                  style={{ top: layout.h * pxPerMm - 11 }}
                >
                  Đường gập
                </span>
                <span className="absolute right-2 top-2 z-[2] rounded-full bg-white/95 px-2 py-[3px] text-[11px] font-semibold text-ink">
                  Ô trên: xoay 180°
                </span>
              </>
            )}
          </div>
          <div className="text-center text-[13px] text-ink2">
            Mỗi bảng {cmText(layout.w)} × {cmText(layout.h)} cm · giấy cần dùng:{" "}
            {paper.label}
          </div>
          <div
            className="flex flex-wrap justify-center gap-2"
            aria-live="polite"
          >
            {layout.notes.map((n) => (
              <Pill key={n.text} level={n.level}>
                {n.text}
              </Pill>
            ))}
          </div>
          {layout.font.custom && !layout.font.custom.embeddable && (
            <Pill level="warn">Font này không cho nhúng vào file PDF</Pill>
          )}
        </div>
      </div>

      {tip && (
        <div className="no-print flex items-start gap-3 border-t border-[#f0dc9b] bg-[#fff8e1] px-6 py-3 text-[13px] leading-normal text-ink2">
          <span className="flex-1">
            Hộp thoại in của trình duyệt: khổ giấy {paper.label} đã đặt sẵn, lề
            0, bảng luôn in đúng kích thước (không cần chỉnh tỉ lệ). Bạn chọn
            máy in, bật <strong>In màu</strong>, để <strong>Lề</strong> là
            "Mặc định", rồi in thử 1 tờ trước.
          </span>
          <button
            type="button"
            onClick={toggleTip}
            aria-label="Đóng gợi ý"
            className="size-6 flex-none rounded border-0 bg-transparent text-[18px] leading-none text-ink3"
          >
            ×
          </button>
        </div>
      )}
      <div className="no-print flex flex-wrap items-center gap-3 border-t border-line bg-white px-6 py-3.5">
        <span className="min-w-[240px] flex-1 text-[13px] text-ink3">
          {footer}
        </span>
        <label className="flex items-center gap-2 text-[13px] font-medium text-ink2">
          Số bản
          <input
            type="text"
            inputMode="numeric"
            value={copiesText}
            maxLength={3}
            onChange={(e) => {
              const t = e.target.value.replace(/D/g, "");
              setCopiesText(t);
              if (t) setCopies(parseInt(t, 10));
            }}
            onBlur={() => setCopiesText(String(copies))}
            aria-describedby="copies-hint"
            className="box-border h-10 w-16 rounded-lg border border-field bg-white px-2 text-center text-[14px]"
          />
          <span id="copies-hint" className="sr-only">
            Từ 1 đến {MAX_COPIES} bản
          </span>
        </label>
        <button
          type="button"
          onClick={() => go("import")}
          className="inline-flex h-10 items-center rounded-lg border border-field bg-white px-4 text-[14px] font-semibold"
        >
          Nhập nhiều người từ Excel
        </button>
        <button
          type="button"
          onClick={() => {
            if (!tip) toggleTip();
            printNow("editor");
          }}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-field bg-white px-4 text-[14px] font-semibold"
        >
          <svg
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#1F1D1A"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M6 9V3h12v6" />
            <rect x="3" y="9" width="18" height="9" rx="2" />
            <path d="M7 14h10v7H7z" />
          </svg>
          In ngay
        </button>
        <button
          type="button"
          onClick={() => openExport("editor")}
          className="inline-flex h-10 items-center rounded-lg border-0 bg-brand px-5 text-[14px] font-semibold text-white"
        >
          Xuất file
        </button>
      </div>
    </main>
  );
}
