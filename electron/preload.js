/** electron/preload.js  受限原生桥（含数据中心能力） */
var { contextBridge, ipcRenderer } = require('electron');
var fs = require('fs');
var path = require('path');
var https = require('https');
var http = require('http');

function projectRoot() { return path.resolve(__dirname, '..'); }
/* 数据路径查询（同步 IPC）结果缓存：路径在一次运行内不会变（切数据中心时由主进程通知清空） */
var __dpCache = {};
function dataPathsOf(term) {
    var k = String(term || '');
    if (__dpCache[k]) return __dpCache[k];
    try { __dpCache[k] = ipcRenderer.sendSync('native:get-data-paths', term) || {}; }
    catch (e) { __dpCache[k] = {}; }
    return __dpCache[k];
}
function backupPath() {
    try { return dataPathsOf('').backupFile || path.join(projectRoot(), 'backup.json'); }
    catch (e) { return path.join(projectRoot(), 'backup.json'); }
}
function safeProjectPath(relPath) {
    if (typeof relPath !== 'string' || !relPath) return null;
    var normalized = relPath.replace(/\\/g, '/');
    if (normalized.indexOf('\0') >= 0 || normalized.indexOf('..') >= 0) return null;
    if (/^[a-zA-Z]:/.test(normalized) || normalized.charAt(0) === '/') return null;
    var abs = path.resolve(projectRoot(), normalized);
    if (abs.indexOf(projectRoot()) !== 0) return null;
    return abs;
}
function isBackupFile(p) {
    try {
        var abs = path.resolve(String(p));
        var dir = path.dirname(path.resolve(backupPath()));
        if (abs.indexOf(dir + path.sep) !== 0) return false;
        var n = path.basename(abs);
        // backup.json 主备份 + backup-blobs.json 附件旁路包，均限制在 .系统数据 目录内
        return n === 'backup.json' || n === 'backup-blobs.json';
    } catch (e) { return false; }
}
function backupDir() { try { return path.dirname(path.resolve(backupPath())); } catch (e) { return ''; } }
var MIME = { png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', gif:'image/gif', webp:'image/webp', bmp:'image/bmp' };
var __photoCache = {};   /* 证件照 dataURL 缓存：列表里反复渲染同一张图不重复读盘 */
var __thumbCache = {};   /* 缩略图缓存（仅用于界面显示） */
var thumbLib = require('./photo-thumb');
function httpGetText(rawUrl, timeoutMs, depth) {
    depth = depth || 0;
    return new Promise(function (resolve, reject) {
        if (depth > 3) return reject(new Error('重定向过多'));
        var target;
        try { target = new URL(String(rawUrl)); } catch (e) { return reject(new Error('无效网址')); }
        if (target.protocol !== 'http:' && target.protocol !== 'https:') return reject(new Error('仅支持 http/https'));
        var lib = target.protocol === 'https:' ? https : http;
        var req = lib.get({
            protocol: target.protocol, hostname: target.hostname, port: target.port || (target.protocol === 'https:' ? 443 : 80),
            path: target.pathname + (target.search || ''),
            headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'zh-CN,zh;q=0.9' }
        }, function (res) {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                res.resume();
                var next;
                try { next = new URL(res.headers.location, target).toString(); } catch (e) { return reject(new Error('重定向地址无效')); }
                httpGetText(next, timeoutMs, depth + 1).then(resolve, reject);
                return;
            }
            var chunks = [];
            res.on('data', function (c) { chunks.push(c); });
            res.on('end', function () { resolve(Buffer.concat(chunks).toString('utf8')); });
        });
        req.setTimeout(timeoutMs || 5000, function () { req.destroy(new Error('请求超时')); });
        req.on('error', reject);
    });
}

