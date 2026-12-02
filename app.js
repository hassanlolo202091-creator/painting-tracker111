const STORAGE_KEY = "painting_tracker_data_v1";
const BACKUP_STAGES_KEY = "painting_tracker_stages_backup_v1";
const DB_NAME = "PaintingTrackerDB";
const STORE_NAME = "recordsStore";

let records = [];

const excelFileEl = document.getElementById("excelFile");
const dbStatusEl = document.getElementById("dbStatus");
const weldTypeEl = document.getElementById("weldType");
const loopSearchEl = document.getElementById("loopSearch");
const loopListEl = document.getElementById("loopList");
const skNoEl = document.getElementById("skNo");
const jointNoEl = document.getElementById("jointNo");
const stagesBoxEl = document.getElementById("stagesBox");
const selectedJointTitleEl = document.getElementById("selectedJointTitle");
const statusBadgeEl = document.getElementById("statusBadge");
const stageBtns = document.querySelectorAll(".stage-btn");

const exportScopeEl = document.getElementById("exportScope");
const dateRangeBoxEl = document.getElementById("dateRangeBox");
const fromDateEl = document.getElementById("fromDate");
const toDateEl = document.getElementById("toDate");
const rfiInputEl = document.getElementById("rfiInput");
const reportNoInputEl = document.getElementById("reportNoInput");
const painterInputEl = document.getElementById("painterInput");
const cleanlinessInputEl = document.getElementById("cleanlinessInput");
const exportExcelBtnEl = document.getElementById("exportExcelBtn");
const exportStatusEl = document.getElementById("exportStatus");

