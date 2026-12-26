/**
 * ===================================================================
 * ai-report.js  AI校助 · 学期总结汇报一键生成
 * ===================================================================
 * 功能：
 *   1. 自动汇总当前学期全部关键数据（师生/班级/成绩/德育/奖励/课程/
 *      综合收费/伙食费/收支/校产/档案/校园超市），生成结构化学校工作总结汇报文稿
 *   2. 联网检索学校总结汇报类公文的官方规范与格式要求
 *      （GB/T 9704—2012《党政机关公文格式》、学校工作总结通用写法），
 *      自动核实并应用排版规范；离线时使用内置规范基线，功能不受影响
 *   3. 按公文规范导出 Word（.docx）文档并保存到本地
 *
 * 运行环境：
 *   - Electron 桌面端：渲染进程直接使用 Node https 联网（无跨域限制）
 *   - 普通浏览器：fetch 直连失败后自动切换公共 CORS 代理
 *
 * 依赖：docx UMD 库（assets/lib/docx.index.umd.js）、common.js（SJ）
 * ===================================================================
 */
(function (global) {
    'use strict';

    var SJ = global.SJ || {};

    var docxLib = (typeof require === 'function') ? (function () {
        try { return require('docx'); } catch (e) { return global.docx; }
    })() : global.docx;

    function D(name) {
        if (!docxLib) return undefined;
        return docxLib[name];
    }

    /* =============================================================
     * 通用小工具
     * ============================================================= */
    function pad2(n) { n = parseInt(n, 10); return isNaN(n) ? '' : (n < 10 ? '0' + n : '' + n); }
    function round2(v) { var n = Math.round((parseFloat(v) || 0) * 100) / 100; return n; }
    function money(v) { return round2(v).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
    function n0(v) { return (parseInt(v, 10) || 0); }
    function pct(part, total) {
        if (!total) return '0%';
        var v = Math.round(part / total * 1000) / 10;
        // 未收齐却因四舍五入显示为 100% 时，改用两位小数并向下取整，避免与「尚欠…元」自相矛盾；
        // 其余情形一律维持原来的一位小数口径，不影响其他模块的数字。
        if (v >= 100 && part < total) return String(Math.floor(part / total * 10000) / 100) + '%';
        return v + '%';
    }
    function todayCN() {
        var d = new Date();
        return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日';
    }
    function todayKey() {
        var d = new Date();
        return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate());
    }
    function safeArr(v) { return Array.isArray(v) ? v : []; }
    function decodeEntities(s) {
        return String(s == null ? '' : s)
            .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x27;/g, "'")
            .replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, function (_, c) { return String.fromCharCode(parseInt(c, 10)); });
    }
    function stripHtml(html) {
        return decodeEntities(String(html || '').replace(/<script[\s\S]*?<\/script>/gi, '')
            .replace(/<style[\s\S]*?<\/style>/gi, '')
            .replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    }
    function hostOf(url) {
        try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return ''; }
    }
    // "2025-2026第一学期" → {year, index, display, span}
    function parseTerm(term) {
        var m = /^(\d+)-\d+(?:学年(?:度)?)?第([一二12])学期$/.exec(String(term || ''));
        if (!m) return { raw: term, display: term, span: '' };
        var y = parseInt(m[1], 10);
        var which = m[2] === '一' || m[2] === '1' ? 1 : 2;
        return {
            raw: term,
            year: y,
            index: which,
            display: y + '-' + (y + 1) + '学年第' + (which === 1 ? '一' : '二') + '学期',
            span: which === 1 ? (y + '年9月至' + (y + 1) + '年1月') : (y + '年2月至' + y + '年7月')
        };
    }

    /* =============================================================
     * 一、公文规范：内置基线（依据 GB/T 9704—2012 等公开规定）
     * ============================================================= */
    var NORM_BASELINE = [
        { id: 'paper',     group: '版面纸张', text: '公文用纸采用 A4 型纸（210mm×297mm）；页边距为上37mm、下35mm、左28mm、右26mm，版心156mm×225mm' },
        { id: 'fontsize',  group: '版面纸张', text: '公文格式各要素一般用3号仿宋体字；一般每面排22行、每行排28个字，并撑满版心' },
        { id: 'title',     group: '标题要求', text: '标题一般用2号小标宋体字，居中排布；本机无小标宋字体时以宋体加粗呈现' },
        { id: 'body',      group: '正文要求', text: '正文用3号仿宋体字，每个自然段首行缩进2字符，回行顶格' },
        { id: 'h1',        group: '层次序数', text: '结构层次第一层序数用“一、”标注，一般用黑体3号字' },
        { id: 'h2',        group: '层次序数', text: '第二层序数用“（一）”标注，一般用楷体3号字' },
        { id: 'h3',        group: '层次序数', text: '第三层、第四层序数分别用“1.”“（1）”标注，用仿宋3号字' },
        { id: 'date',      group: '落款要求', text: '成文日期用阿拉伯数字将年、月、日标全；发文单位署名与成文日期居右排布' },
        { id: 'structure', group: '内容结构', text: '总结汇报正文一般包含：基本情况概述、主要工作与成效、存在的问题与不足、今后努力方向四大部分' },
        { id: 'data',      group: '内容结构', text: '总结汇报应数据准确、情况真实、重点突出；成绩与问题相对应，语言简明、庄重、平实' }
    ];

    // 联网检索结果 → 规范核实的关键词规则
    var NORM_CHECKS = [
        { id: 'paper',    patterns: [/A4/i, /210\s*mm/i, /天头[\s（()]*上白边[\s）)]*37/] },
        { id: 'fontsize', patterns: [/22\s*行/, /每行\s*28\s*个字/] },
        { id: 'title',    patterns: [/2\s*号小标宋|二号小标宋/] },
        { id: 'body',     patterns: [/3\s*号仿宋|三号仿宋/] },
        { id: 'h1',       patterns: [/第一层[^\n。；]{0,24}黑体|黑体[^\n。；]{0,24}第一层|“一、”[^\n。；]{0,16}黑体/] },
        { id: 'h2',       patterns: [/第二层[^\n。；]{0,24}楷体|楷体[^\n。；]{0,24}第二层|“（一）”[^\n。；]{0,16}楷体/] },
        { id: 'h3',       patterns: [/第三层[^\n。；]{0,24}仿宋|“1[.．]”[^\n。；]{0,16}仿宋/] },
        { id: 'date',     patterns: [/成文日期[^\n。；]{0,30}阿拉伯数字/] },
        { id: 'structure', patterns: [/主要工作[^\n。；]{0,12}(成绩|成效)|工作总结[^\n。；]{0,20}(结构|写法|格式)/] },
        { id: 'data',     patterns: [/存在的问题|不足|今后(的)?(努力方向|工作打算)/] }
    ];

    var SEARCH_QUERIES = [
        'GB/T 9704-2012 党政机关公文格式 标题 正文字号 字体 页边距 22行 28字',
        '学校工作总结汇报 写作格式规范 基本情况 主要工作 存在问题 今后努力方向'
    ];

    var NORM_CACHE_KEY = 'sj_ai_norm_cache_v1';
    var NORM_CACHE_TTL = 24 * 3600 * 1000;

    function readNormCache() {
        try {
            var raw = SJ.Store ? SJ.Store.get(NORM_CACHE_KEY) : global.localStorage.getItem(NORM_CACHE_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch (e) { return null; }
    }
    function writeNormCache(obj) {
        try {
            if (SJ.Store) SJ.Store.set(NORM_CACHE_KEY, JSON.stringify(obj));
            else global.localStorage.setItem(NORM_CACHE_KEY, JSON.stringify(obj));
        } catch (e) { /* 配额不足时忽略 */ }
    }

    /* =============================================================
     * 二、联网检索（Electron 走 Node；浏览器走 fetch + CORS 代理）
     * ============================================================= */
    function nodeHttpGet(url, timeoutMs, depth) {
        depth = depth || 0;
        return new Promise(function (resolve, reject) {
            try {
                var lib = url.indexOf('https:') === 0 ? require('https') : require('http');
                var u = new URL(url);
                var req = lib.get({
                    protocol: u.protocol, hostname: u.hostname, port: u.port || (u.protocol === 'https:' ? 443 : 80),
                    path: u.pathname + (u.search || ''),
                    headers: {
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                        'Accept-Language': 'zh-CN,zh;q=0.9'
                    }
                }, function (res) {
                    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && depth < 4) {
                        res.resume();
                        resolve(nodeHttpGet(new URL(res.headers.location, url).href, timeoutMs, depth + 1));
                        return;
                    }
                    if (res.statusCode !== 200) { res.resume(); reject(new Error('HTTP ' + res.statusCode)); return; }
                    var chunks = [];
                    res.on('data', function (c) { chunks.push(c); });
                    res.on('end', function () {
                        resolve(Buffer.concat(chunks).toString('utf8'));
                    });
                });
                req.on('error', reject);
                req.setTimeout(timeoutMs || 5000, function () { req.destroy(new Error('请求超时')); });
            } catch (e) { reject(e); }
        });
    }

    function fetchAsText(url, timeoutMs) {
        if (SJ.ENV && SJ.ENV.isElectron && global.NativeBridge && typeof global.NativeBridge.httpGet === 'function') {
            return global.NativeBridge.httpGet(url, timeoutMs || 10000);
        }
        if (SJ.ENV && SJ.ENV.isElectron && typeof require === 'function') {
            return nodeHttpGet(url, timeoutMs || 10000);
        }
        return new Promise(function (resolve, reject) {
            if (typeof fetch !== 'function') { reject(new Error('当前环境不支持联网检索')); return; }
            var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
            var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeoutMs || 5000) : null;
            fetch(url, { signal: ctrl ? ctrl.signal : undefined, headers: { 'Accept-Language': 'zh-CN,zh;q=0.9' } })
                .then(function (r) {
                    if (timer) clearTimeout(timer);
                    if (!r.ok) throw new Error('HTTP ' + r.status);
                    return r.text();
                })
                .then(resolve, function (err) {
                    if (timer) clearTimeout(timer);
                    reject(err);
                });
        });
    }

    // 浏览器跨域代理候选
    function proxyUrls(target) {
        var enc = encodeURIComponent(target);
        return [
            'https://api.allorigins.win/raw?url=' + enc,
            'https://api.codetabs.com/v1/proxy/?quest=' + enc,
            'https://corsproxy.io/?url=' + enc,
            'https://thingproxy.freeboard.io/fetch/' + target
        ];
    }

    function firstResolved(tasks) {
        return new Promise(function (resolve, reject) {
            var lastErr, pending = tasks.length;
            if (!pending) { reject(new Error('无可用通道')); return; }
            tasks.forEach(function (fn) {
                fn().then(resolve, function (err) {
                    lastErr = err;
                    if (--pending === 0) reject(lastErr || new Error('全部通道失败'));
                });
            });
        });
    }

    function viaProxy(targetUrl) {
        // 直连失败后，并行尝试各公共代理（任一成功即用，9秒）
        return fetchAsText(targetUrl, 4000).catch(function () {
            return firstResolved(proxyUrls(targetUrl).map(function (u) {
                return function () { return fetchAsText(u, 9000); };
            }));
        });
    }

    function fetchSearchPage(targetUrl, timeoutMs) {
        var isElectron = !!(SJ.ENV && SJ.ENV.isElectron && typeof require === 'function');
        var chain = Promise.reject(new Error('init'));
        if (isElectron) {
            // Electron：优先 Node 直连（无 CORS 限制）
            chain = chain.catch(function () { return nodeHttpGet(targetUrl, timeoutMs || 9000); });
        }
        // 直连失败（DNS/被墙/CORS）时，统一回退到浏览器 fetch + 公共代理通道
        return chain.catch(function () { return viaProxy(targetUrl); });
    }

    /* ---------- 搜索结果页解析 ---------- */
    function parseBing(html) {
        var out = [];
        var re = /<li[^>]+class="[^"]*b_algo[^"]*"[^>]*>([\s\S]*?)<\/li>/g;
        var m;
        while ((m = re.exec(html)) && out.length < 8) {
            var block = m[1];
            var am = /<h2[^>]*>\s*<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(block);
            if (!am) continue;
            var url = decodeEntities(am[1]);
            if (/^javascript:|^\/(?!\/)/.test(url)) continue;
            if (url.indexOf('//') === 0) url = 'https:' + url;
            var sm = /<p[^>]*class="[^"]*b_(?:lineclamp[^"]*|paractl|_algoSlug)[^"]*"[^>]*>([\s\S]*?)<\/p>/i.exec(block)
                || /<div[^>]+class="b_caption"[^>]*>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i.exec(block);
            out.push({
                title: stripHtml(am[2]),
                url: url,
                snippet: sm ? stripHtml(sm[1]) : ''
            });
        }
        return out;
    }

    function parseDdg(html) {
        var out = [];
        var re = /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:<a[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>|<div[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/div>)/g;
        var m;
        while ((m = re.exec(html)) && out.length < 8) {
            var rawUrl = decodeEntities(m[1]);
            var uddg = /[?&]uddg=([^&]+)/.exec(rawUrl);
            var url = uddg ? decodeURIComponent(uddg[1]) : rawUrl;
            if (url.indexOf('//') === 0) url = 'https:' + url;
            out.push({
                title: stripHtml(m[2]),
                url: url,
                snippet: stripHtml(m[3] || m[4] || '')
            });
        }
        return out;
    }

    function parseSearchResults(html) {
        var items = parseBing(html);
        if (!items.length) items = parseDdg(html);
        // 去重
        var seen = {}, uniq = [];
        items.forEach(function (it) {
            if (!it.url || seen[it.url]) return;
            seen[it.url] = 1;
            uniq.push(it);
        });
        return uniq;
    }

    /**
     * 联网检索公文规范
     * @returns Promise<{online, engine, queriedAt, sources, verified, rules}>
     */
    function searchNormsOnline(onLog) {
        function log(msg) { if (typeof onLog === 'function') { try { onLog(msg); } catch (e) {} } }

        var allItems = [];
        var engineUsed = '';

        var q1 = 'https://www.bing.com/search?q=' + encodeURIComponent(SEARCH_QUERIES[0]) + '&setlang=zh-CN&mkt=zh-CN';
        var q2 = 'https://html.duckduckgo.com/html/?q=' + encodeURIComponent(SEARCH_QUERIES[0]);
        var q3 = 'https://www.bing.com/search?q=' + encodeURIComponent(SEARCH_QUERIES[1]) + '&setlang=zh-CN&mkt=zh-CN';
        var q4 = 'https://html.duckduckgo.com/html/?q=' + encodeURIComponent(SEARCH_QUERIES[1]);

        function hit(url, label, tag) {
            log('正在联网检索' + label + '…');
            return fetchSearchPage(url, 11000).then(function (html) {
                var items = parseSearchResults(html);
                if (items.length) {
                    if (!engineUsed) engineUsed = tag;
                    items.forEach(function (it) {
                        if (!allItems.some(function (x) { return x.url === it.url; })) allItems.push(it);
                    });
                }
                return items.length;
            });
        }

        function finalize(items) {
            var pool = '';
            (items || []).forEach(function (it, idx) {
                pool += '\n【来源' + (idx + 1) + '】' + it.title + '\n' + it.snippet + '\n' + (it.fullText || '');
            });
            var verified = {};
            NORM_CHECKS.forEach(function (chk) {
                for (var i = 0; i < chk.patterns.length; i++) {
                    if (chk.patterns[i].test(pool)) {
                        verified[chk.id] = true;
                        break;
                    }
                }
            });
            return {
                online: (items && items.length > 0),
                engine: engineUsed || ((SJ.ENV && SJ.ENV.isElectron) ? '网络直连' : 'CORS代理'),
                queriedAt: Date.now(),
                sources: (items || []).slice(0, 8).map(function (it) {
                    return { title: it.title, url: it.url, snippet: it.snippet, host: hostOf(it.url) };
                }),
                verified: verified
            };
        }

        var chain = hit(q1, 'Bing：党政机关公文格式国家标准', 'Bing')
            .catch(function () { return 0; })
            .then(function (n1) {
                if (n1 > 0 && allItems.length >= 5) return allItems.length;
                return hit(q2, 'DuckDuckGo：公文格式规范', 'DuckDuckGo').catch(function () { return 0; });
            })
            .then(function () {
                if (allItems.length >= 6) return allItems.length;
                return hit(q3, 'Bing：学校工作总结写作规范', 'Bing').catch(function () { return 0; });
            })
            .then(function () {
                if (allItems.length >= 6) return allItems.length;
                return hit(q4, 'DuckDuckGo：学校总结汇报写法', 'DuckDuckGo').catch(function () { return 0; });
            })
            .then(function () {
                if (!allItems.length) return [];
                // 优先抓取 1 条政府/高校官方来源正文，增强核实依据（仅 Electron，6秒超时，失败不影响结果）
                var prefer = allItems.filter(function (it) {
                    return /\.gov\.cn|gov\.|edu\.cn|\.edu\./i.test(it.url) && /公文|格式|总结|规范/.test(it.title + it.snippet);
                })[0] || allItems[0];
                if (!(SJ.ENV && SJ.ENV.isElectron && typeof require === 'function')) return allItems;
                log('正在查阅官方来源原文：' + (prefer.title || hostOf(prefer.url)).slice(0, 24) + '…');
                return fetchAsText(prefer.url, 6500).then(function (html) {
                    var text = stripHtml(html).slice(0, 60000);
                    allItems.forEach(function (it) { if (it.url === prefer.url) it.fullText = text; });
                    return allItems;
                }).catch(function () { return allItems; });
            })
            .then(function (items) { return finalize(items || []); });

        // 整体超时兜底：Electron 12 秒、浏览器 20 秒；超时后用已得结果，无结果则回退离线基线
        var isElectron = !!(SJ.ENV && SJ.ENV.isElectron && typeof require === 'function');
        var deadlineMs = isElectron ? 12000 : 20000;
        var deadline = new Promise(function (resolve, reject) {
            setTimeout(function () {
                if (allItems.length) {
                    log('部分检索通道较慢，已用先行返回的结果完成规范核实');
                    resolve(finalize(allItems));
                } else {
                    reject(new Error('网络检索超时（' + Math.round(deadlineMs / 1000) + '秒内未返回），已启用内置规范基线'));
                }
            }, deadlineMs);
        });
        return Promise.race([chain, deadline]);
    }

    /**
     * 获取规范（带缓存）：force=true 强制重新检索；网络失败时回退内置基线
     */
    function ensureNorms(force, onLog) {
        if (!force) {
            var cached = readNormCache();
            if (cached && cached.online && (Date.now() - (cached.queriedAt || 0) < NORM_CACHE_TTL)) {
                return Promise.resolve(cached);
            }
        }
        return searchNormsOnline(onLog).then(function (res) {
            var normInfo = {
                online: !!(res && res.online && res.sources && res.sources.length),
                engine: res.engine,
                queriedAt: res.queriedAt,
                sources: res.sources,
                verified: res.verified || {},
                rules: NORM_BASELINE.map(function (r) {
                    var copy = { id: r.id, group: r.group, text: r.text, verified: !!res.verified[r.id] };
                    if (copy.verified) {
                        var src = pickSourceFor(r.id, res.sources);
                        if (src) copy.sourceTitle = src.title;
                    }
                    return copy;
                })
            };
            if (res.sources && res.sources.length) writeNormCache(normInfo);
            return normInfo;
        }).catch(function (err) {
            return {
                online: false,
                engine: '离线基线',
                queriedAt: Date.now(),
                sources: [],
                verified: {},
                error: (err && err.message) || '网络不可用',
                rules: NORM_BASELINE.map(function (r) { return { id: r.id, group: r.group, text: r.text, verified: false }; })
            };
        });
    }

    function pickSourceFor(ruleId, sources) {
        var kw = {
            title: '公文', paper: '公文', fontsize: '公文', body: '公文',
            h1: '公文', h2: '公文', h3: '公文', date: '公文',
            structure: '总结', data: '总结'
        }[ruleId] || '';
        return (sources || []).filter(function (s) { return s.title.indexOf(kw) >= 0; })[0] || sources[0] || null;
    }

    function offlineNorms() {
        return {
            online: false, engine: '内置基线', queriedAt: Date.now(),
            sources: [], verified: {},
            rules: NORM_BASELINE.map(function (r) { return { id: r.id, group: r.group, text: r.text, verified: false }; })
        };
    }

    /* =============================================================
     * 三、学期数据汇总
     * ============================================================= */
    var FEE_ITEMS = [
        { key: 'jiaobao', name: '报名费' }, { key: 'xuefei', name: '学费' },
        { key: 'jiedu', name: '借读费' }, { key: 'jiaocai', name: '教材费' },
        { key: 'xueza', name: '学杂费' }, { key: 'xiaofu', name: '校服费' },
        { key: 'tushu', name: '图书借阅费' }, { key: 'zhuxiao', name: '住校费' }
    ];

    function collectTermData(term, opts) {
        opts = opts || {};
        var rangeType = opts.rangeType || 'term';
        var selectedMonths = opts.selectedMonths || [];
        var isMonthRange = (rangeType === 'month' && selectedMonths.length > 0);
        // 月份过滤辅助：检查记录是否在选中月份范围内
        function inMonthRange(dateStr) {
            if (!isMonthRange || !dateStr) return true;
            var d = new Date(dateStr);
            if (isNaN(d.getTime())) return true;
            var ym = d.getFullYear() + '-' + (d.getMonth() + 1);
            return selectedMonths.indexOf(ym) >= 0;
        }
        function inMonthRangeByMonth(monthNum, year) {
            if (!isMonthRange) return true;
            var m = parseInt(monthNum, 10);
            if (isNaN(m)) return true;
            var y = year || parseInt(String(term).split('-')[0], 10);
            // 第一学期跨年：9~12 月属学年起始年，1 月属次年，与 ai-assistant.html 月份选项（2027-1）保持一致
            if (!year && m === 1 && String(term).indexOf('第一学期') >= 0) y = y + 1;
            var ym = y + '-' + m;
            return selectedMonths.indexOf(ym) >= 0;
        }
        var KEYS = SJ.KEYS;
        var grades   = SJ.Dao.listByTerm(KEYS.GRADES, term);
        var classes  = SJ.Dao.listByTerm(KEYS.CLASSES, term);
        var students = SJ.Dao.listByTerm(KEYS.STUDENTS, term);
        var teachers = SJ.Dao.listByTerm(KEYS.TEACHERS, term);
        var subjectsAll = SJ.Dao.list(KEYS.SUBJECTS) || [];
        var fullScoreMap = {};
        subjectsAll.forEach(function (s) { fullScoreMap[s.name] = parseFloat(s.fullScore) || 100; });

        var data = { term: term, termInfo: parseTerm(term), school: SJ.SCHOOL || {} };

        /* ---------- 学生 ---------- */
        // 招收学生 = 学生名册总人数（含本学期已退学/异动者，体现学期初招收规模）
        // 在校学生 = 招收学生 - 退学/异动人数（已离校的不计入在校规模）
        // 以下所有学生统计（男女、身份构成、住宿构成、年级班级分布）均基于在校学生
        var dropoutStudents = students.filter(function (s) { return !!s.dropout; });
        var dropoutTotal = dropoutStudents.length;
        var dropoutMale = dropoutStudents.filter(function (s) { return s.gender === '男'; }).length;
        var dropoutFemale = dropoutStudents.filter(function (s) { return s.gender === '女'; }).length;
        var activeStudents = students.filter(function (s) { return !s.dropout; }); // 在校学生

        var male = activeStudents.filter(function (s) { return s.gender === '男'; }).length;
        var female = activeStudents.filter(function (s) { return s.gender === '女'; }).length;
        var groups = { total: 0, male: 0, female: 0 };
        try { groups = SJ.Utils.computeStudentRosterStats(activeStudents); } catch (e) { groups = null; }
        // 补回退学人数到 groups.dropout（computeStudentRosterStats 入参已排除退学，该组会归零）
        if (groups) {
            groups.dropout = { total: dropoutTotal, male: dropoutMale, female: dropoutFemale };
        }

        // 年级/班级分布（基于在校学生）
        var gradeRows = grades.map(function (g) {
            var gClasses = classes.filter(function (c) { return c.gradeId === g.id; });
            var gStu = activeStudents.filter(function (s) { return s.gradeId === g.id; });
            return {
                gradeName: g.name,
                classCount: gClasses.length,
                studentCount: gStu.length,
                male: gStu.filter(function (s) { return s.gender === '男'; }).length,
                female: gStu.filter(function (s) { return s.gender === '女'; }).length
            };
        }).filter(function (r) { return r.studentCount > 0 || r.classCount > 0; })
            .sort(function (a, b) { return SJ.Utils.gradeOrderByName(a.gradeName) - SJ.Utils.gradeOrderByName(b.gradeName); });

        var classRows = classes.map(function (c) {
            var gObj = grades.filter(function (g) { return g.id === c.gradeId; })[0];
            var cStu = activeStudents.filter(function (s) { return s.classId === c.id; });
            return {
                gradeName: gObj ? gObj.name : '',
                className: c.name || '',
                headTeacher: c.headTeacher || '',
                total: cStu.length,
                male: cStu.filter(function (s) { return s.gender === '男'; }).length,
                female: cStu.filter(function (s) { return s.gender === '女'; }).length,
                boarder: cStu.filter(function (s) { return s.boarder === '1' || s.boarder === '4' || s.liveInSchool === '1'; }).length
            };
        }).filter(function (r) { return r.total > 0; })
            .sort(function (a, b) {
                var ga = SJ.Utils.gradeOrderByName(a.gradeName);
                var gb = SJ.Utils.gradeOrderByName(b.gradeName);
                if (ga !== gb) return ga - gb;
                return String(a.className).localeCompare(String(b.className), 'zh-CN', { numeric: true });
            });

        // 信息完整性（基于在校学生）
        var noPhone = activeStudents.filter(function (s) { return !s.guardianPhone; }).length;

        // 身份构成口径与名册/学杂费管理 13 类一致（groups.feeTypes，识别兼容「职工/职员」「佤邦户籍/外籍」等新旧写法）
        function ft(key) { return (groups && groups.feeTypes && groups.feeTypes[key]) || { total: 0, male: 0, female: 0 }; }
        function sumFt(keys) {
            var r = { total: 0, male: 0, female: 0 };
            keys.forEach(function (k) { var g2 = ft(k); r.total += g2.total; r.male += g2.male; r.female += g2.female; });
            return r;
        }
        // 公司职员子女 = 在职职工子女 ∪ 胶农子女（两者都是公司工作人员）
        var staffChildStat = sumFt(['staff', 'dayStaff', 'staffExcellent', 'dayStaffExcellent']);
        var rubberChildStat = sumFt(['rubber', 'dayRubber', 'rubberExcellent', 'dayRubberExcellent']);
        var companyChildStat = {
            total: staffChildStat.total + rubberChildStat.total,
            male: staffChildStat.male + rubberChildStat.male,
            female: staffChildStat.female + rubberChildStat.female,
            staff: staffChildStat,
            rubber: rubberChildStat
        };
        var chairmanStat  = ft('chairman');
        var foreignStat   = sumFt(['foreign', 'dayForeign']);        // 佤邦户籍（外籍）
        var nonStaffStat  = sumFt(['nonStaff', 'dayNonStaff']);      // 外地户籍（社会）
        var unknownStat   = ft('unknown');                           // 未分类
        var recruitMale   = students.filter(function (s) { return s.gender === '男'; }).length;
        var recruitFemale = students.filter(function (s) { return s.gender === '女'; }).length;

        data.students = {
            list: students,
            recruitTotal: students.length,      // 招收学生（名册总数，含退学）
            dropoutTotal: dropoutTotal,         // 退学/异动人数
            total: activeStudents.length,       // 在校学生（招收 - 退学）
            male: male, female: female,
            groups: groups, gradeRows: gradeRows, classRows: classRows, noPhone: noPhone,
            recruitMale: recruitMale, recruitFemale: recruitFemale,
            dropoutMale: dropoutMale, dropoutFemale: dropoutFemale,
            companyChildTotal: companyChildStat.total,
            companyChildStat: companyChildStat,
            chairmanStat: chairmanStat, foreignStat: foreignStat,
            nonStaffStat: nonStaffStat, unknownStat: unknownStat
        };

        /* ---------- 教师 ---------- */
        var eduMap = {}, posMap = {}, tMale = 0, tFemale = 0;
        teachers.forEach(function (t) {
            if (t.gender === '男') tMale++; else if (t.gender === '女') tFemale++;
            var edu = (t.education || '未填写');
            eduMap[edu] = (eduMap[edu] || 0) + 1;
            var posRaw = t.position || '';
            var posList = [];
            if (Array.isArray(posRaw)) posList = posRaw.map(function (p) { return (p && p.name) || p; });
            else if (typeof posRaw === 'string') posList = posRaw.split(/[,，、\s]+/).filter(Boolean);
            if (!posList.length) posList = ['未分配职务'];
            posList.forEach(function (p) { posMap[p] = (posMap[p] || 0) + 1; });
        });
        // 后勤岗位识别：严格基于教职工名册 position 字段（不拼 jobTitle/department，避免误判）
        // 校领导（校长/副校长/书记/主任/园长等）优先归"教学及管理岗"，不判后勤
        var SUPPORT_KW_MAP = [
            { label: '超市', kws: ['超市'] },
            { label: '厨房/食堂', kws: ['厨房', '食堂', '炊事', '厨师', '帮厨'] },
            { label: '保安', kws: ['保安', '门卫'] },
            { label: '保洁', kws: ['保洁', '清洁'] },
            { label: '司机', kws: ['司机'] },
            { label: '库管', kws: ['库管', '仓储'] }
        ];
        // 校领导关键词：position 含这些词的，优先归教学及管理岗，跳过后勤判断
        var LEADER_KWS = ['校长', '副校长', '总管', '书记', '主任', '园长', '教务', '政教', '总务'];
        var supportCount = 0, supportBreakdown = {}, leaderCount = 0;
        teachers.forEach(function (t) {
            // 严格只用 position 主职务字段（position 可能是数组或字符串）
            var posRaw = t.position || '';
            var posText;
            if (Array.isArray(posRaw)) posText = posRaw.map(function (p) { return (p && p.name) || p || ''; }).join('、');
            else posText = String(posRaw);
            if (!posText) return;
            // 任教类别优先：名册明确标注为教学身份的，一律不计入后勤（哪怕职务写着「超市会计」）
            var catTxt = String(t.staffCat || '');
            if (/后勤/.test(catTxt)) {
                supportCount++;
                supportBreakdown['其他后勤'] = (supportBreakdown['其他后勤'] || 0) + 1;
                return;
            }
            if (/校领导|中文|佤文|佤语|缅文|缅语|缅英|英文|英语|老师|教师/.test(catTxt)) return;
            // 教辅/管理岗（会计、出纳、文员、图书等）不算后勤
            if (/会计|出纳|文员|干事|档案|图书|实验|学籍|校医|文印/.test(posText)) return;
            // 校领导优先：position 含校长/主任等 → 教学管理岗，不判后勤
            var isLeader = LEADER_KWS.some(function (kw) { return posText.indexOf(kw) >= 0; });
            if (isLeader) { leaderCount++; return; }
            // 后勤岗位：position 含超市/厨房等关键词
            for (var i = 0; i < SUPPORT_KW_MAP.length; i++) {
                var item = SUPPORT_KW_MAP[i];
                var matched = false;
                for (var j = 0; j < item.kws.length; j++) {
                    if (posText.indexOf(item.kws[j]) >= 0) { matched = true; break; }
                }
                if (matched) {
                    supportCount++;
                    supportBreakdown[item.label] = (supportBreakdown[item.label] || 0) + 1;
                    break; // 一人只归一个后勤岗位（按优先级）
                }
            }
        });
        data.teachers = {
            list: teachers, total: teachers.length, male: tMale, female: tFemale,
            education: eduMap, positions: posMap,
            teachingCount: 0, supportCount: supportCount, supportBreakdown: supportBreakdown,
            leaderCount: leaderCount
        };

        /* ---------- 成绩 ---------- */
        var scores = (SJ.Dao.list(KEYS.SCORES) || []).filter(function (s) { return s.term === term; });
        // 按月总结时，按考试日期过滤成绩
        if (isMonthRange) {
            scores = scores.filter(function (s) { return inMonthRange(s.examDate); });
        }
        // 及格线与"成绩管理"页保持一致（score_passScore，绝对分值，默认60分）；
        // 单科及格率按单科分数判断，整体不及格按学生综合平均分判断
        var passLine = 60;
        try {
            var savedPassLine = global.localStorage.getItem('score_passScore');
            if (savedPassLine) passLine = parseFloat(savedPassLine) || 60;
        } catch (e) { /* 取不到时用默认60 */ }
        var examMap = {}, subjMap = {}, stuScoreMap = {}, classScoreMap = {};
        var stuById = {};
        students.forEach(function (s) { stuById[s.id] = s; });

        scores.forEach(function (sc) {
            var v = parseFloat(sc.score);
            if (isNaN(v)) return;
            var examName = sc.examName || sc.examType || '未命名考试';
            if (!examMap[examName]) examMap[examName] = { name: examName, dates: {}, count: 0, sum: 0 };
            examMap[examName].count++;
            examMap[examName].sum += v;
            if (sc.examDate) examMap[examName].dates[sc.examDate] = 1;

            var subject = sc.subject || '未分科';
            var full = fullScoreMap[subject] || 100;
            if (!subjMap[subject]) subjMap[subject] = { name: subject, count: 0, sum: 0, pass: 0, excel: 0, fail: 0, full: full };
            var sm = subjMap[subject];
            sm.count++; sm.sum += v;
            // 及格按成绩管理页设置的及格线（绝对分值）；优秀仍按单科满分90%判定以适配不同满分
            if (v >= passLine) sm.pass++;
            if (v >= full * 0.9) sm.excel++;
            if (v < passLine) sm.fail++;

            if (sc.studentId) {
                if (!stuScoreMap[sc.studentId]) stuScoreMap[sc.studentId] = { sum: 0, count: 0 };
                stuScoreMap[sc.studentId].sum += v;
                stuScoreMap[sc.studentId].count++;
                var stu = stuById[sc.studentId];
                if (stu && stu.classId) {
                    if (!classScoreMap[stu.classId]) classScoreMap[stu.classId] = { sum: 0, count: 0 };
                    classScoreMap[stu.classId].sum += v;
                    classScoreMap[stu.classId].count++;
                }
            }
        });

        var examRows = Object.keys(examMap).map(function (k) {
            var e = examMap[k];
            var dates = Object.keys(e.dates).sort();
            return { name: k, date: dates[0] || '-', count: e.count, avg: e.count ? round2(e.sum / e.count) : 0 };
        }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });

        var subjectRows = Object.keys(subjMap).map(function (k) {
            var s = subjMap[k];
            return {
                name: k, count: s.count,
                avg: s.count ? round2(s.sum / s.count) : 0,
                pass: s.pass, passRate: pct(s.pass, s.count),
                excel: s.excel, excelRate: pct(s.excel, s.count),
                fail: s.fail
            };
        }).sort(function (a, b) { return b.count - a.count; });

        var scoreSum = 0, scoreCount = 0;
        scores.forEach(function (sc) { var v = parseFloat(sc.score); if (!isNaN(v)) { scoreSum += v; scoreCount++; } });

        // 学生综合平均分（用于不及格统计与班级前三名）
        var stuAvgList = Object.keys(stuScoreMap).map(function (sid) {
            var o = stuScoreMap[sid];
            return { id: sid, avg: o.sum / o.count, count: o.count, student: stuById[sid] || null };
        }).filter(function (x) { return x.student; });

        var failStudents = stuAvgList.filter(function (x) { return x.avg < passLine; });

        var classAvgRows = classRows.map(function (cr) {
            var agg = null;
            classes.forEach(function (c) {
                var gObj2 = grades.filter(function (g) { return g.id === c.gradeId; })[0];
                var gName = gObj2 ? gObj2.name : '';
                if (gName === cr.gradeName && c.name === cr.className && classScoreMap[c.id]) agg = classScoreMap[c.id];
            });
            return {
                name: (cr.gradeName ? cr.gradeName : '') + cr.className,
                count: agg ? agg.count : 0,
                avg: agg ? round2(agg.sum / agg.count) : null
            };
        }).filter(function (r) { return r.avg !== null; });

        // 学生成绩排名（口径与"奖项管理"页一致：按本学期全部成绩的个人综合平均分排名）
        function rankStuAvg(list) {
            return list.slice().sort(function (a, b) {
                if (b.avg !== a.avg) return b.avg - a.avg;
                return b.count - a.count;
            });
        }
        function stuAwardText(x) { return x.student.name + '(' + round2(x.avg) + '分)'; }

        // 班级前三名（按年级顺序、班级名排序）
        var awardsByClass = [];
        classes.slice().sort(function (ca, cb) {
            var ga2 = grades.filter(function (g) { return g.id === ca.gradeId; })[0];
            var gb2 = grades.filter(function (g) { return g.id === cb.gradeId; })[0];
            var oa = SJ.Utils.gradeOrderByName(ga2 ? ga2.name : '');
            var ob = SJ.Utils.gradeOrderByName(gb2 ? gb2.name : '');
            if (oa !== ob) return oa - ob;
            return String(ca.name || '').localeCompare(String(cb.name || ''), 'zh-CN', { numeric: true });
        }).forEach(function (c) {
            var ranked = rankStuAvg(stuAvgList.filter(function (x) { return x.student.classId === c.id; }));
            if (ranked.length) {
                var gObj = grades.filter(function (g) { return g.id === c.gradeId; })[0];
                awardsByClass.push({
                    className: (gObj ? gObj.name : '') + c.name,
                    top: ranked.slice(0, 3).map(stuAwardText)
                });
            }
        });

        // 各年级前三名（按年级顺序）
        var awardsByGrade = [];
        grades.slice().sort(function (a, b) { return SJ.Utils.gradeOrderByName(a.name) - SJ.Utils.gradeOrderByName(b.name); }).forEach(function (g) {
            var ranked = rankStuAvg(stuAvgList.filter(function (x) { return x.student.gradeId === g.id; }));
            if (ranked.length) {
                awardsByGrade.push({
                    gradeName: g.name,
                    top: ranked.slice(0, 3).map(function (x) {
                        return { name: x.student.name, avg: round2(x.avg) };
                    })
                });
            }
        });

        // 学校前三名（保留班级信息，避免同名学生无法区分）
        var awardsSchool = rankStuAvg(stuAvgList).slice(0, 3).map(function (x) {
            var sg = grades.filter(function (g) { return g.id === x.student.gradeId; })[0];
            var sc2 = classes.filter(function (c) { return c.id === x.student.classId; })[0];
            return {
                name: x.student.name,
                gradeName: sg ? sg.name : '',
                className: sc2 ? sc2.name : '',
                avg: round2(x.avg)
            };
        });

        /* ---------- 教师教学成效奖（与"奖项管理"页同一口径：
         * 课程管理(教师-班级-学科) + 本班本学科成绩，按 中文类/缅文英文类/佤语类
         * 三大类各取综合评分前三；综合评分 = 加权均分/满分均值×0.6 + 加权及格率×0.4。
         * 奖项页按单次考试计算，学期汇报按本学期全部成绩综合核算。 ---------- */
        var subjById = {};
        subjectsAll.forEach(function (s) { subjById[s.id] = s; });
        var teacherById = {};
        teachers.forEach(function (t) { teacherById[t.id] = t; });
        // 学科归类：佤语类 → 缅文/英文类 → 其余为中文类（与奖项管理页 SUBJECT_CATEGORIES 等效）
        function teacherAwardCategory(subjectName, subjectType) {
            if (subjectName === '佤语' || subjectName === '佤数' || subjectName === '佤文'
                || subjectType === '民族' || subjectType === '民族语') return 'WA';
            if (subjectName === '缅文' || subjectName === '英文' || subjectType === '外语') return 'MM_EN';
            return 'CN';
        }
        // 班级 + 学科 → 成绩列表
        var classSubjScoreMap = {};
        scores.forEach(function (sc) {
            var v2 = parseFloat(sc.score);
            if (isNaN(v2) || !sc.studentId) return;
            var stu = stuById[sc.studentId];
            if (!stu || !stu.classId) return;
            var key = stu.classId + '|' + (sc.subject || '');
            if (!classSubjScoreMap[key]) classSubjScoreMap[key] = [];
            classSubjScoreMap[key].push(v2);
        });
        // 教师 → 类别 → 汇总（此处课程段尚未执行，单独按学期取授课安排）
        var awardCourses = (SJ.Dao.list(KEYS.COURSES) || []).filter(function (c) { return c.term === term; });
        var teacherCourses = {};
        awardCourses.forEach(function (c) {
            var subj = subjById[c.subjectId];
            if (!subj || subj.includeTeacherAward === false || !c.teacherId) return;
            var sname = subj.name || c.subjectName || '';
            var list = classSubjScoreMap[c.classId + '|' + sname];
            if (!list || !list.length) return;
            var sum2 = 0, passN = 0;
            list.forEach(function (v2) { sum2 += v2; if (v2 >= passLine) passN++; });
            var cat = teacherAwardCategory(sname, subj.type || '');
            var tea = teacherById[c.teacherId] || {};
            if (!teacherCourses[c.teacherId]) teacherCourses[c.teacherId] = { name: tea.name || '', cats: {} };
            if (!teacherCourses[c.teacherId].cats[cat]) {
                teacherCourses[c.teacherId].cats[cat] = {
                    courses: 0, students: 0, weightedScore: 0, weightedPass: 0, fullSum: 0
                };
            }
            var a = teacherCourses[c.teacherId].cats[cat];
            a.courses++;
            a.students += list.length;
            a.weightedScore += (sum2 / list.length) * list.length;
            a.weightedPass += (passN / list.length) * list.length;
            a.fullSum += parseFloat(subj.fullScore) || 100;
        });
        var TEACHER_AWARD_CATS = [
            { key: 'CN', name: '中文类' },
            { key: 'MM_EN', name: '缅文/英文类' },
            { key: 'WA', name: '佤语类' }
        ];
        var teacherAwards = TEACHER_AWARD_CATS.map(function (cat) {
            var rows = [];
            Object.keys(teacherCourses).forEach(function (tid) {
                var a = teacherCourses[tid].cats[cat.key];
                if (!a || !a.courses) return;
                var avgScore = a.students ? a.weightedScore / a.students : 0;
                var avgPass = a.students ? a.weightedPass / a.students : 0;
                var fullAvg = a.fullSum / a.courses;
                var composite = fullAvg ? (avgScore / fullAvg) * 0.6 + avgPass * 0.4 : 0;
                rows.push({
                    teacherName: teacherCourses[tid].name || '未命名教师',
                    courseCount: a.courses,
                    studentCount: a.students,
                    avgScore: round2(avgScore),
                    passRate: pct(Math.round(avgPass * 1000) / 10, 100),
                    composite: round2(composite * 100)
                });
            });
            rows.sort(function (x, y) {
                if (y.composite !== x.composite) return y.composite - x.composite;
                if (y.avgScore !== x.avgScore) return y.avgScore - x.avgScore;
                return (x.teacherName || '').localeCompare(y.teacherName || '', 'zh-CN');
            });
            return { name: cat.name, candidates: rows.length, top: rows.slice(0, 3) };
        }).filter(function (r) { return r.candidates > 0; });

        data.scores = {
            total: scoreCount,
            examCount: examRows.length,
            examRows: examRows,
            subjectRows: subjectRows,
            classAvgRows: classAvgRows,
            studentCount: stuAvgList.length,
            avg: scoreCount ? round2(scoreSum / scoreCount) : null,
            passLine: passLine,
            failStudents: failStudents,
            failRate: stuAvgList.length ? pct(failStudents.length, stuAvgList.length) : '0%',
            awardsByClass: awardsByClass,
            awardsByGrade: awardsByGrade,
            awardsSchool: awardsSchool,
            teacherAwards: teacherAwards
        };

        /* ---------- 德育量化 ---------- */
        var morals = (SJ.Dao.list(KEYS.MORAL_RECORDS) || []).filter(function (r) { return r.term === term; });
        // 按月总结时，按 month 字段过滤
        if (isMonthRange) {
            morals = morals.filter(function (r) { return inMonthRangeByMonth(r.month); });
        }
        var monthSet = {}, moralStuSet = {}, addSum = 0, dedSum = 0;
        var addItems = {}, dedItems = {}, stuFinal = {};
        morals.forEach(function (r) {
            monthSet[String(r.month)] = 1;
            if (r.studentId) moralStuSet[r.studentId] = 1;
            safeArr(r.additions).forEach(function (it) {
                var v = (parseFloat(it.score) || 0) * (parseInt(it.count, 10) || 1);
                addSum += v;
                if (it.text) addItems[it.text] = (addItems[it.text] || 0) + v;
            });
            safeArr(r.deductions).forEach(function (it) {
                var v = (parseFloat(it.score) || 0) * (parseInt(it.count, 10) || 1);
                dedSum += v;
                if (it.text) dedItems[it.text] = (dedItems[it.text] || 0) + v;
            });
        });
        // 每名学生学期终评
        Object.keys(moralStuSet).forEach(function (sid) {
            var a = 0, d = 0;
            morals.forEach(function (r) {
                if (r.studentId !== sid) return;
                safeArr(r.additions).forEach(function (it) { a += (parseFloat(it.score) || 0) * (parseInt(it.count, 10) || 1); });
                safeArr(r.deductions).forEach(function (it) { d += (parseFloat(it.score) || 0) * (parseInt(it.count, 10) || 1); });
            });
            stuFinal[sid] = round2(100 - d + a);
        });
        var finalVals = Object.keys(stuFinal).map(function (k) { return stuFinal[k]; });
        var moralAvg = finalVals.length ? round2(finalVals.reduce(function (a, b) { return a + b; }, 0) / finalVals.length) : null;
        var dedStudentSet = {};
        morals.forEach(function (r) {
            var hasDed = safeArr(r.deductions).some(function (it) { return (parseFloat(it.score) || 0) > 0; });
            if (hasDed) dedStudentSet[r.studentId] = 1;
        });
        function topItems(map, n) {
            return Object.keys(map).map(function (k) { return { text: k, value: round2(map[k]) }; })
                .sort(function (a, b) { return b.value - a.value; }).slice(0, n);
        }
        data.morals = {
            monthCount: Object.keys(monthSet).length,
            months: Object.keys(monthSet).map(Number).sort(function (a, b) { return a - b; }),
            recordCount: morals.length,
            studentCount: finalVals.length,
            addSum: round2(addSum), dedSum: round2(dedSum),
            avg: moralAvg,
            deductStudentCount: Object.keys(dedStudentSet).length,
            topAdd: topItems(addItems, 3),
            topDed: topItems(dedItems, 3)
        };

        /* ---------- 课程与周课时 ---------- */
        var courses = (SJ.Dao.list(KEYS.COURSES) || []).filter(function (c) { return c.term === term; });
        var courseSubjSet = {}, courseTeacherSet = {}, courseSubjTeachers = {}, courseSubjClasses = {};
        var subjNameById = {};
        subjectsAll.forEach(function (s) { subjNameById[s.id] = s.name; });
        courses.forEach(function (c) {
            var sname = subjNameById[c.subjectId] || c.subjectName || '未分科';
            courseSubjSet[sname] = 1;
            if (c.teacherId) courseTeacherSet[c.teacherId] = 1;
            if (!courseSubjTeachers[sname]) courseSubjTeachers[sname] = {};
            if (!courseSubjClasses[sname]) courseSubjClasses[sname] = {};
            if (c.teacherId) courseSubjTeachers[sname][c.teacherId] = 1;
            if (c.classId) courseSubjClasses[sname][c.classId] = 1;
        });
        var hours = (SJ.Dao.list(KEYS.SCHEDULE_HOURS) || []).filter(function (h) { return h.term === term; });
        var weeklyHours = 0, hourSubjMap = {};
        hours.forEach(function (h) {
            weeklyHours += (parseFloat(h.hoursPerWeek) || 0);
            var sname = subjNameById[h.subjectId] || h.subjectName || '未分科';
            hourSubjMap[sname] = (hourSubjMap[sname] || 0) + (parseFloat(h.hoursPerWeek) || 0);
        });
        var timetable = (SJ.Dao.list(KEYS.SCHEDULE_TIMETABLE) || []).filter(function (t) { return t.term === term; });
        data.courses = {
            subjectCount: Object.keys(courseSubjSet).length,
            assignmentCount: courses.length,
            teacherCount: Object.keys(courseTeacherSet).length,
            weeklyHours: weeklyHours,
            timetableCount: timetable.length,
            rows: Object.keys(courseSubjSet).map(function (name) {
                return {
                    name: name,
                    classCount: Object.keys(courseSubjClasses[name] || {}).length,
                    teacherCount: Object.keys(courseSubjTeachers[name] || {}).length,
                    hours: round2(hourSubjMap[name] || 0)
                };
            }).sort(function (a, b) { return b.hours - a.hours; })
        };
        // 专任教师数 = 课程表中有授课任务的教师数（去重），不超过在册总数
        // 后勤人数已基于名册 position 关键词识别（supportCount），不再用"总数-任课"反推
        var teachN = data.courses.teacherCount;
        var totalT = data.teachers.total;
        var supportN = data.teachers.supportCount;
        // 任课教师数不超过"在册总数 - 后勤人数"（防御：课程表里可能有外聘/已离职教师）
        var realTeachN = Math.min(teachN, totalT - supportN);
        data.teachers.teachingCount = realTeachN;

        /* ---------- 综合收费（学杂费，不含报名费） ---------- */
        var fees = (SJ.Dao.list(KEYS.FEES) || []).filter(function (f) { return f.term === term; });
        var feeAgg = {};
        FEE_ITEMS.forEach(function (it) { feeAgg[it.key] = { name: it.name, receivable: 0, paid: 0, unpaidStus: {} }; });
        var feeStuMap = {};
        fees.forEach(function (f) {
            var items = f.items || {};
            FEE_ITEMS.forEach(function (it) {
                var cell = items[it.key];
                if (!cell) return;
                var amt = parseFloat(cell.amount) || 0, paid = parseFloat(cell.paid) || 0;
                feeAgg[it.key].receivable += amt;
                feeAgg[it.key].paid += paid;
                if (amt > 0 && paid < amt - 0.01) feeAgg[it.key].unpaidStus[f.studentId] = 1;
            });
            if (!feeStuMap[f.studentId]) feeStuMap[f.studentId] = { receivable: 0, paid: 0 };
            FEE_ITEMS.forEach(function (it) {
                var cell = items[it.key];
                if (!cell) return;
                feeStuMap[f.studentId].receivable += parseFloat(cell.amount) || 0;
                feeStuMap[f.studentId].paid += parseFloat(cell.paid) || 0;
            });
        });
        // 学杂费统计（排除报名费，报名费归入伙食费收缴）
        var feeRows = FEE_ITEMS.filter(function (it) { return it.key !== 'jiaobao'; }).map(function (it) {
            var a = feeAgg[it.key];
            return {
                name: it.name,
                receivable: round2(a.receivable), paid: round2(a.paid),
                rate: pct(a.paid, a.receivable),
                unpaidCount: Object.keys(a.unpaidStus).length
            };
        }).filter(function (r) { return r.receivable > 0; });
        var feeTotalRec = 0, feeTotalPaid = 0;
        feeRows.forEach(function (r) { feeTotalRec += r.receivable; feeTotalPaid += r.paid; });
        // 学杂费欠费学生（不含报名费欠费）
        var feeUnpaidStus = Object.keys(feeStuMap).filter(function (sid) {
            var totalRec = 0, totalPaid = 0;
            FEE_ITEMS.forEach(function (it) {
                if (it.key === 'jiaobao') return;
                var feeRec = fees.find(function (f) { return f.studentId === sid; });
                var cell = feeRec && feeRec.items ? feeRec.items[it.key] : null;
                if (cell) {
                    totalRec += parseFloat(cell.amount) || 0;
                    totalPaid += parseFloat(cell.paid) || 0;
                }
            });
            return totalRec > 0 && totalPaid < totalRec - 0.01;
        }).length;

        data.fees = {
            rows: feeRows,
            totalReceivable: round2(feeTotalRec),
            totalPaid: round2(feeTotalPaid),
            totalArrears: round2(feeTotalRec - feeTotalPaid),
            rate: pct(feeTotalPaid, feeTotalRec),
            unpaidStudents: feeUnpaidStus
        };

        /* ---------- 伙食费收缴（含报名费，因报名费留校使用不上缴） ---------- */
        var mealFees = (SJ.Dao.list(KEYS.MEAL_FEES) || []).filter(function (f) { return f.term === term; });
        // 按月总结时，按 month 字段过滤
        if (isMonthRange) {
            mealFees = mealFees.filter(function (f) { return inMonthRangeByMonth(f.month); });
        }
        var mealMonthMap = {}, mealStuMap = {};
        mealFees.forEach(function (r) {
            var m = String(r.month);
            var amt = parseFloat(r.amount) || 0, paid = parseFloat(r.paidAmount) || 0;
            if (!mealMonthMap[m]) mealMonthMap[m] = { month: m, receivable: 0, paid: 0, unpaidStus: {} };
            mealMonthMap[m].receivable += amt;
            mealMonthMap[m].paid += paid;
            if (amt > 0 && paid < amt - 0.01) mealMonthMap[m].unpaidStus[r.studentId] = 1;
            if (!mealStuMap[r.studentId]) mealStuMap[r.studentId] = { receivable: 0, paid: 0 };
            mealStuMap[r.studentId].receivable += amt;
            mealStuMap[r.studentId].paid += paid;
        });
        var mealRows = Object.keys(mealMonthMap).map(Number).sort(function (a, b) { return a - b; }).map(function (m) {
            var o = mealMonthMap[String(m)];
            return {
                month: m + '月',
                receivable: round2(o.receivable), paid: round2(o.paid),
                arrears: round2(o.receivable - o.paid),
                unpaidCount: Object.keys(o.unpaidStus).length
            };
        });
        var mealTotalRec = 0, mealTotalPaid = 0;
        mealRows.forEach(function (r) { mealTotalRec += r.receivable; mealTotalPaid += r.paid; });
        // 伙食费欠费学生（含报名费欠费）
        var mealUnpaidStus = Object.keys(mealStuMap).filter(function (sid) {
            return mealStuMap[sid].receivable > 0 && mealStuMap[sid].paid < mealStuMap[sid].receivable - 0.01;
        }).length;
        // 加入报名费欠费学生（如有）
        var jiaobaoUnpaidStus = Object.keys(feeAgg.jiaobao ? feeAgg.jiaobao.unpaidStus : {}).length;
        var totalUnpaidStus = mealUnpaidStus + jiaobaoUnpaidStus;

        var incomes = (SJ.Dao.list(KEYS.MEAL_FIN_INCOME) || []).filter(function (r) { return r.term === term; });
        var expenses = (SJ.Dao.list(KEYS.MEAL_FIN_EXPENSE) || []).filter(function (r) { return r.term === term; });
        // 按月总结时，按日期字段过滤
        if (isMonthRange) {
            incomes = incomes.filter(function (r) { return inMonthRange(r.date); });
            expenses = expenses.filter(function (r) { return inMonthRange(r.date); });
        }
        var incomeTotal = 0, expenseTotal = 0, projectMap = {};
        incomes.forEach(function (r) {
            var amt = parseFloat(r.amount) || 0;
            incomeTotal += amt;
            var p = r.project || '其他来款';
            if (!projectMap[p]) projectMap[p] = { income: 0, expense: 0 };
            projectMap[p].income += amt;
        });
        expenses.forEach(function (r) {
            var amt = parseFloat(r.amount) || 0;
            expenseTotal += amt;
            var p = r.project || '其他支出';
            if (!projectMap[p]) projectMap[p] = { income: 0, expense: 0 };
            projectMap[p].expense += amt;
        });
        var finRows = Object.keys(projectMap).map(function (p) {
            return { project: p, income: round2(projectMap[p].income), expense: round2(projectMap[p].expense) };
        }).sort(function (a, b) { return (b.income + b.expense) - (a.income + a.expense); });

        // 伙食费收缴数据（含报名费）
        var jiaobaoRec = feeAgg.jiaobao ? feeAgg.jiaobao.receivable : 0;
        var jiaobaoPaid = feeAgg.jiaobao ? feeAgg.jiaobao.paid : 0;
        var mealTotalRecWithJb = mealTotalRec + jiaobaoRec;
        var mealTotalPaidWithJb = mealTotalPaid + jiaobaoPaid;

        data.meals = {
            rows: mealRows,
            totalReceivable: round2(mealTotalRecWithJb),
            totalPaid: round2(mealTotalPaidWithJb),
            totalArrears: round2(mealTotalRecWithJb - mealTotalPaidWithJb),
            rate: pct(mealTotalPaidWithJb, mealTotalRecWithJb),
            unpaidStudents: totalUnpaidStus,
            studentMealIncome: round2(mealTotalPaidWithJb),
            jiaobaoReceivable: round2(jiaobaoRec),
            jiaobaoPaid: round2(jiaobaoPaid),
            otherIncome: round2(incomeTotal),
            expenseTotal: round2(expenseTotal),
            balance: round2(mealTotalPaidWithJb + incomeTotal - expenseTotal),
            finRows: finRows
        };

        /* ---------- 校园超市台账（sj_supermarket_ledger = { 学期: [商品记录] }，口径与超市台账页一致） ----------
         * 数据结构说明（重要）：超市台账页已升级为「按月进销存」——
         *   item.purchase = { 批次号1..N: { qty, total, price } }，按学期月份（第一学期 9/10/11/12/1 月）登记进货；
         *   item.months   = { 批次号1..N: { sale, counted, carry, expired, damaged } }，登记当月销售/盘点/损耗；
         *   顶层的 saleQty / expiredQty / damagedQty / countedRemaining 只用于兼容旧数据，新数据里恒为 0。
         * 因此汇总必须以 months 逐月流转为准；若仍读顶层字段，销量与销售额会全部归零、误报「亏损=全部进货额」。
         * 口径参照 pages/supermarket-ledger.html 的 calcSaleQtyDisplay / computeMonthState /
         * getEffectiveExpired / getEffectiveDamaged / getSemesterCostInfo / 合计行 sumProfit。
         * -------------------------------------------------------------------------------------------------- */
        var smRows = [];
        var smAgg = { purchase: 0, saleQty: 0, saleAmount: 0, profit: 0, expiredQty: 0, expiredAmount: 0 };
        try {
            var smAll = JSON.parse(global.localStorage.getItem('sj_supermarket_ledger') || '{}');
            var smList = Array.isArray(smAll[term]) ? smAll[term] : [];
            // 手动进货成本覆盖（按学期）：manualPurchaseCost，或按月 manualCostByMonth
            var smOverride = {};
            try {
                var smOvAll = JSON.parse(global.localStorage.getItem('sj_supermarket_ledger_override') || '{}');
                smOverride = (smOvAll && smOvAll[term]) || {};
            } catch (eO) { smOverride = {}; }
            // 进货批次数：默认 5（学期月份数），兼容 sj_supermarket_ledger_batches 与历史更高批次
            var smBatchCount = 5;
            try {
                var smBatches = JSON.parse(global.localStorage.getItem('sj_supermarket_ledger_batches') || '{}');
                var smBn = parseInt(smBatches[term], 10);
                if (smBn > smBatchCount) smBatchCount = smBn;
            } catch (eB) { /* 批次配置缺失时用默认值 */ }
            smList.forEach(function (it) {
                ['purchase', 'months'].forEach(function (f) {
                    Object.keys(it[f] || {}).forEach(function (k) {
                        var kn = parseInt(k, 10);
                        if (!isNaN(kn) && kn > smBatchCount) smBatchCount = kn;
                    });
                });
            });
            if (smBatchCount > 99) smBatchCount = 99;

            // 按月范围生成总结时：日历年月 → 台账批次号集合（第一学期 9,10,11,12,1 → 1..5；1 月属次年）
            var smMonthSet = null;
            if (isMonthRange) {
                var termMonths = (term.indexOf('第一学期') >= 0) ? [9, 10, 11, 12, 1] : [3, 4, 5, 6, 7];
                var termStartYear = parseInt(String(term).split('-')[0], 10);
                smMonthSet = {};
                selectedMonths.forEach(function (ym) {
                    var parts = String(ym).split('-');
                    var y = parseInt(parts[0], 10), mo = parseInt(parts[1], 10);
                    var idx = termMonths.indexOf(mo);
                    if (idx < 0) return;
                    if (termMonths[0] === 9 && mo === 1 && y === termStartYear) return; // 次年1月才属于本学期
                    smMonthSet[idx + 1] = true;
                });
            }
            function smMonthInRange(m) { return !smMonthSet || !!smMonthSet[m]; }
            function smEntry(it, m) { return ((it.months || {})[m]) || {}; }
            function smHasMonthlyFlow(it) {
                if (!it.months) return false;
                var ms = it.months;
                for (var k in ms) {
                    var e = ms[k];
                    if (e && (e.sale !== undefined || e.counted !== undefined || e.carry !== undefined)) return true;
                }
                return false;
            }
            /** 逐月流转（与台账页 computeMonthState 一致）：返回第 m 批次状态 */
            function smMonthState(it, m) {
                var purchase = it.purchase || {};
                var carry = parseFloat(it.prevStock) || 0;
                var state = { carry: carry, inQty: 0, sale: 0, expired: 0, damaged: 0, remaining: carry };
                for (var k = 1; k <= m; k++) {
                    var pm = purchase[k] || {};
                    var inQty = parseFloat(pm.qty) || 0;
                    var e = smEntry(it, k);
                    var exp = parseFloat(e.expired) || 0, dam = parseFloat(e.damaged) || 0;
                    // 上月库存：该月有手动/导入的 carry 覆盖则用覆盖值，否则用结转值
                    var carryIn = (typeof e.carry === 'number' && !isNaN(e.carry)) ? e.carry : carry;
                    var sale, counted = (typeof e.counted === 'number' && !isNaN(e.counted)) ? e.counted : null;
                    if (counted !== null) {
                        // 填了「盘点剩余」则倒推当月销售 = 上月库存 + 当月进货 − 盘点 − 当月损耗
                        sale = carryIn + inQty - counted - exp - dam;
                        if (sale < 0) sale = 0;
                    } else {
                        sale = parseFloat(e.sale) || 0;
                    }
                    var rem = carryIn + inQty - sale - exp - dam;
                    if (rem < 0) rem = 0;
                    state = { carry: carryIn, inQty: inQty, sale: sale, expired: exp, damaged: dam, remaining: rem };
                    carry = rem;
                }
                return state;
            }
            /** 综合口径过期/损坏数量：有按月数据取各月之和，否则取顶层累计值（兼容旧数据） */
            function smEffectiveLoss(it, field, topField) {
                if (it.months) {
                    var has = false, s = 0;
                    Object.keys(it.months).forEach(function (k) {
                        var e = it.months[k];
                        if (e && e[field] !== undefined && smMonthInRange(parseInt(k, 10))) {
                            has = true; s += parseFloat(e[field]) || 0;
                        }
                    });
                    if (has) return s;
                }
                return parseFloat(it[topField]) || 0;
            }

            smList.forEach(function (it) {
                var purchase = it.purchase || {};
                var purchaseQty = 0, batchCost = 0;
                Object.keys(purchase).forEach(function (m) {
                    if (!smMonthInRange(parseInt(m, 10))) return;
                    var pm = purchase[m] || {};
                    var q = (parseFloat(pm.qty) || 0);
                    purchaseQty += q;
                    batchCost += (parseFloat(pm.total) || 0) > 0 ? (parseFloat(pm.total) || 0) : q * (parseFloat(pm.price) || 0);
                });
                // 进货总价：手动 costTotal → 单一成本单价×进货量 → 批次金额累加（与台账页 getCostTotal 一致）
                var costTotal = (parseFloat(it.costTotal) || 0) > 0 ? parseFloat(it.costTotal)
                    : (parseFloat(it.costPrice) || 0) > 0 ? Math.round((parseFloat(it.costPrice) || 0) * purchaseQty * 100) / 100
                    : Math.round(batchCost * 100) / 100;
                var avgCost = (costTotal > 0 && purchaseQty > 0) ? Math.round((costTotal / purchaseQty) * 100) / 100
                    : (parseFloat(it.costPrice) || 0);
                var expiredQty = smEffectiveLoss(it, 'expired', 'expiredQty');
                var damagedQty = smEffectiveLoss(it, 'damaged', 'damagedQty');
                var salePrice = parseFloat(it.salePrice) || 0;
                var saleQty = 0, remaining = 0;
                if (smHasMonthlyFlow(it)) {
                    // 有按月进销存数据：逐批累加当月销售，剩余取末批结转（与台账页综合口径一致）
                    for (var m = 1; m <= smBatchCount; m++) {
                        var st = smMonthState(it, m);
                        if (smMonthInRange(m)) saleQty += st.sale;
                        if (m === smBatchCount || smMonthInRange(m)) remaining = st.remaining;
                    }
                } else {
                    // 旧数据兼容：按公式反推销量
                    remaining = (typeof it.countedRemaining === 'number' && !isNaN(it.countedRemaining))
                        ? it.countedRemaining
                        : Math.max(0, (parseFloat(it.prevStock) || 0) + purchaseQty - (parseFloat(it.saleQty) || 0) - expiredQty - damagedQty);
                    saleQty = Math.max(0, (parseFloat(it.prevStock) || 0) + purchaseQty - remaining - expiredQty - damagedQty);
                }
                var saleAmount = Math.round(saleQty * salePrice * 100) / 100;
                var lossQty = expiredQty + damagedQty;
                var expiredAmount = Math.round(lossQty * salePrice * 100) / 100;
                // 逐商品盈利（附表三口径）= 销售金额 − 已售部分成本 − 损耗
                var profit = Math.round((saleAmount - saleQty * avgCost - expiredAmount) * 100) / 100;
                smAgg.saleQty += saleQty;
                smAgg.saleAmount += saleAmount;
                smAgg.expiredQty += lossQty;
                smAgg.expiredAmount += expiredAmount;
                smRows.push({
                    name: it.name || '未命名商品', purchaseQty: purchaseQty,
                    purchaseAmount: round2(costTotal), saleQty: saleQty,
                    saleAmount: round2(saleAmount), profit: profit,
                    remainingQty: remaining
                });
            });
            smAgg.saleAmount = Math.round(smAgg.saleAmount * 100) / 100;
            smAgg.expiredAmount = Math.round(smAgg.expiredAmount * 100) / 100;

            // 进货单总金额（学校口径，与台账页合计行一致）：
            // manualPurchaseCost 优先；否则 Σ 各月有效进货金额（manualCostByMonth[m] 优先，否则该月自动值）；
            // 无月度成本数据时退回 Σ 逐商品进货成本。
            var manualCost = parseFloat(smOverride.manualPurchaseCost);
            var smByItemCost = 0;
            smRows.forEach(function (r) { smByItemCost += r.purchaseAmount; });
            smByItemCost = Math.round(smByItemCost * 100) / 100;
            var smByMonths = 0, hasMonthCost = false;
            if (!isNaN(manualCost) && manualCost >= 0) {
                smAgg.purchase = Math.round(manualCost * 100) / 100;
            } else {
                for (var smM = 1; smM <= smBatchCount; smM++) {
                    if (!smMonthInRange(smM)) continue;
                    var smMonthAuto = 0;
                    smList.forEach(function (it) {
                        var pm = (it.purchase || {})[smM] || {};
                        smMonthAuto += Math.round((parseFloat(pm.total) || 0) * 100) / 100;
                    });
                    smMonthAuto = Math.round(smMonthAuto * 100) / 100;
                    var smMonthManual = parseFloat((smOverride.manualCostByMonth || {})[smM]);
                    var smHasManual = (!isNaN(smMonthManual) && smMonthManual >= 0);
                    smByMonths += smHasManual ? Math.round(smMonthManual * 100) / 100 : smMonthAuto;
                    if (smHasManual || smMonthAuto > 0) hasMonthCost = true;
                }
                smByMonths = Math.round(smByMonths * 100) / 100;
                smAgg.purchase = hasMonthCost ? smByMonths : smByItemCost;
            }
            // 合计盈利（学校口径）= 销售金额 − 进货单总金额 − 过期/损坏损失金额
            smAgg.profit = Math.round((smAgg.saleAmount - smAgg.purchase - smAgg.expiredAmount) * 100) / 100;
        } catch (e) { /* 超市数据缺失时跳过，不影响其他模块 */ }
        // 进货成本按月整单登记（manualCostByMonth）时，逐商品没有成本单价，进货金额/盈利无法分摊到单品；
        // 附表三据此把这两列标为「—」，避免把 0.00 或「盈利=销售额」当成真实单品经营结果。
        var smHasItemCost = smRows.some(function (r) { return r.purchaseAmount > 0; });
        data.supermarket = {
            itemCount: smRows.length,
            purchaseTotal: round2(smAgg.purchase),
            saleQty: round2(smAgg.saleQty),
            saleAmount: round2(smAgg.saleAmount),
            profit: round2(smAgg.profit),
            expiredQty: round2(smAgg.expiredQty),
            expiredAmount: round2(smAgg.expiredAmount),
            hasItemCost: smHasItemCost,
            rows: smRows
        };

        /* 台账数据按学期存储：{学期: [记录]}，同时兼容旧版全局数组 */
        function termList(key) {
            try {
                var v = JSON.parse(global.localStorage.getItem(key) || 'null');
                if (Array.isArray(v)) return v;
                if (v && typeof v === 'object') {
                    var term = global.SJ && global.SJ.Utils && global.SJ.Utils.getCurrentTerm ? global.SJ.Utils.getCurrentTerm() : '';
                    return v[term] || [];
                }
            } catch (e) { /* 数据缺失时返回空集 */ }
            return [];
        }

        /* ---------- 学校资产（学校台账 sj_school_assets_v1） ---------- */
        var assetList = termList('sj_school_assets_v1');
        var ASSET_STATUS = ['在用', '闲置', '维修中', '已报废'];
        var assetCatMap = {}, assetStatusMap = {}, assetValue = 0;
        assetList.forEach(function (a) {
            var v = (parseFloat(a.qty) || 0) * (parseFloat(a.unitPrice) || 0);
            assetValue += v;
            var cat = a.category || '其他';
            if (!assetCatMap[cat]) assetCatMap[cat] = { name: cat, count: 0, qty: 0, value: 0 };
            assetCatMap[cat].count++;
            assetCatMap[cat].qty += (parseFloat(a.qty) || 0);
            assetCatMap[cat].value += v;
            var st = ASSET_STATUS.indexOf(a.status) >= 0 ? a.status : '在用';
            assetStatusMap[st] = (assetStatusMap[st] || 0) + 1;
        });
        data.assets = {
            total: assetList.length,
            totalValue: round2(assetValue),
            byStatus: assetStatusMap,
            rows: Object.keys(assetCatMap).map(function (k) {
                var c = assetCatMap[k];
                return { name: k, count: c.count, qty: c.qty, value: round2(c.value) };
            }).sort(function (a, b) { return b.value - a.value; })
        };

        /* ---------- 学校档案（sj_school_docs_v1 元数据） ---------- */
        var docsList = [];
        try { docsList = JSON.parse(global.localStorage.getItem('sj_school_docs_v1') || '[]'); } catch (e) { docsList = []; }
        if (!Array.isArray(docsList)) docsList = [];
        var docCatMap = {}, docExcel = 0, docWord = 0, docSize = 0;
        docsList.forEach(function (d) {
            if (d.kind === 'word') docWord++; else docExcel++;
            docSize += parseFloat(d.size) || 0;
            var cat = d.category || '其他';
            docCatMap[cat] = (docCatMap[cat] || 0) + 1;
        });
        data.docs = {
            total: docsList.length, excel: docExcel, word: docWord,
            sizeMB: round2(docSize / 1024 / 1024),
            byCategory: docCatMap
        };

        /* ---------- 教材台账（sj_textbook_books_v1） ---------- */
        var textbookList = termList('sj_textbook_books_v1');
        var tbCatMap = {}, tbGradeMap = {}, tbTypeMap = {}, tbQty = 0, tbValue = 0;
        textbookList.forEach(function (b) {
            var q = parseFloat(b.qty) || 0, p = parseFloat(b.unitPrice) || 0;
            tbQty += q; tbValue += q * p;
            var cat = b.category || '未分类';
            tbCatMap[cat] = (tbCatMap[cat] || 0) + 1;
            if (b.grade) tbGradeMap[b.grade] = (tbGradeMap[b.grade] || 0) + 1;
            if (b.type) tbTypeMap[b.type] = (tbTypeMap[b.type] || 0) + 1;
        });
        data.textbooks = {
            total: textbookList.length,
            qty: round2(tbQty),
            value: round2(tbValue),
            byCategory: tbCatMap,
            byGrade: tbGradeMap,
            byType: tbTypeMap,
            rows: Object.keys(tbCatMap).map(function (k) {
                return { name: k, count: tbCatMap[k] };
            }).sort(function (a, b) { return b.count - a.count; })
        };

        /* ---------- 图书馆台账（sj_library_books_v1） ---------- */
        var libraryList = termList('sj_library_books_v1');
        var libCatMap = {}, libQty = 0, libValue = 0, libStatusMap = {};
        var LIB_STATUS_ALIAS = {
            '在用': '在架', '闲置': '借出', '借用': '借出',
            '维修中': '修补中', '修复中': '修补中',
            '已报废': '已注销', '报废': '已注销', '注销': '已注销'
        };
        libraryList.forEach(function (b) {
            var q = parseFloat(b.qty) || 0, p = parseFloat(b.unitPrice) || 0;
            libQty += q; libValue += q * p;
            var cat = b.category || '未分类';
            libCatMap[cat] = (libCatMap[cat] || 0) + 1;
            var st = b.status || '在架';
            st = LIB_STATUS_ALIAS[st] || st;
            libStatusMap[st] = (libStatusMap[st] || 0) + 1;
        });
        data.library = {
            total: libraryList.length,
            qty: round2(libQty),
            value: round2(libValue),
            byCategory: libCatMap,
            byStatus: libStatusMap,
            rows: Object.keys(libCatMap).map(function (k) {
                return { name: k, count: libCatMap[k] };
            }).sort(function (a, b) { return b.count - a.count; })
        };

        /* ---------- 校服台账（sj_uniform_items_v1） ---------- */
        var uniformList = termList('sj_uniform_items_v1');
        var unCatMap = {}, unQty = 0, unValue = 0, unStatusMap = {};
        uniformList.forEach(function (b) {
            var q = parseFloat(b.qty) || 0, p = parseFloat(b.unitPrice) || 0;
            unQty += q; unValue += q * p;
            var cat = b.category || '未分类';
            unCatMap[cat] = (unCatMap[cat] || 0) + 1;
            var st = b.status || '在库';
            unStatusMap[st] = (unStatusMap[st] || 0) + 1;
        });
        data.uniforms = {
            total: uniformList.length,
            qty: round2(unQty),
            value: round2(unValue),
            byCategory: unCatMap,
            byStatus: unStatusMap,
            rows: Object.keys(unCatMap).map(function (k) {
                return { name: k, count: unCatMap[k] };
            }).sort(function (a, b) { return b.count - a.count; })
        };

        /* ---------- 食堂台账（sj_canteen_assets_v1） ---------- */
        var canteenList = termList('sj_canteen_assets_v1');
        var ctCatMap = {}, ctQty = 0, ctValue = 0, ctStatusMap = {};
        canteenList.forEach(function (b) {
            var q = parseFloat(b.qty) || 0, p = parseFloat(b.unitPrice) || 0;
            ctQty += q; ctValue += q * p;
            var cat = b.category || '未分类';
            ctCatMap[cat] = (ctCatMap[cat] || 0) + 1;
            var st = b.status || '在用';
            ctStatusMap[st] = (ctStatusMap[st] || 0) + 1;
        });
        data.canteen = {
            total: canteenList.length,
            qty: round2(ctQty),
            value: round2(ctValue),
            byCategory: ctCatMap,
            byStatus: ctStatusMap,
            rows: Object.keys(ctCatMap).map(function (k) {
                return { name: k, count: ctCatMap[k] };
            }).sort(function (a, b) { return b.count - a.count; })
        };

        /* ---------- 学生职务（班委/学生会，来自学生档案 position 字段） ---------- */
        var stuPosMap = {};
        students.forEach(function (s) {
            var p = String(s.position || '').trim();
            if (p) stuPosMap[p] = (stuPosMap[p] || 0) + 1;
        });
        data.studentPositions = stuPosMap;

        /* ---------- 班级评比（CLASS_EVAL_RECORDS：{term,week,classId,scores,total,remark}） ---------- */
        var evalItems = SJ.Dao.list(KEYS.CLASS_EVAL_ITEMS) || [];
        var evalRecs = (SJ.Dao.list(KEYS.CLASS_EVAL_RECORDS) || []).filter(function (r) { return r.term === term; });
        var evalWeekSet = {}, evalClassMap = {}, evalSum = 0, evalCount = 0;
        evalRecs.forEach(function (r) {
            if (r.week) evalWeekSet[r.week] = 1;
            var clsId = r.classId;
            if (clsId) {
                if (!evalClassMap[clsId]) evalClassMap[clsId] = { sum: 0, count: 0 };
                evalClassMap[clsId].sum += parseFloat(r.total) || 0;
                evalClassMap[clsId].count++;
            }
            evalSum += parseFloat(r.total) || 0;
            evalCount++;
        });
        var evalClassRows = Object.keys(evalClassMap).map(function (cid) {
            var cObj = classes.filter(function (c) { return c.id === cid; })[0];
            var gObj = cObj ? grades.filter(function (g) { return g.id === cObj.gradeId; })[0] : null;
            var o = evalClassMap[cid];
            return {
                className: (gObj ? gObj.name : '') + (cObj ? cObj.name : ''),
                count: o.count,
                avg: o.count ? round2(o.sum / o.count) : 0
            };
        }).sort(function (a, b) { return b.avg - a.avg; });
        data.classEval = {
            weekCount: Object.keys(evalWeekSet).length,
            recordCount: evalRecs.length,
            itemCount: evalItems.length,
            classCount: evalClassRows.length,
            avg: evalCount ? round2(evalSum / evalCount) : null,
            topClass: evalClassRows.slice(0, 3),
            rows: evalClassRows
        };

        /* ---------- 宿舍管理（sj_dorm_stay_v1 + sj_dorm_room_cfg_v1，按学期隔离） ---------- */
        var dormStays = [], roomCfgs = [];
        try { dormStays = JSON.parse(global.localStorage.getItem('sj_dorm_stay_v1') || '[]'); } catch (e) { dormStays = []; }
        try { roomCfgs = JSON.parse(global.localStorage.getItem('sj_dorm_room_cfg_v1') || '[]'); } catch (e) { roomCfgs = []; }
        if (!Array.isArray(dormStays)) dormStays = [];
        if (!Array.isArray(roomCfgs)) roomCfgs = [];
        var dormDropoutIds = {};
        students.forEach(function (s) { if (s.dropout) dormDropoutIds[s.id] = 1; });
        var termStays = dormStays.filter(function (r) {
            return r.term === term && !(r.studentId && dormDropoutIds[r.studentId]);
        });
        var termCfgs = roomCfgs.filter(function (r) { return r.term === term; });
        var dormBuildingSet = {}, dormRoomSet = {}, dormInStuSet = {}, dormGenderMap = {};
        var capMap = {};
        termCfgs.forEach(function (c) {
            var k = (c.building || '') + '|' + (c.roomNo || '');
            var cap = parseInt(c.capacity, 10);
            if (cap >= 1) capMap[k] = cap;
        });
        // 在住只算已安排房间的记录；床位占用按床位号去重（同床多人只占 1 床）
        var occBedMap = {}, dormInSet = {};
        termStays.forEach(function (r) {
            if (r.building) dormBuildingSet[r.building] = 1;
            if (!r.roomNo) return;
            var rk = (r.building || '') + '|' + (r.roomNo || '');
            dormRoomSet[rk] = 1;
            dormInSet[r.studentId || r.id] = 1;
            if (r.studentId) dormInStuSet[r.studentId] = 1;
            var n = parseInt(r.bedNo, 10);
            if (n >= 1 && (!capMap[rk] || n <= capMap[rk])) {
                var beds = occBedMap[rk] || (occBedMap[rk] = {});
                beds[n] = 1;
            }
            var g = r.gender || '';
            dormGenderMap[g] = (dormGenderMap[g] || 0) + 1;
        });
        // 房间集合 = 已配置容量的房间 ∪ 已有住宿记录的房间
        Object.keys(capMap).forEach(function (k) { dormRoomSet[k] = 1; });
        var dormTotalBeds = 0, dormEmptyBeds = 0, dormNoCapRooms = 0;
        Object.keys(dormRoomSet).forEach(function (k) {
            if (capMap[k]) {
                var usedBeds = occBedMap[k] ? Object.keys(occBedMap[k]).length : 0;
                dormTotalBeds += capMap[k];
                dormEmptyBeds += Math.max(capMap[k] - usedBeds, 0);
            } else {
                dormNoCapRooms++;
            }
        });
        // 计算同床人数（在住人数 - 已用床位数）
        var usedBedsTotal = 0;
        Object.keys(occBedMap).forEach(function (k) {
            usedBedsTotal += Object.keys(occBedMap[k]).length;
        });
        var coSleepCount = Object.keys(dormInSet).length - usedBedsTotal;

        // 待安排住校生（档案标记住校但未安排床位）
        var dormPending = activeStudents.filter(function (s) {
            var b = (s.boarder === null || s.boarder === undefined) ? '' : String(s.boarder);
            return (b === '1' || b === '4' || s.liveInSchool === '1') && !dormInStuSet[s.id];
        }).length;
        data.dorm = {
            buildingCount: Object.keys(dormBuildingSet).length,
            roomCount: Object.keys(dormRoomSet).length,
            inCount: Object.keys(dormInSet).length,
            male: dormGenderMap['男'] || 0,
            female: dormGenderMap['女'] || 0,
            totalBeds: dormTotalBeds,
            emptyBeds: dormEmptyBeds,
            noCapRooms: dormNoCapRooms,
            pending: dormPending,
            coSleepCount: coSleepCount,
            occupancyRate: dormTotalBeds ? pct(dormTotalBeds - dormEmptyBeds, dormTotalBeds) : '0%'
        };

        /* ---------- 校卡管理（CARDS：{studentId,status,expiry,remark,createTime}，全局不按学期） ---------- */
        var cards = SJ.Dao.list(KEYS.CARDS) || [];
        var cardStatus = { normal: 0, lost: 0, frozen: 0, expired: 0 };
        cards.forEach(function (c) { if (cardStatus[c.status] !== undefined) cardStatus[c.status]++; });
        data.cards = {
            total: cards.length,
            normal: cardStatus.normal,
            lost: cardStatus.lost,
            frozen: cardStatus.frozen,
            expired: cardStatus.expired,
            // 本学期新增（按 createTime 月份粗略归入当前学期所在学年，此处统计全部即可）
            studentCount: students.length
        };

        /* ---------- 工作证管理（WORK_CARDS：{teacherId,status,expiry,remark,createTime}，全局） ---------- */
        var wcards = SJ.Dao.list(KEYS.WORK_CARDS) || [];
        var wcStatus = { normal: 0, lost: 0, frozen: 0, expired: 0 };
        wcards.forEach(function (c) { if (wcStatus[c.status] !== undefined) wcStatus[c.status]++; });
        data.workCards = {
            total: wcards.length,
            normal: wcStatus.normal,
            lost: wcStatus.lost,
            frozen: wcStatus.frozen,
            expired: wcStatus.expired,
            teacherCount: teachers.length
        };

        /* ---------- 师生履历（RESUMES：{ownerType,ownerId,remark,...}，全局不按学期） ---------- */
        var allResumes = SJ.Dao.list(KEYS.RESUMES) || [];
        var stuIds = {}, teaIds = {};
        students.forEach(function (s) { stuIds[s.id] = true; });
        teachers.forEach(function (t) { teaIds[t.id] = true; });
        var stuResumeMap = {}, teaResumeMap = {};
        var stuHonorCount = 0, teaHonorCount = 0;
        var HONOR_KW = ['优秀', '三好', '先进', '获奖', '荣誉', '标兵', '模范', '骨干', '名师', '优秀班主任', '优秀教师'];
        allResumes.forEach(function (r) {
            var txt = String(r.remark || '');
            if (r.ownerType === 'student' && stuIds[r.ownerId]) {
                stuResumeMap[r.ownerId] = (stuResumeMap[r.ownerId] || 0) + 1;
                if (HONOR_KW.some(function (k) { return txt.indexOf(k) !== -1; })) stuHonorCount++;
            } else if (r.ownerType === 'teacher' && teaIds[r.ownerId]) {
                teaResumeMap[r.ownerId] = (teaResumeMap[r.ownerId] || 0) + 1;
                if (HONOR_KW.some(function (k) { return txt.indexOf(k) !== -1; })) teaHonorCount++;
            }
        });
        data.resumes = {
            studentFilled: Object.keys(stuResumeMap).length,
            studentTotal: activeStudents.length,
            studentRate: pct(Object.keys(stuResumeMap).length, activeStudents.length),
            studentHonorCount: stuHonorCount,
            teacherFilled: Object.keys(teaResumeMap).length,
            teacherTotal: teachers.length,
            teacherRate: pct(Object.keys(teaResumeMap).length, teachers.length),
            teacherHonorCount: teaHonorCount
        };

        /* ================= 办公室 / 教务处 / 财务处 / 教师考核 补充统计 ================= */
        // 对象型台账（{学期:[记录]}）按指定学期取数，兼容旧版全局数组
        function objTermItems(key, tm) {
            try {
                var v = JSON.parse(global.localStorage.getItem(key) || 'null');
                if (Array.isArray(v)) return v.filter(function (r) { return !r.term || r.term === tm; });
                if (v && typeof v === 'object') return Array.isArray(v[tm]) ? v[tm] : [];
            } catch (e) { /* 数据缺失时返回空集 */ }
            return [];
        }

        /* ---------- 发布通知（模板化生成，无持久化记录） ---------- */
        data.notice = { hasTemplates: true };

        /* ---------- 办公室台账（sj_office_assets_v1） ---------- */
        var officeList = objTermItems('sj_office_assets_v1', term);
        var offCatMap = {}, offStatusMap = {}, offQty = 0, offValue = 0;
        officeList.forEach(function (r) {
            var q = parseFloat(r.qty) || 0, p = parseFloat(r.unitPrice) || 0;
            offQty += q; offValue += q * p;
            var cat = r.category || '未分类';
            offCatMap[cat] = (offCatMap[cat] || 0) + 1;
            var st = r.status || '在用';
            offStatusMap[st] = (offStatusMap[st] || 0) + 1;
        });
        data.officeAssets = {
            total: officeList.length, qty: round2(offQty), value: round2(offValue),
            byCategory: offCatMap, byStatus: offStatusMap,
            rows: Object.keys(offCatMap).map(function (k) { return { name: k, count: offCatMap[k] }; })
                .sort(function (a, b) { return b.count - a.count; })
        };

        /* ---------- 财务处台账（sj_fin_ledger_v1） ---------- */
        var finAssetList = objTermItems('sj_fin_ledger_v1', term);
        var faCatMap = {}, faStatusMap = {}, faQty = 0, faValue = 0;
        finAssetList.forEach(function (r) {
            var q = parseFloat(r.qty) || 0, p = parseFloat(r.unitPrice) || 0;
            faQty += q; faValue += q * p;
            var cat = r.category || '未分类';
            faCatMap[cat] = (faCatMap[cat] || 0) + 1;
            var st = r.status || '在用';
            faStatusMap[st] = (faStatusMap[st] || 0) + 1;
        });
        data.finAssets = {
            total: finAssetList.length, qty: round2(faQty), value: round2(faValue),
            byCategory: faCatMap, byStatus: faStatusMap,
            rows: Object.keys(faCatMap).map(function (k) { return { name: k, count: faCatMap[k] }; })
                .sort(function (a, b) { return b.count - a.count; })
        };

        /* ---------- 年级 / 学科 / 学期 ---------- */
        data.grades = { total: gradeRows.length, classTotal: classRows.length, rows: gradeRows };
        var subjTypeMap = {};
        subjectsAll.forEach(function (s) { var t = s.type || '未分类'; subjTypeMap[t] = (subjTypeMap[t] || 0) + 1; });
        var courseBySubj = {};
        data.courses.rows.forEach(function (r) { courseBySubj[r.name] = r; });
        var subjRows = subjectsAll.map(function (s) {
            var c = courseBySubj[s.name] || {};
            return {
                name: s.name || '未命名学科', type: s.type || '',
                classCount: c.classCount || 0, teacherCount: c.teacherCount || 0, hours: c.hours || 0
            };
        }).sort(function (a, b) { return (b.hours || 0) - (a.hours || 0); });
        data.subjects = {
            total: subjectsAll.length,
            byType: subjTypeMap,
            covered: subjRows.filter(function (r) { return r.teacherCount > 0; }).length,
            rows: subjRows
        };
        var allTerms = [];
        try { allTerms = (SJ.Utils && SJ.Utils.listTerms) ? SJ.Utils.listTerms() : []; } catch (e) { allTerms = []; }
        data.terms = { total: allTerms.length, current: term, list: allTerms };

        /* ---------- 班主任管理（班级 headTeacher/headTeacherId） ---------- */
        var headAssigned = classes.filter(function (c) { return String(c.headTeacher || '').trim(); });
        data.headTeacher = {
            classTotal: classes.length,
            assigned: headAssigned.length,
            rate: pct(headAssigned.length, classes.length),
            rows: classRows.filter(function (r) { return r.headTeacher; }).map(function (r) {
                return { gradeName: r.gradeName, className: r.className, headTeacher: r.headTeacher, total: r.total };
            })
        };

        /* ---------- 课程编排（排课结果 SCHEDULE_TIMETABLE） ---------- */
        var ttRows = (SJ.Dao.list(KEYS.SCHEDULE_TIMETABLE) || []).filter(function (r) { return r.term === term; });
        var ttClassSet = {}, ttTeacherSet = {}, ttSubjectSet = {}, ttSelfStudy = 0;
        ttRows.forEach(function (r) {
            if (r.classId) ttClassSet[r.classId] = 1;
            if (r.teacherId) ttTeacherSet[r.teacherId] = 1;
            if (r.subjectId) ttSubjectSet[r.subjectId] = 1;
            if (r.isSelfStudy) ttSelfStudy++;
        });
        data.schedule = {
            slots: ttRows.length,
            classCount: Object.keys(ttClassSet).length,
            teacherCount: Object.keys(ttTeacherSet).length,
            subjectCount: Object.keys(ttSubjectSet).length,
            selfStudy: ttSelfStudy
        };

        /* ---------- 安排监考（INVIGILATION） ---------- */
        var invig = (SJ.Dao.list(KEYS.INVIGILATION) || []).filter(function (r) { return r.term === term; });
        var invTeacherSet = {}, invExamSet = {};
        invig.forEach(function (r) {
            (Array.isArray(r.teachers) ? r.teachers : []).forEach(function (id) { invTeacherSet[id] = 1; });
            if (r.examName) invExamSet[r.examName] = 1;
        });
        data.invigilation = {
            taskCount: invig.length,
            teacherCount: Object.keys(invTeacherSet).length,
            examCount: Object.keys(invExamSet).length,
            exams: Object.keys(invExamSet)
        };

        /* ---------- 批改管理（GRADING_TASKS） ---------- */
        var gradingRows = (SJ.Dao.list(KEYS.GRADING_TASKS) || []).filter(function (r) { return r.term === term; });
        var grTotal = 0, grDone = 0, grStatus = {};
        gradingRows.forEach(function (r) {
            grTotal += parseFloat(r.total) || 0;
            grDone += parseFloat(r.done) || 0;
            var st = r.status || '未开始';
            grStatus[st] = (grStatus[st] || 0) + 1;
        });
        data.grading = {
            taskCount: gradingRows.length,
            total: round2(grTotal), done: round2(grDone),
            rate: pct(grDone, grTotal), byStatus: grStatus
        };

        /* ---------- 收支账记录（FIN_LEDGER） ---------- */
        var finLedgerRows = (SJ.Dao.list(KEYS.FIN_LEDGER) || []).filter(function (r) { return r.term === term; });
        var finIncome = 0, finExpense = 0, finMonthMap = {};
        finLedgerRows.forEach(function (r) {
            var amt = parseFloat(r.amount) || 0;
            var kk = String(r.kind || r.inOut || '').toLowerCase();
            var isInc = (kk === 'income' || kk.indexOf('收') >= 0);
            if (isInc) finIncome += amt; else finExpense += amt;
            var m = String(r.month || '');
            if (!finMonthMap[m]) finMonthMap[m] = { month: m, income: 0, expense: 0 };
            if (isInc) finMonthMap[m].income += amt; else finMonthMap[m].expense += amt;
        });
        data.incomeledger = {
            count: finLedgerRows.length,
            income: round2(finIncome), expense: round2(finExpense), balance: round2(finIncome - finExpense),
            rows: Object.keys(finMonthMap).sort(function (a, b) { return (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0); })
                .map(function (m) {
                    var o = finMonthMap[m];
                    return { month: (m ? m + '月' : '未注明'), income: round2(o.income), expense: round2(o.expense), balance: round2(o.income - o.expense) };
                })
        };

        /* ---------- 工资表（PAYROLL） ---------- */
        var payRows = (SJ.Dao.list(KEYS.PAYROLL) || []).filter(function (r) { return r.term === term; });
        var payMonthSet = {}, payPersonSet = {}, payNetTotal = 0;
        payRows.forEach(function (r) {
            if (r.month) payMonthSet[r.month] = 1;
            var pk = r.empNo || r.name || r.id;
            if (pk) payPersonSet[pk] = 1;
            payNetTotal += parseFloat(r.netPay) || 0;
        });
        data.payroll = {
            count: payRows.length,
            monthCount: Object.keys(payMonthSet).length,
            personCount: Object.keys(payPersonSet).length,
            netTotal: round2(payNetTotal)
        };

        /* ---------- 教师考核（TEACHER_EVAL_RECORDS / ROUNDS） ---------- */
        var evalRows = (SJ.Dao.list(KEYS.TEACHER_EVAL_RECORDS) || []).filter(function (r) { return r.term === term; });
        var evalRoundsList = (SJ.Dao.list(KEYS.TEACHER_EVAL_ROUNDS) || []).filter(function (r) { return r.term === term; });
        var EVAL_SEC_LABELS = { ethics: '师德与职业行为', routine: '教学常规', effect: '教学成效', moral: '德育管理' };
        var secSum = {}, secCnt = {}, evalValSum = 0, evalValCnt = 0, evalTeacherSet = {};
        // 评分记录按「板块」保存：*_total 是该板块折算小计（板块满分见 sectionWeight，如德育20分），
        // 不是百分制总分。据此区分口径，避免把 1.31 分的板块折算分当成「教师考核平均分」上报。
        var evalScale = 0, evalHasSectionWeight = false, evalHasLegacyTotal = false;
        evalRows.forEach(function (r) {
            if (r.teacherId) evalTeacherSet[r.teacherId] = 1;
            var sec = r.sectionKey || '其他';
            var total = null;
            Object.keys(r).forEach(function (k) {
                if (/_total$/.test(k) && String(r[k]).trim() !== '' && !isNaN(parseFloat(r[k]))) total = parseFloat(r[k]);
            });
            if (total === null && r.total !== undefined && !isNaN(parseFloat(r.total))) { total = parseFloat(r.total); evalHasLegacyTotal = true; }
            var w = parseFloat(r.sectionWeight) || 0;
            if (w > 0) { evalHasSectionWeight = true; if (w > evalScale) evalScale = w; }
            if (total !== null) {
                secSum[sec] = (secSum[sec] || 0) + total;
                secCnt[sec] = (secCnt[sec] || 0) + 1;
                evalValSum += total; evalValCnt++;
            }
        });
        data.teachEval = {
            roundCount: evalRoundsList.length,
            recordCount: evalRows.length,
            teacherCount: Object.keys(evalTeacherSet).length,
            avg: evalValCnt ? round2(evalValSum / evalValCnt) : null,
            // 只有旧版 r.total（无 sectionWeight）才能视为百分制总分，才允许按 75/90 阈值评价
            avgIsPercent: !evalHasSectionWeight && evalHasLegacyTotal,
            scale: evalScale || 100,
            sections: Object.keys(secSum).map(function (k) {
                return { name: EVAL_SEC_LABELS[k] || k, avg: round2(secSum[k] / secCnt[k]), count: secCnt[k] };
            }).sort(function (a, b) { return b.avg - a.avg; })
        };

        /* ---------- 值周安排（sj_week_duty_v1） ---------- */
        var dutyRows = objTermItems('sj_week_duty_v1', term);
        var dutyWeekSet = {}, dutyTeacherSet = {}, dutySlotCount = 0;
        dutyRows.forEach(function (r) {
            if (r.week) dutyWeekSet[r.week] = 1;
            (Array.isArray(r.teachers) ? r.teachers : []).forEach(function (id) { dutyTeacherSet[id] = 1; });
            dutySlotCount += Array.isArray(r.slots) ? r.slots.length : 0;
        });
        data.weekDuty = {
            recordCount: dutyRows.length,
            weekCount: Object.keys(dutyWeekSet).length,
            teacherCount: Object.keys(dutyTeacherSet).length,
            slotCount: dutySlotCount
        };

        /* ---------- 教师考勤（TEACHER_ATTENDANCE） ---------- */
        var attRows = (SJ.Dao.list(KEYS.TEACHER_ATTENDANCE) || []).filter(function (r) { return r.term === term; });
        var attMonthSet = {}, attTeacherSet = {};
        var attDays = 0, attLate = 0, attEarly = 0, attSick = 0, attPersonal = 0, attAbsent = 0;
        // 部分记录来自值周/文明班级同步，只带检查项、未登记出勤明细；此时不能把「未登记」写成 0 上报
        var ATT_DETAIL_FIELDS = ['attendDays', 'lateTimes', 'earlyTimes', 'sickDays', 'personalDays', 'absentTimes'];
        var attHasDetail = false;
        attRows.forEach(function (r) {
            if (r.month) attMonthSet[r.month] = 1;
            if (r.teacherId) attTeacherSet[r.teacherId] = 1;
            ATT_DETAIL_FIELDS.forEach(function (k) {
                if (r[k] !== undefined && r[k] !== '') attHasDetail = true;
            });
            attDays += parseFloat(r.attendDays) || 0;
            attLate += parseFloat(r.lateTimes) || 0;
            attEarly += parseFloat(r.earlyTimes) || 0;
            attSick += parseFloat(r.sickDays) || 0;
            attPersonal += parseFloat(r.personalDays) || 0;
            attAbsent += parseFloat(r.absentTimes) || 0;
        });
        data.attendance = {
            recordCount: attRows.length,
            monthCount: Object.keys(attMonthSet).length,
            teacherCount: Object.keys(attTeacherSet).length,
            hasDetail: attHasDetail,
            attendDays: round2(attDays),
            late: round2(attLate), early: round2(attEarly),
            sick: round2(attSick), personal: round2(attPersonal), absent: round2(attAbsent)
        };

        return data;
    }

    /* =============================================================
     * 四、汇报文稿生成（blocks：title/h1/h2/h3/p/table/sig/appx/br）
     * ============================================================= */

    // 数据问题统一识别（与模块渲染解耦）：只要勾选"存在问题与不足"，
    // 即使未勾选其他业务模块，也能得到全校数据层面的问题清单
    function collectProblems(data) {
        var ps = [];

        var s = data.students;
        if (!s.total) ps.push({ key: 'noStudent', text: '本学期系统中尚无在校学生数据，学籍信息有待及时录入与核对。' });
        if (s.noPhone > 0) ps.push({ key: 'noPhone', text: '学籍信息完整性方面，有' + s.noPhone + '名学生缺少监护人联系电话，家校沟通保障存在短板，需补全档案信息。' });

        var sc = data.scores;
        if (sc.total > 0) {
            var weak = sc.subjectRows.filter(function (r) { return r.count > 0 && r.avg < 70; })
                .map(function (r) { return r.name + '（' + r.avg + '分）'; });
            if (weak.length) ps.push({ key: 'weakSubject', text: '学业质量方面，' + weak.join('、') + '等学科本学期平均分低于70分，学科教学质量有待加强。' });
            if (sc.failStudents.length > 0) {
                ps.push({ key: 'failStu', text: '学业质量方面，本学期个人综合平均分不及格的学生有' + sc.failStudents.length + '人（占参考学生' + sc.failRate + '），学困生转化和分层辅导仍需加力。' });
            }
        } else {
            ps.push({ key: 'noScore', text: '教学数据方面，本学期尚无考试成绩记录，教学质量监测数据不完整，需及时组织考试并录入成绩。' });
        }

        var mo = data.morals;
        if (mo.recordCount > 0) {
            if (mo.deductStudentCount > 0) {
                ps.push({ key: 'deduct', text: '德育管理方面，本学期有' + mo.deductStudentCount + '名学生出现扣分项次，高频扣分事项为'
                    + (mo.topDed.length ? mo.topDed.map(function (i) { return i.text; }).join('、') : '违纪行为')
                    + '，学生日常行为规范教育仍需加强。' });
            }
        } else {
            ps.push({ key: 'noMoral', text: '德育数据方面，本学期尚未形成德育量化考核记录，学生过程性评价机制有待健全。' });
        }
        if (!data.classEval || data.classEval.recordCount === 0) {
            ps.push({ key: 'noClassEval', text: '班级评比方面，本学期尚未开展班级周评分，班级量化激励机制有待落实。' });
        }

        if (!data.teachers.total) ps.push({ key: 'noTeacher', text: '师资数据方面，本学期系统中尚无教职工档案，教师信息有待及时建档。' });

        var co = data.courses;
        if (!(co.subjectCount > 0 || co.weeklyHours > 0)) {
            ps.push({ key: 'noCourse', text: '课程管理方面，本学期尚未录入教师授课安排与周课时配置，课程表数据有待完善。' });
        }

        var f = data.fees;
        if (f.totalReceivable > 0 && f.unpaidStudents > 0) {
            ps.push({ key: 'feeArrears', text: '学杂费收缴方面，截至汇总时仍有' + f.unpaidStudents + '名学生存在欠费，欠费金额合计' + money(f.totalArrears) + '元，需加强收费公示与催缴工作。' });
        }

        var mf = data.meals;
        if (mf.totalReceivable > 0 && mf.totalArrears > 0) {
            ps.push({ key: 'mealArrears', text: '伙食费收缴方面，截至汇总时仍有' + mf.unpaidStudents + '名学生欠费，欠费金额合计' + money(mf.totalArrears) + '元，需及时核对名单并做好催缴与资助衔接。' });
        }

        var sm = data.supermarket;
        if (sm.itemCount > 0) {
            if (sm.expiredQty > 0) ps.push({ key: 'smExpired', text: '校园超市方面，本学期存在过期/损坏商品' + sm.expiredQty + '件、损失金额' + money(sm.expiredAmount) + '元，需加强进货计划与库存周转管理。' });
            if (sm.profit < 0) ps.push({ key: 'smLoss', text: '校园超市方面，本学期经营出现亏损' + money(-sm.profit) + '元，需分析原因、优化商品结构与定价。' });
        }

        var az = data.assets;
        if (az.total > 0) {
            var scrapped = az.byStatus['已报废'] || 0, idle = az.byStatus['闲置'] || 0;
            if (scrapped > 0) ps.push({ key: 'assetScrap', text: '校产管理方面，现有' + scrapped + '项资产已报废待处置，需按规定履行报废审批与处置手续。' });
            if (idle >= 3) ps.push({ key: 'assetIdle', text: '校产管理方面，有' + idle + '项资产处于闲置状态，资产使用效益有待提高。' });
        }

        var dm = data.dorm;
        if (dm.inCount > 0 || dm.roomCount > 0) {
            if (dm.pending > 0) ps.push({ key: 'dormPending', text: '宿舍管理方面，仍有' + dm.pending + '名住校生尚未安排床位，需尽快完成住宿安排。' });
            if (dm.noCapRooms > 0) ps.push({ key: 'dormNoCap', text: '宿舍管理方面，有' + dm.noCapRooms + '间宿舍尚未设置床位容量，床位统计口径不完整，建议补全房间容量配置。' });
        } else {
            ps.push({ key: 'noDorm', text: '宿舍管理方面，本学期尚未录入住宿安排数据，住校生管理缺乏台账支撑，需及时完成宿舍分配与登记。' });
        }

        /* ---------- 四类台账数据完整性提示（教材/图书馆/校服/食堂） ---------- */
        var tb = data.textbooks;
        if (!tb.total) ps.push({ key: 'noTextbook', text: '教材台账方面，系统尚未登记教材库存数据，教材征订与库存底数不清，需及时录入教材台账。' });
        var lib = data.library;
        if (!lib.total) ps.push({ key: 'noLibrary', text: '图书馆台账方面，系统尚未登记馆藏图书数据，图书底数不清，需建立健全图书台账。' });
        var un = data.uniforms;
        if (!un.total) ps.push({ key: 'noUniform', text: '校服台账方面，系统尚未登记校服物品库存数据，校服底数不清，需补全校服台账。' });
        var ct = data.canteen;
        if (!ct.total) ps.push({ key: 'noCanteen', text: '食堂台账方面，系统尚未登记食堂固定资产数据，食堂设备底数不清，需补全食堂台账。' });

        /* ---------- 新增模块数据完备性提示 ---------- */
        if (!data.payroll.count) ps.push({ key: 'noPayroll', text: '工资管理方面，本学期尚未录入工资表数据，教职工工资发放缺少系统台账支撑，建议按月及时造册录入。' });
        if (!data.incomeledger.count) ps.push({ key: 'noIncomeLedger', text: '收支账方面，本学期尚未登记收支流水，学校经费收支情况缺少台账记录，建议逐笔登记、按月归集。' });
        if (!data.finAssets.total) ps.push({ key: 'noFinLedger', text: '财务处台账方面，系统尚未登记办公用品与设备台账，资产底数不清，需及时补全。' });
        if (!data.officeAssets.total) ps.push({ key: 'noOfficeLedger', text: '办公室台账方面，系统尚未登记办公用品与设备台账，需补全办公室资产台账。' });
        if (!data.teachEval.recordCount) ps.push({ key: 'noTeachEval', text: '教师考核方面，本学期尚未形成考核评分记录，教师专业发展评价机制有待健全。' });
        if (!data.attendance.recordCount) ps.push({ key: 'noAttendance', text: '教师考勤方面，本学期尚未登记考勤记录，日常出勤管理缺少数据支撑。' });
        if (!data.invigilation.taskCount) ps.push({ key: 'noInvig', text: '考务管理方面，本学期尚未编排监考任务，考试组织分工有待落实。' });
        if (!data.grading.taskCount) ps.push({ key: 'noGrading', text: '试卷批改方面，本学期尚未下达批改任务，阅卷进度管理有待加强。' });
        if (!data.weekDuty.recordCount) ps.push({ key: 'noWeekDuty', text: '值周安排方面，本学期尚未编排值周计划，校园日常巡查机制有待落实。' });
        if (!data.schedule.slots) ps.push({ key: 'noSchedule', text: '课程编排方面，本学期尚未生成课表，教学运行安排有待完善。' });

        /* 仅保留真实办学问题：系统数据尚未录入的提示不进入汇报正文 */
        var DATA_GAP_KEYS = ['noScore', 'noMoral', 'noClassEval', 'noCourse', 'noDorm', 'noTextbook',
            'noLibrary', 'noUniform', 'noCanteen', 'noPayroll', 'noIncomeLedger', 'noFinLedger',
            'noOfficeLedger', 'noTeachEval', 'noAttendance', 'noInvig', 'noGrading', 'noWeekDuty',
            'noSchedule', 'safetyFill'];
        return ps.filter(function (p) { return DATA_GAP_KEYS.indexOf(p.key) < 0; });
    }

    /* =============================================================
     * 数据驱动分析洞察（自动从汇总数据中提炼亮点、短板与趋势，
     *   生成"办学质量与运行分析"段落，增强总结的深度与说服力）
     * ============================================================= */
    function collectInsights(data) {
        var ins = { highlights: [], analysis: [], trends: [] };

        /* ---- 师资与师生比 ---- */
        var stuN = data.students.total, teaN = data.teachers.total;
        if (stuN > 0 && teaN > 0) {
            var tt = data.teachers;
            var teachingN = tt.teachingCount || 0;
            var supportN = tt.supportCount || 0;
            var mgmtN = tt.total - teachingN - supportN;
            var ratioTeaching = teachingN > 0 ? Math.round(stuN / teachingN * 10) / 10 : 0;
            var ratioTotal = teaN > 0 ? Math.round(stuN / teaN * 10) / 10 : 0;
            ins.analysis.push('师资配置方面，本学期在册教职工' + teaN + '人'
                + '（专任教师' + teachingN + '人、后勤人员' + supportN + '人、管理人员' + mgmtN + '人）；'
                + '在校生' + stuN + '人，按专任教师计算师生比约为1:' + ratioTeaching + '，'
                + '按教职工总数计算为1:' + ratioTotal + '，'
                + (ratioTeaching <= 18 ? '师资力量配备较为充裕，有利于开展小班化、个性化教学。'
                    : (ratioTeaching <= 25 ? '师资配置基本达标，需关注教师工作负荷与教研支撑。'
                        : '师生比偏高、教师人均负担较重，建议优化师资结构、适当补充教学力量。')));
        }

        /* ---- 学科教学质量 ---- */
        var sc = data.scores;
        if (sc.total > 0 && sc.subjectRows.length) {
            var sorted = sc.subjectRows.slice().sort(function (a, b) { return b.avg - a.avg; });
            var top = sorted[0], weak = sorted[sorted.length - 1];
            if (top && top.avg >= 75) {
                ins.highlights.push('学业质量亮点：' + top.name + '平均分达' + top.avg + '分（及格率' + top.passRate + '），教学成效突出。');
            }
            if (weak && weak.avg < 70 && weak.name !== top.name) {
                ins.analysis.push('学科教学短板：' + weak.name + '平均分仅' + weak.avg + '分、不及格率达' + (weak.count ? pct(weak.fail, weak.count) : '0%')
                    + '，需作为下一阶段教研帮扶的重点。');
            }
            // 学科均衡度：最高与最低分差
            if (sorted.length >= 2) {
                var gap = round2(top.avg - weak.avg);
                if (gap >= 20) ins.analysis.push('学科间发展不均衡，最高均分（' + top.name + top.avg + '分）与最低均分（' + weak.name + weak.avg + '分）相差' + gap + '分，需统筹教研力量促进学科均衡提升。');
            }
            // 整体及格率
            if (sc.studentCount > 0) {
                var overallPass = sc.studentCount - sc.failStudents.length;
                ins.analysis.push('学业整体水平：参考学生' + sc.studentCount + '人中，综合平均分及格' + overallPass + '人、不及格' + sc.failStudents.length
                    + '人（占' + sc.failRate + '），全体科目总平均分' + sc.avg + '分。');
            }
        }

        /* ---- 班际差距 ---- */
        if (sc.classAvgRows.length >= 2) {
            var ca = sc.classAvgRows.slice().sort(function (a, b) { return b.avg - a.avg; });
            var best = ca[0], last = ca[ca.length - 1];
            var cgap = round2(best.avg - last.avg);
            if (cgap >= 15) {
                ins.analysis.push('班际差距方面，最高均分班级' + best.name + '（' + best.avg + '分）与最低均分班级' + last.name + '（' + last.avg + '分）相差' + cgap + '分，'
                    + '建议通过结对帮扶、集体备课等方式缩小班际差距。');
            } else if (best.avg >= 75) {
                ins.highlights.push('班级整体学业均衡度较好，平均分最高的' + best.name + '达' + best.avg + '分，班际差距控制在' + cgap + '分以内。');
            }
        }

        /* ---- 德育量化 ---- */
        var mo = data.morals;
        if (mo.recordCount > 0) {
            if (mo.avg != null && mo.avg >= 90) {
                ins.highlights.push('德育成效方面，学生德育平均终评' + mo.avg + '分，整体品德表现良好，学生遵规守纪意识较强。');
            }
            if (mo.addSum > 0 || mo.dedSum > 0) {
                var moralNet = round2(mo.addSum - mo.dedSum);
                if (moralNet > 0) {
                    ins.analysis.push('德育量化方面，学期累计加分' + mo.addSum + '分、扣分' + mo.dedSum + '分，加分净额为正，正向激励导向初步形成。');
                } else if (moralNet < 0) {
                    ins.analysis.push('德育量化方面，学期扣分' + mo.dedSum + '分高于加分' + mo.addSum + '分，需加强正向激励与行为习惯养成教育。');
                }
            }
        }

        /* ---- 班级评比 ---- */
        var ce = data.classEval;
        if (ce.recordCount > 0 && ce.avg != null) {
            if (ce.avg >= 90) ins.highlights.push('班级评比方面，本学期班级平均得分' + ce.avg + '分，班风学风整体优良。');
            else if (ce.avg < 75) ins.analysis.push('班级评比方面，班级平均得分' + ce.avg + '分偏低，班级管理与班级文化建设仍有较大提升空间。');
        }

        /* ---- 收费完成度 ---- */
        var f = data.fees;
        if (f.totalReceivable > 0) {
            var frate = parseFloat(f.rate) || 0;
            if (frate >= 95) ins.highlights.push('学杂费收缴方面，综合收缴率' + f.rate + '，收费组织有力、家长配合度高。');
            else if (frate < 80) ins.analysis.push('学杂费收缴方面，综合收缴率仅' + f.rate + '，仍有' + f.unpaidStudents + '名学生欠费' + money(f.totalArrears) + '元，需加强催缴与资助衔接。');
        }
        var mf = data.meals;
        if (mf.totalReceivable > 0) {
            var mrate = parseFloat(mf.rate) || 0;
            if (mrate >= 95) ins.highlights.push('伙食费收缴方面，收缴率' + mf.rate + '，伙食费收交组织规范高效。');
            else if (mrate < 80) ins.analysis.push('伙食费收缴方面，收缴率' + mf.rate + '，涉及欠费学生' + mf.unpaidStudents + '名，需及时核对并做好催缴。');
        }

        /* ---- 伙食费收支平衡 ---- */
        if (mf.balance !== undefined && (mf.studentMealIncome > 0 || mf.expenseTotal > 0)) {
            if (mf.balance >= 0) {
                ins.analysis.push('伙食费专账运行方面，本学期学生伙食费收入' + money(mf.studentMealIncome) + '元、其他来款' + money(mf.otherIncome)
                    + '元、支出' + money(mf.expenseTotal) + '元，收支结余' + money(mf.balance) + '元，专账运行总体平稳。');
            } else {
                ins.analysis.push('伙食费专账运行方面，本学期伙食费收支出现亏空' + money(-mf.balance) + '元，需分析原因、优化成本控制与定价机制。');
            }
        }

        /* ---- 宿舍管理 ---- */
        var dorm = data.dorm;
        if (dorm.inCount > 0 || dorm.roomCount > 0) {
            if (dorm.totalBeds > 0) {
                var occRate = parseFloat(dorm.occupancyRate) || 0;
                if (occRate >= 90) ins.highlights.push('宿舍管理方面，床位使用率达' + dorm.occupancyRate + '，住宿资源利用充分。');
                else if (occRate < 60) ins.analysis.push('宿舍管理方面，床位使用率仅' + dorm.occupancyRate + '，空床位' + dorm.emptyBeds + '个，住宿资源利用不充分。');
            }
        }

        /* ---- 校园超市经营 ---- */
        var sm = data.supermarket;
        if (sm.itemCount > 0) {
            if (sm.profit > 0 && sm.saleAmount > 0) {
                var profitRate = Math.round(sm.profit / sm.saleAmount * 1000) / 10 + '%';
                ins.analysis.push('校园超市经营方面，本学期销售金额' + money(sm.saleAmount) + '元、盈利' + money(sm.profit) + '元（利润率' + profitRate + '），经营状况良好。');
                if (sm.expiredQty > 0) ins.analysis.push('校园超市方面，过期/损坏商品' + sm.expiredQty + '件、损失' + money(sm.expiredAmount) + '元，需加强进货计划与库存周转管理。');
            } else if (sm.profit < 0) {
                ins.analysis.push('校园超市经营方面，本学期亏损' + money(-sm.profit) + '元，需优化商品结构与定价。');
            }
        }

        /* ---- 校产与四类台账数据完备度 ---- */
        var az = data.assets;
        if (az.total > 0 && az.totalValue > 0) {
            ins.analysis.push('校产管理方面，在册固定资产' + az.total + '项、资产原值' + money(az.totalValue) + '元，账目基本清晰。');
        }
        var ledgerComplete =
            (data.textbooks.total > 0 ? 1 : 0) + (data.library.total > 0 ? 1 : 0)
            + (data.uniforms.total > 0 ? 1 : 0) + (data.canteen.total > 0 ? 1 : 0);
        if (ledgerComplete === 4) {
            ins.highlights.push('台账建设方面，教材、图书馆、校服、食堂四类台账数据齐备，校产管理底数清晰。');
        } else if (ledgerComplete > 0 && ledgerComplete < 4) {
            ins.analysis.push('台账建设方面，四类台账（教材/图书馆/校服/食堂）中仅' + ledgerComplete + '类有数据，其余台账仍需补全。');
        }

        /* ---- 数据完整性 ---- */
        var noPhone = data.students.noPhone || 0;
        if (noPhone > 0 && data.students.total > 0) {
            var phoneRate = pct(data.students.total - noPhone, data.students.total);
            ins.analysis.push('学籍信息完整性方面，监护人联系电话完整率' + phoneRate + '，有' + noPhone + '名学生缺少联系电话，影响家校沟通。');
        }

        /* ---- 财务与考勤运行 ---- */
        var il = data.incomeledger;
        if (il && il.count > 0) {
            if (il.balance >= 0) {
                ins.analysis.push('收支运行方面，本学期收入' + money(il.income) + '元、支出' + money(il.expense) + '元、结余' + money(il.balance) + '元，收支总体平衡。');
            } else {
                ins.analysis.push('收支运行方面，本学期支出' + money(il.expense) + '元高于收入' + money(il.income) + '元，差额' + money(-il.balance) + '元，需加强预算管理与成本控制。');
            }
        }
        var pay = data.payroll;
        if (pay && pay.count > 0) {
            ins.analysis.push('工资保障方面，本学期按月编制工资表' + pay.monthCount + '个月、覆盖' + pay.personCount + '人，实发合计' + money(pay.netTotal) + '元，教职工待遇发放规范有序。');
        }
        var gd = data.grading;
        if (gd && gd.taskCount > 0 && gd.total > 0) {
            var grate = parseFloat(gd.rate) || 0;
            if (grate >= 95) ins.highlights.push('试卷批改方面，批改完成率达' + gd.rate + '，阅卷组织高效。');
            else if (grate < 80) ins.analysis.push('试卷批改方面，批改完成率仅' + gd.rate + '，仍有' + round2(gd.total - gd.done) + '份试卷待批改，需督促按期完成。');
        }
        var te = data.teachEval;
        // 板块折算分（非百分制）不能按百分制阈值评价，避免误报「考核平均分偏低」
        if (te && te.recordCount > 0 && te.avg != null && te.avgIsPercent) {
            if (te.avg >= 90) ins.highlights.push('教师考核方面，考核平均得分' + te.avg + '分，教师队伍业务与师德表现整体优良。');
            else if (te.avg < 75) ins.analysis.push('教师考核方面，考核平均得分' + te.avg + '分偏低，需加强教师培训与教学常规督导。');
        }
        var at = data.attendance;
        if (at && at.recordCount > 0 && (at.late + at.early + at.absent) > 0) {
            ins.analysis.push('教师考勤方面，本学期迟到' + at.late + '人次、早退' + at.early + '人次、旷工' + at.absent + '人次，需持续严明工作纪律。');
        }

        return ins;
    }

    function buildReport(term, data, opts) {
        opts = opts || {};
        var modules = opts.modules || {};
        var on = function (k) { return modules[k] === true; };
        var info = data.termInfo;
        var schoolName = data.school.nameCN || '本校';
        var rangeType = opts.rangeType || 'term';
        var selectedMonths = opts.selectedMonths || [];
        var isMonthRange = (rangeType === 'month' && selectedMonths.length > 0);
        var monthLabel = '';
        if (isMonthRange) {
            var monthNums = selectedMonths.map(function (m) { return parseInt(m.split('-')[1], 10); }).sort(function (a, b) { return a - b; });
            monthLabel = monthNums.length === 1 ? monthNums[0] + '月' : monthNums[0] + '—' + monthNums[monthNums.length - 1] + '月';
        }
        var blocks = [];

        // 公文体裁：文首排红色文件头图片，再接标题与称呼
        var titleSuffix = isMonthRange ? monthLabel + '工作情况的总结' : '工作情况的总结';
        blocks.push({ t: 'dochead' });
        blocks.push({ t: 'title', text: '关于' + schoolName + info.display + titleSuffix });
        blocks.push({ t: 'salute', text: '尊敬的董事长、总经理：' });

        // 引言严格按实际勾选的业务模块组织；业务模块与左侧导航栏项目同名同序
        var BIZ_LABELS = {
            teacher: '教职工管理', workcard: '工作证管理', position: '职务管理', docs: '学校档案',
            notice: '发布通知', officeledger: '办公室台账',
            student: '学籍管理', card: '校卡管理', grade: '年级管理', subject: '学科管理',
            term: '学期管理', course: '课程管理', headteacher: '班主任管理', schedule: '课程编排',
            examinvig: '安排监考', grading: '批改管理', score: '成绩管理', exam: '考试管理',
            award: '奖项管理', textbook: '教材台账',
            moral: '政教管理', classeval: '班级评比', weekduty: '值周安排', dorm: '宿舍管理',
            fee: '学杂费管理', mealfee: '伙食费收缴', mealfinance: '伙食费收支',
            incomeledger: '收支账记录', payroll: '工资表', supermarket: '超市台账', finledger: '财务处台账',
            ledger: '学校台账', library: '图书馆台账', uniform: '校服台账', canteen: '食堂台账',
            teachereval: '教师考核', attendance: '教师考勤'
        };
        var bizOrder = ['teacher', 'workcard', 'position', 'docs', 'notice', 'officeledger',
            'student', 'card', 'grade', 'subject', 'term', 'course', 'headteacher', 'schedule',
            'examinvig', 'grading', 'score', 'exam', 'award', 'textbook',
            'moral', 'classeval', 'weekduty', 'dorm',
            'fee', 'mealfee', 'mealfinance', 'incomeledger', 'payroll', 'supermarket', 'finledger',
            'ledger', 'library', 'uniform', 'canteen',
            'teachereval', 'attendance'];
        var pickedBiz = bizOrder.filter(function (k) { return on(k); });
        var allBizPicked = bizOrder.every(function (k) { return on(k); });
        var intro = '现将我校' + (isMonthRange ? info.display + monthLabel : info.display) + '工作情况报告如下。';
        blocks.push({ t: 'p', text: intro });

        // 数据层面的问题统一识别（供"存在问题与不足"模块使用，与业务模块是否勾选无关）
        var problems = collectProblems(data);
        // 数据驱动分析洞察（供"办学质量与运行分析"模块使用）
        var insights = collectInsights(data);

        /* ---------- 办学质量与运行分析（数据驱动，增强总结深度） ---------- */
        if (on('insights') && (insights.highlights.length || insights.analysis.length)) {
            blocks.push({ t: 'h1', text: '办学质量与运行分析' });
            if (insights.highlights.length) {
                blocks.push({ t: 'h2', text: '主要亮点' });
                insights.highlights.forEach(function (h) { blocks.push({ t: 'h3', text: h }); });
            }
            if (insights.analysis.length) {
                blocks.push({ t: 'h2', text: '运行情况分析' });
                insights.analysis.forEach(function (a) { blocks.push({ t: 'h3', text: a }); });
            }
        }

        /* ========== 办公室 ========== */

        /* ---------- 教职工管理（含教职工名册） ---------- */
        if (on('teacher')) {
            blocks.push({ t: 'h1', text: '教职工管理' });
            var tt = data.teachers;
            var eduText = Object.keys(tt.education).filter(function (k) { return k !== '未填写'; })
                .map(function (k) { return k + tt.education[k] + '人'; }).join('、');
            // 岗位分项顺序：专任教师 → 后勤人员 → 校领导/教学管理（严格基于名册 position 字段）
            var roleSeg = [];
            if (tt.teachingCount > 0) roleSeg.push('专任教师' + tt.teachingCount + '人（承担课堂授课任务）');
            // 后勤细分：超市X人、厨房/食堂Y人...（基于名册 position 关键词识别）
            if (tt.supportCount > 0) {
                var supParts = Object.keys(tt.supportBreakdown).map(function (k) { return k + tt.supportBreakdown[k] + '人'; });
                roleSeg.push('后勤人员' + tt.supportCount + '人' + (supParts.length ? '（' + supParts.join('、') + '）' : ''));
            }
            // 校领导及教学管理人员 = 在册总数 - 专任教师 - 后勤人员（校长/教务主任等未排课管理岗）
            var mgmtN = tt.total - tt.teachingCount - tt.supportCount;
            if (mgmtN > 0) roleSeg.push('校领导及教学管理人员' + mgmtN + '人');
            blocks.push({
                t: 'p',
                text: '本学期在册教职工' + tt.total + '人，其中男教职工' + tt.male + '人、女教职工' + tt.female + '人'
                    + (roleSeg.length ? '，岗位结构为' + roleSeg.join('、') : '')
                    + (eduText ? '；学历结构为' + eduText : '')
                    + '。'
            });
            var ttRs = data.resumes;
            if (ttRs.teacherTotal > 0) {
                // 覆盖率0%不硬说，改为说明尚在建立；<100% 说明待建；=100% 说明全员建立
                if (ttRs.teacherFilled > 0) {
                    var ttHonor = '';
                    if (ttRs.teacherFilled >= ttRs.teacherTotal) {
                        ttHonor = '已为全体' + ttRs.teacherTotal + '名教师建立业务履历档案';
                    } else {
                        ttHonor = '已为' + ttRs.teacherFilled + '名教师建立业务履历档案（覆盖率' + ttRs.teacherRate + '），尚有' + (ttRs.teacherTotal - ttRs.teacherFilled) + '名待建';
                    }
                    if (ttRs.teacherHonorCount > 0) ttHonor += '，档案中记载"优秀教师、优秀班主任、骨干教师"等荣誉' + ttRs.teacherHonorCount + '条';
                    blocks.push({ t: 'p', text: '教师档案管理方面，' + ttHonor + '，教师成长轨迹记载逐步规范。' });
                } else {
                    blocks.push({ t: 'p', text: '教师档案管理方面，教师业务履历电子档案尚在建立健全中，教师基础信息实行动态更新与规范管理。' });
                }
            }
        }

        /* ---------- 工作证管理 ---------- */
        if (on('workcard')) {
            blocks.push({ t: 'h1', text: '工作证管理' });
            var ttWc = data.workCards;
            if (ttWc.total > 0) {
                blocks.push({
                    t: 'p',
                    text: '本学期累计制作发放教职工工作证' + ttWc.total + '张，其中正常' + ttWc.normal + '张'
                        + (ttWc.lost ? '、挂失' + ttWc.lost + '张' : '')
                        + (ttWc.frozen ? '、冻结' + ttWc.frozen + '张' : '')
                        + (ttWc.expired ? '、过期' + ttWc.expired + '张' : '') + '。'
                });
            } else {
                blocks.push({ t: 'p', text: '本学期暂无教职工工作证制作发放记录。' });
            }
        }

        /* ---------- 职务管理 ---------- */
        if (on('position')) {
            blocks.push({ t: 'h1', text: '职务管理' });
            var headTeacherSet = {};
            data.students.classRows.forEach(function (r) {
                var h = String(r.headTeacher || '').trim();
                if (h) headTeacherSet[h] = 1;
            });
            var headTeacherCount = Object.keys(headTeacherSet).length;
            if (headTeacherCount > 0) {
                blocks.push({ t: 'p', text: '班主任配备方面，本学期为' + data.students.classRows.length + '个教学班配备班主任' + headTeacherCount + '名，班级管理责任落实到人。' });
            }
            var posKeys = Object.keys(data.teachers.positions).filter(function (k) { return k !== '未分配职务'; });
            if (posKeys.length) {
                blocks.push({ t: 'p', text: '教职工职务任职情况如下表：' });
                blocks.push({
                    t: 'table',
                    headers: ['职务', '人数'],
                    rows: posKeys.map(function (k) { return [k, data.teachers.positions[k]]; })
                });
            } else {
                blocks.push({ t: 'p', text: '本学期暂无教职工职务任职记录。' });
            }
        }

        /* ---------- 学校档案 ---------- */
        if (on('docs')) {
            blocks.push({ t: 'h1', text: '学校档案' });
            var dc = data.docs;
            if (dc.total > 0) {
                var catKeys = Object.keys(dc.byCategory).sort(function (a, b) { return dc.byCategory[b] - dc.byCategory[a]; });
                blocks.push({
                    t: 'p',
                    text: '本学期学校统一归档管理文件' + dc.total + '份（Excel表格' + dc.excel + '份、Word文档' + dc.word + '份，合计约' + dc.sizeMB + 'MB）'
                        + (catKeys.length ? '，涵盖' + catKeys.slice(0, 6).map(function (k) { return k + dc.byCategory[k] + '份'; }).join('、') + '等类别' : '')
                        + '，支持系统内在线预览与原件下载。'
                });
            } else {
                blocks.push({ t: 'p', text: '本学期暂无新增归档文件记录。' });
            }
        }

        /* ---------- 发布通知 ---------- */
        if (on('notice')) {
            blocks.push({ t: 'h1', text: '发布通知' });
            blocks.push({
                t: 'p',
                text: '学校依托系统内置的开学、放假、会议、考试、收费、活动等公文模板统一制发通知，通知正文与修改时间自动生成、格式规范，'
                    + '支持 A4 公文预览、打印与 Word 导出，做到上传下达及时准确、发文留痕有据可查。'
            });
        }

        /* ---------- 办公室台账 ---------- */
        if (on('officeledger')) {
            blocks.push({ t: 'h1', text: '办公室台账' });
            var oa = data.officeAssets;
            if (oa.total > 0) {
                var oaCats = Object.keys(oa.byCategory).sort(function (a, b) { return oa.byCategory[b] - oa.byCategory[a]; });
                blocks.push({
                    t: 'p',
                    text: '本学期办公室登记在册办公用品与设备' + oa.total + '项、数量合计' + oa.qty
                        + (oa.value > 0 ? '、账面价值约' + money(oa.value) + '元' : '')
                        + (oaCats.length ? '，涵盖' + oaCats.slice(0, 6).map(function (k) { return k + oa.byCategory[k] + '项'; }).join('、') + '等类别' : '')
                        + '，物品编号、存放地点与保管人登记齐全，领用、维修与报废管理规范。'
                });
                blocks.push({
                    t: 'table',
                    headers: ['类别', '条目数'],
                    rows: oaCats.map(function (k) { return [k, oa.byCategory[k]]; })
                });
            } else {
                blocks.push({ t: 'p', text: '本学期暂无办公室台账登记记录。' });
            }
        }

        /* ========== 教务处 ========== */

        /* ---------- 学籍管理（含学生名册、年级管理） ---------- */
        if (on('student')) {
            blocks.push({ t: 'h1', text: '学籍管理与办学规模' });
            var s = data.students;
            var p1 = schoolName;
            p1 += info.display + '共开设年级' + s.gradeRows.length + '个、班级' + s.classRows.length + '个，'
                + '招收学生' + s.recruitTotal + '人' + mf({ male: s.recruitMale, female: s.recruitFemale })
                + (s.dropoutTotal > 0 ? '、办理退学/异动' + s.dropoutTotal + '人' + mf({ male: s.dropoutMale, female: s.dropoutFemale }) : '')
                + '、在校学生' + s.total + '人' + (mfText({ male: s.male, female: s.female }) ? '，其中' + mfText({ male: s.male, female: s.female }) : '');
            // 身份维度（口径与名册/学杂费13类一致）：公司职员子女（含工作职员子女、胶农子女）→ 董事长家 → 佤邦户籍（外籍）→ 外地户籍 → 未分类
            var idSeg = [];
            // 男女不用括号，0 人不显示
            function mfText(g) {
                var parts = [];
                if (g.male > 0) parts.push('男' + g.male + '人');
                if (g.female > 0) parts.push('女' + g.female + '人');
                return parts.join('、');
            }
            function mf(g) { var x = mfText(g); return x ? '，其中' + x : ''; }
            var cc = s.companyChildStat || { total: 0, male: 0, female: 0, staff: { total: 0, male: 0, female: 0 }, rubber: { total: 0, male: 0, female: 0 } };
            if (cc.total > 0) {
                var ccSub = [];
                if (cc.staff.total > 0) ccSub.push('工作职员子女' + cc.staff.total + '人' + mf(cc.staff));
                if (cc.rubber.total > 0) ccSub.push('胶农子女' + cc.rubber.total + '人' + mf(cc.rubber));
                idSeg.push('公司职员子女' + cc.total + '人' + mf(cc)
                    + (ccSub.length ? '（其中' + ccSub.join('、') + '）' : ''));
            }
            if (s.chairmanStat && s.chairmanStat.total) idSeg.push('董事长家学生' + s.chairmanStat.total + '人' + mf(s.chairmanStat));
            if (s.foreignStat && s.foreignStat.total) idSeg.push('佤邦户籍学生' + s.foreignStat.total + '人' + mf(s.foreignStat));
            if (s.nonStaffStat && s.nonStaffStat.total) idSeg.push('外地户籍学生' + s.nonStaffStat.total + '人' + mf(s.nonStaffStat));
            if (s.unknownStat && s.unknownStat.total) idSeg.push('未分类学生' + s.unknownStat.total + '人' + mf(s.unknownStat));
            // 住宿维度单独说明，避免与身份维度混淆
            var liveSeg = [];
            if (s.groups && s.groups.boarder && s.groups.boarder.total) liveSeg.push('住校生' + s.groups.boarder.total + '人' + mf(s.groups.boarder));
            if (s.groups && s.groups.day && s.groups.day.total) liveSeg.push('走读生' + s.groups.day.total + '人' + mf(s.groups.day));

            var extSeg = [];
            if (idSeg.length) extSeg.push('学生构成方面，' + idSeg.join('、'));
            if (liveSeg.length) extSeg.push('住宿构成方面，' + liveSeg.join('、'));
            if (extSeg.length) p1 += '；' + extSeg.join('；');
            p1 += '。';
            blocks.push({ t: 'p', text: p1 });
            var stuRs = data.resumes;
            if (stuRs.studentTotal > 0) {
                // 覆盖率0%不硬说，改为说明尚在建立；<100% 说明待建；=100% 说明全员建立
                if (stuRs.studentFilled > 0) {
                    if (stuRs.studentFilled >= stuRs.studentTotal) {
                        blocks.push({ t: 'p', text: '学籍档案建设方面，已为全体' + stuRs.studentTotal + '名在校学生建立学籍履历电子档案，学生信息实行动态更新、规范管理。' });
                    } else {
                        blocks.push({ t: 'p', text: '学籍档案建设方面，已为' + stuRs.studentFilled + '名在校学生建立学籍履历电子档案（覆盖率' + stuRs.studentRate + '），尚有' + (stuRs.studentTotal - stuRs.studentFilled) + '名待建，学生信息实行动态更新、规范管理。' });
                    }
                } else {
                    blocks.push({ t: 'p', text: '学籍档案建设方面，学籍履历电子档案尚在建立健全中，学生基础信息已实行动态更新与规范管理。' });
                }
            }
            if (s.gradeRows.length) {
                blocks.push({ t: 'p', text: '各年级办学规模如下表：' });
                blocks.push({
                    t: 'table',
                    headers: ['年级', '班级数（个）', '学生数（人）', '男生（人）', '女生（人）'],
                    rows: s.gradeRows.map(function (r) { return [r.gradeName, r.classCount, r.studentCount, r.male, r.female]; })
                });
            }
        }

        /* ---------- 年级管理 ---------- */
        if (on('grade')) {
            blocks.push({ t: 'h1', text: '年级管理' });
            var gr = data.grades;
            if (gr.total > 0) {
                var grTop = gr.rows.slice().sort(function (a, b) { return b.studentCount - a.studentCount; })[0];
                blocks.push({
                    t: 'p',
                    text: '本学期共设置年级' + gr.total + '个、教学班' + gr.classTotal + '个'
                        + (grTop ? '，其中' + grTop.gradeName + '规模最大，有' + grTop.classCount + '个班、' + grTop.studentCount + '名学生' : '')
                        + '，年级—班级—学生三级归属清晰，年级建制与班额配置基本合理。'
                });
            } else {
                blocks.push({ t: 'p', text: '本学期暂无年级建制记录。' });
            }
        }

        /* ---------- 学科管理 ---------- */
        if (on('subject')) {
            blocks.push({ t: 'h1', text: '学科管理' });
            var su = data.subjects;
            if (su.total > 0) {
                var suTypes = Object.keys(su.byType);
                blocks.push({
                    t: 'p',
                    text: '本学期共设置学科' + su.total + '门'
                        + (suTypes.length ? '（' + suTypes.map(function (k) { return k + su.byType[k] + '门'; }).join('、') + '）' : '')
                        + '，其中已配备任课教师的学科' + su.covered + '门'
                        + (su.covered < su.total ? '，尚有' + (su.total - su.covered) + '门学科未落实任课教师' : '')
                        + '，学科设置覆盖各年级教学需要。'
                });
                var suTable = su.rows.filter(function (r) { return r.hours > 0 || r.teacherCount > 0; }).slice(0, 20);
                if (suTable.length) {
                    blocks.push({
                        t: 'table',
                        headers: ['学科', '类型', '授课班级数', '任课教师数', '周课时（节）'],
                        rows: suTable.map(function (r) { return [r.name, r.type || '—', r.classCount, r.teacherCount, r.hours]; })
                    });
                }
            } else {
                blocks.push({ t: 'p', text: '本学期暂无学科配置记录。' });
            }
        }

        /* ---------- 学期管理 ---------- */
        if (on('term')) {
            blocks.push({ t: 'h1', text: '学期管理' });
            blocks.push({
                t: 'p',
                text: '学校按学年学期组织教育教学，系统已建立学期' + data.terms.total + '个，本次统计学期为' + info.display
                    + (info.span ? '（' + info.span + '）' : '')
                    + '，学期起止、教学周次与数据归属清晰，为跨学期档案比对和阶段总结提供统一口径。'
            });
        }

        /* ---------- 校卡管理 ---------- */
        if (on('card')) {
            blocks.push({ t: 'h1', text: '校卡管理' });
            var cd = data.cards;
            if (cd.total > 0) {
                blocks.push({
                    t: 'p',
                    text: '本学期累计制作发放学生校卡' + cd.total + '张，其中正常' + cd.normal + '张'
                        + (cd.lost ? '、挂失' + cd.lost + '张' : '')
                        + (cd.frozen ? '、冻结' + cd.frozen + '张' : '')
                        + (cd.expired ? '、过期' + cd.expired + '张' : '') + '，校卡发放、挂失、补办流程规范，学生持卡在校、管理有序。'
                });
            } else {
                blocks.push({ t: 'p', text: '本学期暂无学生校卡制作发放记录。' });
            }
        }

        /* ---------- 课程管理（含学科管理、课程编排） ---------- */
        if (on('course')) {
            blocks.push({ t: 'h1', text: '课程管理' });
            var co = data.courses;
            if (co.subjectCount > 0 || co.weeklyHours > 0) {
                blocks.push({
                    t: 'p',
                    text: '本学期共开设学科' + co.subjectCount + '门，落实教师授课安排' + co.assignmentCount + '条（涉及教师' + co.teacherCount + '人），'
                        + '各班级周课时合计' + co.weeklyHours + '节'
                        + (co.timetableCount > 0 ? '，课程编排系统生成课表安排' + co.timetableCount + '个时段' : '') + '，课程开齐开足、教学秩序总体稳定。'
                });
                if (co.rows.length) {
                    blocks.push({
                        t: 'table',
                        headers: ['学科', '授课班级数', '授课教师数', '周课时（节）'],
                        rows: co.rows.map(function (r) { return [r.name, r.classCount, r.teacherCount, r.hours]; })
                    });
                }
            } else {
                blocks.push({ t: 'p', text: '本学期暂无课程开设与周课时安排记录。' });
            }
        }

        /* ---------- 班主任管理 ---------- */
        if (on('headteacher')) {
            blocks.push({ t: 'h1', text: '班主任管理' });
            var ht = data.headTeacher;
            if (ht.classTotal > 0) {
                blocks.push({
                    t: 'p',
                    text: '本学期共' + ht.classTotal + '个教学班，已配备班主任' + ht.assigned + '个（配备率' + ht.rate + '）'
                        + (ht.assigned < ht.classTotal ? '，尚有' + (ht.classTotal - ht.assigned) + '个班级待落实' : '，实现班班有班主任')
                        + '，班主任任职与班级一一对应，班级常规管理责任到人。'
                });
                if (ht.rows.length) {
                    blocks.push({
                        t: 'table',
                        headers: ['年级', '班级', '班主任', '学生数（人）'],
                        rows: ht.rows.slice(0, 30).map(function (r) { return [r.gradeName, r.className, r.headTeacher, r.total]; })
                    });
                }
            } else {
                blocks.push({ t: 'p', text: '本学期暂无班级与班主任配置记录。' });
            }
        }

        /* ---------- 课程编排 ---------- */
        if (on('schedule')) {
            blocks.push({ t: 'h1', text: '课程编排' });
            var sch = data.schedule;
            if (sch.slots > 0) {
                blocks.push({
                    t: 'p',
                    text: '本学期系统完成课程编排共' + sch.slots + '个课时，覆盖教学班' + sch.classCount + '个、任课教师' + sch.teacherCount
                        + '人、学科' + sch.subjectCount + '门' + (sch.selfStudy ? '，其中安排自习' + sch.selfStudy + '节' : '')
                        + '，课表按周次自动生成并经排课冲突校验，教学运行有序。'
                });
            } else {
                blocks.push({ t: 'p', text: '本学期暂无课程编排结果，课表尚待生成。' });
            }
        }

        /* ---------- 安排监考 ---------- */
        if (on('examinvig')) {
            blocks.push({ t: 'h1', text: '安排监考' });
            var iv = data.invigilation;
            if (iv.taskCount > 0) {
                blocks.push({
                    t: 'p',
                    text: '本学期共编排监考任务' + iv.taskCount + '条，涉及考试' + iv.examCount + '场、监考教师' + iv.teacherCount + '人'
                        + (iv.exams.length ? '（' + iv.exams.slice(0, 6).join('、') + (iv.exams.length > 6 ? '等' : '') + '）' : '')
                        + '，监考分工明确、到岗到位，考风考纪管理规范。'
                });
            } else {
                blocks.push({ t: 'p', text: '本学期暂无安排监考记录。' });
            }
        }

        /* ---------- 批改管理 ---------- */
        if (on('grading')) {
            blocks.push({ t: 'h1', text: '批改管理' });
            var gd = data.grading;
            if (gd.taskCount > 0) {
                blocks.push({
                    t: 'p',
                    text: '本学期共下达试卷批改任务' + gd.taskCount + '项、涉及试卷' + gd.total + '份，已完成批改' + gd.done
                        + '份（完成率' + gd.rate + '）' + (gd.done < gd.total ? '，尚有部分试卷待批改，需督促按期完成' : '，批改任务按期完成') + '，阅卷质量与进度总体可控。'
                });
            } else {
                blocks.push({ t: 'p', text: '本学期暂无试卷批改任务记录。' });
            }
        }

        /* ---------- 考试管理 ---------- */
        if (on('exam')) {
            blocks.push({ t: 'h1', text: '考试管理' });
            var exSc = data.scores;
            if (exSc.examRows.length) {
                blocks.push({ t: 'p', text: '本学期共组织各类考试' + exSc.examCount + '场，考试组织规范、考务安排有序，各场次情况如下表：' });
                blocks.push({
                    t: 'table',
                    headers: ['考试名称', '考试日期', '成绩条数', '平均分'],
                    rows: exSc.examRows.map(function (r) { return [r.name, r.date, r.count, r.avg]; })
                });
            } else {
                blocks.push({ t: 'p', text: '本学期暂无考试安排记录。' });
            }
        }

        /* ---------- 成绩管理 ---------- */
        if (on('score')) {
            blocks.push({ t: 'h1', text: '成绩管理' });
            var sc = data.scores;
            if (sc.total > 0) {
                blocks.push({ t: 'p', text: '本学期录入成绩记录' + sc.total + '条，覆盖学生' + sc.studentCount + '人，各学科总平均分' + sc.avg + '分（及格线按' + sc.passLine + '分执行）。' });
                if (sc.subjectRows.length) {
                    blocks.push({ t: 'h2', text: '各学科成绩统计' });
                    blocks.push({
                        t: 'table',
                        headers: ['学科', '记录数', '平均分', '及格人数', '及格率', '优秀人数', '不及格人数'],
                        rows: sc.subjectRows.map(function (r) {
                            return [r.name, r.count, r.avg, r.pass, r.passRate, r.excel, r.fail];
                        })
                    });
                }
                if (sc.classAvgRows.length >= 2) {
                    var sortedC = sc.classAvgRows.slice().sort(function (a, b) { return b.avg - a.avg; });
                    blocks.push({ t: 'h2', text: '班级学业情况' });
                    blocks.push({
                        t: 'table',
                        headers: ['班级', '成绩条数', '平均分'],
                        rows: sc.classAvgRows.map(function (r) { return [r.name, r.count, r.avg]; })
                    });
                    blocks.push({ t: 'p', text: '班级间比较，平均分相对居前的为' + sortedC.slice(0, 2).map(function (r) { return r.name + '（' + r.avg + '分）'; }).join('、') + (round2(sortedC[0].avg - sortedC[sortedC.length - 1].avg) >= 10 ? '，班际差距需在教研与帮扶中逐步缩小。' : '，班际差距总体可控。') });
                }
            } else {
                blocks.push({ t: 'p', text: '本学期暂无考试成绩记录。' });
            }
        }

        /* ---------- 奖项管理（学生学习成绩奖 + 教师教学成效奖，与"奖项管理"页同口径） ---------- */
        if (on('award')) {
            blocks.push({ t: 'h1', text: '奖项管理' });
            var awSc = data.scores;
            var hasStuRank = awSc.awardsSchool.length || awSc.awardsByGrade.length || awSc.awardsByClass.length;
            if (hasStuRank) {
                blocks.push({ t: 'h2', text: '学生学习成绩表彰' });
                if (awSc.awardsSchool.length) {
                    blocks.push({
                        t: 'p',
                        text: '依据本学期各次考试综合平均分，全校学习成绩前三名学生为'
                            + awSc.awardsSchool.map(function (x) {
                                return x.name + '（' + x.gradeName + x.className + '，' + x.avg + '分）';
                            }).join('、') + '。'
                    });
                }
                if (awSc.awardsByGrade.length) {
                    blocks.push({
                        t: 'p',
                        text: '各年级学习成绩前三名：'
                            + awSc.awardsByGrade.map(function (g) {
                                return g.gradeName + '：' + g.top.map(function (x) {
                                    return x.name + '(' + x.avg + '分)';
                                }).join('、');
                            }).join('；') + '。'
                    });
                }
                if (awSc.awardsByClass.length) {
                    blocks.push({
                        t: 'p',
                        text: '各班前三名学生（并列以实际为准）：'
                            + awSc.awardsByClass.slice(0, 12).map(function (a) {
                                return a.className + '：' + a.top.join('、');
                            }).join('；')
                            + (awSc.awardsByClass.length > 12 ? '（其余班级详见文末附表）' : '') + '。'
                    });
                }
            }
            var awTea = awSc.teacherAwards || [];
            if (awTea.length) {
                blocks.push({ t: 'h2', text: '教师教学成效表彰' });
                awTea.forEach(function (cat) {
                    if (!cat.top.length) return;
                    blocks.push({
                        t: 'p',
                        text: '教师教学成效奖·' + cat.name + '前三名（按所授班级成绩的加权平均分与加权及格率综合核算，参评教师' + cat.candidates + '人）：'
                            + cat.top.map(function (x) {
                                return x.teacherName + '（综合' + x.composite + '分、均分' + x.avgScore + '分、及格率' + x.passRate + '）';
                            }).join('、') + '。'
                    });
                });
            }
            if (!hasStuRank && !awTea.length) {
                blocks.push({ t: 'p', text: '本学期暂无奖项评定记录。' });
            }
        }

        /* ---------- 教材台账（教材库存统计） ---------- */
        if (on('textbook')) {
            blocks.push({ t: 'h1', text: '教材台账' });
            var tx = data.textbooks;
            if (tx.total > 0) {
                var txCatText = tx.rows.slice(0, 6).map(function (r) { return r.name + r.count + '种'; }).join('、');
                blocks.push({
                    t: 'p',
                    text: '本学期在册教材' + tx.total + '种、' + tx.qty + '册，资产总值' + money(tx.value) + '元'
                        + (txCatText ? '；按类别分为' + txCatText : '')
                        + '，教材库存底数清晰，征订与发放台账逐步规范。'
                });
                if (tx.rows.length) {
                    blocks.push({
                        t: 'table',
                        headers: ['教材类别', '种数'],
                        rows: tx.rows.map(function (r) { return [r.name, r.count]; })
                    });
                }
            } else {
                blocks.push({ t: 'p', text: '本学期暂无教材库存台账记录。' });
            }
        }

        /* ========== 政教处 ========== */

        /* ---------- 班级评比（流动红旗） ---------- */
        if (on('classeval')) {
            blocks.push({ t: 'h1', text: '班级评比' });
            var ce = data.classEval;
            if (ce.recordCount > 0) {
                blocks.push({
                    t: 'p',
                    text: '本学期开展班级周评分共' + ce.weekCount + '周，形成评比记录' + ce.recordCount + '条，覆盖' + ce.classCount + '个班级，'
                        + '班级平均得分' + (ce.avg == null ? '-' : ce.avg) + '分，班级间比学赶超氛围良好。'
                });
                if (ce.rows.length) {
                    blocks.push({
                        t: 'table',
                        headers: ['班级', '参评周数', '平均分'],
                        rows: ce.rows.map(function (r) { return [r.className, r.count, r.avg]; })
                    });
                }
                if (ce.topClass.length) {
                    blocks.push({ t: 'p', text: '班级评比平均分位列前三的为' + ce.topClass.map(function (r) { return r.className + '（' + r.avg + '分）'; }).join('、') + '，发挥了示范引领作用。' });
                }
            } else {
                blocks.push({ t: 'p', text: '本学期暂无班级评比记录。' });
            }
        }

        /* ---------- 德育管理 ---------- */
        if (on('moral')) {
            blocks.push({ t: 'h1', text: '政教管理' });
            var mo = data.morals;
            if (mo.recordCount > 0) {
                blocks.push({
                    t: 'p',
                    text: '本学期德育量化考核覆盖' + mo.months.length + '个月份（' + mo.months.map(function (m) { return m + '月'; }).join('、') + '），'
                        + '形成考核记录' + mo.recordCount + '条，参评学生' + mo.studentCount + '人；学期累计加分' + mo.addSum + '分、扣分' + mo.dedSum + '分，'
                        + '学生德育平均终评' + (mo.avg == null ? '-' : mo.avg) + '分。'
                });
                if (mo.topAdd.length) blocks.push({ t: 'p', text: '加分事项主要集中在' + mo.topAdd.map(function (i) { return i.text; }).join('、') + '等方面，学生遵规守纪、争做好事的正向氛围持续巩固。' });
                if (mo.topDed.length) blocks.push({ t: 'p', text: '扣分事项相对集中于' + mo.topDed.map(function (i) { return i.text; }).join('、') + '等方面，是下一阶段行为习惯养成教育的重点。' });
            } else {
                blocks.push({ t: 'p', text: '本学期暂无德育量化考核记录，学生德育评价以日常观察与班级管理为主。' });
            }
            var stuPosMap = data.studentPositions || {};
            var stuPosKeys = Object.keys(stuPosMap);
            if (stuPosKeys.length) {
                var stuPosTotal = 0;
                stuPosKeys.forEach(function (k) { stuPosTotal += stuPosMap[k]; });
                blocks.push({
                    t: 'p',
                    text: '学生干部队伍建设方面，共有' + stuPosTotal + '名学生担任班委、学生会等职务（'
                        + stuPosKeys.slice(0, 8).map(function (k) { return k + stuPosMap[k] + '名'; }).join('、')
                        + (stuPosKeys.length > 8 ? '等' : '') + '），班级自主管理与学生会工作机制运行良好。'
                });
            }
            var moRs = data.resumes;
            if (moRs.studentHonorCount > 0) {
                blocks.push({ t: 'p', text: '评优评先方面，本学期学生档案中累计记载"三好学生、优秀学生干部、先进个人"等各类荣誉' + moRs.studentHonorCount + '条，发挥了先进典型的示范带动作用。' });
            }
        }

        /* ---------- 值周安排 ---------- */
        if (on('weekduty')) {
            blocks.push({ t: 'h1', text: '值周安排' });
            var wd = data.weekDuty;
            if (wd.recordCount > 0) {
                blocks.push({
                    t: 'p',
                    text: '本学期共编排值周安排' + wd.weekCount + '个周次、' + wd.recordCount + '条计划，参与值周教师' + wd.teacherCount + '人'
                        + (wd.slotCount ? '，设置岗位' + wd.slotCount + '个' : '')
                        + '，值周到岗、巡查记录与问题反馈机制运行正常，校园日常管理秩序良好。'
                });
            } else {
                blocks.push({ t: 'p', text: '本学期暂无值周安排记录。' });
            }
        }

        /* ---------- 宿舍管理 ---------- */
        if (on('dorm')) {
            blocks.push({ t: 'h1', text: '宿舍管理' });
            var dm = data.dorm;
            if (dm.inCount > 0 || dm.roomCount > 0) {
                blocks.push({
                    t: 'p',
                    text: '本学期宿舍楼共设' + dm.buildingCount + '个楼层、房间' + dm.roomCount + '间，'
                        + '已安排住校生' + dm.inCount + '人（男生' + dm.male + '人、女生' + dm.female + '人），'
                        + '床位总数' + dm.totalBeds + '个、空床位' + dm.emptyBeds + '个'
                        + (dm.coSleepCount > 0 ? '，同床' + dm.coSleepCount + '人' : '')
                        + '，床位使用率' + dm.occupancyRate + '，'
                        + '宿舍安排总体有序、床位资源利用合理。'
                });
                blocks.push({
                    t: 'table',
                    headers: ['楼层数', '房间数', '在住人数', '男生', '女生', '床位总数', '空床位', '同床人数', '床位使用率'],
                    rows: [[dm.buildingCount, dm.roomCount, dm.inCount, dm.male, dm.female, dm.totalBeds, dm.emptyBeds, dm.coSleepCount || 0, dm.occupancyRate]]
                });
            } else {
                blocks.push({ t: 'p', text: '本学期暂无宿舍住宿安排记录。' });
            }
        }

        /* ========== 财务处 ========== */

        /* ---------- 学杂费管理 ---------- */
        if (on('fee')) {
            blocks.push({ t: 'h1', text: '学杂费管理' });
            var f = data.fees;
            // 收费标准概述（用描述性文字替代硬编码表格，避免制度调整后代码不同步）
            blocks.push({ t: 'p', text: '本学期学校继续执行现行收费标准，主要分为非公司在职职工子女、公司在职职工子女（含胶农子女）、董事长家学生三大类。具体收费项目包括报名费、学费、教材费、学杂费、校服费、图书馆借阅费、借读费（外地户籍）及自愿性补充收费（住宿费、伙食费）。公司在职职工子女执行优待标准：普通职工子女免学费、校服费；上学期平均成绩达80分及以上的优等职工子女，在此基础上进一步免住宿费、伙食费。董事长家学生实行全免政策。' });
            // 本学期实际收缴汇总（有缴费记录才列）
            if (f.totalReceivable > 0) {
                blocks.push({ t: 'h2', text: '本学期收缴情况' });
                blocks.push({
                    t: 'p',
                    text: '本学期学费、教材费等各项学杂费累计应收' + money(f.totalReceivable) + '元，已收' + money(f.totalPaid) + '元，综合收缴率' + f.rate + '；尚有' + f.unpaidStudents + '名学生存在欠费，欠费金额' + money(f.totalArrears) + '元。'
                });
                blocks.push({
                    t: 'table',
                    headers: ['收费项目', '应收金额（元）', '已收金额（元）', '收缴率', '欠费学生数'],
                    rows: f.rows.map(function (r) { return [r.name, money(r.receivable), money(r.paid), r.rate, r.unpaidCount]; })
                });
            } else {
                blocks.push({ t: 'p', text: '本学期暂无学杂费收缴记录。' });
            }
        }

        /* ---------- 伙食费收缴（含报名费） ---------- */
        if (on('mealfee')) {
            blocks.push({ t: 'h1', text: '伙食费收缴' });
            var mf = data.meals;
            if (mf.totalReceivable > 0) {
                // 兜底：只要仍有欠费，收缴率就不应显示为 100%（极小欠费四舍五入时可能出现）
                var mfRate = (mf.totalArrears > 0 && parseFloat(mf.rate) >= 100) ? '99.99%' : mf.rate;
                blocks.push({
                    t: 'p',
                    text: '本学期累计应收伙食费及报名费' + money(mf.totalReceivable) + '元（其中伙食费' + money(mf.totalReceivable - mf.jiaobaoReceivable) + '元、报名费' + money(mf.jiaobaoReceivable) + '元），已收' + money(mf.totalPaid) + '元，收缴率' + mfRate + '；'
                        + (mf.totalArrears > 0 ? '尚欠' + money(mf.totalArrears) + '元，涉及学生' + mf.unpaidStudents + '名。' : '已全部收清。')
                });
                if (mf.rows.length) {
                    blocks.push({
                        t: 'table',
                        headers: ['月份', '应收（元）', '已收（元）', '欠收（元）', '欠费学生数'],
                        rows: mf.rows.map(function (r) { return [r.month, money(r.receivable), money(r.paid), money(r.arrears), r.unpaidCount]; })
                    });
                }
                if (mf.jiaobaoReceivable > 0) {
                    blocks.push({
                        t: 'p',
                        text: '注：报名费' + money(mf.jiaobaoReceivable) + '元（已收' + money(mf.jiaobaoPaid) + '元）虽与学杂费同收，但留校使用不上缴，故纳入伙食费收缴统计'
                            + (mf.jiaobaoReceivable - mf.jiaobaoPaid > 0
                                ? '；报名费尚欠' + money(mf.jiaobaoReceivable - mf.jiaobaoPaid) + '元，为本次欠费的全部来源。上表按月仅统计伙食费，故各月欠收均为0。'
                                : '。')
                    });
                }
            } else {
                blocks.push({ t: 'p', text: '本学期暂无伙食费收缴记录。' });
            }
        }

        /* ---------- 伙食费收支 ---------- */
        if (on('mealfinance')) {
            blocks.push({ t: 'h1', text: '伙食费收支' });
            var mfn = data.meals;
            if (mfn.studentMealIncome > 0 || mfn.otherIncome > 0 || mfn.expenseTotal > 0 || mfn.finRows.length) {
                blocks.push({
                    t: 'p',
                    text: '本学期学生缴交伙食费' + money(mfn.studentMealIncome) + '元，其他来款' + money(mfn.otherIncome) + '元，支出合计' + money(mfn.expenseTotal) + '元，'
                        + (mfn.balance >= 0 ? '收支结余' + money(mfn.balance) + '元' : '收支亏空' + money(-mfn.balance) + '元')
                        + '，账目实行专账管理、按月公示。'
                });
                if (mfn.finRows.length) {
                    blocks.push({
                        t: 'table',
                        headers: ['收支项目', '收入（元）', '支出（元）'],
                        rows: mfn.finRows.map(function (r) { return [r.project, money(r.income), money(r.expense)]; })
                    });
                }
            } else {
                blocks.push({ t: 'p', text: '本学期暂无伙食费收支记录。' });
            }
        }

        /* ---------- 收支账记录 ---------- */
        if (on('incomeledger')) {
            blocks.push({ t: 'h1', text: '收支账记录' });
            var il = data.incomeledger;
            if (il.count > 0) {
                blocks.push({
                    t: 'p',
                    text: '本学期收支账共登记流水' + il.count + '笔，收入合计' + money(il.income) + '元、支出合计' + money(il.expense) + '元，'
                        + (il.balance >= 0 ? '收支结余' + money(il.balance) + '元' : '收支差额' + money(-il.balance) + '元')
                        + '，各项收支逐笔登记、按月归集，账目清晰可查。'
                });
                if (il.rows.length) {
                    blocks.push({
                        t: 'table',
                        headers: ['月份', '收入（元）', '支出（元）', '结余（元）'],
                        rows: il.rows.map(function (r) { return [r.month, money(r.income), money(r.expense), money(r.balance)]; })
                    });
                }
            } else {
                blocks.push({ t: 'p', text: '本学期暂无收支账记录。' });
            }
        }

        /* ---------- 工资表 ---------- */
        if (on('payroll')) {
            blocks.push({ t: 'h1', text: '工资表' });
            var pay = data.payroll;
            if (pay.count > 0) {
                blocks.push({
                    t: 'p',
                    text: '本学期共编制工资表' + pay.monthCount + '个月、涉及教职工' + pay.personCount + '人，实发工资合计' + money(pay.netTotal) + '元'
                        + (pay.personCount > 0 ? '，人均约' + money(pay.netTotal / pay.personCount) + '元/学期' : '')
                        + '，工资核算与发放按月造册、手续完备。'
                });
            } else {
                blocks.push({ t: 'p', text: '本学期暂无工资表记录。' });
            }
        }

        /* ---------- 超市台账 ---------- */
        if (on('supermarket')) {
            blocks.push({ t: 'h1', text: '超市台账' });
            var sm = data.supermarket;
            if (sm.itemCount > 0) {
                blocks.push({
                    t: 'p',
                    text: '本学期经营商品' + sm.itemCount + '种，进货总金额' + money(sm.purchaseTotal) + '元，'
                        + '销售' + sm.saleQty + '件、销售金额' + money(sm.saleAmount) + '元'
                        + (sm.expiredQty > 0 ? '，过期或损坏' + sm.expiredQty + '件、金额' + money(sm.expiredAmount) + '元' : '')
                        + (sm.profit >= 0 ? '，实现经营盈利' + money(sm.profit) + '元' : '，经营出现亏损' + money(-sm.profit) + '元')
                        + '，货款收支纳入学校统一管理。'
                });
            } else {
                blocks.push({ t: 'p', text: '本学期暂无超市经营台账记录。' });
            }
        }

        /* ---------- 财务处台账 ---------- */
        if (on('finledger')) {
            blocks.push({ t: 'h1', text: '财务处台账' });
            var fa = data.finAssets;
            if (fa.total > 0) {
                var faCats = Object.keys(fa.byCategory).sort(function (a, b) { return fa.byCategory[b] - fa.byCategory[a]; });
                blocks.push({
                    t: 'p',
                    text: '本学期财务处登记在册办公用品与设备' + fa.total + '项、数量合计' + fa.qty
                        + (fa.value > 0 ? '、账面价值约' + money(fa.value) + '元' : '')
                        + (faCats.length ? '，涵盖' + faCats.slice(0, 6).map(function (k) { return k + fa.byCategory[k] + '项'; }).join('、') + '等类别' : '')
                        + '，资产编号一物一号、出入库流水可追溯。'
                });
                blocks.push({
                    t: 'table',
                    headers: ['类别', '条目数'],
                    rows: faCats.map(function (k) { return [k, fa.byCategory[k]]; })
                });
            } else {
                blocks.push({ t: 'p', text: '本学期暂无财务处台账登记记录。' });
            }
        }

        /* ---------- 食堂台账（食堂固定资产统计） ---------- */
        if (on('canteen')) {
            blocks.push({ t: 'h1', text: '食堂台账' });
            var can = data.canteen;
            if (can.total > 0) {
                var canStParts = ['在用', '闲置', '维修中', '已报废'].filter(function (k) { return can.byStatus[k]; })
                    .map(function (k) { return k + can.byStatus[k] + '项'; });
                blocks.push({
                    t: 'p',
                    text: '本学期在册食堂固定资产' + can.total + '项、' + can.qty + '件，资产原值合计' + money(can.value) + '元'
                        + (canStParts.length ? '；按使用状态分为' + canStParts.join('、') : '')
                        + '，食堂设备台账清晰、专人保管。'
                });
                if (can.rows.length) {
                    blocks.push({
                        t: 'table',
                        headers: ['类别', '项数'],
                        rows: can.rows.map(function (r) { return [r.name, r.count]; })
                    });
                }
            } else {
                blocks.push({ t: 'p', text: '本学期暂无食堂固定资产台账记录。' });
            }
        }

        /* ========== 总务处 ========== */

        /* ---------- 学校台账 ---------- */
        if (on('ledger')) {
            blocks.push({ t: 'h1', text: '学校台账' });
            var az = data.assets;
            if (az.total > 0) {
                var stParts = ['在用', '闲置', '维修中', '已报废'].filter(function (k) { return az.byStatus[k]; })
                    .map(function (k) { return k + az.byStatus[k] + '项'; });
                blocks.push({
                    t: 'p',
                    text: '学校台账在册固定资产' + az.total + '项，资产原值合计' + money(az.totalValue) + '元'
                        + (stParts.length ? '；按使用状态分为' + stParts.join('、') : '')
                        + '，资产账目清晰、专人保管。'
                });
                if (az.rows.length) {
                    blocks.push({
                        t: 'table',
                        headers: ['类别', '项数', '数量', '资产金额（元）'],
                        rows: az.rows.map(function (r) { return [r.name, r.count, r.qty, money(r.value)]; })
                    });
                }
            } else {
                blocks.push({ t: 'p', text: '学校台账暂无固定资产登记记录。' });
            }
        }

        /* ---------- 图书馆台账（馆藏图书统计） ---------- */
        if (on('library')) {
            blocks.push({ t: 'h1', text: '图书馆台账' });
            var lib = data.library;
            if (lib.total > 0) {
                var libStParts = ['在架', '借出', '修补中', '已注销'].filter(function (k) { return lib.byStatus[k]; })
                    .map(function (k) { return k + lib.byStatus[k] + '种'; });
                blocks.push({
                    t: 'p',
                    text: '本学期在册馆藏图书' + lib.total + '种、' + lib.qty + '册，资产总值' + money(lib.value) + '元'
                        + (libStParts.length ? '；按使用状况分为' + libStParts.join('、') : '')
                        + '，馆藏图书底数清晰、登记规范。'
                });
                if (lib.rows.length) {
                    blocks.push({
                        t: 'table',
                        headers: ['图书类别', '种数'],
                        rows: lib.rows.map(function (r) { return [r.name, r.count]; })
                    });
                }
            } else {
                blocks.push({ t: 'p', text: '本学期暂无馆藏图书台账记录。' });
            }
        }

        /* ---------- 校服台账（校服物品统计） ---------- */
        if (on('uniform')) {
            blocks.push({ t: 'h1', text: '校服台账' });
            var un = data.uniforms;
            if (un.total > 0) {
                var unStParts = ['库存', '已发放', '破损', '报废'].filter(function (k) { return un.byStatus[k]; })
                    .map(function (k) { return k + un.byStatus[k] + '种'; });
                blocks.push({
                    t: 'p',
                    text: '本学期在册校服物品' + un.total + '种、' + un.qty + '件，资产总值' + money(un.value) + '元'
                        + (unStParts.length ? '；按状态分为' + unStParts.join('、') : '')
                        + '，校服库存底数清晰、登记规范。'
                });
                if (un.rows.length) {
                    blocks.push({
                        t: 'table',
                        headers: ['物品类别', '种数'],
                        rows: un.rows.map(function (r) { return [r.name, r.count]; })
                    });
                }
            } else {
                blocks.push({ t: 'p', text: '本学期暂无校服物品台账记录。' });
            }
        }

        /* ========== 教师考核 ========== */

        /* ---------- 教师考核（考核成绩：师德/常规/成效/德育） ---------- */
        if (on('teachereval')) {
            blocks.push({ t: 'h1', text: '教师考核' });
            var te = data.teachEval;
            if (te.recordCount > 0) {
                blocks.push({
                    t: 'p',
                    text: '本学期组织教师考核' + te.roundCount + '个轮次，形成考核评分记录' + te.recordCount + '条，覆盖教职工' + te.teacherCount + '人'
                        + (te.avg != null ? (te.avgIsPercent ? '，考核平均得分' + te.avg + '分' : '，板块记录平均折算分' + te.avg + '分（板块满分' + te.scale + '分）') : '')
                        + '，师德与职业行为、教学常规、教学成效、德育管理等板块考核同步开展。'
                });
                if (te.sections.length) {
                    blocks.push({
                        t: 'table',
                        headers: ['考核板块', '记录数', '平均得分'],
                        rows: te.sections.map(function (r) { return [r.name, r.count, r.avg]; })
                    });
                }
            } else {
                blocks.push({ t: 'p', text: '本学期暂无教师考核评分记录。' });
            }
        }

        /* ---------- 教师考勤 ---------- */
        if (on('attendance')) {
            blocks.push({ t: 'h1', text: '教师考勤' });
            var at = data.attendance;
            if (at.recordCount > 0) {
                blocks.push({
                    t: 'p',
                    text: '本学期共登记教师考勤' + at.recordCount + '条、覆盖' + at.monthCount + '个月份、' + at.teacherCount + '名教职工'
                        + (at.hasDetail
                            ? '，累计出勤' + at.attendDays + '人天；其中迟到' + at.late + '人次、早退' + at.early + '人次、病假' + at.sick + '天、事假' + at.personal + '天、旷工' + at.absent + '人次。'
                            : '；现有记录为常规检查登记，出勤天数、迟到早退等明细尚未录入，考勤台账有待补全。')
                });
            } else {
                blocks.push({ t: 'p', text: '本学期暂无教师考勤记录。' });
            }
        }

        /* ---------- 对外交流与来访接待（用户手填专项补充） ---------- */
        var partyText = opts.party ? String(opts.party).trim() : '';
        if (partyText) {
            blocks.push({ t: 'h1', text: '对外交流与来访接待' });
            partyText.split(/\n+/).forEach(function (line) {
                line = line.trim();
                if (line) blocks.push({ t: 'p', text: line });
            });
        }

        /* ---------- 校园安全（必备板块，有手填则用手填，无则用通用框架） ---------- */
        var safetyText = opts.safety ? String(opts.safety).trim() : '';
        blocks.push({ t: 'h1', text: '校园安全工作' });
        if (safetyText) {
            safetyText.split(/\n+/).forEach(function (line) {
                line = line.trim();
                if (line) blocks.push({ t: 'p', text: line });
            });
        } else {
            blocks.push({ t: 'p', text: '学校始终坚持"安全第一、预防为主、综合治理"的方针，把校园安全作为各项工作的重中之重，常抓不懈。' });
            blocks.push({ t: 'p', text: '一是强化安全教育。利用升旗仪式、主题班会、安全课等多种形式，常态化开展交通安全、消防安全、防溺水、防踩踏、防校园欺凌、食品安全等专题教育，提升师生安全意识和自护自救能力。' });
            blocks.push({ t: 'p', text: '二是常态化隐患排查。落实"日巡查、周复查、月大查"机制，对校舍、水电、消防、食堂、宿舍等重点区域开展隐患排查整治，实行闭环管理，节假日落实专人值守。' });
        }

        /* ---------- 体艺与劳动教育（用户手填专项补充） ---------- */
        var artsText = opts.artsSports ? String(opts.artsSports).trim() : '';
        if (artsText) {
            blocks.push({ t: 'h1', text: '体育、艺术与劳动教育' });
            artsText.split(/\n+/).forEach(function (line) {
                line = line.trim();
                if (line) blocks.push({ t: 'p', text: line });
            });
        }

        /* ---------- 家校协同（用户手填专项补充） ---------- */
        var hsText = opts.homeSchool ? String(opts.homeSchool).trim() : '';
        if (hsText) {
            blocks.push({ t: 'h1', text: '家校社协同育人' });
            hsText.split(/\n+/).forEach(function (line) {
                line = line.trim();
                if (line) blocks.push({ t: 'p', text: line });
            });
        }

        /* ---------- 补充说明（用户手填，原文写入） ---------- */
        if (opts.extra && String(opts.extra).trim()) {
            blocks.push({ t: 'h1', text: '本学期重点与特色工作补充' });
            String(opts.extra).trim().split(/\n+/).forEach(function (line) {
                line = line.trim();
                if (line) blocks.push({ t: 'p', text: line });
            });
        }

        /* ---------- 七、存在的问题与不足 ---------- */
        if (on('problems')) {
            blocks.push({ t: 'h1', text: '存在的问题与不足' });
            // 校园安全未填写实际数据时，作为问题提示的一部分（不重复手填内容）
            if (!safetyText) {
                problems.push({ key: 'safetyFill', text: '校园安全工作目前采用通用框架表述，建议补充本学期安全教育具体场次、隐患排查整改数量等实际数据，使总结更具说服力。' });
            }
            var shown = problems.filter(function (p2, i, arr) {
                return arr.map(function (x) { return x.key; }).indexOf(p2.key) === i;
            });
            if (!shown.length) {
                blocks.push({ t: 'p', text: '本学期各项工作运行平稳，未发现突出问题。' });
            } else {
                shown.forEach(function (p2) { blocks.push({ t: 'h3', text: p2.text }); });
                blocks.push({ t: 'p', text: '对上述问题，学校将坚持问题导向，逐项建立台账，明确责任人和整改时限，切实加以解决。' });
            }
        }

        /* ---------- 八、今后努力方向（结合实际问题与数据洞察给出针对性建议） ---------- */
        if (on('outlook')) {
            blocks.push({ t: 'h1', text: '今后努力方向' });
            var plans = [];
            // 根据勾选的模块动态生成努力方向
            if (on('exam') || on('score')) {
                plans.push('狠抓教学常规与质量监测。持续规范备课、上课、作业、考试各环节管理，用好成绩数据分析，强化薄弱学科教研和学困生帮扶，促进班际、学科间均衡提升。');
            }
            if (on('moral') || on('classeval')) {
                plans.push('深化德育与学生管理。健全月度德育量化考核和班级周评比机制，加强行为习惯养成教育和家校协同，发挥表彰激励作用，促进学生全面发展。');
            }
            if (on('teacher') || on('course')) {
                plans.push('加强师资队伍建设。抓好教师培训、教研活动和班主任队伍建设，鼓励教师提升学历层次与业务能力，稳定并优化教师结构。');
            }
            if (on('fee') || on('mealfee') || on('mealfinance') || on('dorm')) {
                plans.push('规范后勤财务与宿舍管理。严格执行收费公示制度，及时做好综合收费与伙食费催缴，规范伙食费专账核算和按月公示；完善宿舍分配与床位管理，保障住校生住宿安全与生活秩序，保障校园正常运转。');
            }
            // 始终包含信息化建设
            plans.push('提升管理信息化水平。及时、完整录入学籍、成绩、德育、收费、宿舍、教材、图书馆、校服、食堂等各类数据，发挥信息系统在管理决策中的支撑作用。');
            // 基于实际问题给出针对性整改方向（与"存在问题与不足"一一呼应）
            if (problems.length) {
                plans.push('坚持问题导向、建立整改台账。对前述发现的问题逐项明确责任人、整改措施和完成时限，定期跟踪问效，确保整改落地见效。');
            }
            // 基于分析洞察补充方向性建议
            if (insights.analysis.length) {
                plans.push('注重数据研判与持续改进。用好本学期形成的办学质量分析结论，针对学科短板、班际差距、师生比偏高、收费完成度不高等具体问题，分类施策、动态跟踪、持续改进。');
            }
            plans.forEach(function (text) { blocks.push({ t: 'h3', text: text }); });
            blocks.push({ t: 'p', text: '总之，新的学期，我校将继续坚持立德树人根本任务，务实进取、补齐短板，不断提升办学质量与管理水平，努力办好让学生安心、家长放心、社会满意的教育。' });
        }

        /* ---------- 落款 ---------- */
        blocks.push({ t: 'sig', text: schoolName });
        blocks.push({ t: 'sig', text: todayCN() });

        /* ---------- 附：数据统计表（严格随勾选模块输出，未选模块不出附表） ---------- */
        var appxTables = [];
        var seq = 0;
        function pushAppx(title, headers, rows) {
            seq++;
            appxTables.push({ t: 'appx', text: '附表' + toCN(seq) + '  ' + title });
            appxTables.push({ t: 'table', headers: headers, rows: rows });
        }
        /* 学籍管理 → 各班级学生分布表 */
        if (on('student') && data.students.classRows.length) {
            pushAppx('各班级学生分布表',
                ['年级', '班级', '班主任', '人数', '男', '女', '住校'],
                data.students.classRows.map(function (r) {
                    return [r.gradeName, r.className, r.headTeacher || '-', r.total, r.male, r.female, r.boarder];
                })
            );
        }
        /* 成绩管理 → 学科成绩 / 班级均分 */
        if (on('score') && data.scores.subjectRows.length) {
            pushAppx('各学科成绩统计表',
                ['学科', '记录数', '平均分', '及格人数', '及格率', '优秀人数', '不及格人数'],
                data.scores.subjectRows.map(function (r) {
                    return [r.name, r.count, r.avg, r.pass, r.passRate, r.excel, r.fail];
                })
            );
        }
        if (on('score') && data.scores.classAvgRows.length) {
            pushAppx('各班平均成绩统计表',
                ['班级', '成绩条数', '平均分'],
                data.scores.classAvgRows.map(function (r) { return [r.name, r.count, r.avg]; })
            );
        }
        /* 奖项管理 → 学生成绩表彰名单 / 教师教学成效奖 */
        var awardAppxRows = [];
        data.scores.awardsSchool.forEach(function (x, i) {
            awardAppxRows.push(['全校', '第' + (i + 1) + '名', x.name, x.gradeName + x.className, x.avg]);
        });
        data.scores.awardsByGrade.forEach(function (g) {
            g.top.forEach(function (x, i) {
                awardAppxRows.push([g.gradeName, '第' + (i + 1) + '名', x.name, '—', x.avg]);
            });
        });
        // 班级前三名也加入附表，兑现"详见文末附表"的承诺
        var classAwardAppxRows = [];
        data.scores.awardsByClass.forEach(function (c) {
            c.top.forEach(function (x, i) {
                classAwardAppxRows.push([c.className, '第' + (i + 1) + '名', x.name, x.avg]);
            });
        });
        if (on('award') && awardAppxRows.length) {
            pushAppx('学期学习成绩表彰名单（学校、年级前三名）',
                ['范围', '名次', '学生', '班级', '综合平均分'],
                awardAppxRows
            );
        }
        if (on('award') && classAwardAppxRows.length) {
            pushAppx('班级学习成绩表彰名单（各班前三名）',
                ['班级', '名次', '学生', '综合平均分'],
                classAwardAppxRows
            );
        }
        var teacherAwardRows = [];
        data.scores.teacherAwards.forEach(function (cat) {
            cat.top.forEach(function (x, i) {
                teacherAwardRows.push([cat.name, '第' + (i + 1) + '名', x.teacherName, x.courseCount, x.studentCount, x.avgScore, x.passRate, x.composite]);
            });
        });
        if (on('award') && teacherAwardRows.length) {
            pushAppx('教师教学成效奖（三类学科前三名）',
                ['学科类别', '名次', '教师', '授课班级数', '参评学生人次', '加权平均分', '加权及格率', '综合评分'],
                teacherAwardRows
            );
        }
        /* 班级评比 → 班级评比统计表 */
        if (on('classeval') && data.classEval && data.classEval.rows.length) {
            pushAppx('班级评比统计表',
                ['班级', '参评周数', '平均分'],
                data.classEval.rows.map(function (r) { return [r.className, r.count, r.avg]; })
            );
        }
        /* 学杂费管理 → 综合收费分项收缴统计表 */
        if (on('fee') && data.fees.rows.length) {
            pushAppx('综合收费分项收缴统计表',
                ['收费项目', '应收（元）', '已收（元）', '收缴率', '欠费学生数'],
                data.fees.rows.map(function (r) { return [r.name, money(r.receivable), money(r.paid), r.rate, r.unpaidCount]; })
            );
        }
        /* 伙食费收缴 → 分月收缴统计表 */
        if (on('mealfee') && data.meals.rows.length) {
            pushAppx('伙食费分月收缴统计表',
                ['月份', '应收（元）', '已收（元）', '欠收（元）', '欠费学生数'],
                data.meals.rows.map(function (r) { return [r.month, money(r.receivable), money(r.paid), money(r.arrears), r.unpaidCount]; })
            );
        }
        /* 伙食费收支 → 收支项目统计表 */
        if (on('mealfinance') && data.meals.finRows.length) {
            pushAppx('伙食费收支项目统计表',
                ['收支项目', '收入（元）', '支出（元）'],
                data.meals.finRows.map(function (r) { return [r.project, money(r.income), money(r.expense)]; })
            );
        }
        /* 超市台账 → 经营统计表 */
        if (on('supermarket') && data.supermarket.rows && data.supermarket.rows.length) {
            var smItemCost = !!data.supermarket.hasItemCost;
            pushAppx('超市经营统计表',
                ['商品', '进货数量', '进货金额（元）', '销售数量', '销售金额（元）', '盈利（元）'],
                data.supermarket.rows.map(function (r) {
                    return [r.name, r.purchaseQty, smItemCost ? money(r.purchaseAmount) : '—',
                        r.saleQty, money(r.saleAmount), smItemCost ? money(r.profit) : '—'];
                })
            );
            if (!smItemCost) {
                appxTables.push({ t: 'p', text: '注：本学期进货成本按月整单登记（合计' + money(data.supermarket.purchaseTotal)
                    + '元），未分摊到单品，故单品进货金额与盈利不作列示；全校经营盈利合计' + money(data.supermarket.profit)
                    + '元，以正文「超市台账」为准。' });
            }
        }
        /* 学校台账 → 校产分类统计表 */
        if (on('ledger') && data.assets.rows && data.assets.rows.length) {
            pushAppx('校产分类统计表',
                ['类别', '项数', '数量', '金额（元）'],
                data.assets.rows.map(function (r) { return [r.name, r.count, r.qty, money(r.value)]; })
            );
        }
        /* 宿舍管理 → 宿舍管理统计表 */
        if (on('dorm') && data.dorm && (data.dorm.inCount > 0 || data.dorm.roomCount > 0)) {
            pushAppx('宿舍管理统计表',
                ['楼层数', '房间数', '在住人数', '男生', '女生', '床位总数', '空床位', '同床人数', '床位使用率'],
                [[data.dorm.buildingCount, data.dorm.roomCount, data.dorm.inCount, data.dorm.male, data.dorm.female, data.dorm.totalBeds, data.dorm.emptyBeds, data.dorm.coSleepCount || 0, data.dorm.occupancyRate]]
            );
        }
        /* 教材台账 → 教材分类统计表 */
        if (on('textbook') && data.textbooks.rows && data.textbooks.rows.length) {
            pushAppx('教材分类统计表',
                ['教材类别', '种数'],
                data.textbooks.rows.map(function (r) { return [r.name, r.count]; })
            );
        }
        /* 食堂台账 → 食堂资产分类统计表 */
        if (on('canteen') && data.canteen.rows && data.canteen.rows.length) {
            pushAppx('食堂资产分类统计表',
                ['类别', '项数'],
                data.canteen.rows.map(function (r) { return [r.name, r.count]; })
            );
        }
        /* 图书馆台账 → 馆藏图书分类统计表 */
        if (on('library') && data.library.rows && data.library.rows.length) {
            pushAppx('馆藏图书分类统计表',
                ['图书类别', '种数'],
                data.library.rows.map(function (r) { return [r.name, r.count]; })
            );
        }
        /* 校服台账 → 校服物品分类统计表 */
        if (on('uniform') && data.uniforms.rows && data.uniforms.rows.length) {
            pushAppx('校服物品分类统计表',
                ['物品类别', '种数'],
                data.uniforms.rows.map(function (r) { return [r.name, r.count]; })
            );
        }
        if (appxTables.length) {
            blocks.push({ t: 'pagebreak' });
            blocks.push({ t: 'appxTitle', text: '附：本学期数据统计表' });
            appxTables.forEach(function (b) { blocks.push(b); });
        }

        /* 空章节裁剪：整章只有一句「暂无…记录」的模块不再单列，避免通篇占位 */
        var keptBlocks = [];
        for (var pi = 0; pi < blocks.length; pi++) {
            var blk = blocks[pi];
            if (blk.t !== 'h1') { keptBlocks.push(blk); continue; }
            var bj = pi + 1, body = [];
            while (bj < blocks.length && blocks[bj].t !== 'h1' && blocks[bj].t !== 'appxTitle' && blocks[bj].t !== 'pagebreak') {
                body.push(blocks[bj]); bj++;
            }
            var onlyPlaceholder = body.length === 1 && body[0].t === 'p'
                && /暂无|尚未/.test(body[0].text) && String(body[0].text).length < 60;
            if (onlyPlaceholder) { pi = bj - 1; continue; }
            keptBlocks.push(blk);
        }
        blocks = keptBlocks;

        return {
            term: term,
            termInfo: info,
            schoolName: schoolName,
            blocks: blocks,
            generatedAt: new Date().toLocaleString('zh-CN')
        };
    }

    function toCN(n) {
        return ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十'][n - 1] || String(n);
    }

    /* =============================================================
     * 五、HTML 预览
     * ============================================================= */
    /* 红头文件 / 公章图片：优先用内嵌 base64（doc-assets.js），离线 file://、打包后都可用；
       没有内嵌时退回 tupian 目录相对路径 */
    function docAssetSrc(name, asset) {
        if (asset && asset.b64) return 'data:image/png;base64,' + asset.b64;
        var p = (String(document.location.pathname).indexOf('/pages/') >= 0) ? '../tupian/' + name : 'tupian/' + name;
        try { return new URL(p, document.baseURI).href; } catch (e) { return p; }
    }
    function docAssetGroup() { return global.SJ_DOC_ASSETS || {}; }
    var HEAD_RED_SRC = docAssetSrc('红色文件头.png', docAssetGroup().headRed);
    var SEAL_RED_SRC = docAssetSrc('红色公章.png', docAssetGroup().sealRed);

    function b64ToBytes(b64) {
        var bin = atob(b64);
        var bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return bytes;
    }
    /* 版心宽度（缇）：A4 210mm - 左28mm - 右26mm */
    var CONTENT_TW = 8844;

    function renderBlocksHtml(report) {
        function toCN(n) {
            if (n <= 10) return ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'][n - 1];
            if (n < 20) return '十' + ['一', '二', '三', '四', '五', '六', '七', '八', '九'][n - 11];
            var tens = Math.floor(n / 10), units = n % 10;
            var tensStr = ['十', '二十', '三十', '四十', '五十', '六十', '七十', '八十', '九十'][tens - 1];
            return units ? tensStr + ['一', '二', '三', '四', '五', '六', '七', '八', '九'][units - 1] : tensStr;
        }
        var CN = [];
        for (var i = 1; i <= 99; i++) CN.push(toCN(i));
        var h1n = 0, h2n = 0, h3n = 0;
        var html = '';
        for (var bi = 0; bi < report.blocks.length; bi++) {
            var b = report.blocks[bi];
            if (b.t === 'dochead') {
                html += '<div class="ai-doc-head-img"><img src="' + HEAD_RED_SRC + '" alt="文件头"></div>';
            } else if (b.t === 'docno') {
                // 不再输出发文字号与红色分隔线（公文标注不入正式文本）
            } else if (b.t === 'title') {
                html += '<h1 class="ai-doc-title">' + esc(b.text) + '</h1>';
            } else if (b.t === 'h1') {
                h1n++; h2n = 0; h3n = 0;
                html += '<h2 class="ai-doc-h1">' + CN[h1n - 1] + '、' + esc(b.text) + '</h2>';
            } else if (b.t === 'h2') {
                h2n++; h3n = 0;
                html += '<h3 class="ai-doc-h2">（' + CN[h2n - 1] + '）' + esc(b.text) + '</h3>';
            } else if (b.t === 'h3') {
                h3n++;
                html += '<p class="ai-doc-p ai-doc-h3">' + h3n + '. ' + esc(b.text) + '</p>';
            } else if (b.t === 'p') {
                html += '<p class="ai-doc-p">' + esc(b.text) + '</p>';
            } else if (b.t === 'salute') {
                html += '<p class="ai-doc-p ai-doc-salute">' + esc(b.text) + '</p>';
            } else if (b.t === 'sig') {
                // 落款整体（单位 + 成文日期）配红色公章，压在署名上
                var sigLines = [b.text];
                while (bi + 1 < report.blocks.length && report.blocks[bi + 1].t === 'sig') {
                    sigLines.push(report.blocks[++bi].text);
                }
                html += '<div class="ai-doc-sign">' +
                    '<img class="ai-doc-seal" src="' + SEAL_RED_SRC + '" alt="公章">';
                sigLines.forEach(function (t) { html += '<p class="ai-doc-sig">' + esc(t) + '</p>'; });
                html += '</div>';
            } else if (b.t === 'appxTitle') {
                h1n = 0; h2n = 0; h3n = 0;
                html += '<h2 class="ai-doc-appx-title">' + esc(b.text) + '</h2>';
            } else if (b.t === 'appx') {
                html += '<h3 class="ai-doc-appx">' + esc(b.text) + '</h3>';
            } else if (b.t === 'pagebreak') {
                html += '<div class="ai-doc-pagebreak"></div>';
            } else if (b.t === 'table') {
                html += '<div class="ai-doc-table-wrap"><table class="ai-doc-table"><thead><tr>';
                b.headers.forEach(function (h) { html += '<th>' + esc(h) + '</th>'; });
                html += '</tr></thead><tbody>';
                b.rows.forEach(function (r) {
                    html += '<tr>';
                    r.forEach(function (c) { html += '<td>' + esc(c == null ? '' : c) + '</td>'; });
                    html += '</tr>';
                });
                html += '</tbody></table></div>';
            }
        }
        return html;
    }

    function esc(s) {
        if (s == null) return '';
        if (SJ.Utils && SJ.Utils.escape) return SJ.Utils.escape(String(s));
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    /* =============================================================
     * 六、Word（docx）导出 —— 按 GB/T 9704—2012 规范排版
     * ============================================================= */
    var FONT_BODY = { ascii: 'Times New Roman', eastAsia: '仿宋', hAnsi: 'Times New Roman', cs: 'Times New Roman' };
    var FONT_TITLE = { ascii: 'Times New Roman', eastAsia: '宋体', hAnsi: 'Times New Roman', cs: 'Times New Roman' };
    var FONT_H1 = { ascii: 'Times New Roman', eastAsia: '黑体', hAnsi: 'Times New Roman', cs: 'Times New Roman' };
    var FONT_H2 = { ascii: 'Times New Roman', eastAsia: '楷体', hAnsi: 'Times New Roman', cs: 'Times New Roman' };
    var LINE_EXACT = 560; // 固定行距28磅 = 28×20

    function mm2twip(mm) { return Math.round(mm * 56.6929); }

    /* 红头文件图片（Word 内嵌）：与「办公室发布通知」导出一致，宽 590px = 版心满宽 */
    function buildHeadImgRun() {
        var ImageRun = D('ImageRun');
        var asset = docAssetGroup().headRed;
        if (!ImageRun || !asset || !asset.b64) return null;
        try {
            return new ImageRun({ data: b64ToBytes(asset.b64), type: 'png', transformation: { width: 590, height: 124 } });
        } catch (e) {
            console.warn('[AI汇报] 文件头图片插入失败，退回红色文字头：', e);
            return null;
        }
    }
    /* 红色公章（Word 浮动图片）：压在落款（单位 + 日期）整体中间 */
    function buildSealRun(sigLines) {
        var ImageRun = D('ImageRun');
        var asset = docAssetGroup().sealRed;
        if (!ImageRun || !asset || !asset.b64) return null;
        var twOf = function (t) {
            return String(t).split('').reduce(function (n, c) { return n + (/[\x00-\xff]/.test(c) ? 160 : 320); }, 0);
        };
        var maxW = 0;
        sigLines.forEach(function (t) { maxW = Math.max(maxW, twOf(t)); });
        var n = sigLines.length;
        // 落款右对齐：右缘贴版心右边线，块中心线 = 版心右边线 - maxW/2；640 缇 = 公章半径（128px≈1920缇的一半）
        var centerX = CONTENT_TW - maxW / 2;
        try {
            return new ImageRun({
                data: b64ToBytes(asset.b64),
                type: 'png',
                transformation: { width: 128, height: 128 },
                floating: {
                    horizontalPosition: { relative: 'column', offset: Math.max(0, Math.round((centerX - 960) * 635)) },
                    verticalPosition: { relative: 'paragraph', offset: Math.round((560 + (n * 560) / 2 - 960) * 635) },
                    behindDocument: false,
                    allowOverlap: true
                }
            });
        } catch (e) {
            console.warn('[AI汇报] 公章图片插入失败：', e);
            return null;
        }
    }

    function run(text, opts) {
        var TextRun = D('TextRun');
        var o = { text: String(text == null ? '' : text), font: opts.font || FONT_BODY, size: opts.size || 32 };
        if (opts.bold) o.bold = true;
        if (opts.color) o.color = opts.color;
        return new TextRun(o);
    }

    function para(text, opts) {
        var Paragraph = D('Paragraph');
        var AlignmentType = D('AlignmentType');
        var LineRuleType = D('LineRuleType');
        opts = opts || {};
        var pOpts = {
            alignment: opts.align || AlignmentType.JUSTIFIED,
            spacing: { line: opts.line || LINE_EXACT, lineRule: (LineRuleType ? LineRuleType.EXACT : 'exact'), before: opts.before || 0, after: opts.after || 0 },
            children: [run(text, opts)]
        };
        if (opts.indent) pOpts.indent = opts.indent;
        return new Paragraph(pOpts);
    }

    function tableBorders() {
        var one = { style: 'single', size: 6, color: '000000' };
        return { top: one, bottom: one, left: one, right: one, insideHorizontal: one, insideVertical: one };
    }

    function tcell(text, opts) {
        opts = opts || {};
        var TableCell = D('TableCell');
        var Paragraph = D('Paragraph');
        var AlignmentType = D('AlignmentType');
        var WidthType = D('WidthType');
        var cellOpts = {
            verticalAlign: 'center',
            children: [new Paragraph({
                alignment: opts.align || AlignmentType.CENTER,
                spacing: { before: 20, after: 20, line: 280, lineRule: (D('LineRuleType') ? D('LineRuleType').AUTO : 'auto') },
                children: [run(text == null ? '' : text, { font: opts.bold ? FONT_TITLE : FONT_BODY, size: 22, bold: !!opts.bold })]
            })]
        };
        if (opts.shading) cellOpts.shading = { fill: opts.shading, type: 'clear', color: 'auto' };
        if (opts.columnSpan) cellOpts.columnSpan = opts.columnSpan;
        return new TableCell(cellOpts);
    }

    function buildDocxTable(block) {
        var Table = D('Table');
        var WidthType = D('WidthType');
        var TableRow = D('TableRow');
        var header = new TableRow({
            tableHeader: true,
            children: block.headers.map(function (h) { return tcell(h, { bold: true, shading: 'F2F2F2' }); })
        });
        var rows = block.rows.map(function (r) {
            return new TableRow({ children: r.map(function (c) { return tcell(c); }) });
        });
        return new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: tableBorders(),
            rows: [header].concat(rows)
        });
    }

    function exportDocx(report) {
        if (!docxLib) {
            return Promise.reject(new Error('docx.js 库未加载'));
        }
        var Document = D('Document');
        var Packer = D('Packer');
        var Paragraph = D('Paragraph');
        var AlignmentType = D('AlignmentType');
        var PageBreak = D('PageBreak');
        function toCN(n) {
            if (n <= 10) return ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'][n - 1];
            if (n < 20) return '十' + ['一', '二', '三', '四', '五', '六', '七', '八', '九'][n - 11];
            var tens = Math.floor(n / 10), units = n % 10;
            var tensStr = ['十', '二十', '三十', '四十', '五十', '六十', '七十', '八十', '九十'][tens - 1];
            return units ? tensStr + ['一', '二', '三', '四', '五', '六', '七', '八', '九'][units - 1] : tensStr;
        }
        var CN = [];
        for (var i = 1; i <= 99; i++) CN.push(toCN(i));

        var h1n = 0, h2n = 0, h3n = 0;
        var children = [];

        for (var bi = 0; bi < report.blocks.length; bi++) {
            var b = report.blocks[bi];
            if (b.t === 'dochead') {
                // 发文机关标志：红色文件头图片（取不到图片时退回红色大字）
                var headRun = buildHeadImgRun();
                children.push(new Paragraph({
                    alignment: AlignmentType.CENTER,
                    spacing: headRun
                        ? { before: 0, after: 600 }
                        : { before: 0, after: 120, line: 600, lineRule: (D('LineRuleType') ? D('LineRuleType').EXACT : 'exact') },
                    children: [headRun || run(b.text, { font: FONT_TITLE, size: 56, bold: true, color: 'FF0000' })]
                }));
            } else if (b.t === 'docno') {
                // 不再输出发文字号与红色分隔线（公文标注不入正式文本）
            } else if (b.t === 'title') {
                h1n = 0; h2n = 0; h3n = 0;
                children.push(new Paragraph({
                    alignment: AlignmentType.CENTER,
                    spacing: { before: 240, after: 480, line: 600, lineRule: (D('LineRuleType') ? D('LineRuleType').EXACT : 'exact') },
                    children: [run(b.text, { font: FONT_TITLE, size: 44, bold: true })]
                }));
            } else if (b.t === 'h1') {
                h1n++; h2n = 0; h3n = 0;
                children.push(para(CN[h1n - 1] + '、' + b.text, { font: FONT_H1, size: 32, indent: { firstLine: 640 }, before: 60 }));
            } else if (b.t === 'h2') {
                h2n++; h3n = 0;
                children.push(para('（' + CN[h2n - 1] + '）' + b.text, { font: FONT_H2, size: 32, bold: true, indent: { firstLine: 640 } }));
            } else if (b.t === 'h3') {
                h3n++;
                children.push(para(h3n + '. ' + b.text, { font: FONT_BODY, size: 32, indent: { firstLine: 640 } }));
            } else if (b.t === 'p') {
                children.push(para(b.text, { font: FONT_BODY, size: 32, indent: { firstLine: 640 } }));
            } else if (b.t === 'salute') {
                children.push(para(b.text, { font: FONT_BODY, size: 32, align: AlignmentType.LEFT }));
            } else if (b.t === 'sig') {
                // 落款整体（单位 + 成文日期）：整体右对齐，红色公章浮动压在上面
                var sigLines = [b.text];
                while (bi + 1 < report.blocks.length && report.blocks[bi + 1].t === 'sig') {
                    sigLines.push(report.blocks[++bi].text);
                }
                var sealRun = buildSealRun(sigLines);
                if (sealRun) {
                    children.push(new Paragraph({ spacing: { line: 560, lineRule: 'exact' }, children: [sealRun] }));
                }
                sigLines.forEach(function (t) {
                    children.push(para(t, { font: FONT_BODY, size: 32, align: AlignmentType.RIGHT }));
                });
            } else if (b.t === 'appxTitle') {
                h1n = 0; h2n = 0; h3n = 0;
                children.push(para(b.text, { font: FONT_H1, size: 32, bold: true, align: AlignmentType.CENTER, before: 120, after: 120 }));
            } else if (b.t === 'appx') {
                children.push(para(b.text, { font: FONT_H2, size: 28, bold: true, align: AlignmentType.LEFT, before: 120 }));
            } else if (b.t === 'pagebreak') {
                children.push(new Paragraph({ children: [new PageBreak()] }));
            } else if (b.t === 'table') {
                children.push(buildDocxTable(b));
                children.push(para('', { size: 12, line: 120 }));
            }
        }

        var doc = new Document({
            sections: [{
                properties: {
                    page: {
                        size: { width: 11906, height: 16838 }, // A4
                        margin: {
                            top: mm2twip(37), bottom: mm2twip(35),
                            left: mm2twip(28), right: mm2twip(26)
                        }
                    }
                },
                children: children
            }]
        });

        var fileName = ((report.termInfo && report.termInfo.display) ? report.termInfo.display + '_' : '') + '工作总结汇报_' + todayKey() + '.docx';
        fileName = fileName.replace(/[\\/:*?"<>|]/g, '_');

        return Packer.toBlob(doc).then(function (blob) {
            if (!blob || !blob.size) throw new Error('生成的文件为空');
            return SJ.FileSaver.save(blob, fileName).then(function () { return fileName; });
        });
    }

    /* =============================================================
     * 导出
     * ============================================================= */
    var api = {
        version: '20260923k',
        baseline: NORM_BASELINE,
        ensureNorms: ensureNorms,
        offlineNorms: offlineNorms,
        collectTermData: collectTermData,
        buildReport: buildReport,
        renderBlocksHtml: renderBlocksHtml,
        exportDocx: exportDocx
    };

    if (SJ) SJ.AIAssistant = api;
    global.AIAssistant = api;

})(typeof window !== 'undefined' ? window : this);
