/**
 * ===================================================================
 * export-worker.js  后台 Excel 构建 Worker
 * ===================================================================
 * 说明：
 *  1 万行以上学生名册导出时，aoa_to_sheet / 逐格写样式 / XLSX.write
 *  会在渲染主线程同步阻塞 1.4s 以上。本 Worker 接收纯数据，在后台
 *  完成同样的建表、样式与序列化，再把 ArrayBuffer transfer 回主线程，
 *  由主线程沿用原 FileSaver / NativeBridge 归档路径保存。
 *
 *  与 excel-export.js 中的同名函数保持逐字一致，确保导出格式不变。
 *  仅用于 exportAllStudents；其余导出入口未改动。
 */
importScripts('../lib/xlsx.bundle.js');

var XLSX = self.XLSX || self.XLSXStyle;

var STUDENT_HEADERS = [
    { key: 'studentNo',    text: '学籍号',     w: 16 },
    { key: 'name',         text: '姓名',       w: 12 },
    { key: 'gender',       text: '性别',       w: 8 },
    { key: 'birthday',     text: '出生日期',   w: 14 },
    { key: 'nativePlace',  text: '籍贯',       w: 18 },
    { key: 'ethnicity',    text: '民族',       w: 10 },
    { key: 'boarderText',  text: '住校情况',   w: 10 },
    { key: 'householdAddress', text: '户口所在地', w: 24 },
    { key: 'address',      text: '家庭住址',   w: 32 },
    { key: 'guardianName', text: '监护人姓名', w: 12 },
    { key: 'guardianPhone',text: '监护人电话', w: 14 },
    { key: 'enrollDate',   text: '入学时间',   w: 14 },
    { key: 'gradeName',    text: '所属年级',   w: 12 },
    { key: 'className',    text: '所属班级',   w: 14 },
    { key: 'remark',       text: '类型',       w: 18 }
];

var STYLE = {
    thinBorder: {
        top:    { style: 'thin', color: { rgb: '00000000' } },
        bottom: { style: 'thin', color: { rgb: '00000000' } },
        left:   { style: 'thin', color: { rgb: '00000000' } },
        right:  { style: 'thin', color: { rgb: '00000000' } }
    },
    header: {
        font: { bold: true, name: '等线', sz: 14, color: { rgb: '00333333' } },
        fill: { patternType: 'solid', fgColor: { rgb: '00D9E1F2' } },
        alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
        border: null
    },
    dataCenter: {
        font: { name: '等线', sz: 14 },
        alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
        border: null
    },
    dataLeft: {
        font: { name: '等线', sz: 14 },
        alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
        border: null
    }
};
STYLE.header.border     = STYLE.thinBorder;
STYLE.dataCenter.border = STYLE.thinBorder;
STYLE.dataLeft.border   = STYLE.thinBorder;

var LEFT_ALIGN_FIELDS = { address: true, idCard: true, remark: true, guardianName: true };

function progress(stage, percent) {
    postMessage({ type: 'progress', stage: stage, percent: percent });
}

function buildStudentRows(students, grades, classes) {
    var gradeMap = {}, classMap = {};
    grades.forEach(function (g) { gradeMap[g.id] = g.name; });
    classes.forEach(function (c) { classMap[c.id] = c.name; });
    return students.map(function (s) {
        var row = {};
        STUDENT_HEADERS.forEach(function (h) {
            if (h.key === 'gradeName') {
                row[h.key] = gradeMap[s.gradeId] || '';
            } else if (h.key === 'className') {
                row[h.key] = classMap[s.classId] || '';
            } else if (h.key === 'boarderText') {
                row[h.key] = s.boarder === '1' ? '住校' : (s.boarder === '0' ? '走读' : (s.boarder === '2' ? '胶农' : (s.boarder === '3' ? '走读+胶农' : (s.boarder === '4' ? '住校+胶农' : ''))));
            } else {
                row[h.key] = (s[h.key] === undefined || s[h.key] === null) ? '' : s[h.key];
            }
        });
        return row;
    });
}

function rowsToAOA(rows, headers) {
    var aoa = [];
    aoa.push(headers.map(function (h) { return h.text; }));
    rows.forEach(function (r) {
        aoa.push(headers.map(function (h) { return r[h.key]; }));
    });
    return aoa;
}

function applyColWidths(ws, headers) {
    ws['!cols'] = headers.map(function (h) { return { wch: h.w || 12 }; });
}

function applyViewSettings(ws) {
    ws['!freeze'] = { xSplit: '0', ySplit: '1', topLeftCell: 'A2', activePane: 'bottomLeft', state: 'frozen' };
}

function applySheetStyles(ws, headers, totalCols, totalRows) {
    if (!XLSX || !XLSX.utils || !XLSX.utils.encode_cell) return;
    for (var r = 0; r < totalRows; r++) {
        for (var c = 0; c < totalCols; c++) {
            var addr = XLSX.utils.encode_cell({ r: r, c: c });
            if (!ws[addr]) ws[addr] = { v: '', t: 's' };
            if (r === 0) {
                ws[addr].s = STYLE.header;
            } else {
                var hdr = headers[c];
                var leftAlign = hdr && hdr.key && LEFT_ALIGN_FIELDS[hdr.key];
                ws[addr].s = leftAlign ? STYLE.dataLeft : STYLE.dataCenter;
            }
        }
    }
    ws['!rows'] = [{ hpt: 25 }];
    for (var ri = 1; ri < totalRows; ri++) ws['!rows'].push({ hpt: 25 });
}

self.onmessage = function (e) {
    var d = e.data || {};
    try {
        progress('整理数据', 10);
        var rows = buildStudentRows(d.students || [], d.grades || [], d.classes || []);
        var aoa = rowsToAOA(rows, STUDENT_HEADERS);

        progress('生成工作表', 35);
        var ws = XLSX.utils.aoa_to_sheet(aoa);
        applyColWidths(ws, STUDENT_HEADERS);
        applyViewSettings(ws);

        progress('写入表格样式', 60);
        applySheetStyles(ws, STUDENT_HEADERS, STUDENT_HEADERS.length, aoa.length);

        var wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, '学生名册');

        progress('生成 Excel 文件', 85);
        var wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        var buf = (wbout && wbout.buffer) ? wbout.buffer : wbout;
        if (buf instanceof ArrayBuffer) {
            postMessage({ type: 'done', buffer: buf }, [buf]);
        } else {
            postMessage({ type: 'done', buffer: buf });
        }
    } catch (err) {
        postMessage({ type: 'error', message: String(err && err.message || err) });
    }
};
