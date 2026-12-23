/**
 * electron/main.js  学校师生学籍管理系统桌面外壳（旧子系统行为兼容版）
 * - 数据中心：如旧版一样在数据中心根下按学期自动建项目文件夹
 * - 导出归类：页面导出的表格/文档/模板自动进入对应项目子目录
 * - 托盘菜单：打开数据目录
 * - 安全：关闭 nodeIntegration，页面只通过 NativeBridge 访问受限能力
 */
var { app, BrowserWindow, Menu, ipcMain, dialog, shell, screen, Tray, nativeImage } = require('electron');
var path = require('path');
var fs = require('fs');
var http = require('http');
var https = require('https');
var cp = require('child_process');
var thumbLib = require('./photo-thumb');

/* 性能（借力硬件）：Electron 默认开启硬件加速，这里在 ready 之前再显式声明：
   - enable-gpu-rasterization / enable-zero-copy：合成、滚动、图表重绘交给 GPU，并减少纹理拷贝；
   - force_high_performance_gpu：双显卡机器（核显 + 独显）优先用高性能独显渲染。
   故意不加 ignore-gpu-blocklist / disable-gpu-driver-bug-workarounds，避免在老驱动上花屏或崩溃。 */
try {
    app.commandLine.appendSwitch('enable-gpu-rasterization');
    app.commandLine.appendSwitch('enable-zero-copy');
    app.commandLine.appendSwitch('force_high_performance_gpu');
} catch (e) {}

var gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) { app.quit(); } else {
    app.on('second-instance', function () {
        if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus(); }
    });
}
var mainWindow = null;
var tray = null;

// Windows 任务栏/托盘图标身份：不设置时系统会把窗口并到 electron 默认身份上，
// 表现为任务栏图标空白或显示默认图标。
if (process.platform === 'win32') {
    try { app.setAppUserModelId('com.school.records'); } catch (e) {}
}

// 图标与各子系统保持一致：优先用 榮玲康胶队中小学管理系统.ico（多尺寸帧，任务栏/托盘各处都清晰），
// 找不到时退回 榮玲康胶队中小学管理系统.png；此前托盘写死读 icon.png，打包 files 未包含时会读到空图。
var APP_ICON_FILES = ['榮玲康胶队中小学管理系统.ico', '榮玲康胶队中小学管理系统.png'];
function appIconPath() {
    for (var i = 0; i < APP_ICON_FILES.length; i++) {
        var p = path.join(__dirname, '..', APP_ICON_FILES[i]);
        try { if (fs.existsSync(p)) return p; } catch (e) {}
    }
    return path.join(__dirname, '..', '榮玲康胶队中小学管理系统.png');
}
function loadAppIcon() {
    var p = appIconPath();
    var img = nativeImage.createFromPath(p);
    if (!img.isEmpty()) return img;
    var alt = /\.ico$/i.test(p) ? p.replace(/\.ico$/i, '.png') : p.replace(/\.[^.]*$/, '.ico');
    try { img = nativeImage.createFromPath(alt); } catch (e) {}
    return img && !img.isEmpty() ? img : nativeImage.createEmpty();
}
function trayIcon() {
    var img = loadAppIcon();
    if (img.isEmpty()) return img;
    // 托盘按 16/32 逻辑像素绘制，先给一个标准尺寸的小图，避免被系统粗暴缩放
    if (img.getSize().width > 64) img = img.resize({ width: 32, height: 32 });
    return img;
}


/* 数据中心「项目文件夹」= 左侧导航栏的页面名称（与 assets/js/layout.js 的 MENUS 一一对应）。
   每个导航项在「数据中心\学期\」下自动建一个同名文件夹，导出文件直接进入该页面文件夹，
   不再按处室（办公室/教务处/政教处…）归堆，避免一处室多页面混在一起不好找。
   仅「数据备份 / 数据包 / 导出文件 / 证件照 / 首页图片」为系统固定目录，不属导航项。 */
var PROJECT_FOLDERS = {
    '教职工名册':       ['表格', '下载模板', '文档'],
    '工作证管理':       ['表格', '下载模板', '文档'],
    '职务管理':         ['表格', '下载模板', '文档'],
    '学校档案':         ['表格', '下载模板', '文档'],
    '发布通知':         ['表格', '下载模板', '文档'],
    '办公室台账':       ['表格', '下载模板', '文档'],
    '学生名册':         ['表格', '下载模板', '文档'],
    '校卡管理':         ['表格', '下载模板', '文档'],
    '年级管理':         ['表格', '下载模板', '文档'],
    '学科管理':         ['表格', '下载模板', '文档'],
    '学期管理':         ['表格', '下载模板', '文档'],
    '课程管理':         ['表格', '下载模板', '文档'],
    '班主任管理':       ['表格', '下载模板', '文档'],
    '课程编排':         ['表格', '下载模板', '文档'],
    '实时教学运行':     ['表格', '下载模板', '文档'],
    '安排监考':         ['表格', '下载模板', '文档'],
    '批改管理':         ['表格', '下载模板', '文档'],
    '成绩管理':         ['表格', '下载模板', '文档'],
    '考试管理':         ['表格', '下载模板', '文档'],
    '奖项管理':         ['表格', '下载模板', '文档'],
    '教材台账':         ['表格', '下载模板', '文档'],
    '政教管理':         ['表格', '下载模板', '文档'],
    '值周安排':         ['表格', '下载模板', '文档'],
    '宿舍管理':         ['表格', '下载模板', '文档'],
    '政教处台账':       ['表格', '下载模板', '文档'],
    '学杂费管理':       ['表格', '下载模板', '文档'],
    '伙食费收缴':       ['表格', '下载模板', '文档'],
    '伙食费收支':       ['表格', '下载模板', '文档'],
    '收支账记录':       ['表格', '下载模板', '文档'],
    '工资表':           ['表格', '下载模板', '文档'],
    '超市台账':         ['表格', '下载模板', '文档'],
    '财务处台账':       ['表格', '下载模板', '文档'],
    '学校台账':         ['表格', '下载模板', '文档'],
    '图书馆台账':       ['表格', '下载模板', '文档'],
    '校服台账':         ['表格', '下载模板', '文档'],
    '食堂台账':         ['表格', '下载模板', '文档'],
    '考核成绩':         ['表格', '下载模板', '文档'],
    '办公室·教师考勤':  ['表格', '下载模板', '文档'],
    '办公室·师德考核':  ['表格', '下载模板', '文档'],
    '教务处·教学常规':  ['表格', '下载模板', '文档'],
    '教务处·教学成效':  ['表格', '下载模板', '文档'],
    '政教处·值周登记':  ['表格', '下载模板', '文档'],
    'AI助手':           ['表格', '下载模板', '文档'],
    '系统设置':         ['表格', '下载模板', '文档'],
    // —— 系统固定目录 ——
    '数据备份':   ['历史快照'],
    '数据包':     [],
    '子系统数据包': [],
    '导出文件':   ['表格', '文档'],
    '证件照':     ['学生', '教职工'],
    '首页图片':   []
};
/* 页面/菜单 key → 导航栏页面文件夹名（值必须是 PROJECT_FOLDERS 中存在的键；找不到时落到「导出文件」） */
var EXPORT_PROJECTS = {
    // —— 左侧导航栏 key（layout.render 传入的 activeKey）——
    ai: 'AI助手',
    rosterTeacher: '教职工名册', workcard: '工作证管理', position: '职务管理',
    schooldocs: '学校档案', notice: '发布通知', officeledger: '办公室台账',
    rosterStudent: '学生名册', card: '校卡管理', grade: '年级管理', subject: '学科管理',
    term: '学期管理', course: '课程管理', headteacher: '班主任管理', schedule: '课程编排',
    teacherStatus: '实时教学运行', examInvigil: '安排监考', grading: '批改管理',
    score: '成绩管理', exam: '考试管理', award: '奖项管理', textbook: '教材台账',
    moral: '政教管理', weekduty: '值周安排', dormitory: '宿舍管理', moralLedger: '政教处台账',
    fee: '学杂费管理', mealfee: '伙食费收缴', mealfinance: '伙食费收支',
    incomeledger: '收支账记录', payroll: '工资表', supermarket: '超市台账', finledger: '财务处台账',
    schoolledger: '学校台账', library: '图书馆台账', uniform: '校服台账', canteen: '食堂台账',
    evalRank: '考核成绩', evalAttendance: '办公室·教师考勤', evalEthics: '办公室·师德考核',
    evalRoutine: '教务处·教学常规', evalEffect: '教务处·教学成效', evalMoral: '政教处·值周登记',
    setting: '系统设置',
    // —— 页面文件名兜底（未经过 layout 渲染或直接打开页面时）——
    'ai-assistant': 'AI助手',
    roster: '学生名册', studentDetail: '学生名册', 'student-detail': '学生名册',
    teacherDetail: '教职工名册', 'teacher-detail': '教职工名册',
    'work-card-management': '工作证管理', 'position-management': '职务管理',
    'school-docs': '学校档案', 'notice-management': '发布通知', 'office-ledger': '办公室台账',
    'card-management': '校卡管理', 'subject-management': '学科管理',
    'term-management': '学期管理', 'course-management': '课程管理', courseManagement: '课程管理',
    'head-teacher-management': '班主任管理', 'schedule-management': '课程编排',
    scheduleManagement: '课程编排', 'schedule-view': '课程编排',
    'exam-invigilation': '安排监考', 'grading-management': '批改管理',
    'score-management': '成绩管理', 'exam-management': '考试管理', 'award-management': '奖项管理',
    'textbook-ledger': '教材台账', 'moral-management': '政教管理', moralManagement: '政教管理',
    'week-duty': '值周安排', 'dormitory': '宿舍管理', 'moral-ledger': '政教处台账',
    'fee-management': '学杂费管理', 'meal-fee-management': '伙食费收缴',
    'meal-finance-management': '伙食费收支', 'income-expense-ledger': '收支账记录',
    'payroll-management': '工资表', 'supermarket-ledger': '超市台账', 'finance-ledger': '财务处台账',
    'school-ledger': '学校台账', 'library-ledger': '图书馆台账', 'uniform-ledger': '校服台账',
    'canteen-ledger': '食堂台账', 'teacher-evaluation': '考核成绩',
    'teacher-attendance': '办公室·教师考勤', 'teacher-ethics': '办公室·师德考核',
    'teacher-routine': '教务处·教学常规', 'teacher-effect': '教务处·教学成效',
    'teacher-moral': '政教处·值周登记', 'subject-settings': '系统设置',
    // —— 系统固定归档 ——
    backup: '数据备份', databackup: '数据备份'
};

