import json
import re
from pathlib import Path
import pandas as pd

# ================= الإعدادات =================
EXCEL_FILE = r"C:\path\to\LHS_SHEET_MASTER.xlsx"  # غيّر المسار لملف الإكسيل الحقيقي
SHEET_NAME = None  # اكتب اسم الشيت لو له اسم محدد، أو سيبها None لقراءة أول شيت
OUTPUT_JSON = Path(__file__).resolve().parent / "data.json"

# أسماء الأعمدة المحتملة في الإكسيل (السكريبت هيدور على أول اسم يلاقيه)
COLUMN_CANDIDATES = {
    "weldType": ["weld type", "field/shop", "field / shop", "shop/field", "type", "location"],
    "loopNo": ["loop no", "loop_no", "loop", "test package", "loop number"],
    "skNo": ["sk no", "sk_no", "sk", "spool no", "sk number"],
    "jointNo": ["joint no", "joint_no", "joint", "weld no", "joint number"],
}
# ============================================


def normalize_col_name(name: str) -> str:
    return re.sub(r"\s+", " ", str(name).strip().lower())


def find_column(df: pd.DataFrame, candidates: list[str]) -> str | None:
    normalized_map = {normalize_col_name(c): c for c in df.columns}
    for cand in candidates:
        if cand in normalized_map:
            return normalized_map[cand]
    for norm_col, orig_col in normalized_map.items():
        for cand in candidates:
            if cand in norm_col:
                return orig_col
    return None


def normalize_weld_type(val: str) -> str:
    v = str(val).strip().lower()
    if "field" in v or v == "f":
        return "Field"
    if "shop" in v or v == "s":
        return "Shop"
    return str(val).strip()


def clean_str(val) -> str:
    if pd.isna(val):
        return ""
    s = str(val).strip()
    return "" if s.lower() in ("nan", "none", "nat") else s


def make_id(weld_type: str, loop_no: str, sk_no: str, joint_no: str) -> str:
    raw = f"{weld_type}-{loop_no}-{sk_no}-{joint_no}"
    return re.sub(r"\s+", "_", raw)


def main():
    excel_path = Path(EXCEL_FILE)
    if not excel_path.exists():
        raise FileNotFoundError(f"ملف الإكسيل غير موجود في المسار: {excel_path}")

    df = pd.read_excel(excel_path, sheet_name=SHEET_NAME if SHEET_NAME else 0)
    df.columns = [str(c).strip() for c in df.columns]

    print("الأعمدة الموجودة في الشيت:", list(df.columns))

    col_weld = find_column(df, COLUMN_CANDIDATES["weldType"])
    col_loop = find_column(df, COLUMN_CANDIDATES["loopNo"])
    col_sk = find_column(df, COLUMN_CANDIDATES["skNo"])
    col_joint = find_column(df, COLUMN_CANDIDATES["jointNo"])

    missing = [
        name
        for name, col in [
            ("weldType (Field/Shop)", col_weld),
            ("loopNo", col_loop),
            ("skNo", col_sk),
            ("jointNo", col_joint),
        ]
        if col is None
    ]
    if missing:
        raise ValueError(
            f"لم يتم العثور تلقائياً على الأعمدة التالية: {missing}\n"
            f"أضف أسماء الأعمدة الفعلية في COLUMN_CANDIDATES داخل السكريبت."
        )

    print(f"تم الربط -> Weld: '{col_weld}' | Loop: '{col_loop}' | SK: '{col_sk}' | Joint: '{col_joint}'")

    records = []
    seen_ids = set()

    for _, row in df.iterrows():
        weld_type = normalize_weld_type(clean_str(row[col_weld]))
        loop_no = clean_str(row[col_loop])
        sk_no = clean_str(row[col_sk])
        joint_no = clean_str(row[col_joint])

        if not (weld_type and loop_no and sk_no and joint_no):
            continue

        rec_id = make_id(weld_type, loop_no, sk_no, joint_no)
        if rec_id in seen_ids:
            continue
        seen_ids.add(rec_id)

        records.append(
            {
                "id": rec_id,
                "weldType": weld_type,
                "loopNo": loop_no,
                "skNo": sk_no,
                "jointNo": joint_no,
                "stages": {
                    "1st": None,
                    "2nd": None,
                    "3rd": None,
                    "4th": None,
                },
            }
        )

    with open(OUTPUT_JSON, "w", encoding="utf-8") as f:
        json.dump(records, f, ensure_ascii=False, indent=2)

    print(f"تم إنشاء {OUTPUT_JSON} بنجاح بعدد {len(records)} سجل فريد.")


if __name__ == "__main__":
    main()