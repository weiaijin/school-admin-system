/**
 * ===================================================================
 * ui.js  呈现层（只改“怎么摆”，绝不改业务）
 * -------------------------------------------------------------------
 * 职责：
 *   1. 工具条收敛：单页主操作只留 2 个可见按钮，其余收进「更多」菜单
 *   2. 行操作收敛：表格每行可见操作 ≤ 2，其余收进 kebab 菜单
 *   3. 标题去 emoji（历史页面里的 “📚 年级管理” 这类写法统一清掉）
 *   4. 菜单交互：点击外部关闭、Esc 关闭、底部空间不足时向上翻转
 * 关键约束：
 *   - 只移动 DOM 节点，不克隆、不重建 —— jQuery 已绑定的事件处理器随节点一起移动，功能零丢失
 *   - 不改 class、不改 id、不改 data-*，页面自身的 $('.btn-danger') 委托绑定依然命中
 *   - 幂等：容器与单元格打 data 标记，MutationObserver 重复触发不会叠加
 * 依赖：jQuery（页面已加载）、Bootstrap Icons（layout.js 注入）
 *
 * 性能优化（2026-12-23）：
 *   原实现在每个工具条里「读 getBoundingClientRect → 搬节点/显隐 → 再读下一个工具条」交替执行，
 *   浏览器每一步都要强制同步布局（forcibly reflow）；大页面有几十个工具条、DOM 上万节点时
 *   单次归一化实测 0.5~1.9 秒。现改为两阶段：
 *     阶段 1 只读布局、把每个工具条的保留方案算好；阶段 2 只写 DOM/样式、不再读任何布局。
 *   显隐改用 inline display 直接切换（不再走 jQuery show/hide 的计算样式探测）。
 *   normalizeRows / tidyMoreMenus 改为原生 DOM 快路径，避免对大表格逐格套 jQuery。
 * ===================================================================
 */