function exeDir() {
    return process.env.NODE_ENV === 'legacy-dev' ? path.resolve(__dirname, '..') : path.dirname(process.execPath);
}
function configPath() { return path.join(exeDir(), 'storage.cfg'); }

function readConfig(key) {
    try {
        var text = fs.readFileSync(configPath(), 'utf8');
        var lines = text.split(/\r?\n/);
        for (var i = 0; i < lines.length; i++) {
            var p = lines[i].indexOf('=');
            if (p > 0 && lines[i].slice(0, p).trim().toLowerCase() === key.toLowerCase()) {
                return lines[i].slice(p + 1).trim();
            }
        }
    } catch (e) {}
    return '';
}
function saveConfig(center) {
    try { fs.writeFileSync(configPath(), 'dataCenter=' + center + '\r\n', 'utf8'); } catch (e) {}
}
function pickDataDrive() {
    var sysRoot = path.parse(process.env.SystemRoot || 'C:\\').root;
    var letters = 'DEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    for (var i = 0; i < letters.length; i++) {
        var root = letters[i] + ':\\';
        try {
            if (root.toLowerCase() === sysRoot.toLowerCase()) continue;
            if (!fs.existsSync(root)) continue;
            if (typeof fs.statfsSync !== 'function') return root;
            var st = fs.statfsSync(root);
            if (st.bsize * st.bavail >= 10 * 1024 * 1024 * 1024) return root;
        } catch (e) {}
    }
    return path.parse(exeDir()).root;
}
function dataCenter() {
    var configured = readConfig('dataCenter');
    var fallback = path.join(pickDataDrive(), '01 学校师生学籍管理系统数据中心');
    var center = configured || fallback;
    try { fs.mkdirSync(center, { recursive: true }); } catch (e) {}
    if (!configured) saveConfig(center);
    return center;
}
function systemDataDir() {
    var p = path.join(dataCenter(), '.系统数据');
    try { fs.mkdirSync(p, { recursive: true }); } catch (e) {}
    return p;
}

/* 旧版主系统把 backup.json 写在安装目录；升级到数据中心后首次启动自动迁移一份过来 */
function migrateLegacyData() {
    try {
        var target = path.join(systemDataDir(), 'backup.json');
        if (fs.existsSync(target)) return;
        var exeD = path.dirname(process.execPath);
        var cands = [
            path.join(exeD, 'backup.json'),
            path.join(process.env.LOCALAPPDATA || '', 'Programs', '学校师生学籍管理系统', 'backup.json'),
            path.join(process.env.ProgramFiles || '', '学校师生学籍管理系统', 'backup.json'),
            path.join(__dirname, '..', 'backup.json')
        ];
        for (var i = 0; i < cands.length; i++) {
            try {
                if (cands[i] && fs.existsSync(cands[i])) {
                    fs.copyFileSync(cands[i], target);
                    var srcBlobs = path.join(path.dirname(cands[i]), 'backup-blobs.json');
                    var dstBlobs = path.join(systemDataDir(), 'backup-blobs.json');
                    if (fs.existsSync(srcBlobs) && !fs.existsSync(dstBlobs)) fs.copyFileSync(srcBlobs, dstBlobs);
                    console.warn('[数据中心] 已迁移旧版数据备份:', cands[i]);
                    break;
                }
            } catch (e) {}
        }
    } catch (e) {}
}
migrateLegacyData();