function openIndexedDB() {
    return new Promise((resolve, reject) => {
        if (!("indexedDB" in window)) {
            resolve(null);
            return;
        }
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME);
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function idbSet(key, value) {
    try {
        const db = await openIndexedDB();
        if (!db) return false;
        return await new Promise((resolve) => {
            const tx = db.transaction(STORE_NAME, "readwrite");
            tx.objectStore(STORE_NAME).put(value, key);
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
        });
    } catch (_) {
        return false;
    }
}

async function idbGet(key) {
    try {
        const db = await openIndexedDB();
        if (!db) return null;
        return await new Promise((resolve) => {
            const tx = db.transaction(STORE_NAME, "readonly");
            const req = tx.objectStore(STORE_NAME).get(key);
            req.onsuccess = () => resolve(req.result ?? null);
            req.onerror = () => resolve(null);
        });
    } catch (_) {
        return null;
    }
}

function normalizeToken(val) {
    return String(val || "").trim().toLowerCase().replace(/\s+/g, "");
}

function makeLooseKey(rec) {
    return `${normalizeToken(rec.loopNo)}||${normalizeToken(rec.skNo)}||${normalizeToken(rec.jointNo)}`;
}

function hasAnyStageData(stages) {
    if (!stages) return false;
    return Boolean(stages["1st"] || stages["2nd"] || stages["3rd"] || stages["4th"]);
}

function syncStagesBackup() {
    try {
        const existingRaw = localStorage.getItem(BACKUP_STAGES_KEY);
        const backupMap = existingRaw ? JSON.parse(existingRaw) : {};

        for (const r of records) {
            if (hasAnyStageData(r.stages)) {
                const cleanStages = {
                    "1st": r.stages["1st"] || null,
                    "2nd": r.stages["2nd"] || null,
                    "3rd": r.stages["3rd"] || null,
                    "4th": r.stages["4th"] || null
                };
                backupMap[`id:${r.id}`] = cleanStages;
                backupMap[`loose:${makeLooseKey(r)}`] = cleanStages;
            }
        }

        localStorage.setItem(BACKUP_STAGES_KEY, JSON.stringify(backupMap));
        idbSet(BACKUP_STAGES_KEY, backupMap);
    } catch (err) {
        console.warn("Backup sync warning:", err);
    }
}

async function loadStagesBackupMap() {
    const combined = {};
    try {
        const fromIdb = await idbGet(BACKUP_STAGES_KEY);
        if (fromIdb && typeof fromIdb === "object") {
            Object.assign(combined, fromIdb);
        }
    } catch (_) { }

    try {
        const fromLs = localStorage.getItem(BACKUP_STAGES_KEY);
        if (fromLs) {
            const parsedLs = JSON.parse(fromLs);
            if (parsedLs && typeof parsedLs === "object") {
                Object.assign(combined, parsedLs);
            }
        }
    } catch (_) { }

    for (const r of records) {
        if (hasAnyStageData(r.stages)) {
            combined[`id:${r.id}`] = { ...r.stages };
            combined[`loose:${makeLooseKey(r)}`] = { ...r.stages };
        }
    }

    return combined;
}

async function saveToStorage() {
    syncStagesBackup();
    await idbSet(STORAGE_KEY, records);

    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
        return true;
    } catch (err) {
        console.warn("LocalStorage full; data is safely stored in IndexedDB:", err);
        return false;
    }
}

function normalizeKey(str) {
    return String(str || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function findField(row, candidates) {
    const keys = Object.keys(row);
    const map = {};
    keys.forEach((k) => {
        map[normalizeKey(k)] = row[k];
    });

    for (const cand of candidates) {
        if (cand in map) return map[cand];
    }
    for (const normK of Object.keys(map)) {
        for (const cand of candidates) {
            if (normK.includes(cand)) return map[normK];
        }
    }
    return "";
}

function normalizeWeldType(val) {
    const v = String(val || "").trim().toLowerCase();
    if (v === "f" || v.includes("field")) return "Field";
    if (v === "s" || v.includes("shop")) return "Shop";
    if (v.includes("tie")) return "TIE-IN";
    return String(val || "").trim();
}

function matchesLoopQuery(loopVal, queryVal) {
    const loopClean = String(loopVal || "").trim().toLowerCase();
    const qClean = String(queryVal || "").trim().toLowerCase();
    if (!qClean) return false;

    const qDigits = qClean.replace(/\D/g, "");
    if (qDigits.length >= 4) {
        const last4 = qDigits.slice(-4);
        const loopDigits = loopClean.replace(/\D/g, "");
        if (loopDigits.endsWith(last4) || loopClean.endsWith(last4)) {
            return true;
        }
    }
    return loopClean.includes(qClean) || loopClean.endsWith(qClean);
}

function parseExcelBuffer(buffer) {
    const workbook = new ExcelJS.Workbook();
    return workbook.xlsx.load(buffer).then(() => {
        const ws = workbook.getWorksheet("LHS") || workbook.worksheets[0];
        const headerRow = ws.getRow(1);
        const headers = [];
        headerRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
            headers[colNumber] = String(cell.value ?? "").trim();
        });

        const weldCandidates = ["fieldorshop", "weld type", "field/shop", "field / shop", "shop/field", "type"];
        const loopCandidates = ["loop no", "loop_no", "loop", "test package", "loop number"];
        const skCandidates = ["sk no", "sk_no", "sk", "spool no", "sk number"];
        const jointCandidates = ["joint no", "joint_no", "joint", "weld no", "joint number"];
        const lineCandidates = ["line no.", "line no", "line_no"];
        const drawingCandidates = ["drawing id", "drawing no", "drawing"];
        const sheetNoCandidates = ["sheet no", "sheet_no"];
        const spoolCandidates = ["spool no", "spool_no"];
        const materialCandidates = ["material"];
        const paintSysCandidates = ["paint system", "paint_system"];
        const relRfiCandidates = ["rel. rfi no", "rel rfi no", "rel_rfi_no", "rfi no"];
        const releaseNoCandidates = ["release no.", "release no", "release_no", "report no"];

        const parsed = [];
        const seen = new Set();

        ws.eachRow((row, rowNumber) => {
            if (rowNumber === 1) return;
            const rowObj = {};
            row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
                const h = headers[colNumber];
                if (h) rowObj[h] = cell.value ?? "";
            });

            const weldType = normalizeWeldType(findField(rowObj, weldCandidates));
            const loopNo = String(findField(rowObj, loopCandidates) || "").trim();
            const skNo = String(findField(rowObj, skCandidates) || "").trim();
            const jointNo = String(findField(rowObj, jointCandidates) || "").trim();

            if (!weldType || !loopNo || !skNo || !jointNo) return;

            const id = `${weldType}|${loopNo}|${skNo}|${jointNo}`;
            if (seen.has(id)) return;
            seen.add(id);

            parsed.push({
                id,
                weldType,
                loopNo,
                skNo,
                jointNo,
                lineNo: String(findField(rowObj, lineCandidates) || "").trim(),
                drawingNo: String(findField(rowObj, drawingCandidates) || "").trim(),
                sheetNo: String(findField(rowObj, sheetNoCandidates) || "").trim(),
                spoolNo: String(findField(rowObj, spoolCandidates) || "").trim(),
                material: String(findField(rowObj, materialCandidates) || "").trim(),
                paintSystem: String(findField(rowObj, paintSysCandidates) || "").trim(),
                relRfiNo: String(findField(rowObj, relRfiCandidates) || "").trim(),
                releaseNo: String(findField(rowObj, releaseNoCandidates) || "").trim(),
                stages: {
                    "1st": null,
                    "2nd": null,
                    "3rd": null,
                    "4th": null
                }
            });
        });

        return { parsed, sheetName: ws.name };
    });
}

