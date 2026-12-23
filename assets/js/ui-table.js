/**
 * ===================================================================
 * ui-table.js  标准列表表格渲染骨架（第二批 B）
 * -------------------------------------------------------------------
 * 最小可用 API：给定列定义 + 数据 + 容器，渲染标准形态列表表格。
 * 职责边界：
 *   - 只负责把列定义/数据拼成 <tr>/<td> 字符串并写入 tbody；
 *   - 不做过滤、不做排序、不做全选同步（页面自己持有状态与排序规则）；
 *   - 行内业务片段（开关、徽章、操作钮）由页面通过 column.render 返回，骨架不猜；
 *   - 不引入新样式类，单元格 class 沿用页面既有约定。
 * 依赖：jQuery（页面已加载）、SJ.Utils.escape（common.js）。
 * ===================================================================
 */
(function (global, $) {
    'use strict';

    var SJ = global.SJ = global.SJ || {};
    SJ.UI = SJ.UI || {};

    function esc(v) {
        return SJ.Utils ? SJ.Utils.escape(v == null ? '' : v) : String(v == null ? '' : v);
    }

    /**
     * 渲染列表表格。
     * @param {object}   opts
     * @param {string|jQuery} opts.tbody        tbody 容器（选择器或 jQuery 对象）
     * @param {Array}    opts.rows              已过滤/已排序的当前页数据
     * @param {Array}    opts.columns           列定义：{ cls?:string, render:(row, idx)=>string }
     * @param {object}  [opts.checkbox]          首列勾选框配置；不传则不渲染勾选列
     * @param {string}  [opts.checkbox.cls='col-chk']
     * @param {string}  [opts.checkbox.inputCls='row-check']
     * @param {string}  [opts.emptyText='暂无数据'] 空态文案
     * @param {number}  [opts.emptyColspan]      空态合并列数；缺省取列数+勾选列
     * @returns {{count:number}}
     */
    function render(opts) {
        opts = opts || {};
        var rows = opts.rows || [];
        var columns = opts.columns || [];
        var $tbody = typeof opts.tbody === 'string' ? $(opts.tbody) : opts.tbody;
        var cb = opts.checkbox || null;
        var hasCb = !!cb;
        var colspan = opts.emptyColspan || (columns.length + (hasCb ? 1 : 0));

        var html = '';
        if (rows.length === 0) {
            html = '<tr><td colspan="' + colspan + '" class="empty-tip">' +
                esc(opts.emptyText || '暂无数据') + '</td></tr>';
        } else {
            rows.forEach(function (row, idx) {
                var tds = '';
                if (hasCb) {
                    var cbCls = cb.cls || 'col-chk';
                    var inpCls = cb.inputCls || 'row-check';
                    tds += '<td class="' + cbCls + '">' +
                        '<input type="checkbox" class="form-check-input ' + inpCls + '" data-id="' + esc(row.id) + '">' +
                        '</td>';
                }
                columns.forEach(function (col) {
                    var cls = col.cls ? ' class="' + col.cls + '"' : '';
                    var cell = col.render ? col.render(row, idx) : esc(row[col.key]);
                    tds += '<td' + cls + '>' + cell + '</td>';
                });
                html += '<tr>' + tds + '</tr>';
            });
        }
        $tbody.html(html);
        return { count: rows.length };
    }

    SJ.UI.Table = { render: render };
})(window, window.jQuery);