function localTerm() {
    var d = new Date(), y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
    if ((m === 8 && day >= 26) || m >= 9) return y + '-' + (y + 1) + '学年第一学期';
    return (y - 1) + '-' + y + '学年第二学期';
}
function normalizeTerm(t) {
    t = String(t || '').trim();
    if (!t) return localTerm();
    return t.replace(/(\d{4}-\d{4})第一学期/, '$1学年第一学期')
            .replace(/(\d{4}-\d{4})第二学期/, '$1学年第二学期');
}
function termDir(term) { return path.join(dataCenter(), normalizeTerm(term)); }
/* 其它系统/旧版遗留的项目目录：自动清理其中不含任何文件的空目录（有数据的保留） */
function _dcDirHasFile(dir) {
    var ents = [];
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return false; }
    for (var i = 0; i < ents.length; i++) {
        var full = path.join(dir, ents[i].name);
        if (ents[i].isDirectory()) { if (_dcDirHasFile(full)) return true; }
        else return true;
    }
    return false;
}
function pruneLegacyProjectFolders(root) {
    var ents = [];
    try { ents = fs.readdirSync(root, { withFileTypes: true }); } catch (e) { return; }
    ents.forEach(function (en) {
        if (!en.isDirectory() || en.name.charAt(0) === '.') return;
        if (Object.prototype.hasOwnProperty.call(PROJECT_FOLDERS, en.name)) return;
        var p = path.join(root, en.name);
        try { if (!_dcDirHasFile(p)) fs.rmSync(p, { recursive: true, force: true }); } catch (e) {}
    });
}
/* 性能：布局每次渲染/切页都会调用 ensureTermFolders，原实现每次都同步重建 40+ 项目 × 4 级目录、
   再递归扫描清理旧目录、解析 backup.json 补证件照目录（每页一次无谓磁盘 IO）。
   目录结构在一个应用进程生命周期内建好一次即可，这里按学期根目录记忆，已建过直接返回。 */
var _ensuredRoots = {};
function ensureTermFolders(term) {
    var root = termDir(term);
    if (_ensuredRoots[root]) return root;
    try {
        fs.mkdirSync(root, { recursive: true });
        Object.keys(PROJECT_FOLDERS).forEach(function (project) {
            var p = path.join(root, project);
            fs.mkdirSync(p, { recursive: true });
            PROJECT_FOLDERS[project].forEach(function (sub) {
                fs.mkdirSync(path.join(p, sub), { recursive: true });
            });
        });
        pruneLegacyProjectFolders(root);
        ensureStudentPhotoFolders(root);
        _ensuredRoots[root] = 1;
    } catch (e) { console.warn('[数据中心] 建目录失败:', e); }
    return root;
}
function dataPaths(term) {
    var t = normalizeTerm(term || localTerm());
    return {
        dataCenter: dataCenter(),
        systemData: systemDataDir(),
        currentTerm: t,
        termDir: termDir(t),
        backupFile: path.join(systemDataDir(), 'backup.json')
    };
}

/**
 * 证件照自动查找：照片由用户/主系统放进数据中心对应学期目录，
 * 系统按「姓名」自动调用，不需要在任何页面手动导入。
 * 现行约定：数据中心\{学年学期}\证件照\学生|教职工\{姓名}.jpg
 * 兼容旧约定：学生证件照\、教师证件照\、证件照\ 根下、以及再套一层子目录。
 */
var PHOTO_EXTS = ['jpg', 'jpeg', 'png', 'bmp', 'webp', 'JPG', 'JPEG', 'PNG', 'BMP', 'WEBP'];
/* ===== 学生证件照：按 年级\班级 分目录管理 =====
   约定：数据中心\{学期}\证件照\学生\{年级}\{班级}\{姓名}.jpg
   - 姓名→年级/班级 从 backup.json 的 STUDENTS+GRADES+CLASSES 关联解析
   - 按 backup.json 的 mtime 缓存，避免每次找照片都读大 JSON
   - 兼容：旧版平铺 证件照\学生\{姓名}.jpg 及任意层级子目录仍可命中 */