async function init() {
    const todayStr = formatLocalIsoDate(new Date());
    fromDateEl.value = todayStr;
    toDateEl.value = todayStr;

    const fromIdb = await idbGet(STORAGE_KEY);
    if (Array.isArray(fromIdb) && fromIdb.length > 0) {
        records = fromIdb;
        dbStatusEl.textContent = `تم تحميل ${records.length} سجل محفوظ مسبقاً من قاعدة البيانات المحلية.`;
    } else {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
            try {
                records = JSON.parse(saved);
                dbStatusEl.textContent = `تم تحميل ${records.length} سجل محفوظ مسبقاً من ذاكرة الجهاز.`;
            } catch (_) {
                records = [];
            }
        } else {
            try {
                const res = await fetch("data.json");
                if (res.ok) {
                    records = await res.json();
                    await saveToStorage();
                    dbStatusEl.textContent = `تم تحميل ${records.length} سجل من البيانات الافتراضية.`;
                }
            } catch (_) {
                records = [];
            }
        }
    }

    populateLoops();
}

function getFilteredRecords() {
    const wType = weldTypeEl.value;
    return records.filter((r) => (!wType ? true : r.weldType === wType));
}

function updateLoopSuggestions() {
    const q = loopSearchEl.value.trim();
    const filtered = getFilteredRecords();
    const uniqueLoops = [...new Set(filtered.map((r) => r.loopNo))];
    const matches = q
        ? uniqueLoops.filter((l) => matchesLoopQuery(l, q))
        : uniqueLoops.slice(0, 100);

    loopListEl.innerHTML = matches
        .slice(0, 100)
        .map((l) => `<option value="${l}"></option>`)
        .join("");
}

function populateLoops() {
    loopSearchEl.value = "";
    updateLoopSuggestions();
    resetSKAndJoint();
}

function resetSKAndJoint() {
    skNoEl.innerHTML = `<option value="">-- اختر SK --</option>`;
    skNoEl.disabled = true;
    jointNoEl.innerHTML = `<option value="">-- اختر Joint --</option>`;
    jointNoEl.disabled = true;
    stagesBoxEl.classList.add("hidden");
}

function populateSKs() {
    updateLoopSuggestions();
    const queryVal = loopSearchEl.value.trim();
    if (!queryVal) {
        resetSKAndJoint();
        return;
    }

    const matches = getFilteredRecords().filter((r) => matchesLoopQuery(r.loopNo, queryVal));
    const sks = [...new Set(matches.map((r) => r.skNo))];

    skNoEl.innerHTML =
        `<option value="">-- اختر SK --</option>` +
        sks.map((s) => `<option value="${s}">${s}</option>`).join("");
    skNoEl.disabled = sks.length === 0;
    jointNoEl.innerHTML = `<option value="">-- اختر Joint --</option>`;
    jointNoEl.disabled = true;
    stagesBoxEl.classList.add("hidden");
}

function populateJoints() {
    const queryVal = loopSearchEl.value.trim();
    const skVal = skNoEl.value;
    const matches = getFilteredRecords().filter(
        (r) => matchesLoopQuery(r.loopNo, queryVal) && r.skNo === skVal
    );

    jointNoEl.innerHTML =
        `<option value="">-- اختر Joint --</option>` +
        matches.map((r) => `<option value="${r.id}">${r.jointNo}</option>`).join("");
    jointNoEl.disabled = matches.length === 0;
    stagesBoxEl.classList.add("hidden");
}