contextBridge.exposeInMainWorld('NativeBridge', {
    isElectron: true,
    saveFile: function (fileName, arrayBuffer) { return ipcRenderer.invoke('native:save-file', fileName, arrayBuffer); },
    /** 另存为：默认目录落在 数据中心\当前学期\{project}\，用户仍可改到其它位置；返回 { ok, path } */
    saveFileAs: function (fileName, arrayBuffer, project) { return ipcRenderer.invoke('native:save-file-as', fileName, arrayBuffer, project); },
    readImageDataUrl: function (relPath) {
        try {
            var abs = safeProjectPath(relPath);
            if (!abs || !fs.existsSync(abs)) return '';
            var ext = path.extname(abs).slice(1).toLowerCase();
            return 'data:' + (MIME[ext] || ('image/' + ext)) + ';base64,' + fs.readFileSync(abs).toString('base64');
        } catch (e) { return ''; }
    },
    /** 证件照：数据中心按姓名自动查找，命中返回 dataURL（找不到返回空串） */
    findPhoto: function (kind, name, term) {
        try {
            var key = String(kind || '') + '|' + String(name || '') + '|' + String(term || '');
            if (Object.prototype.hasOwnProperty.call(__photoCache, key)) return __photoCache[key];
            var abs = ipcRenderer.sendSync('native:find-photo', kind, name, term);
            var url = '';
            if (abs && fs.existsSync(abs)) {
                var ext = path.extname(abs).slice(1).toLowerCase();
                url = 'data:' + (MIME[ext] || ('image/' + ext)) + ';base64,' + fs.readFileSync(abs).toString('base64');
            }
            __photoCache[key] = url;
            return url;
        } catch (e) { return ''; }
    },
    /** 证件照缩略图（界面头像用）：等比缩小+EXIF转正，避免大图塞进 DOM */
    findPhotoThumb: function (kind, name, term, size) {
        try {
            size = size || 160;
            var key = String(size) + '|' + String(kind || '') + '|' + String(name || '') + '|' + String(term || '');
            if (Object.prototype.hasOwnProperty.call(__thumbCache, key)) return __thumbCache[key];
            var abs = ipcRenderer.sendSync('native:find-photo', kind, name, term);
            var sys = dataPathsOf(term).systemData || '';
            var url = (abs && fs.existsSync(abs)) ? thumbLib.thumbDataUrl(abs, size, sys) : '';
            // 未命中（无照片）也缓存空串：否则列表中每个占位头像都会重复两次同步 IPC + 磁盘探测
            __thumbCache[key] = url;
            return url;
        } catch (e) { return ''; }
    },
    photoDir: function (term, kind) {
        try { return dataPathsOf(term).termDir || ''; } catch (e) { return ''; }
    },
    getBackupPath: backupPath,
    getBackupDir: backupDir,
    readTextFile: function (filePath) {
        try { if (!isBackupFile(filePath) || !fs.existsSync(filePath)) return null; return fs.readFileSync(filePath, 'utf8'); }
        catch (e) { return null; }
    },
    writeTextFile: function (filePath, text) {
        try {
            if (!isBackupFile(filePath)) return false;
            fs.writeFileSync(filePath, String(text), 'utf8');
            // 主备份写成功后通知主进程镜像到「数据中心\学期\数据备份」并生成每日快照
            if (path.basename(String(filePath)) === 'backup.json') {
                try { ipcRenderer.send('native:after-backup'); } catch (e) {}
            }
            return true;
        }
        catch (e) { return false; }
    },
    fileInfo: function (filePath) {
        try {
            if (!isBackupFile(filePath) || !fs.existsSync(filePath)) return { exists:false, size:0, mtime:null };
            var st = fs.statSync(filePath);
            return { exists:true, size:st.size, mtime:st.mtime ? st.mtime.toISOString() : null };
        } catch (e) { return { exists:false, size:0, mtime:null }; }
    },
    httpGet: function (url, timeoutMs) { return httpGetText(url, timeoutMs, 0); },
    /** 列出「数据中心\{学期}\首页图片」的图片清单：{dir, files:[{name,size,mtime,dir}]}，按时间新→旧 */
    listBannerImages: function (term) {
        return ipcRenderer.invoke('native:list-banner-images', term);
    },

    /** 按文件名返回首页图片的 file:// 地址（不再转 base64，避免几 MB 图片把首屏撑爆）
     *  allowedDir 必须落在数据中心内，防目录穿越；stamp 仅用于换图后刷新缓存 */
    readBannerImage: function (name, allowedDir, stamp) {
        try {
            var safe = String(name || '').replace(/[\\/:*?"<>|]/g, '_');
            if (!safe) return '';
            var absDir = String(allowedDir || '');
            var center = String(dataPathsOf('').dataCenter || '');
            if (!absDir || !center) return '';
            var abs = path.resolve(absDir);
            var base = path.resolve(center);
            if (abs !== base && abs.indexOf(base + path.sep) !== 0) return '';
            var f = path.join(abs, safe);
            if (!fs.existsSync(f) || !fs.statSync(f).isFile()) return '';
            var url = 'file:///' + f.replace(/\\/g, '/').split('/').map(function (seg, i) {
                return i === 0 ? seg : encodeURIComponent(seg);
            }).join('/');
            var q = String(stamp || '');
            if (q) url += '#' + encodeURIComponent(q);
            return url;
        } catch (e) { return ''; }
    },
    getDataPaths: function (term) { return dataPathsOf(term); },
    ensureTermFolders: function (term) { return ipcRenderer.invoke('native:ensure-term-folders', term); },
    openDataDir: function () { return ipcRenderer.invoke('native:open-data-dir'); },
    showItemInFolder: function (p) { return ipcRenderer.invoke('native:show-item', p); },
    openFile: function (p) { return ipcRenderer.invoke('native:open-file', p); },
    saveExport: function (fileName, arrayBuffer, moduleKey) { return ipcRenderer.invoke('native:save-export', fileName, arrayBuffer, moduleKey); },
    /** 数据包导出：静默写入 数据中心\当前学期\数据包\（子系统包写 \子系统数据包\），返回 { ok, path } */
    savePackage: function (fileName, arrayBuffer, subdir) { return ipcRenderer.invoke('native:save-package', fileName, arrayBuffer, subdir); },
    removeFile: function (p) {
        try {
            if (!p) return false;
            var bp = dataPathsOf('').backupFile || '';
            if (!bp) return false;
            var allowedDir = path.dirname(path.resolve(bp));
            var abs = path.resolve(String(p));
            if (abs.indexOf(allowedDir + path.sep) !== 0) return false;
            if (fs.existsSync(abs)) fs.unlinkSync(abs);
            return true;
        } catch (e) { return false; }
    },
    // 旧版系统标题栏（设置 / 关于应用）能力
    winControl: function (act) { return ipcRenderer.invoke('sys:window', act); },
    settingsMenu: function () { return ipcRenderer.invoke('sys:settings-menu'); },
    openSys: function (kind) { return ipcRenderer.invoke('sys:open', kind); },
    getCenter: function () { return ipcRenderer.invoke('sys:get-center'); },
    pickFolder: function () { return ipcRenderer.invoke('sys:pick-folder'); },
    setCenter: function (dir) { return ipcRenderer.invoke('sys:set-center', dir); },
    snapshotNow: function (prefix) {
        try { return ipcRenderer.invoke('sys:snapshot-now', prefix); }
        catch (e) { return Promise.resolve({ ok: false, msg: String(e && e.message || e) }); }
    },
    snapshots: function () { return ipcRenderer.invoke('sys:snapshots'); },
    restore: function (file) { return ipcRenderer.invoke('sys:restore', file); },
    openFolder: function (p) { return ipcRenderer.invoke('sys:open-folder', p); },
    onSysDialog: function (cb) { ipcRenderer.on('sys:dialog', function (_e, kind) { cb(kind); }); },
    openExternal: function (url) { return ipcRenderer.invoke('sys:open-external', url); },
    /** 检查 GitHub Release 是否有新版本，返回 { ok, hasUpdate, current, latest, notes, assetUrl, assetName, size } */
    checkUpdate: function () { return ipcRenderer.invoke('sys:check-update'); },
    /** 后台下载更新包；进度经 onUpdateProgress 回调推送 { state, percent, received, total, path } */
    downloadUpdate: function (assetUrl, assetName) { return ipcRenderer.invoke('sys:download-update', assetUrl, assetName); },
    applyUpdate: function () { return ipcRenderer.invoke('sys:apply-update'); },
    updateState: function () { return ipcRenderer.invoke('sys:update-state'); },
    onUpdateProgress: function (cb) { ipcRenderer.on('update:progress', function (_e, p) { cb(p); }); },
    // 「设置」菜单里的「系统设置…」：主进程通知渲染进程跳转
    onSysNav: function (cb) { ipcRenderer.on('sys:navigate', function (_e, page) { cb(page); }); },
    // 让窗口底色跟随当前主题，翻页不留白闪
    setThemeBg: function (color) { try { ipcRenderer.send('theme:bg', color); } catch (e) { } }
});
