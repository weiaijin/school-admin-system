/**
 * ===================================================================
 * ui-search.js  标准搜索过滤绑定骨架（第二批 B）
 * -------------------------------------------------------------------
 * 最小可用 API：把输入框 + 搜索钮 + 重置钮的点击 / 回车 / 清空行为
 * 统一接到页面自己的 keyword 状态与回调上。
 * 职责边界：
 *   - 只绑定交互与状态回写，不实现匹配规则（匹配口径由页面 onApply 内完成）；
 *   - 不读写 Dao、不改数据；
 *   - 关键词去空白（trim）由页面在匹配时自行决定，骨架只透传原值。
 * 依赖：jQuery（页面已加载）。
 * ===================================================================
 */
(function (global, $) {
    'use strict';

    var SJ = global.SJ = global.SJ || {};
    SJ.UI = SJ.UI || {};

    /**
     * @param {object} opts
     * @param {string}   opts.input     搜索输入框选择器
     * @param {string}  [opts.button]   搜索钮选择器
     * @param {string}  [opts.clear]   重置钮选择器
     * @param {object}   opts.state     页面关键词状态对象（{ keyword: '' }）
     * @param {function} opts.onApply   写入关键词后的回调（通常是重渲染）
     */
    function bind(opts) {
        opts = opts || {};
        if (!opts.input || !opts.state || typeof opts.onApply !== 'function') return;

        var $input = $(opts.input);

        function applyFromInput() {
            opts.state.keyword = $input.val();
            opts.onApply();
        }

        if (opts.button) {
            $(opts.button).on('click', applyFromInput);
        }
        // 输入即实时筛选；回车保留作为兜底触发
        $input.on('input', applyFromInput);
        $input.on('keyup', function (e) {
            if (e.key === 'Enter') applyFromInput();
        });
        if (opts.clear) {
            $(opts.clear).on('click', function () {
                $input.val('');
                opts.state.keyword = '';
                opts.onApply();
            });
        }
    }

    SJ.UI.Search = { bind: bind };
})(window, window.jQuery);