function getSelectedRecord() {
    return records.find((r) => r.id === jointNoEl.value) || null;
}

function isCompleted(rec) {
    return Boolean(rec.stages["4th"]);
}

function renderStages() {
    const rec = getSelectedRecord();
    if (!rec) {
        stagesBoxEl.classList.add("hidden");
        return;
    }

    stagesBoxEl.classList.remove("hidden");
    selectedJointTitleEl.textContent = `${rec.weldType} | ${rec.loopNo} | ${rec.skNo} | ${rec.jointNo}`;

    const locked = isCompleted(rec);
    statusBadgeEl.textContent = locked ? "مكتمل ومقفول (تم إنهاء المرحلة 4th)" : "قيد التنفيذ";
    statusBadgeEl.classList.toggle("locked", locked);

    stageBtns.forEach((btn) => {
        const st = btn.dataset.stage;
        const val = rec.stages[st];
        const smallEl = document.getElementById(`time-${st}`);

        btn.classList.toggle("done", Boolean(val));
        smallEl.textContent = val ? val : "لم يتم";
        btn.disabled = locked || Boolean(val);
    });
}

function formatLocalIsoDate(dateObj) {
    const yyyy = dateObj.getFullYear();
    const mm = String(dateObj.getMonth() + 1).padStart(2, "0");
    const dd = String(dateObj.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
}

function parseStageTimestamp(tsStr) {
    if (!tsStr) return null;
    const datePart = String(tsStr).split(",")[0].trim();
    const parts = datePart.split("/");
    if (parts.length === 3) {
        const [dd, mm, yyyy] = parts;
        return `${yyyy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
    }
    const d = new Date(tsStr);
    if (!Number.isNaN(d.getTime())) {
        return formatLocalIsoDate(d);
    }
    return null;
}

function isDateInScope(isoDateStr, scope, fromStr, toStr) {
    if (!isoDateStr) return false;
    if (scope === "all") return true;

    const todayLocalIso = formatLocalIsoDate(new Date());
    if (scope === "today") {
        return isoDateStr === todayLocalIso;
    }
    if (scope === "range") {
        if (fromStr && isoDateStr < fromStr) return false;
        if (toStr && isoDateStr > toStr) return false;
        return true;
    }
    return false;
}

function buildAnnexureRows(scope, fromStr, toStr) {
    const fallbackRfi = rfiInputEl.value.trim();
    const fallbackReport = reportNoInputEl.value.trim();
    const painterVal = painterInputEl.value.trim();
    const cleanVal = cleanlinessInputEl.value.trim();

    const rows = [];
    let sn = 1;

    for (const rec of records) {
        const st1 = rec.stages["1st"];
        const st2 = rec.stages["2nd"];
        const st3 = rec.stages["3rd"];
        const st4 = rec.stages["4th"];

        if (!(st1 || st2 || st3 || st4)) continue;

        const match1 = isDateInScope(parseStageTimestamp(st1), scope, fromStr, toStr);
        const match2 = isDateInScope(parseStageTimestamp(st2), scope, fromStr, toStr);
        const match3 = isDateInScope(parseStageTimestamp(st3), scope, fromStr, toStr);
        const match4 = isDateInScope(parseStageTimestamp(st4), scope, fromStr, toStr);

        if (scope !== "all" && !(match1 || match2 || match3 || match4)) continue;

        const show1 = scope === "all" ? Boolean(st1) : match1;
        const show2 = scope === "all" ? Boolean(st2) : match2;
        const show3 = scope === "all" ? Boolean(st3) : match3;
        const show4 = scope === "all" ? Boolean(st4) : match4;

        rows.push([
            sn++,
            rec.relRfiNo || fallbackRfi,
            rec.releaseNo || fallbackReport,
            rec.loopNo,
            rec.lineNo || rec.loopNo,
            rec.drawingNo || "",
            rec.sheetNo || "",
            rec.skNo,
            rec.spoolNo || "",
            rec.jointNo,
            1,
            rec.material || "",
            cleanVal,
            painterVal,
            show1 ? st1 : "",
            show1 ? "✓" : "",
            show2 ? st2 : "",
            show2 ? "✓" : "",
            show3 ? st3 : "",
            show3 ? "✓" : "",
            show4 ? st4 : "",
            show4 ? "✓" : ""
        ]);
    }

    return rows;
}

function applyThinBorders(cell, argbColor = "FF94A3B8") {
    cell.border = {
        top: { style: "thin", color: { argb: argbColor } },
        left: { style: "thin", color: { argb: argbColor } },
        bottom: { style: "thin", color: { argb: argbColor } },
        right: { style: "thin", color: { argb: argbColor } }
    };
}

async function exportToAnnexureExcel() {
    const scope = exportScopeEl.value;
    const fromStr = fromDateEl.value;
    const toStr = toDateEl.value;

    const dataRows = buildAnnexureRows(scope, fromStr, toStr);
    if (dataRows.length === 0) {
        exportStatusEl.textContent = "لا توجد مراحل مسجلة ضمن الفترة المحددة للتصدير.";
        return;
    }

    const totalCols = 22;
    const paintSysTitle =
        records.find((r) => r.paintSystem)?.paintSystem || "Paint system A14";

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Annexure 2", {
        views: [{ rightToLeft: false, showGridLines: true }]
    });

    ws.mergeCells(1, 1, 1, totalCols);
    const titleCell = ws.getCell("A1");
    titleCell.value = "Painting Spools Sheet  Annexure 2";
    titleCell.font = { name: "Calibri", size: 15, bold: true, color: { argb: "FFFFFFFF" } };
    titleCell.alignment = { horizontal: "center", vertical: "middle" };
    titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };
    ws.getRow(1).height = 28;

    const mainHeaders = [
        "S-N", "RFI NO", "Report No", "LOOP NO", "LINE.NO", "Drawing No.", "Sheet No.",
        "SK. NO.", "Spool No.", "JOINT.NO", "QTY", "MATERIAL", "Cleanliness", "Painter No.",
        paintSysTitle, "", "", "", "", "", "", ""
    ];
    const subHeaders = [
        "", "", "", "", "", "", "", "", "", "", "", "", "", "",
        "Date", "1st", "Date", "2nd", "Date", "3rd", "Date", "final"
    ];

    const r2 = ws.getRow(2);
    const r3 = ws.getRow(3);
    r2.height = 22;
    r3.height = 22;

    for (let col = 1; col <= totalCols; col++) {
        const c2 = r2.getCell(col);
        const c3 = r3.getCell(col);
        c2.value = mainHeaders[col - 1];
        c3.value = subHeaders[col - 1];

        const headerFill = col >= 15 ? "FF1E3A8A" : "FF1E293B";
        for (const c of [c2, c3]) {
            c.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
            c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
            c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: headerFill } };
            applyThinBorders(c, "FF475569");
        }
    }

    for (let col = 1; col <= 14; col++) {
        ws.mergeCells(2, col, 3, col);
    }
    ws.mergeCells(2, 15, 2, totalCols);

    let currentRow = 4;
    dataRows.forEach((rowArr, idx) => {
        const row = ws.getRow(currentRow);
        row.height = 21;
        const zebraFill = idx % 2 === 1 ? "FFF8FAFC" : "FFFFFFFF";

        rowArr.forEach((val, i) => {
            const colIdx = i + 1;
            const cell = row.getCell(colIdx);
            cell.value = val;

            const isCheckCol = [16, 18, 20, 22].includes(colIdx);
            const isChecked = val === "✓";

            cell.font = {
                name: "Calibri",
                size: isCheckCol ? 11 : 10,
                bold: isCheckCol || colIdx === 1,
                color: { argb: isChecked ? "FF15803D" : "FF0F172A" }
            };
            cell.alignment = {
                horizontal: isCheckCol || colIdx === 1 || colIdx === 11 ? "center" : "left",
                vertical: "middle",
                wrapText: true
            };
            cell.fill = {
                type: "pattern",
                pattern: "solid",
                fgColor: { argb: isChecked ? "FFDCFCE7" : zebraFill }
            };
            applyThinBorders(cell);
        });
        currentRow++;
    });

    currentRow += 1;
    const sigHeaderRow = ws.getRow(currentRow);
    sigHeaderRow.height = 22;

    const sigBlocks = [
        { start: 2, end: 8, label: "IC" },
        { start: 9, end: 15, label: "EPCM" },
        { start: 16, end: 22, label: "COMPANY" }
    ];

    for (let col = 1; col <= totalCols; col++) {
        const cell = sigHeaderRow.getCell(col);
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
        cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF0F172A" } };
        cell.alignment = { horizontal: "center", vertical: "middle" };
        applyThinBorders(cell);
    }

    for (const blk of sigBlocks) {
        ws.mergeCells(currentRow, blk.start, currentRow, blk.end);
        sigHeaderRow.getCell(blk.start).value = blk.label;
    }

    const sigLabels = ["NAME", "SIGN.", "DATE"];
    for (const lbl of sigLabels) {
        currentRow++;
        const r = ws.getRow(currentRow);
        r.height = 22;

        const firstCell = r.getCell(1);
        firstCell.value = lbl;
        firstCell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF0F172A" } };
        firstCell.alignment = { horizontal: "center", vertical: "middle" };
        firstCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
        applyThinBorders(firstCell);

        for (const blk of sigBlocks) {
            for (let c = blk.start; c <= blk.end; c++) {
                const cell = r.getCell(c);
                cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFFFF" } };
                applyThinBorders(cell);
            }
            ws.mergeCells(currentRow, blk.start, currentRow, blk.end);
        }
    }

    const colWidths = [7, 14, 16, 26, 24, 16, 11, 12, 14, 14, 8, 16, 13, 13, 18, 7, 18, 7, 18, 7, 18, 8];
    ws.columns.forEach((column, idx) => {
        column.width = colWidths[idx] || 14;
    });

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const localToday = formatLocalIsoDate(new Date());
    const fileName = `Painting_Spools_Annexure2_${scope}_${localToday}.xlsx`;
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);

    exportStatusEl.textContent = `تم تصدير جدول منسق (${dataRows.length} سجل) في الملف: ${fileName}`;
}

exportScopeEl.addEventListener("change", () => {
    dateRangeBoxEl.classList.toggle("hidden", exportScopeEl.value !== "range");
});

excelFileEl.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;

    dbStatusEl.textContent = `جاري قراءة الملف "${file.name}"... انتظر ثوانٍ.`;

    setTimeout(async () => {
        try {
            const buffer = await file.arrayBuffer();
            const { parsed, sheetName } = await parseExcelBuffer(buffer);

            if (parsed.length === 0) {
                dbStatusEl.textContent = "لم يتم العثور على سجلات صالحة في الشيت.";
                return;
            }

            const backupMap = await loadStagesBackupMap();
            let preservedCount = 0;

            const merged = parsed.map((newRec) => {
                const matchedStages =
                    backupMap[`id:${newRec.id}`] || backupMap[`loose:${makeLooseKey(newRec)}`];

                if (matchedStages && hasAnyStageData(matchedStages)) {
                    preservedCount++;
                    return {
                        ...newRec,
                        stages: {
                            "1st": matchedStages["1st"] || null,
                            "2nd": matchedStages["2nd"] || null,
                            "3rd": matchedStages["3rd"] || null,
                            "4th": matchedStages["4th"] || null
                        }
                    };
                }
                return newRec;
            });

            records = merged;
            const savedOk = await saveToStorage();
            populateLoops();
            dbStatusEl.textContent = savedOk
                ? `تم تحديث ${records.length} سجل من "${sheetName}" وحفظهم محلياً (تم الحفاظ على ${preservedCount} سجل له مراحل مسجلة).`
                : `تم تحديث ${records.length} سجل من "${sheetName}" في قاعدة البيانات المحلية (تم الحفاظ على ${preservedCount} سجل له مراحل مسجلة).`;
        } catch (err) {
            console.error(err);
            dbStatusEl.textContent = "حدث خطأ أثناء قراءة ملف الإكسيل.";
        }
    }, 50);
});

stageBtns.forEach((btn) => {
    btn.addEventListener("click", async () => {
        const rec = getSelectedRecord();
        if (!rec || isCompleted(rec)) return;

        const st = btn.dataset.stage;
        if (rec.stages[st]) return;

        rec.stages[st] = new Date().toLocaleString("en-GB");
        await saveToStorage();
        renderStages();
    });
});

exportExcelBtnEl.addEventListener("click", exportToAnnexureExcel);

weldTypeEl.addEventListener("change", populateLoops);
loopSearchEl.addEventListener("input", populateSKs);
skNoEl.addEventListener("change", populateJoints);
jointNoEl.addEventListener("change", renderStages);

init();