(function (global, $) {
    'use strict';
    if (!$) return;

    var MARK_TB = 'data-ds-tb';
    var MARK_RA = 'data-ds-ra';

    /**
     * 判断按钮是否可以被单独搬移。
     * 约束：只处理「独立动作按钮」。下面这些一律不动，否则会拆散按钮组、
     * 让页面按容器委托的事件（如 $('#ndHeadGroup').on('click','.btn')）失效：
     *   - 位于 .btn-group / [role="group"] 里（红头/蓝头、红章/蓝章这类分段控件）
     *   - 位于任何带 id 的子容器里（如 #noticeCats 分类条）
     */
    function canMoveAlone(el, $actions) {
        var $p = $(el).parent();
        while ($p.length && (! $actions.length || $p[0] !== $actions[0])) {
            if ($p.attr('id') || $p.is('.btn-group') || $p.is('[role="group"]')) return false;
            $p = $p.parent();
        }
        return true;
    }

    /* ---------------------------------------------------------------
     * 1. 工具条收敛
     * --------------------------------------------------------------- */
    function isActionButton(el, $actions) {
        var $el = $(el);
        if (!$el.hasClass('btn')) return false;
        if ($el.hasClass('ds-kebab') || $el.hasClass('ds-more-btn')) return false;
        // 页面显式声明“常驻按钮”的，不参与收敛（data-keep="1"）
        if ($el.attr('data-keep') === '1') return false;
        if ($el.closest('.ds-menu').length) return false;
        // 工具条里的搜索/重置属于“筛选区”，不参与收敛
        if ($el.closest('.search-box, .ds-search, .ds-filter').length) return false;
        // 分组控件与带 id 的子容器内的按钮整体保留，不拆散
        if (!canMoveAlone(el, $actions)) return false;
        return true;
    }

    function primaryScore(el) {
        var $el = $(el);
        if ($el.hasClass('btn-primary') || $el.hasClass('btn-success')) return 0;
        if ($el.hasClass('btn-danger')) return 3;
        if ($el.hasClass('btn-outline-primary') || $el.hasClass('btn-outline-success')) return 1;
        if ($el.hasClass('btn-outline-danger')) return 4;
        return 2;
    }

    function buildMoreMenu() {
        var $wrap = $('<span class="ds-more"></span>');
        var $btn = $('<button type="button" class="btn btn-sm btn-outline-secondary ds-more-btn" aria-haspopup="true" aria-expanded="false"></button>')
            .append('<i class="bi bi-three-dots" aria-hidden="true"></i>')
            .append('<span>更多</span>');
        var $menu = $('<div class="ds-menu" role="menu"></div>');
        // 不预置「其他操作」分组标题：菜单里只有真正收进来的按钮，空菜单直接隐藏整个「更多」
        var $label = $('<div class="ds-menu-label" style="display:none"></div>');
        $menu.append($label);
        return { wrap: $wrap, btn: $btn, menu: $menu, label: $label };
    }

    function normalizeToolbar(scope) {
        var $scope = $(scope);

        // ---- 阶段 0：把页面右上角独立一行的主操作按钮并进工具条（只搬节点，不读布局） ----
        $scope.find('.page-header .ds-head-actions').each(function () {
            var $ha = $(this);
            if ($ha.attr(MARK_TB)) return;
            var $tb = $scope.find('.panel-toolbar, .ds-toolbar').first();
            if (!$tb.length) return;
            var $acts = $tb.find('.btn-group-action, .ds-toolbar-actions').first();
            if (!$acts.length) $acts = $tb;
            var moved = $ha.find('.btn').filter(function () {
                return !$(this).hasClass('ds-more-btn') && !$(this).closest('.ds-menu').length;
            }).toArray();
            // 逆序 prepend，保持原有先后顺序
            moved.reverse().forEach(function (el) { $acts.prepend(el); });
            $ha.attr(MARK_TB, '1');
            // 右上角搬空后隐藏，避免标题行右侧留一条空白
            if (!$ha.find('.btn').length && !$.trim($ha.text())) $ha.hide();
        });

        // ---- 阶段 1：只读布局，算出每个工具条「哪些按钮留明面、哪些进更多」 ----
        var plans = [];
        $scope.find('.panel-toolbar, .ds-toolbar').each(function () {
            var $tb = $(this);
            if ($tb.attr(MARK_TB)) return;

            // 定位操作区：优先显式容器，否则取工具条内所有按钮的公共父级
            var $actions = $tb.find('.btn-group-action, .ds-toolbar-actions').first();
            if (!$actions.length) $actions = $tb;

            var $btns = $actions.find('.btn').filter(function () { return isActionButton(this, $actions); });
            if ($btns.length <= 2) { plans.push({ $tb: $tb, markOnly: true }); return; }

            // 常驻按钮（data-keep="1"）永远留在明面；其余按工具条实际宽度能放几个就放几个，
            // 只有真的放不下的才收进「更多」，不再固定“只留 2 个”。
            var keepWanted = [];
            $btns.each(function () { if ($(this).attr('data-keep') === '1') keepWanted.push(this); });

            // 排序：主操作优先保留，其余进菜单（保持原有先后顺序）
            var list = $btns.toArray().map(function (el, i) {
                return { el: el, score: primaryScore(el), i: i };
            }).sort(function (a, b) {
                return a.score - b.score || a.i - b.i;
            });

            // 计算可用宽度：工具条宽度 - 左右内边距 - 搜索区等其他子元素 - 「更多」按钮宽度
            var tbEl = this;
            var tbRect = tbEl.getBoundingClientRect();
            var avail = 0;
            var keep = [];
            if (tbRect.width > 0) {
                var cs = window.getComputedStyle(tbEl);
                var used = 0;
                var sibs = tbEl.children;
                for (var si = 0; si < sibs.length; si++) {
                    if (sibs[si] === $actions[0]) continue;
                    var sr = sibs[si].getBoundingClientRect();
                    if (sr.width > 0) used += sr.width + 10;
                }
                avail = tbRect.width - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0) - used - 10 - 88;
            }

            if (avail > 0) {
                // 先放常驻按钮
                keepWanted.forEach(function (el) { if (keep.indexOf(el) < 0) keep.push(el); });
                var need = 0;
                keep.forEach(function (el) { need += el.getBoundingClientRect().width + 6; });
                list.forEach(function (x) {
                    if (keep.indexOf(x.el) >= 0) return;
                    var w = x.el.getBoundingClientRect().width + 6;
                    if (need + w <= avail) { keep.push(x.el); need += w; }
                });
            } else {
                // 页面未完成布局（宽度为 0）时退回旧规则：最多保留 2 个
                list.slice(0, 2).forEach(function (x) { if (keep.indexOf(x.el) < 0) keep.push(x.el); });
            }

            var origIndex = new Map();
            for (var li = 0; li < list.length; li++) origIndex.set(list[li].el, list[li].i);
            // 保留下来的按钮按原始顺序排列，避免“新增”排到“搜索”后面
            keep.sort(function (a, b) { return (origIndex.get(a) || 0) - (origIndex.get(b) || 0); });

            var rest = $btns.toArray().filter(function (el) { return keep.indexOf(el) < 0; });
            plans.push({ $tb: $tb, $actions: $actions, rest: rest });
        });

        // ---- 阶段 2：只写 DOM / 样式，不再读取任何布局信息 ----
        plans.forEach(function (p) {
            if (p.markOnly) { p.$tb.attr(MARK_TB, '1'); return; }
            var $actions = p.$actions;
            // 页面若已手写了「更多」菜单，直接复用它，避免出现两个「更多」
            var $existing = $actions.find('.ds-more').first();
            var $more;
            if ($existing.length && $existing.find('.ds-more-btn').length && $existing.find('.ds-menu').length) {
                $more = {
                    wrap: $existing,
                    btn: $existing.find('.ds-more-btn').first(),
                    menu: $existing.find('.ds-menu').first()
                };
            } else {
                $more = buildMoreMenu();
                $more.wrap.append($more.btn).append($more.menu);
                $actions.append($more.wrap);
            }
            var menuEl = $more.menu[0];
            p.rest.forEach(function (el) {
                // 直接搬移节点：事件处理器、id、class 全部随节点保留
                menuEl.appendChild(el);
            });
            // 菜单空了就不显示「更多」；有内容则正常显示（直接切 inline display，不触发计算样式查询）
            var hasItem = false, kids = menuEl.children;
            for (var ki = 0; ki < kids.length; ki++) {
                if (!$(kids[ki]).hasClass('ds-menu-label')) { hasItem = true; break; }
            }
            $more.wrap[0].style.display = hasItem ? '' : 'none';
            $tb_setMark(p.$tb);
        });
        tidyMoreMenus(scope);
    }
    function $tb_setMark($tb) { $tb.attr(MARK_TB, '1'); }

    /**
     * 「更多」菜单瘦身（对所有工具条生效，含页面手写的菜单）：
     * 菜单里一项都没有 → 整个「更多」不显示（避免点开只有一个「其他操作」标题，纯属多余）
     */
    var MARK_MM = 'data-mm-tidy';
    function tidyMoreMenus(scope) {
        $(scope).find('.panel-toolbar .ds-more, .ds-toolbar .ds-more').each(function () {
            var wrap = this;
            if (wrap.getAttribute(MARK_MM)) return;
            var menu = wrap.querySelector('.ds-menu');
            if (!menu) return;
            var hasItem = false, kids = menu.children;
            for (var i = 0; i < kids.length; i++) {
                if (!$(kids[i]).hasClass('ds-menu-label')) { hasItem = true; break; }
            }
            wrap.style.display = hasItem ? '' : 'none';
            wrap.setAttribute(MARK_MM, '1');
        });
    }

    /* ---------------------------------------------------------------
     * 2. 行操作收敛
     * --------------------------------------------------------------- */
    function normalizeRows(scope) {
        var root = (scope && scope.nodeType === 1) ? scope : document;
        var rows = root.getElementsByTagName('tr');
        // tr 是活动集合，先拷贝成数组再遍历（循环中会向 td 追加菜单节点）
        rows = Array.prototype.slice.call(rows);
        for (var r = 0; r < rows.length; r++) {
            var tr = rows[r];
            var parent = tr.parentNode;
            if (!parent || parent.tagName !== 'TBODY') continue;
            var tds = tr.children;
            for (var d = 0; d < tds.length; d++) {
                var td = tds[d];
                if (td.tagName !== 'TD') continue;
                if (td.getAttribute(MARK_RA)) continue;
                // 页面显式声明“这一格的操作按钮全部常驻，不收敛成⋮菜单”的，直接跳过
                if (td.getAttribute('data-keep') === '1' || td.classList.contains('no-collapse')) continue;
                var all = td.getElementsByClassName('btn');
                if (all.length <= 2) continue;   // 独立按钮最多也不会超过 2 个，快速跳过
                var cands = [];
                for (var b = 0; b < all.length; b++) {
                    var el = all[b];
                    // 已收敛进菜单/按钮组的、行内按钮组分段控件整体保留（避免拆散后委托事件失效）
                    if (el.closest('.ds-menu, .ds-kebab-wrap')) continue;
                    if (el.closest('.btn-group, [role="group"]')) continue;
                    cands.push(el);
                }
                if (cands.length <= 2) continue;

                // 同一个动作在一格里重复出现（如「代课内容」每条后面的「移除」），
                // 这是按条目操作，不属于整行操作，不能被收敛成一个⋮菜单
                var sameText = true, firstText = null;
                for (var c = 0; c < cands.length; c++) {
                    var t = $.trim($(cands[c]).text()) || (cands[c].getAttribute('title') || '');
                    if (c === 0) firstText = t;
                    else if (t !== firstText) { sameText = false; break; }
                }
                if (sameText) continue;

                // 以下只在确实需要收敛的单元格才走 jQuery 构建（数量很少）
                var $btns = $(cands);
                var prefer = [];   // 查看/编辑类优先留在明面
                $btns.each(function () {
                    var tt = $.trim($(this).text());
                    if (/^(编辑|查看|详情|预览|打分|录入)$/.test(tt)) prefer.push(this);
                });
                var keep = prefer.slice(0, 2);
                if (keep.length < 2) {
                    $btns.each(function () {
                        if (keep.length >= 2) return;
                        if (keep.indexOf(this) < 0) keep.push(this);
                    });
                }
                var rest = $btns.toArray().filter(function (el2) { return keep.indexOf(el2) < 0; });

                var $more = buildMoreMenu();
                $more.label.text('更多操作');
                rest.forEach(function (el3) { $more.menu.append(el3); });
                $more.wrap.addClass('ds-kebab-wrap');
                $more.btn.removeClass('btn btn-sm btn-outline-secondary ds-more-btn')
                    .addClass('ds-kebab')
                    .attr('aria-label', '更多操作')
                    .html('<i class="bi bi-three-dots-vertical" aria-hidden="true"></i>');
                // kebab 内的菜单不再显示分组标题
                $more.label.remove();

                td.appendChild($more.wrap[0]);
                td.setAttribute(MARK_RA, '1');
            }
        }
    }

    /* ---------------------------------------------------------------
     * 2.5 台账主表列宽归一（表头宽度按列语义统一，避免名称列吃掉整行、
        数字列被压成 40px；超宽内容省略号，最后一列吸附右侧）
     * --------------------------------------------------------------- */
    var LEDGER_W = [
        [/^$/, 36], [/序号/, 46],
        [/编号|学籍号|工号|卡号/, 96], [/名称|姓名|标题/, 170],
        [/类别|类型|科目/, 84], [/单位/, 44],
        [/期初|入库|出库|结存|数量|次数/, 54],
        [/单价/, 80], [/总价|金额|合计/, 80],
        [/地点|位置|存放/, 100], [/保管人|经办人|负责人/, 68],
        [/状况|状态/, 58], [/最近操作|最近更新/, 80],
        [/备注|说明/, 110], [/操作/, 148],
        [/月份/, 58], [/学期/, 96]
    ];
    var LEDGER_MIN = [
        [/^$/, 30], [/序号/, 40],
        [/编号|学籍号|工号|卡号/, 72], [/名称|姓名|标题/, 96],
        [/类别|类型|科目/, 52], [/单位/, 36],
        [/期初|入库|出库|结存|数量|次数/, 37],
        [/单价/, 56], [/总价|金额|合计/, 60],
        [/地点|位置|存放/, 66], [/保管人|经办人|负责人/, 46],
        [/状况|状态/, 40], [/最近操作|最近更新/, 60],
        [/备注|说明/, 46], [/操作/, 106],
        [/月份/, 46], [/学期/, 82]
    ];
    function ledgerMinOf(text, hasChk) {
        if (hasChk) return 30;
        var t = $.trim(text || '');
        for (var i = 0; i < LEDGER_MIN.length; i++) { if (LEDGER_MIN[i][0].test(t)) return LEDGER_MIN[i][1]; }
        return 70;
    }
    function ledgerWidthOf(text, hasChk) {
        if (hasChk) return 36;
        var t = $.trim(text || '');
        for (var i = 0; i < LEDGER_W.length; i++) { if (LEDGER_W[i][0].test(t)) return LEDGER_W[i][1]; }
        return 80;
    }
    function normalizeLedger(scope) {
        // 两阶段：先读所有表格的容器宽度并算好列宽，再统一写 DOM，避免逐表读写交替强制回流
        var plans = [];
        $(scope).find('table.ledger-table').each(function () {
            var $tb = $(this);
            if ($tb.data('ds-ledger')) return;
            var $ths = $tb.find('thead tr:last-child th');
            if (!$ths.length) return;
            var total = 0;
            var ws = [], mins = [];
            $ths.each(function () {
                var chk = $(this).find('input[type="checkbox"]').length > 0;
                var w = ledgerWidthOf($(this).text(), chk);
                ws.push(w);
                mins.push(ledgerMinOf($(this).text(), chk));
                total += w;
            });

            // 列数少（13 列以内）时按比例收窄到容器宽度，避免横向滚动 + 操作列遮挡中间列；
            // 列太多放不下时保留滚动，靠操作列吸附兜底。
            var $wrap = $tb.parent();
            var avail = $wrap.length ? $wrap[0].clientWidth - 2 : 0;
            if (avail > 240 && total > avail) {
                var guard = 0;
                while (total > avail && guard++ < 800) {
                    var best = -1, room = 0;
                    for (var i = 0; i < ws.length; i++) {
                        if (ws[i] > mins[i] && ws[i] - mins[i] > room) { room = ws[i] - mins[i]; best = i; }
                    }
                    if (best < 0) break;
                    ws[best] -= 2;
                    total -= 2;
                }
            }
            plans.push({ $tb: $tb, $ths: $ths, ws: ws, total: total });
        });
        plans.forEach(function (p) {
            var cols = '';
            p.ws.forEach(function (w, i) {
                p.$ths.eq(i).css({ width: w + 'px', minWidth: w + 'px' });
                cols += '<col style="width:' + w + 'px">';
            });
            // 固定布局取 colgroup 的列宽（表里有跨列标题行，不能靠第一行推断）
            p.$tb.find('colgroup').remove();
            p.$tb.prepend('<colgroup>' + cols + '</colgroup>');
            p.$tb.addClass('is-ledger-fixed').css('min-width', p.total + 'px');
            p.$tb.data('ds-ledger', 1);
        });
    }

    /* ---------------------------------------------------------------
     * 3. 标题去 emoji
     * --------------------------------------------------------------- */
    var EMOJI_RE = /[\u2190-\u2BFF\u2600-\u27BF\uFE00-\uFE0F\uD800-\uDBFF\uDC00-\uDFFF]+/g;

    function stripEmoji(scope) {
        $(scope).find('.page-header h1, .page-header h2, .page-header h3, .page-title, .ds-page-head h1, .modal-title').each(function () {
            var $el = $(this);
            if ($el.data('ds-emoji')) return;
            var cleaned = $.trim(String($el.text()).replace(EMOJI_RE, '').replace(/\s{2,}/g, ' '));
            if (cleaned && cleaned !== $.trim($el.text())) $el.text(cleaned);
            $el.data('ds-emoji', 1);
        });
    }

    /* ---------------------------------------------------------------
     * 4. 菜单交互
     * --------------------------------------------------------------- */
    function closeMenus(except) {
        $('.ds-menu.is-open').each(function () {
            if (except && this === except) return;
            $(this).removeClass('is-open is-up');
            $(this).closest('.ds-more, .ds-kebab-wrap').find('.ds-more-btn, .ds-kebab').attr('aria-expanded', 'false');
        });
    }

    function toggleMenu($trigger) {
        var $wrap = $trigger.closest('.ds-more, .ds-kebab-wrap');
        var $menu = $wrap.find('.ds-menu').first();
        if (!$menu.length) return;
        var willOpen = !$menu.hasClass('is-open');
        closeMenus(willOpen ? $menu[0] : null);
        if (!willOpen) return;

        $menu.addClass('is-open');
        $trigger.attr('aria-expanded', 'true');

        // 空间不足时向上翻转，避免菜单被视口底部裁掉
        var rect = $menu[0].getBoundingClientRect();
        var need = rect.height + 12;
        var below = window.innerHeight - rect.top;
        $menu.toggleClass('is-up', below < need && rect.top > need);
    }

    $(document)
        .on('click.ui', '.ds-more-btn, .ds-kebab', function (e) {
            e.preventDefault();
            e.stopPropagation();
            toggleMenu($(this));
        })
        .on('click.ui', '.ds-menu', function (e) {
            // 菜单内部点击：动作执行后自动收起
            if ($(e.target).closest('.ds-menu-item, .btn, a').length) {
                setTimeout(function () { closeMenus(); }, 0);
            }
            e.stopPropagation();
        })
        .on('click.ui', function () { closeMenus(); })
        .on('keydown.ui', function (e) { if (e.key === 'Escape') closeMenus(); });

    /* ---------------------------------------------------------------
     * 5. 统一入口 + 观察者
     * --------------------------------------------------------------- */
    function normalize(scope) {
        scope = scope || document;
        try { normalizeToolbar(scope); } catch (e) { /* 单个容器异常不影响页面 */ }
        try { normalizeRows(scope); } catch (e) { }
        try { normalizeLedger(scope); } catch (e) { }
        try { stripEmoji(scope); } catch (e) { }
    }

    var _timer = null;
    function schedule(scope) {
        if (_timer) clearTimeout(_timer);
        _timer = setTimeout(function () { _timer = null; normalize(scope || document); }, 60);
    }

    function observe() {
        if (!global.MutationObserver || global.__dsUiObserver) return;
        var root = document.getElementById('main-content') || document.body;
        var obs = new MutationObserver(function (records) {
            for (var i = 0; i < records.length; i++) {
                var r = records[i];
                if (r.target && $(r.target).closest('.ds-menu, .ds-theme-panel').length) continue;
                schedule(root);
                return;
            }
        });
        obs.observe(root, { childList: true, subtree: true });
        global.__dsUiObserver = obs;
    }

    function start() {
        // 性能：大页面（上万节点）首次归一化会触发一次整页布局计算（实测 0.6s 以上），
        // 放在 DOMContentLoaded 同步阶段会让切页变慢。改为首帧空闲时执行，
        // 页面先可见可交互，收敛在 200ms 内完成；最终布局与交互完全一致。
        var run = function () {
            normalize(document);
            observe();
        };
        if (global.requestIdleCallback) {
            try { global.requestIdleCallback(run, { timeout: 200 }); }
            catch (e) { setTimeout(run, 0); }
        } else {
            setTimeout(run, 0);
        }
        // 页面常在 setTimeout 里补渲染：交给 MutationObserver 的 60ms 防抖统一处理，
        // 不再额外跑一次全文档 normalize（避免重复触发整页布局计算）
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }

    global.UI = {
        normalize: normalize,
        normalizeToolbar: normalizeToolbar,
        normalizeRows: normalizeRows,
        closeMenus: closeMenus
    };
})(window, window.jQuery);