function _safeDirName(s) { return String(s || '').replace(/[\\/:*?"<>|\r\n\t]/g, '').trim(); }
var __stuPhotoMap = { mtime: -1, data: null };
function studentPhotoMap() {
    var bk = path.join(systemDataDir(), 'backup.json');
    var mt = 0;
    try { mt = fs.statSync(bk).mtimeMs; } catch (e) { return null; }
    if (__stuPhotoMap.data && __stuPhotoMap.mtime === mt) return __stuPhotoMap.data;
    var obj = null;
    try { obj = JSON.parse(fs.readFileSync(bk, 'utf8')); } catch (e) { return null; }
    var d = (obj && obj.data) ? obj.data : (obj || {});
    var grades = {}, classes = {}, map = {};
    try { (d.GRADES || []).forEach(function (g) { grades[g.id] = _safeDirName(g.name); }); } catch (e) {}
    try { (d.CLASSES || []).forEach(function (c) { classes[c.id] = c; }); } catch (e) {}
    try {
        (d.STUDENTS || []).forEach(function (s) {
            if (!s || !s.name) return;
            var cls = classes[s.classId] || {};
            var gname = grades[s.gradeId] || (cls.gradeId ? grades[cls.gradeId] : '') || s.gradeName || '';
            var cname = _safeDirName(cls.name || s.className || '');
            map[String(s.name).trim()] = { grade: _safeDirName(gname), cls: cname };
        });
    } catch (e) {}
    __stuPhotoMap = { mtime: mt, data: map };
    return map;
}
function ensureStudentPhotoFolders(root) {
    try {
        var spm = studentPhotoMap();
        if (!spm) return;
        var stuRoot = path.join(root, '证件照', '学生');
        fs.mkdirSync(stuRoot, { recursive: true });
        var seen = {};
        Object.keys(spm).forEach(function (nm) {
            var gc = spm[nm];
            if (!gc || !gc.grade || !gc.cls) return;
            var key = gc.grade + '|' + gc.cls;
            if (seen[key]) return;
            seen[key] = 1;
            fs.mkdirSync(path.join(stuRoot, gc.grade, gc.cls), { recursive: true });
        });
    } catch (e) {}
}
/* 证件照查找结果缓存：同一人在列表/多页里会反复找同一张照片（同步 IPC 会阻塞渲染进程），
   命中结果缓存 60s、未命中缓存 2s（避免刚放进照片后长时间看不到）。 */
var _photoLookupCache = {};
function _rememberPhoto(ck, found) {
    var keys = Object.keys(_photoLookupCache);
    if (keys.length > 2000) { _photoLookupCache = {}; } // 简单容量保护
    _photoLookupCache[ck] = { path: found, at: Date.now() };
    return found;
}
function photoFile(kind, name, term) {
    var nm = String(name || '').trim().replace(/[\\/:*?"<>|\r\n\t]/g, '');
    if (!nm) return '';
    var t = normalizeTerm(term || localTerm());
    var ck = String(kind || '') + '|' + nm + '|' + t;
    var cachedHit = _photoLookupCache[ck];
    if (cachedHit && Date.now() - cachedHit.at < (cachedHit.path ? 60000 : 2000)) return cachedHit.path;
    var isStu = (kind === 'student');
    var roots = [];
    function push(d) { if (d && roots.indexOf(d) < 0) roots.push(d); }
    // 学生：优先按 年级\班级 精确目录定位（找不到会自动回退到下面的平铺/递归路径）
    if (isStu) {
        var spm = studentPhotoMap();
        var gc = spm && spm[nm];
        if (gc && gc.grade) {
            push(path.join(dataCenter(), t, '证件照', '学生', gc.grade, gc.cls || ''));
        }
    }
    push(path.join(dataCenter(), t, '证件照', isStu ? '学生' : '教职工'));
    push(path.join(dataCenter(), t, '证件照'));
    push(path.join(dataCenter(), t, isStu ? '学生证件照' : '教师证件照'));
    push(path.join(dataCenter(), t, isStu ? '学生证件照' : '教职工证件照'));
    push(path.join(dataCenter(), '证件照', isStu ? '学生' : '教职工'));
    function tryIn(dir, depth) {
        for (var i = 0; i < PHOTO_EXTS.length; i++) {
            var f = path.join(dir, nm + '.' + PHOTO_EXTS[i]);
            try { if (fs.existsSync(f) && fs.statSync(f).isFile()) return f; } catch (e) {}
        }
        if (depth > 0) {
            var ents = [];
            try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return ''; }
            for (var k = 0; k < ents.length; k++) {
                if (!ents[k].isDirectory()) continue;
                var got = tryIn(path.join(dir, ents[k].name), depth - 1);
                if (got) return got;
            }
        }
        return '';
    }
    for (var r = 0; r < roots.length; r++) {
        var found = tryIn(roots[r], 1);
        if (found) return _rememberPhoto(ck, found);
    }
    return _rememberPhoto(ck, '');
}

/* ===== IPC ===== */
ipcMain.on('native:find-photo', function (evt, kind, name, term) {
    try { evt.returnValue = photoFile(kind, name, term); } catch (e) { evt.returnValue = ''; }
});
ipcMain.handle('native:save-file', async function (_evt, fileName, arrayBuffer) {
    try {
        var name = String(fileName || 'file').replace(/[\\/:*?"<>|]/g, '_');
        var ext = name.split('.').pop() || 'bin';
        var win = BrowserWindow.getFocusedWindow() || mainWindow;
        var res = await dialog.showSaveDialog(win, { title: '保存文件', defaultPath: name, filters: [{ name: '文件', extensions: [ext] }] });
        if (res.canceled || !res.filePath) return false;
        await fs.promises.writeFile(res.filePath, Buffer.from(new Uint8Array(arrayBuffer)));
        return true;
    } catch (e) { return false; }
});
/* 另存为（带默认目录）：defaultProject 为数据中心学期下的项目文件夹名（如「数据包」），
   对话框默认就停在该目录，用户仍可改到桌面 / U 盘；返回真实保存路径供「导出完成」弹窗用。 */
ipcMain.handle('native:save-file-as', async function (_evt, fileName, arrayBuffer, defaultProject) {
    try {
        var name = String(fileName || 'file').replace(/[\\/:*?"<>|]/g, '_');
        var ext = name.split('.').pop() || 'bin';
        var dir = '';
        if (defaultProject) {
            try { ensureTermFolders(localTerm()); } catch (e) {}
            dir = path.join(termDir(localTerm()), String(defaultProject).replace(/[\\/:*?"<>|]/g, '_'));
            try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { dir = ''; }
        }
        var win = BrowserWindow.getFocusedWindow() || mainWindow;
        var res = await dialog.showSaveDialog(win, {
            title: '保存文件',
            defaultPath: dir ? path.join(dir, name) : name,
            filters: [{ name: '文件', extensions: [ext] }]
        });
        if (res.canceled || !res.filePath) return { ok: false, canceled: true };
        await fs.promises.writeFile(res.filePath, Buffer.from(new Uint8Array(arrayBuffer)));
        return { ok: true, path: res.filePath };
    } catch (e) { return { ok: false, msg: String(e && e.message || e) }; }
});

ipcMain.on('native:get-data-paths', function (evt, term) { evt.returnValue = dataPaths(term); });
ipcMain.handle('native:ensure-term-folders', function (_evt, term) { return ensureTermFolders(term); });
ipcMain.handle('native:open-data-dir', function () { return shell.openPath(dataCenter()); });
// 「导出完成」弹窗用：在资源管理器中定位到刚导出的文件（选中它）
ipcMain.handle('native:show-item', function (_evt, p) {
    try {
        var target = String(p || '');
        if (!target) return false;
        if (fs.existsSync(target)) { shell.showItemInFolder(target); return true; }
        // 文件被移动/改名时：退一步打开它所在的文件夹，至少别让按钮看起来“没反应”
        var dir = path.dirname(target);
        if (dir && fs.existsSync(dir)) { shell.openPath(dir); return true; }
        return false;
    } catch (e) { console.warn('[导出] 定位文件失败:', e); return false; }
});
/* 「打开文件」：先确认文件还在，再交给系统默认程序；返回 {ok,msg} 便于前端提示 */
ipcMain.handle('native:open-file', async function (_evt, p) {
    try {
        var target = String(p || '');
        if (!target) return { ok: false, msg: '文件路径为空' };
        if (!fs.existsSync(target)) return { ok: false, msg: '文件不存在，可能已被移动或删除' };
        var err = await shell.openPath(target);
        if (err) return { ok: false, msg: String(err) };
        return { ok: true };
    } catch (e) { return { ok: false, msg: String((e && e.message) || e) }; }
});
ipcMain.handle('native:save-export', async function (_evt, fileName, arrayBuffer, moduleKey) {
    try {
        var name = String(fileName || '导出文件').replace(/[\\/:*?"<>|]/g, '_');
        var term = dataPaths().currentTerm;
        var root = ensureTermFolders(term);
        var project = EXPORT_PROJECTS[String(moduleKey || '')] || '导出文件';
        var isTemplate = /模板|模版/.test(name);
        var sub;
        if (isTemplate) sub = '下载模板';
        else if (project === '数据备份') sub = '历史快照';
        else if (/\.(docx?|pdf)$/i.test(name)) sub = '文档';
        else sub = '表格';
        var dir = path.join(root, project, sub);
        fs.mkdirSync(dir, { recursive: true });
        var target = path.join(dir, name);
        if (fs.existsSync(target) && !isTemplate) {
            var d = new Date();
            var stamp = d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2) +
                '-' + ('0' + d.getHours()).slice(-2) + ('0' + d.getMinutes()).slice(-2) + ('0' + d.getSeconds()).slice(-2);
            var dot = name.lastIndexOf('.');
            target = path.join(dir, dot > 0 ? name.slice(0, dot) + '_' + stamp + name.slice(dot) : name + '_' + stamp);
        }
        // 性能：大 Excel 导出缓冲可能数 MB，改为异步写盘，避免主进程被同步 IO 卡住
        await fs.promises.writeFile(target, Buffer.from(new Uint8Array(arrayBuffer)));
        return target;
    } catch (e) { console.warn('[导出] 写入数据中心失败:', e); return ''; }
});
/* 数据包导出：直接写入 数据中心\当前学期\数据包\ 或 \子系统数据包\（不弹系统另存为框），返回 { ok, path } */
ipcMain.handle('native:save-package', async function (_evt, fileName, arrayBuffer, subdir) {
    try {
        var name = String(fileName || '数据包').replace(/[\\/:*?"<>|]/g, '_');
        var term = dataPaths().currentTerm;
        var root = ensureTermFolders(term);
        var sub = (String(subdir || '') === '子系统数据包') ? '子系统数据包' : '数据包';
        var dir = path.join(root, sub);
        fs.mkdirSync(dir, { recursive: true });
        var target = path.join(dir, name);
        if (fs.existsSync(target)) {
            var d = new Date();
            var stamp = d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2) +
                '-' + ('0' + d.getHours()).slice(-2) + ('0' + d.getMinutes()).slice(-2) + ('0' + d.getSeconds()).slice(-2);
            var dot = name.lastIndexOf('.');
            target = path.join(dir, dot > 0 ? name.slice(0, dot) + '_' + stamp + name.slice(dot) : name + '_' + stamp);
        }
        await fs.promises.writeFile(target, Buffer.from(new Uint8Array(arrayBuffer)));
        return { ok: true, path: target, fileName: path.basename(target), dir: dir };
    } catch (e) { return { ok: false, msg: String((e && e.message) || e) }; }
});
/* ============ 首页轮播图：数据中心\{学期}\首页图片 ============ */
var BANNER_EXTS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'];
function bannerDir(term) {
    var t = normalizeTerm(term || localTerm());
    return path.join(termDir(t), '首页图片');
}
function listBannerFiles(dir) {
    var out = [];
    try {
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.readdirSync(dir, { withFileTypes: true }).forEach(function (en) {
            if (!en.isFile()) return;
            var ext = String(en.name).split('.').pop().toLowerCase();
            if (BANNER_EXTS.indexOf(ext) < 0) return;
            var st = null;
            try { st = fs.statSync(path.join(dir, en.name)); } catch (e) { return; }
            out.push({ name: en.name, size: st.size, mtime: st.mtime ? st.mtime.toISOString() : null, dir: dir });
        });
    } catch (e) { console.warn('[首页图片] 读取失败:', e); }
    return out;
}
ipcMain.handle('native:list-banner-images', function (_evt, term) {
    var t = normalizeTerm(term || localTerm());
    var dir = bannerDir(t);
    var files = [];
    try { ensureTermFolders(t); } catch (e) {}
    files = listBannerFiles(dir);
    files.sort(function (a, b) { return String(b.mtime || '').localeCompare(String(a.mtime || '')); });
    return { dir: dir, term: t, files: files };
});

function windowStateFile() { return path.join(app.getPath('userData'), 'window-state.json'); }
function loadWindowState() {
    try {
        var s = JSON.parse(fs.readFileSync(windowStateFile(), 'utf8'));
        if (s && typeof s.width === 'number' && typeof s.height === 'number') return s;
    } catch (e) {}
    return null;
}
/* 窗口尺寸兜底：历史版本把「最大化时的整屏尺寸」写进了 window-state.json，
   于是点还原后窗口仍然占满高度（看起来上下贴边、只往左缩）。这里统一换算成
   正常窗口尺寸（上限 92% 工作区，超了就落回 86%/88% 默认）。 */
function saneWindowSize(w, h, wa) {
    var maxW = Math.max(1024, Math.round(wa.width * 0.92));
    var maxH = Math.max(640, Math.round(wa.height * 0.92));
    if (!w || w > maxW) w = Math.round(wa.width * 0.86);
    if (!h || h > maxH) h = Math.round(wa.height * 0.88);
    w = Math.max(1024, Math.min(w, wa.width));
    h = Math.max(640, Math.min(h, wa.height));
    return { w: w, h: h };
}
function saveWindowState() {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    try {
        var wa = screen.getDisplayMatching(mainWindow.getBounds()).workAreaSize;
        var b = mainWindow.getNormalBounds ? mainWindow.getNormalBounds() : mainWindow.getBounds();
        var s = saneWindowSize(b.width, b.height, wa);
        fs.writeFileSync(windowStateFile(), JSON.stringify({ width: s.w, height: s.h, x: b.x, y: b.y }));
    } catch (e) {}
}

function createWindow() {
    var waRect = screen.getPrimaryDisplay().workArea;
    var wa = screen.getPrimaryDisplay().workAreaSize;
    var saved = loadWindowState();
    var sz = saneWindowSize(saved && saved.width, saved && saved.height, wa);
    var w = sz.w, h = sz.h;
    // 居中：没有记忆坐标、或记忆坐标贴在屏幕边缘（以前还原后停在左上角）时，一律居中
    var cx = Math.round(waRect.x + (waRect.width - w) / 2);
    var cy = Math.round(waRect.y + (waRect.height - h) / 2);
    var px = saved && typeof saved.x === 'number' ? saved.x : cx;
    var py = saved && typeof saved.y === 'number' ? saved.y : cy;
    if (saved && (px <= waRect.x + 2 || py <= waRect.y + 2 ||
                  px + w >= waRect.x + waRect.width - 2 || py + h >= waRect.y + waRect.height - 2)) {
        px = cx; py = cy;
    }
    mainWindow = new BrowserWindow({
        width: w, height: h,
        x: px, y: py,
        minWidth: 1024, minHeight: 640, show: false, backgroundColor: themeBgColor(),
        title: '学校师生学籍管理系统', frame: false,
        icon: loadAppIcon(),
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            nodeIntegration: false, contextIsolation: true, sandbox: false, webSecurity: true,
            // 性能：关闭系统拼写检查（表单里多为姓名/学号/中文，不需要红色波浪线，也省掉与系统拼写服务的 IPC）；
            // 多页整页跳转时沿用 V8 代码缓存（不必等脚本"变热"再缓存），二次进入页面少一次重新编译。
            spellcheck: false,
            v8CacheOptions: 'bypassHeatCheck'
        }
    });
    mainWindow.loadFile(path.join(__dirname, '..', 'index.html'));
    // 启动即满屏：先最大化再显示，避免"先小窗再撑开"的跳动。
    // 用户点还原时落回 saved 的常规尺寸（没有就用工作区 86%/88%）。
    mainWindow.once('ready-to-show', function () {
        try { mainWindow.maximize(); } catch (e) {}
        mainWindow.show();
    });
    var timer = null;
    function schedule() { if (timer) clearTimeout(timer); timer = setTimeout(saveWindowState, 600); }
    mainWindow.on('resize', schedule);
    mainWindow.on('move', schedule);
    mainWindow.on('close', saveWindowState);
    mainWindow.on('closed', function () { mainWindow = null; });
    mainWindow.webContents.setWindowOpenHandler(function () { return { action: 'deny' }; });
    mainWindow.webContents.on('will-navigate', function (e, url) { if (url.indexOf('file://') !== 0) e.preventDefault(); });
    Menu.setApplicationMenu(null);
}

/* ===== 旧版系统标题栏（设置 / 关于应用）与系统弹窗 ===== */
// 旧版「关于应用 / 数据中心设置 / 数据恢复」由原生窗口承载；
// 这里改为在主窗口内发消息显示卡片弹层，避免无边框子窗口渲染挂起导致空白。
function openSysDialog(kind) {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('sys:dialog', kind);
}
/* ===== 自动快照（对齐旧系统「数据中心\学期\数据备份」） =====
   数据本体只存在 {数据中心}\.系统数据\backup.json，每次保存整份覆盖写。
   这里在三个时点把主数据镜像到学期目录，让「数据恢复」能直接列出并选回：
     · 每次保存      → 数据备份\数据备份.json（当前最新，随时是最后一份好数据）
     · 每天首次保存  → 历史快照\每日_YYYYMMDD.json（保留最近 14 份）
     · 退出程序      → 历史快照\退出前_YYYYMMDD-HHmmss.json（保留最近 5 份）
   只镜像「能 JSON 解析且体积合理」的文件，避免把写坏的主文件固化成快照。 */
function backupFolder() { return path.join(termDir(localTerm()), '数据备份'); }
function snapFolder() { return path.join(backupFolder(), '历史快照'); }
function pad2(n) { return ('0' + n).slice(-2); }
function dayStamp(d) { d = d || new Date(); return '' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()); }
function fullStamp(d) {
    d = d || new Date();
    return dayStamp(d) + '-' + pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds());
}
function mainBackupFile() { return path.join(systemDataDir(), 'backup.json'); }
function copyIfValid(src, dst) {
    try {
        if (!fs.existsSync(src)) return false;
        var st = fs.statSync(src);
        if (!st.isFile() || st.size < 64) return false;
        JSON.parse(fs.readFileSync(src, 'utf8'));
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        fs.copyFileSync(src, dst);
        return true;
    } catch (e) { return false; }
}
function pruneSnapshots(prefix, keep) {
    try {
        var dir = snapFolder();
        var list = fs.readdirSync(dir).filter(function (n) {
            return n.indexOf(prefix) === 0 && /\.json$/i.test(n);
        }).map(function (n) {
            var t = 0;
            try { t = fs.statSync(path.join(dir, n)).mtimeMs; } catch (e) {}
            return { n: n, t: t };
        }).sort(function (a, b) { return b.t - a.t; });
        if (list.length <= keep) return;
        list.slice(keep).forEach(function (x) {
            try { fs.unlinkSync(path.join(dir, x.n)); } catch (e) {}
        });
    } catch (e) {}
}
function mirrorBackupNow() {
    try {
        fs.mkdirSync(snapFolder(), { recursive: true });
        var src = mainBackupFile();
        if (!fs.existsSync(src)) return false;
        var st = fs.statSync(src);
        if (!st.isFile() || st.size < 64) return false;
        // 性能：原实现 copyIfValid 会对同一份 5MB 主备份读盘 + JSON.parse 两遍。
        // 这里只读一次、校验一次，再用同一份 Buffer 写镜像与每日快照，解析成本减半。
        var buf = fs.readFileSync(src);
        if (!buf || buf.length < 64) return false;
        JSON.parse(buf.toString('utf8'));
        fs.writeFileSync(path.join(backupFolder(), '数据备份.json'), buf);
        var daily = path.join(snapFolder(), '每日_' + dayStamp() + '.json');
        if (!fs.existsSync(daily)) { fs.writeFileSync(daily, buf); pruneSnapshots('每日_', 14); }
        return true;
    } catch (e) { return false; }
}
var _quitSnapDone = false;
function quitSnapshot() {
    if (_quitSnapDone) return;
    _quitSnapDone = true;
    try {
        fs.mkdirSync(snapFolder(), { recursive: true });
        if (copyIfValid(mainBackupFile(), path.join(snapFolder(), '退出前_' + fullStamp() + '.json'))) {
            pruneSnapshots('退出前_', 5);
        }
    } catch (e) {}
}

function snapshotList() {
    var out = [];
    var term = normalizeTerm(localTerm());
    var backupDir = path.join(dataCenter(), term, '数据备份');
    var cur = path.join(backupDir, '数据备份.json');
    if (fs.existsSync(cur)) out.push({ path: cur, name: path.basename(cur), kind: '当前最新' });
    var snap = path.join(backupDir, '历史快照');
    try {
        fs.readdirSync(snap).filter(function (n) { return /\.json$/i.test(n); }).forEach(function (n) {
            var full = path.join(snap, n);
            var kind = /^误删前_/.test(n) ? '误删前保护点' : /^恢复前_/.test(n) ? '恢复前存档'
                : /^退出前_/.test(n) ? '上次退出' : /^每日_/.test(n) ? '每日存档' : '自动快照';
            var st = fs.statSync(full);
            var count = '';
            try { var j = JSON.parse(fs.readFileSync(full, 'utf8')); count = String(Object.keys(j.data || j || {}).length); } catch (e) {}
            out.push({ path: full, name: n, kind: kind, size: st.size, mtime: st.mtime.toISOString(), count: count });
        });
    } catch (e) {}
    out.sort(function (a, b) { return String(b.mtime || '').localeCompare(String(a.mtime || '')); });
    return out;
}

/* 还原（取消最大化）后，若窗口贴在屏幕上下左右任一边（旧行为：停在左上角、右边留空），
   自动移到屏幕中央，做到「上下左右留边居中」。用户自己摆过的普通位置不动。 */
function centerWindowIfFlush(win) {
    if (!win || win.isDestroyed() || win.isMaximized() || win.isFullScreen()) return;
    try {
        var wa = screen.getDisplayMatching(win.getBounds()).workArea;
        var b = win.getBounds();
        var flush = b.x <= wa.x + 2 || b.y <= wa.y + 2 ||
                    b.x + b.width >= wa.x + wa.width - 2 || b.y + b.height >= wa.y + wa.height - 2;
        if (flush) win.center();
    } catch (e) {}
}
ipcMain.handle('sys:window', function (evt, act) {
    var win = BrowserWindow.fromWebContents(evt.sender) || mainWindow;
    if (!win || win.isDestroyed()) return false;
    try {
        if (act === 'min') win.minimize();
        else if (act === 'max') {
            if (win.isMaximized()) {
                win.unmaximize();
                // unmaximize 是异步的：稍后再判断并居中，否则读到的还是最大化时的 bounds
                setTimeout(function () { centerWindowIfFlush(win); }, 90);
            } else win.maximize();
        }
        else if (act === 'close') win.close();
    } catch (e) { return false; }
    return true;
});
// 窗口底色跟随主题：翻页时新页面首帧尚未绘制，露出的就是窗口背景色，
// 原来是写死的浅灰 #f5f6fa，深色主题下每次点模块都会白闪一下。
function themeBgFile() { return path.join(app.getPath('userData'), 'theme-bg.json'); }
function themeBgColor() {
    try {
        var j = JSON.parse(fs.readFileSync(themeBgFile(), 'utf8'));
        if (/^#[0-9a-fA-F]{6}$/.test(String(j.bg || ''))) return j.bg;
    } catch (e) {}
    return '#fafafa';
}
ipcMain.on('theme:bg', function (_evt, color) {
    color = String(color || '');
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) return;
    try { fs.writeFileSync(themeBgFile(), JSON.stringify({ bg: color })); } catch (e) {}
    if (mainWindow && !mainWindow.isDestroyed()) {
        try { mainWindow.setBackgroundColor(color); } catch (e) {}
    }
});
ipcMain.handle('sys:settings-menu', function (evt) {
    var win = BrowserWindow.fromWebContents(evt.sender) || mainWindow;
    Menu.buildFromTemplate([
        { label: '系统设置…', click: function () { openSysDialog('panel'); } },
        { type: 'separator' },
        { label: '数据与导出位置…', click: function () { openSysDialog('settings'); } },
        { label: '数据恢复…', click: function () { openSysDialog('restore'); } },
        { type: 'separator' },
        { label: '打开数据目录', click: function () { shell.openPath(dataCenter()); } }
    ]).popup({ window: win });
    return true;
});
ipcMain.handle('sys:open', function (_evt, kind) { openSysDialog(kind); return true; });
ipcMain.handle('sys:get-center', function () { return { center: dataCenter(), term: normalizeTerm(localTerm()) }; });
ipcMain.handle('sys:pick-folder', async function (evt) {
    var win = BrowserWindow.fromWebContents(evt.sender);
    var r = await dialog.showOpenDialog(win, { title: '选择数据中心位置', properties: ['openDirectory'], defaultPath: dataCenter() });
    return (!r.canceled && r.filePaths && r.filePaths[0]) ? r.filePaths[0] : '';
});
ipcMain.handle('sys:set-center', function (_evt, dir) {
    try {
        if (!dir || !fs.existsSync(dir)) return { ok: false, msg: '目录不存在' };
        saveConfig(dir);
        _ensuredRoots = {}; _photoLookupCache = {}; __stuPhotoMap = { mtime: -1, data: null };
        ensureTermFolders(normalizeTerm(localTerm()));
        return { ok: true, center: dataCenter() };
    } catch (e) { return { ok: false, msg: String(e.message || e) }; }
});
/* 重置前留一份命名快照：把当前 backup.json 复制到 历史快照\重置前_<时间>.json
   性能：校验解析与复制改为异步文件 IO，避免主进程同步读写 5MB+ 文件时卡住界面 */
ipcMain.handle('sys:snapshot-now', async function (_evt, prefix) {
    try {
        var cur = mainBackupFile();
        var stt = await fs.promises.stat(cur).catch(function () { return null; });
        if (!stt || !stt.isFile() || stt.size < 64) return { ok: false, msg: '主备份文件不存在或异常' };
        var text = await fs.promises.readFile(cur, 'utf8');
        JSON.parse(text);
        var dir = snapFolder();
        await fs.promises.mkdir(dir, { recursive: true });
        var tag = String(prefix || '快照').replace(/[\\/:*?"<>|]/g, '_');
        var dst = path.join(dir, tag + '_' + fullStamp() + '.json');
        await fs.promises.copyFile(cur, dst);
        return { ok: true, path: dst };
    } catch (e) {
        return { ok: false, msg: String(e && e.message || e) };
    }
});
ipcMain.handle('sys:snapshots', function () { return snapshotList(); });
// 渲染层每次成功写入 backup.json 后发这个事件：主进程负责镜像 + 每日快照。
// 性能：合并 180ms 内的连续通知，并延后到渲染响应之后再执行，避免阻塞主进程事件循环。
var _mirrorTimer = null;
function scheduleMirrorBackup() {
    if (_mirrorTimer) return;
    _mirrorTimer = setTimeout(function () {
        _mirrorTimer = null;
        try { mirrorBackupNow(); } catch (e) {}
        try { ensureStudentPhotoFolders(termDir(localTerm())); } catch (e) {}
    }, 180);
}
ipcMain.on('native:after-backup', function () {
    scheduleMirrorBackup();
});
ipcMain.handle('sys:restore', async function (_evt, file) {
    try {
        var src = String(file || '');
        var stSrc = src ? await fs.promises.stat(src).catch(function () { return null; }) : null;
        if (!stSrc || !stSrc.isFile()) return { ok: false, msg: '快照文件不存在' };
        var sys = systemDataDir();
        var cur = path.join(sys, 'backup.json');
        var snap = path.join(dataCenter(), normalizeTerm(localTerm()), '数据备份', '历史快照');
        await fs.promises.mkdir(snap, { recursive: true });
        var curExists = await fs.promises.access(cur).then(function () { return true; }).catch(function () { return false; });
        if (curExists) {
            var d = new Date(), stamp = d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2)
                + '-' + ('0' + d.getHours()).slice(-2) + ('0' + d.getMinutes()).slice(-2) + ('0' + d.getSeconds()).slice(-2);
            await fs.promises.copyFile(cur, path.join(snap, '恢复前_' + stamp + '.json'));
        }
        // 性能：5MB+ 快照的读取、校验、写回全部走异步 IO，恢复期间主进程仍可响应界面
        var text = await fs.promises.readFile(src, 'utf8');
        var obj = JSON.parse(text);
        await fs.promises.writeFile(cur, JSON.stringify(obj), 'utf8');
        mirrorBackupNow();
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.reload();
        return { ok: true };
    } catch (e) { return { ok: false, msg: String(e && e.message || e) }; }
});
ipcMain.handle('sys:open-folder', function (_evt, p) { try { return shell.openPath(p || dataCenter()); } catch (e) { return false; } });
ipcMain.handle('sys:close', function (evt) { var w = BrowserWindow.fromWebContents(evt.sender); if (w) w.close(); return true; });

/* ===== 应用内更新（对齐各子系统：检查 GitHub Release / 后台下载 / 就绪后安装） =====
   注意：UPDATE_REPO 必须与主系统实际发布的 GitHub 仓库一致；仓库未建或地址不同时，
   “检查更新”会返回网络/404 错误，不影响本机数据与其它功能。 */
var UPDATE_REPO = 'weiaijin/school-records-system';
var updateState = { state: 'idle', percent: 0, received: 0, total: 0, path: '', assetName: '', version: '', notes: '', error: '' };

function _httpGetText(rawUrl, timeoutMs, depth, headers) {
    depth = depth || 0;
    return new Promise(function (resolve, reject) {
        if (depth > 5) return reject(new Error('重定向过多'));
        var target;
        try { target = new URL(String(rawUrl)); } catch (e) { return reject(new Error('无效网址')); }
        if (target.protocol !== 'http:' && target.protocol !== 'https:') return reject(new Error('仅支持 http/https'));
        var lib = target.protocol === 'https:' ? https : http;
        var hds = { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/vnd.github+json' };
        if (headers) Object.keys(headers).forEach(function (k) { hds[k] = headers[k]; });
        var req = lib.get({
            protocol: target.protocol, hostname: target.hostname,
            port: target.port || (target.protocol === 'https:' ? 443 : 80),
            path: target.pathname + (target.search || ''), headers: hds
        }, function (res) {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                res.resume();
                var next;
                try { next = new URL(res.headers.location, target).toString(); } catch (e) { return reject(new Error('重定向地址无效')); }
                _httpGetText(next, timeoutMs, depth + 1, headers).then(resolve, reject);
                return;
            }
            var chunks = [];
            res.on('data', function (c) { chunks.push(c); });
            res.on('end', function () { resolve(Buffer.concat(chunks).toString('utf8')); });
        });
        req.setTimeout(timeoutMs || 10000, function () { req.destroy(new Error('请求超时')); });
        req.on('error', reject);
    });
}

function _downloadFile(rawUrl, dest, onProgress) {
    return new Promise(function (resolve, reject) {
        var total = 0, received = 0;
        function attempt(url, depth) {
            var t;
            try { t = new URL(String(url)); } catch (e) { return reject(e); }
            var lib = t.protocol === 'https:' ? https : http;
            var req = lib.get({
                protocol: t.protocol, hostname: t.hostname,
                port: t.port || (t.protocol === 'https:' ? 443 : 80),
                path: t.pathname + (t.search || ''), headers: { 'User-Agent': 'Mozilla/5.0' }
            }, function (res) {
                if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                    res.resume();
                    if (depth > 5) return reject(new Error('重定向过多'));
                    return attempt(res.headers.location, depth + 1);
                }
                if (res.statusCode < 200 || res.statusCode >= 300) { res.resume(); return reject(new Error('下载失败 HTTP ' + res.statusCode)); }
                total = parseInt(res.headers['content-length'] || '0', 10) || 0;
                var ws = fs.createWriteStream(dest);
                res.on('data', function (c) {
                    received += c.length;
                    if (onProgress) onProgress(received, total);
                });
                res.pipe(ws);
                ws.on('finish', function () { ws.close(function () { resolve({ path: dest, size: received }); }); });
                ws.on('error', function (e) { reject(e); });
            });
            req.setTimeout(30000, function () { req.destroy(new Error('连接超时')); });
            req.on('error', reject);
        }
        attempt(rawUrl, 0);
    });
}

function _parseVer(v) { return String(v || '').replace(/^v/i, '').trim().split(/[.\-+]/).map(function (n) { return parseInt(n, 10) || 0; }); }
function _cmpVer(a, b) {
    var x = _parseVer(a), y = _parseVer(b);
    for (var i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); }
    return 0;
}

ipcMain.handle('sys:open-external', function (_evt, url) {
    try {
        var u = String(url || '');
        if (!/^https?:\/\//i.test(u)) return false;
        return shell.openExternal(u);
    } catch (e) { return false; }
});

ipcMain.handle('sys:check-update', async function () {
    try {
        var cur = app.getVersion() || '1.0.0';
        var api = 'https://api.github.com/repos/' + UPDATE_REPO + '/releases/latest';
        var txt = await _httpGetText(api, 10000, 0, null);
        var rel = JSON.parse(txt);
        if (!rel || !rel.tag_name) return { ok: false, msg: '暂无发布版本', current: cur };
        var asset = null;
        if (rel.assets && rel.assets.length) {
            asset = rel.assets.filter(function (a) { /\.exe$/i.test(a.name); })[0] || rel.assets[0];
        }
        return {
            ok: true, hasUpdate: _cmpVer(rel.tag_name, cur) > 0, current: cur, latest: rel.tag_name,
            notes: String(rel.body || '').trim(),
            assetUrl: asset ? asset.browser_download_url : '',
            assetName: asset ? asset.name : '',
            size: asset ? asset.size : 0
        };
    } catch (e) {
        return { ok: false, msg: String(e && e.message || e), current: app.getVersion() || '1.0.0' };
    }
});

ipcMain.handle('sys:download-update', async function (_evt, assetUrl, assetName) {
    try {
        if (!assetUrl) return { ok: false, msg: '缺少下载地址' };
        var dir = path.join(app.getPath('userData'), 'downloads');
        fs.mkdirSync(dir, { recursive: true });
        try { fs.readdirSync(dir).forEach(function (f) { if (/\.exe$/i.test(f)) fs.unlinkSync(path.join(dir, f)); }); } catch (e) {}
        var safeName = String(assetName || 'update-setup.exe').replace(/[\\/:*?"<>|]/g, '_');
        var dest = path.join(dir, safeName);
        updateState = { state: 'downloading', percent: 0, received: 0, total: 0, path: dest, assetName: safeName, version: '', notes: '', error: '' };
        var win = mainWindow;
        await _downloadFile(assetUrl, dest, function (received, total) {
            updateState.received = received; updateState.total = total;
            updateState.percent = total > 0 ? Math.round(received / total * 100) : 0;
            if (win && !win.isDestroyed()) win.webContents.send('update:progress', { state: 'downloading', percent: updateState.percent, received: received, total: total, path: dest });
        });
        updateState.state = 'ready';
        if (win && !win.isDestroyed()) win.webContents.send('update:progress', { state: 'ready', percent: 100, received: updateState.total, total: updateState.total, path: dest });
        return { ok: true, path: dest, size: updateState.total };
    } catch (e) {
        updateState.state = 'error'; updateState.error = String(e && e.message || e);
        return { ok: false, msg: updateState.error };
    }
});

ipcMain.handle('sys:apply-update', function () {
    try {
        var p = updateState.path;
        if (!p || !fs.existsSync(p)) return { ok: false, msg: '更新包尚未下载完成' };
        cp.spawn(p, [], { detached: true, stdio: 'ignore' }).unref();
        app.quit();
        return { ok: true };
    } catch (e) { return { ok: false, msg: String(e && e.message || e) }; }
});

ipcMain.handle('sys:update-state', function () { return updateState; });

function createTray() {
    try {
        var img = trayIcon();
        if (img.isEmpty()) { console.warn('[托盘] 图标加载失败:', appIconPath()); return; }
        tray = new Tray(img);
        tray.setToolTip('学校师生学籍管理系统');
        tray.setContextMenu(Menu.buildFromTemplate([
            { label: '打开主界面', click: function () { if (mainWindow) { mainWindow.show(); mainWindow.focus(); } else createWindow(); } },
            { label: '打开数据目录', click: function () { shell.openPath(dataCenter()); } },
            { type: 'separator' },
            { label: '退出', click: function () { app.quit(); } }
        ]));
    } catch (e) { console.warn('[托盘] 初始化失败:', e); }
}


/* 证件照缩略图后台预热：空闲时分批把数据中心证件照生成 160px 缩略图缓存，
   避免界面首次渲染大图时卡顿（每批 40ms，批间让出 60ms）。 */
function warmPhotoThumbs() {
    setTimeout(function () {
        try {
            var root = termDir(localTerm());
            var sys = systemDataDir();
            var files = [];
            var exts = { '.jpg': 1, '.jpeg': 1, '.png': 1, '.bmp': 1, '.webp': 1 };
            function walk(d, depth) {
                if (depth > 4) return;
                var ents = [];
                try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
                ents.forEach(function (en) {
                    var full = path.join(d, en.name);
                    if (en.isDirectory()) walk(full, depth + 1);
                    else if (exts[path.extname(en.name).toLowerCase()]) files.push(full);
                });
            }
            var photoRoot = path.join(root, '证件照');
            if (fs.existsSync(photoRoot)) walk(photoRoot, 0);
            if (!files.length) return;
            var i = 0;
            function step() {
                // 每批最多占主进程 20ms、批间让出 120ms：缩略图解码是同步重活，
                // 切片过大会拖住主进程事件循环，导致渲染进程的同步 IPC（找照片/取数据路径）排队卡顿
                var end = Date.now() + 20;
                while (i < files.length && Date.now() < end) {
                    var f = files[i++];
                    try { thumbLib.thumbDataUrl(f, 160, sys); } catch (e) {}
                }
                if (i < files.length) setTimeout(step, 120);
            }
            step();
        } catch (e) {}
    }, 4000);
}

app.whenReady().then(function () {
    // 性能：先把窗口画出来（首屏不卡），再把建目录 / 缩略图预热 / 启动镜像补写这些磁盘同步活
    // 挪到窗口就绪之后执行；期间页面若需要目录（导出、找照片）会各自按需调用 ensureTermFolders，不受影响。
    createWindow();
    createTray();
    setTimeout(function () {
        try { ensureTermFolders(localTerm()); } catch (e) {}
        try { warmPhotoThumbs(); } catch (e) {}
        // 启动先补一次镜像：旧版本只写 .系统数据\backup.json，学期「数据备份」是空的
        try { mirrorBackupNow(); } catch (e) {}
    }, 900);
    app.on('activate', function () { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', function () { if (process.platform !== 'darwin') app.quit(); });
// 退出前留一份：误删/误改后能回到上一次关闭时的状态
app.on('before-quit', function () { try { quitSnapshot(); } catch (e) {} });
