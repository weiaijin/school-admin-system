/**
 * ===================================================================
 * layout.js  公共布局注入工具（侧边栏菜单栏 + 顶部导航栏）
 * ===================================================================
 * 用法：在受保护页面 body 内放一个 <div id="app"></div>，
 *      调用 Layout.render('dashboard', { title:'首页', breadcrumb:'首页' }) 即可注入
 *      完整的 Admin 框架（侧边栏 + 顶栏），页面只需填充主内容区。
 *
 * 外壳模板采用新设计系统语义类名：
 *   .app-shell / .app-sidebar(.app-sidebar-brand / .app-sidebar-nav /
 *   .app-nav-group / .app-nav-link) / .app-topbar / .app-main / .app-content
 * 并保留旧类名作为兼容钩子（design-system.css 明确支持两套混用）。
 * 侧栏 220px（收起 64px），顶栏 56px，内容内边距 24px，激活态品牌红 #8e2c38。
 *
 * 依赖：common.js (SJ.Auth / SJ.ENV)，Bootstrap 5，jQuery
 */

(function (global) {
    'use strict';

    // 菜单项配置（按学校实际业务条线分组，渲染顺序以 MENU_GROUPS 为准）
    var MENUS = [
        { key: 'dashboard', name: '系统首页', icon: '<i class="bi bi-house-door"></i>', href: 'dashboard.html' },
        { key: 'ai',        name: 'AI助手', icon: '<i class="bi bi-robot"></i>', href: 'ai-assistant.html' },
        // —— 办公室 ——
        { key: 'rosterTeacher', name: '教职工名册', icon: '<i class="bi bi-people"></i>', href: 'roster.html?type=teacher' },
        { key: 'workcard', name: '工作证管理', icon: '<i class="bi bi-person-badge"></i>', href: 'work-card-management.html' },
        { key: 'position',  name: '职务管理', icon: '<i class="bi bi-award"></i>', href: 'position-management.html' },
        { key: 'schooldocs', name: '学校档案', icon: '<i class="bi bi-archive"></i>', href: 'school-docs.html' },
        { key: 'notice',    name: '发布通知', icon: '<i class="bi bi-megaphone"></i>', href: 'notice-management.html' },
        { key: 'officeledger', name: '办公室台账', icon: '<i class="bi bi-journal-text"></i>', href: 'office-ledger.html' },
        // —— 教务处 ——
        { key: 'rosterStudent', name: '学生名册', icon: '<i class="bi bi-people-fill"></i>', href: 'roster.html?type=student' },
        { key: 'card', name: '校卡管理', icon: '<i class="bi bi-credit-card-2-front"></i>', href: 'card-management.html' },
        { key: 'grade',     name: '年级管理', icon: '<i class="bi bi-layers"></i>', href: 'grade.html' },
        { key: 'subject',   name: '学科管理', icon: '<i class="bi bi-book"></i>', href: 'subject-management.html' },
        { key: 'term',      name: '学期管理', icon: '<i class="bi bi-calendar3"></i>', href: 'term-management.html' },
        { key: 'course',    name: '课程管理', icon: '<i class="bi bi-journal-bookmark-fill"></i>', href: 'course-management.html' },
        { key: 'headteacher', name: '班主任管理', icon: '<i class="bi bi-person-workspace"></i>', href: 'head-teacher-management.html' },
        { key: 'schedule',  name: '课程编排', icon: '<i class="bi bi-calendar2-week"></i>', href: 'schedule-management.html' },
        { key: 'teacherStatus', name: '实时教学运行', icon: '<i class="bi bi-broadcast"></i>', href: 'schedule-management.html?tab=status&only=1' },
        { key: 'examInvigil', name: '安排监考', icon: '<i class="bi bi-person-check"></i>', href: 'exam-invigilation.html' },
        { key: 'grading',   name: '批改管理', icon: '<i class="bi bi-pen"></i>', href: 'grading-management.html' },
        { key: 'score',     name: '成绩管理', icon: '<i class="bi bi-graph-up"></i>', href: 'score-management.html' },
        { key: 'exam',      name: '考试管理', icon: '<i class="bi bi-file-earmark-text"></i>', href: 'exam-management.html' },
        { key: 'award',     name: '奖项管理', icon: '<i class="bi bi-trophy"></i>', href: 'award-management.html' },
        { key: 'textbook',  name: '教材台账', icon: '<i class="bi bi-journal"></i>', href: 'textbook-ledger.html' },
        // —— 政教处 ——
        { key: 'moral',      name: '政教管理', icon: '<i class="bi bi-clipboard-check"></i>', href: 'moral-management.html' },
        { key: 'weekduty',   name: '值周安排', icon: '<i class="bi bi-calendar-check"></i>', href: 'week-duty.html' },
        { key: 'dormitory',  name: '宿舍管理', icon: '<i class="bi bi-door-open"></i>', href: 'dormitory.html' },
        { key: 'moralLedger', name: '政教处台账', icon: '<i class="bi bi-journal-text"></i>', href: 'moral-ledger.html' },
        // —— 财务处 ——
        { key: 'fee',       name: '学杂费管理', icon: '<i class="bi bi-cash-coin"></i>', href: 'fee-management.html' },
        { key: 'mealfee',   name: '伙食费收缴', icon: '<i class="bi bi-cup-hot"></i>', href: 'meal-fee-management.html' },
        { key: 'mealfinance', name: '伙食费收支', icon: '<i class="bi bi-cash-stack"></i>', href: 'meal-finance-management.html' },
        { key: 'incomeledger', name: '收支账记录', icon: '<i class="bi bi-journal-richtext"></i>', href: 'income-expense-ledger.html' },
        { key: 'payroll',   name: '工资表', icon: '<i class="bi bi-cash"></i>', href: 'payroll-management.html' },
        { key: 'supermarket', name: '超市台账', icon: '<i class="bi bi-cart"></i>', href: 'supermarket-ledger.html' },
        { key: 'finledger', name: '财务处台账', icon: '<i class="bi bi-briefcase"></i>', href: 'finance-ledger.html' },
        // —— 总务处 ——
        { key: 'schoolledger', name: '学校台账', icon: '<i class="bi bi-building"></i>', href: 'school-ledger.html' },
        { key: 'library',   name: '图书馆台账', icon: '<i class="bi bi-journal-bookmark"></i>', href: 'library-ledger.html' },
        { key: 'uniform',   name: '校服台账', icon: '<i class="bi bi-bag-check"></i>', href: 'uniform-ledger.html' },
        { key: 'canteen',   name: '食堂台账', icon: '<i class="bi bi-egg-fried"></i>', href: 'canteen-ledger.html' },
        // —— 教师考核（6个独立页面）——
        { key: 'evalRank',   name: '考核成绩', icon: '<i class="bi bi-trophy-fill"></i>', href: 'teacher-evaluation.html' },
        { key: 'evalAttendance', name: '办公室·教师考勤', icon: '<i class="bi bi-clock-history"></i>', href: 'teacher-attendance.html' },
        { key: 'evalEthics',  name: '办公室·师德考核', icon: '<i class="bi bi-compass"></i>', href: 'teacher-ethics.html' },
        { key: 'evalRoutine', name: '教务处·教学常规', icon: '<i class="bi bi-clipboard-data"></i>', href: 'teacher-routine.html' },
        { key: 'evalEffect',  name: '教务处·教学成效', icon: '<i class="bi bi-graph-up-arrow"></i>', href: 'teacher-effect.html' },
        { key: 'evalMoral',   name: '政教处·值周登记', icon: '<i class="bi bi-house-fill"></i>', href: 'teacher-moral.html' }
    ];

    // 菜单分组：按语义归并为「工作台 / 学籍管理 / 教学管理 / 德育管理 / 财务后勤 / 系统设置」
    // 六大条线；title 为空表示不显示组标题（兼容历史配置），所有菜单项与图标均保持不变。
    // 菜单分组：与学校实际处室一一对应（恢复原始部门结构）
    var MENU_GROUPS = [
        { title: '',     items: ['dashboard', 'ai'] },
        { title: '办公室', icon: 'bi bi-briefcase', items: ['rosterTeacher', 'workcard', 'position', 'schooldocs', 'notice', 'officeledger'] },
        { title: '教务处', icon: 'bi bi-mortarboard', items: ['rosterStudent', 'card', 'grade', 'subject', 'term', 'course', 'headteacher', 'schedule', 'teacherStatus', 'examInvigil', 'grading', 'score', 'exam', 'award', 'textbook'] },
        { title: '政教处', icon: 'bi bi-shield-check', items: ['moral', 'weekduty', 'dormitory', 'moralLedger'] },
        { title: '财务处', icon: 'bi bi-cash-coin', items: ['fee', 'mealfee', 'mealfinance', 'incomeledger', 'payroll', 'supermarket', 'finledger'] },
        { title: '总务处', icon: 'bi bi-tools', items: ['schoolledger', 'library', 'uniform', 'canteen'] },
        { title: '教师考核', icon: 'bi bi-mortarboard', items: ['evalRank', 'evalAttendance', 'evalEthics', 'evalRoutine', 'evalEffect', 'evalMoral'] }
    ];

    // 详情页（非独立菜单项）→ 菜单高亮 key
    var ACTIVE_KEY_MAP = {
        teacherDetail: 'rosterTeacher',
        studentDetail: 'rosterStudent'
    };

    // 当前页面映射后的菜单 key（render 时记录），用于获取所属部门名
    var currentActiveKey = '';

    /**
     * 获取指定菜单 key 所属的部门名（左侧导航栏分组标题）
     * @param {string} [key] 菜单 key，不传则取当前页面
     * @returns {string} 部门名（如"教学管理"）；无分组返回 ''
     */
    function getDeptName(key) {
        key = key || currentActiveKey;
        for (var i = 0; i < MENU_GROUPS.length; i++) {
            var g = MENU_GROUPS[i];
            if (g.title && g.items.indexOf(key) >= 0) return g.title;
        }
        return '';
    }

    /**
     * 获取当前页面所属的部门名（左侧导航栏分组标题）
     * @returns {string} 部门名，无分组返回 ''
     */
    function getCurrentDept() {
        return getDeptName(currentActiveKey);
    }

    /**
     * 渲染完整布局
     * @param {string} activeKey 当前激活菜单 key
     * @param {object} opts      { title, breadcrumb }
     * @returns {jQuery} 主内容区容器（#main-content），页面再往里塞内容
     */
    // 检测 URL 参数
    function _getQuery(name) {
        var m = location.search.match(new RegExp('[?&]' + name + '=([^&]*)'));
        return m ? decodeURIComponent(m[1]) : '';
    }

    /* ==================================================================
     * 首页置顶滚动播报（日期 / 学年学期 / 周数 / 节日 / 各单元考试时间）
     * ================================================================== */

    // 固定公历节日
    var TK_SOLAR_FESTIVALS = [
        { m: 1,  d: 1,  name: '元旦' },
        { m: 3,  d: 8,  name: '妇女节' },
        { m: 3,  d: 12, name: '植树节' },
        { m: 5,  d: 1,  name: '劳动节' },
        { m: 5,  d: 4,  name: '青年节' },
        { m: 6,  d: 1,  name: '儿童节' },
        { m: 10, d: 5,  name: '佤邦教师节' },
        { m: 12, d: 20, name: '佤邦建党节' },
        { m: 4,  d: 17, name: '佤邦和平建设纪念日' },
        { m: 6,  d: 26, name: '国际禁毒日' }
    ];
    // 跨天节日（起止 月/日）
    var TK_RANGE_FESTIVALS = [
        { sm: 10, sd: 1, em: 10, ed: 3, name: '佤邦新米节' }
    ];
    // 农历节日（农历月/日）
    var TK_LUNAR_FESTIVALS = {
        '1/1': '春节', '8/15': '中秋节'
    };
    var _tkLunarCache = {};
    var _tkLunarFmt = null;

    // 取农历月/日（返回 "月/日"，闰月返回空；浏览器不支持农历时返回空）
    function tkLunarMD(d) {
        var key = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
        if (_tkLunarCache.hasOwnProperty(key)) return _tkLunarCache[key];
        var md = '';
        try {
            if (_tkLunarFmt === null) {
                _tkLunarFmt = new Intl.DateTimeFormat('en-u-ca-chinese', { month: 'numeric', day: 'numeric' });
            }
            if (_tkLunarFmt) {
                var mm = '', dd = '';
                _tkLunarFmt.formatToParts(d).forEach(function (p) {
                    if (p.type === 'month') mm = p.value;
                    if (p.type === 'day') dd = p.value;
                });
                // 闰月格式为 "6bis"，非纯数字直接跳过（闰月不计节日）
                if (/^\d+$/.test(mm) && /^\d+$/.test(dd)) {
                    md = parseInt(mm, 10) + '/' + parseInt(dd, 10);
                }
            }
        } catch (e) {
            _tkLunarFmt = false;
        }
        _tkLunarCache[key] = md;
        return md;
    }

    // 清明节（节气）：21 世纪通用公式 [Y*0.2422+4.81]-[Y/4]
    function tkQingmingDay(year) {
        var yy = year % 100;
        return Math.floor(yy * 0.2422 + 4.81) - Math.floor(yy / 4);
    }

    // 判断某天是什么节日（可能多个，用「、」连接），无则返回空串
    function tkFestivalName(d) {
        var m = d.getMonth() + 1, day = d.getDate(), y = d.getFullYear();
        var names = [];
        for (var i = 0; i < TK_SOLAR_FESTIVALS.length; i++) {
            if (TK_SOLAR_FESTIVALS[i].m === m && TK_SOLAR_FESTIVALS[i].d === day) {
                names.push(TK_SOLAR_FESTIVALS[i].name);
            }
        }
        for (var r = 0; r < TK_RANGE_FESTIVALS.length; r++) {
            var rf = TK_RANGE_FESTIVALS[r];
            var s = new Date(y, rf.sm - 1, rf.sd);
            var e = new Date(y, rf.em - 1, rf.ed);
            if (d >= s && d <= e) names.push(rf.name);
        }
        if (m === 4 && day === tkQingmingDay(y)) names.push('清明节');
        var md = tkLunarMD(d);
        if (md && TK_LUNAR_FESTIVALS[md]) names.push(TK_LUNAR_FESTIVALS[md]);
        // 除夕 = 腊月最后一天（次日为正月初一）
        if (md) {
            var nd = new Date(y, m - 1, day + 1);
            if (tkLunarMD(nd) === '1/1') names.push('除夕');
        }
        return names.join('、');
    }

    // 今日节日 + 最近的节日（向前查 400 天；进行中的节日不重复倒计时）
    function tkFestivalInfo() {
        var now = new Date();
        var base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        var todayName = '', next = null;
        for (var i = 0; i <= 400; i++) {
            var d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
            var name = tkFestivalName(d);
            if (!name) continue;
            if (i === 0) { todayName = name; continue; }
            // 与今日节日同名（如新米节跨天）时不算“下一个节日”
            if (todayName) {
                var overlap = false;
                var todayList = todayName.split('、');
                name.split('、').forEach(function (n) {
                    if (todayList.indexOf(n) >= 0) overlap = true;
                });
                if (overlap) continue;
            }
            next = { name: name, days: i, date: d };
            break;
        }
        return { todayName: todayName, next: next };
    }

    // 学期开学日：第一学期 8月26日 / 第二学期 2月26日
    function tkTermStart(term) {
        // 兼容“2026-2027第一学期”和“2026-2027学年第一学期”两种写法
        var m = /^(\d{4})-(\d{4})(?:学年)?第([一二])学期$/.exec(term || '');
        if (!m) return null;
        return m[3] === '一'
            ? new Date(parseInt(m[1], 10), 7, 26)
            : new Date(parseInt(m[2], 10), 1, 26);
    }

    // 学期总教学周数（期中第 11 周，期末第 21 周）
    var TK_TERM_WEEKS = 21;
    var TK_CN_NUM = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10 };

    function tkCnNum(str) {
        str = str || '';
        if (/^\d+$/.test(str)) return parseInt(str, 10);
        return TK_CN_NUM[str] || null;
    }

    // 按教学进度标准推算检测所在周次（结合单元检测、期中检测、期末检测节奏）
    function tkExamStandardWeek(name) {
        name = name || '';
        if (name.indexOf('期中') >= 0) return 11;
        if (name.indexOf('期末') >= 0) return TK_TERM_WEEKS;
        var unit = /第([一二三四五六七八九十\d]+)单元/.exec(name);
        if (name.indexOf('单元') >= 0 && unit) {
            var n = tkCnNum(unit[1]);
            if (!n) return null;
            // 前 4 个单元安排在第 2、4、6、8 周；期中（第 11 周）之后依次安排在第 13、15、17、19 周
            var week = n <= 4 ? n * 2 : n * 2 + 3;
            return week >= TK_TERM_WEEKS ? TK_TERM_WEEKS - 1 : week;
        }
        if (name.indexOf('月考') >= 0) {
            var m = /第([一二三四\d]+)次/.exec(name);
            var no = m ? tkCnNum(m[1]) : null;
            if (!no) return 8;
            return Math.min(TK_TERM_WEEKS - 1, 4 * no);
        }
        return null;
    }

    // 按标准周次生成本学期考试计划（不依赖成绩录入数据）
    function tkExamPlan(term) {
        var plan = [];
        var start = tkTermStart(term);
        (global.SJ.Dao.list(global.SJ.KEYS.EXAM_TYPES) || []).forEach(function (t) {
            if (t.enabled === false) return;
            var week = tkExamStandardWeek(t.name);
            if (!week) return;
            var item = { name: t.name, week: week };
            if (start) {
                // 取该周第 4 天作为大致考试日期
                var d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + (week - 1) * 7 + 3);
                item.date = d;
                item.dateText = (d.getMonth() + 1) + '月' + d.getDate() + '日前后';
            }
            plan.push(item);
        });
        plan.sort(function (a, b) { return a.week - b.week; });
        return plan;
    }

    // 生成滚动播报文字（温暖自然、表述规范的校园播报）
    function buildTickerText() {
        var esc = global.SJ.Utils.escape;
        var now = new Date();
        var weekNames = ['日', '一', '二', '三', '四', '五', '六'];

        var text = '老师们、同学们，大家好。今天是' + now.getFullYear() + '年' + (now.getMonth() + 1) + '月' + now.getDate() + '日，星期' + weekNames[now.getDay()] + '。';

        var term = '', currentWeek = null;
        try { term = global.SJ.Utils.getCurrentTerm() || ''; } catch (e) { term = ''; }
        var start = tkTermStart(term);
        var today0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        if (!term) {
            text += ' 本学期还没有设置学年学期，请管理员在页面右上角设置一下，播报才能更准确。';
        } else if (start) {
            var days = Math.floor((today0 - start) / 86400000);
            if (days < 0) {
                text += ' 我们即将迎来' + esc(term) + '，距开学还有' + (-days) + '天，请大家提前做好准备。';
            } else {
                currentWeek = Math.floor(days / 7) + 1;
                text += ' 现在正处在' + esc(term) + '的第' + currentWeek + '教学周，也是开学第' + (days + 1) + '天，感谢大家一路的坚持和付出。';
            }
        } else {
            text += ' 现在正处在' + esc(term) + '的学习时光里，我们一起稳步向前。';
        }

        var fest = tkFestivalInfo();
        if (fest.todayName) {
            text += ' 今天是' + fest.todayName + '，祝大家节日愉快。';
        }
        if (fest.next) {
            var nd = fest.next.date;
            text += ' 接下来值得期待的是' + fest.next.name + '，' + (nd.getMonth() + 1) + '月' + nd.getDate() + '日，还有' + fest.next.days + '天，大家可以提前留意安排。';
        }

        if (term) {
            var plan = tkExamPlan(term);
            if (plan.length === 0) {
                text += ' 检测安排会随着教学进度逐步明确，设置好检测项目后，就会在这里提醒大家。';
            } else {
                var done = [], upcoming = [];
                plan.forEach(function (p) {
                    var isDone = p.date
                        ? p.date < today0
                        : (currentWeek ? p.week < currentWeek : false);
                    (isDone ? done : upcoming).push(p);
                });
                if (upcoming.length) {
                    var list = upcoming.map(function (p) {
                        return p.name + '约第' + p.week + '周' + (p.dateText ? '（' + p.dateText + '）' : '');
                    });
                    text += ' 关于本期检测，按照教学进度以及单元检测、期中检测、期末检测的常规节奏，后续安排大致是：' + list.join('；') + '。';
                    var near = upcoming[0];
                    var left = near.date ? Math.round((near.date - today0) / 86400000) : null;
                    if (left !== null && left <= 14) {
                        text += ' 最近的一次是' + (left <= 0
                            ? '<span class="tk-hot">' + esc(near.name) + '（本周）</span>'
                            : '<span class="tk-hot">' + esc(near.name) + '</span>（还有' + left + '天）') + '，大家可以提前规划复习，从容应对。';
                    }
                } else {
                    text += ' 本学期的单元检测和期中、期末检测都已顺利完成，大家可以稍稍放松，调整好状态。';
                }
                if (done.length) {
                    text += ' 已经顺利完成的有：' + done.map(function (p) { return esc(p.name); }).join('、') + '，感谢老师们的辛勤付出，也为同学们的努力点赞。';
                }
            }
        }
        return text;
    }

    // 播报条外壳（内容在 initHomeTicker 中填充）
    function tkShellHtml() {
        return '<div class="home-ticker" id="homeTicker">' +
                 '<span class="home-ticker-label">📢 校园播报</span>' +
                 '<div class="home-ticker-viewport" id="homeTickerViewport">' +
                   '<div class="home-ticker-track" id="homeTickerTrack">' +
                     '<span class="home-ticker-copy"></span>' +
                     '<span class="home-ticker-copy" aria-hidden="true"></span>' +
                   '</div>' +
                 '</div>' +
               '</div>';
    }

    // 填充内容并启动“从右向左”循环滚动
    function initHomeTicker() {
        var $track = $('#homeTickerTrack');
        if (!$track.length) return;
        var $vp = $('#homeTickerViewport');
        var $copies = $track.children('.home-ticker-copy');
        var base = '<span class="tk-seg">' + buildTickerText() + '</span>';

        // 内容较短时在单份内重复，保证滚动始终铺满可视区
        var V = $vp.width(), W = 0, n = 1;
        function fill(times) {
            var one = base;
            for (var i = 1; i < times; i++) one += '<span class="tk-div">◆</span>' + base;
            $copies.html(one);
        }
        fill(n);
        W = $copies.eq(0).outerWidth();
        while (W < V && n < 12) {
            n++;
            fill(n);
            W = $copies.eq(0).outerWidth();
        }
        if (!W) return;

        // 速度：约 40 像素/秒（单圈最短 20 秒）
        var dur = Math.max(20, W / 40);
        // 先播一次“从右侧滑入”；同一次会话内（切换学期/菜单刷新后）直接进入无缝循环，
        // 避免每次重载都从空白处重新滑入，看起来像停住了一样
        var enteredKey = 'sj_ticker_entered';
        var entered = false;
        try { entered = sessionStorage.getItem(enteredKey) === '1'; } catch (e2) { entered = false; }

        var el = $track[0];
        el.style.setProperty('--tk-enter-from', V + 'px');
        el.style.setProperty('--tk-enter-to', (V - W) + 'px');
        el.style.setProperty('--tk-loop-from', (V - W) + 'px');
        el.style.setProperty('--tk-loop-to', (V - 2 * W) + 'px');
        el.style.animationDuration = dur + 's';

        $track.removeClass('is-entering is-loop');
        void el.offsetWidth;
        if (entered) {
            $track.addClass('is-loop');
        } else {
            // 入场一开始就记录，后续切换学期/刷新会直接继续循环
            try { sessionStorage.setItem(enteredKey, '1'); } catch (e2) { }
            $track.addClass('is-entering').off('animationend.ticker').on('animationend.ticker', function (e) {
                var ev = e.originalEvent || e;
                if (ev && ev.animationName && ev.animationName !== 'homeTickerEnter') return;
                $track.removeClass('is-entering').addClass('is-loop');
            });
        }
    }

    function render(activeKey, opts) {
        opts = opts || {};
        // 导出归档用：当前页面所属模块 key（主进程按它决定落到数据中心的哪个项目文件夹）
        global.__SJ_MODULE_KEY__ = ACTIVE_KEY_MAP[activeKey] || activeKey;
        try { if (global.NativeBridge && NativeBridge.ensureTermFolders) NativeBridge.ensureTermFolders(global.SJ.Utils.getCurrentTerm()); } catch (e) {}

        // 嵌入模式（iframe 中加载时 URL 带 embedded=1）：不渲染侧边栏/顶栏，直接返回主内容容器
        var embedded = _getQuery('embedded') === '1';
        if (embedded) {
            // 内嵌到弹窗/其它面板时：隐藏页面自带标题栏，避免与外层标题栏重复
            $('#sjTitleBar').hide();
            // 注入日期选择器 CSS
            if (!$('#sj-dp-css').length) {
                $('head').append('<link id="sj-dp-css" rel="stylesheet" href="../assets/css/sj-datepicker.css">');
            }
            var $app = $('#app');
            if ($app.length === 0) {
                $('body').append('<div id="app"></div>');
                $app = $('#app');
            }
            $app.html('' +
                '<div style="padding:12px 20px;min-height:100vh;background:var(--ds-bg,#f5f6fa);">' +
                '  <div id="main-content"></div>' +
                '</div>');
            // 日期选择器初始化
            if (global.SJDatePicker) {
                global.SJDatePicker.init();
                if (!global._sjDpObserver) {
                    var obs = new MutationObserver(function (mutations) {
                        var needsRefresh = false;
                        mutations.forEach(function (m) {
                            m.addedNodes.forEach(function (node) {
                                if (node.nodeType === 1) {
                                    if (node.tagName === 'INPUT' && node.type === 'date' && !$(node).hasClass('sj-dp-done')) {
                                        needsRefresh = true;
                                    } else if (node.querySelectorAll && node.querySelectorAll('input[type=date]:not(.sj-dp-done)').length) {
                                        needsRefresh = true;
                                    }
                                }
                            });
                        });
                        if (needsRefresh) {
                            global.SJDatePicker.refresh();
                            setTimeout(function(){ global.SJDatePicker.refresh(); }, 50);
                        }
                    });
                    obs.observe(document.body, { childList: true, subtree: true });
                    global._sjDpObserver = obs;
                }
            }
            autoSizeSearchBoxes();
            return $('#main-content');
        }

        var user = global.SJ.Auth.currentUser() || { username: '管理员' };

        // 构造侧边菜单（按语义分组渲染；已合并页面 key 映射到所属菜单高亮）
        // 有 title 的组 → 可折叠展开的 .app-nav-group；无 title 的 → 直接平铺菜单项
        var activeMenuKey = ACTIVE_KEY_MAP[activeKey] || activeKey;
        // 记录当前页面菜单 key，供 getCurrentDept() 查询所属部门名
        currentActiveKey = activeMenuKey;
        // 右上角圆形头像显示「当前页面所属分组的首字」，与各部门子系统保持一致
        // 如：财务后勤→财、教学管理→教、德育管理→德；无分组时取用户名首字
        var deptName = getDeptName(activeMenuKey);
        var firstChar = (deptName && deptName.charAt(0)) || (user.username || '管').charAt(0).toUpperCase();
        var menuMap = {};
        MENUS.forEach(function (m) { menuMap[m.key] = m; });
        var _esc = global.SJ.Utils.escape;
        // 找出当前激活项属于哪个组 → 该组默认展开
        var activeGroupIdx = -1;
        MENU_GROUPS.forEach(function (g, gi) {
            if (g.items.indexOf(activeMenuKey) >= 0) activeGroupIdx = gi;
        });
        // 按部门职能分组渲染：有 title 的组显示分组标题与归属条目；无 title 的组（工作台）平铺
        var menuHtml = MENU_GROUPS.map(function (g) {
            var itemsHtml = '';
            g.items.forEach(function (key) {
                var m = menuMap[key];
                if (!m) return;
                var linkCls = 'app-nav-link' + (m.key === activeMenuKey ? ' is-active active' : '');
                itemsHtml += '<li class="app-nav-item">' +
                    '<a href="' + m.href + '" data-nav-key="' + m.key + '" class="' + linkCls + '" title="' + _esc(m.name) + '">' +
                    '<span class="app-nav-icon icon">' + m.icon + '</span>' +
                    '<span class="app-nav-label nav-text">' + _esc(m.name) + '</span></a></li>';
            });
            if (!g.title) return itemsHtml;
            return '<li class="app-nav-group is-open open">' +
                '<div class="app-nav-group-title nav-group-title" role="button" tabindex="0" aria-expanded="true">' +
                (g.icon ? '<i class="app-nav-icon nav-group-icon ' + g.icon + '"></i>' : '') +
                '<span class="app-nav-group-label nav-group-label">' + _esc(g.title) + '</span></div>' +
                '<ul class="app-nav-group-items nav-group-items">' + itemsHtml + '</ul></li>';
        }).join('');

        // 学校 LOGO 路径（base64 直接用，文件路径补 ../）
        // 安全：仅允许 data:image/ 或由字母/数字/中文/路径符号组成的相对路径，其余回退默认 LOGO
        var _sl = String(global.SJ.SCHOOL.logo || 'tupian/xuexiaoLOGO.png?v=20261217');
        var logoSrc;
        if (_sl.indexOf('data:image/') === 0) {
            logoSrc = _sl;
        } else if (/^[\w./\-\u4e00-\u9fa5]+$/.test(_sl)) {
            logoSrc = '../' + _sl;
        } else {
            logoSrc = '../tupian/xuexiaoLOGO.png?v=20261217';
        }

        // 学校三语校名横幅HTML（仅首页显示，固定在topbar下方）
        var schoolBannerHtml = '';
        if (activeKey === 'dashboard') {
            schoolBannerHtml =
              '<div class="school-banner">' +
                '<span class="school-logo"><img src="' + logoSrc + '" alt="LOGO"></span>' +
                '<div class="school-names">' +
                  '<div class="school-name-mm">' + _esc(global.SJ.SCHOOL.nameMM) + '</div>' +
                  '<div class="school-name-wa">' + _esc(global.SJ.SCHOOL.nameWA) + '</div>' +
                  '<h2 class="school-name-cn">' + _esc(global.SJ.SCHOOL.nameCN) + '</h2>' +
                '</div>' +
              '</div>';
        }

        var homeTickerHtml = (activeKey === 'dashboard') ? tkShellHtml() : '';

        // 面包屑：只保留“首页 / 分组 / 当前页”，窄屏自动隐藏末段
        var crumbLabel = _esc(opts.breadcrumb || opts.title || '');
        var crumbParts = String(crumbLabel).split('/').map(function (s) { return $.trim(s); }).filter(function (s) { return s; });
        if (crumbParts.length > 1) crumbParts = crumbParts.slice(1);
        var crumbTrail = '<a href="dashboard.html" class="ds-crumb-link">首页</a>';
        if (crumbParts.length) {
            crumbTrail += '<span class="ds-crumb-sep">/</span>';
            for (var ci = 0; ci < crumbParts.length; ci++) {
                if (ci < crumbParts.length - 1) {
                    crumbTrail += '<span class="ds-crumb-item">' + _esc(crumbParts[ci]) + '</span><span class="ds-crumb-sep">/</span>';
                } else {
                    crumbTrail += '<span class="ds-crumb-item is-current">' + _esc(crumbParts[ci]) + '</span>';
                }
            }
        }

        var html =
            '<div class="app-shell">' +
            // 侧栏：桌面端可收为图标轨，窄屏转抽屉
            '  <aside class="app-sidebar" id="sidebar">' +
            // 窗口左上角（侧栏品牌位）与标题栏一致，统一用产品图标 榮玲康胶队中小学管理系统.png
            '    <div class="app-sidebar-brand" id="sidebar-logo">' +
            '      <span class="app-sidebar-logo"><img src="../榮玲康胶队中小学管理系统.png?v=20261217" alt="系统标识"></span>' +
            '      <span class="app-sidebar-brand-text">' + _esc(global.SJ.SCHOOL.nameCN) + '</span>' +
            '    </div>' +
            '    <ul class="app-sidebar-nav" id="sidebarNav">' + menuHtml + '</ul>' +
            '    <div class="app-sidebar-footer"><span>v1.0 · PC 端</span><span>' + _esc(deptName || '工作台') + '</span></div>' +
            '  </aside>' +
            '  <div class="app-sidebar-overlay" id="sidebar-overlay" aria-hidden="true"></div>' +
            '  <div class="app-main">' +
            '    <header class="app-topbar">' +
            '      <div class="app-topbar-left">' +
            '        <button class="app-icon-btn" id="btn-toggle-sidebar" type="button" title="收起/展开菜单" aria-label="收起/展开菜单" aria-controls="sidebar" aria-expanded="false"><i class="bi bi-list"></i></button>' +
            '        <div class="app-topbar-title"><span class="app-crumb">' + crumbTrail + '</span></div>' +
            '      </div>' +
            '      <div class="app-topbar-right">' +
            '        <div class="term-selector"><span>学年学期</span><select id="globalTermSelect" class="form-select form-select-sm"></select></div>' +
            '        <button class="app-icon-btn" type="button" id="btn-theme-switch" title="界面主题" aria-label="界面主题" aria-haspopup="true"><i class="bi bi-palette"></i></button>' +
            '        <button class="app-user ds-more-btn" type="button" id="btn-account" title="账户管理" aria-haspopup="dialog">' +
            '          <span class="app-avatar">' + _esc(firstChar) + '</span>' +
            '          <span>' + _esc(user.username) + '</span>' +
            '          <i class="bi bi-chevron-down" aria-hidden="true"></i>' +
            '        </button>' +
            '      </div>' +
            '    </header>' +
            homeTickerHtml +
            schoolBannerHtml +
            '    <main class="app-content" id="main-content"></main>' +
            '  </div>' +
            '</div>';


        // 注入 Bootstrap Icons 图标字体（侧边栏分组图标）
        if (!$('#bootstrap-icons-css').length) {
            $('head').append('<link id="bootstrap-icons-css" rel="stylesheet" href="../assets/lib/bootstrap-icons.css">');
        }

        // 注入日期选择器 CSS
        if (!$('#sj-dp-css').length) {
            $('head').append('<link id="sj-dp-css" rel="stylesheet" href="../assets/css/sj-datepicker.css">');
        }

        // 注入到 #app
        var $app = $('#app');
        if ($app.length === 0) {
            $('body').append('<div id="app"></div>');
            $app = $('#app');
        }
        $app.html(html);

        // 三语校名横幅：本次运行首次进入展示 7 秒后自动收起；切页、切回不再展开，
        // 只有退出关闭系统（sessionStorage 清空）后重新打开才再次显示。
        (function schoolBannerAutoHide() {
            var BANNER_KEY = 'sj_school_banner_dismissed';
            var $sb = $('.school-banner');
            if (!$sb.length) return;
            var dismissed = false;
            try { dismissed = sessionStorage.getItem(BANNER_KEY) === '1'; } catch (e) {}
            if (dismissed) { $sb.addClass('collapsed'); return; }
            setTimeout(function () {
                try { sessionStorage.setItem(BANNER_KEY, '1'); } catch (e) {}
                $sb.addClass('collapsed');
            }, 7000);
        })();

        // 挂载主题切换器（顶栏调色板按钮）
        if (global.ThemeSwitcher && global.ThemeSwitcher.mount) {
            global.ThemeSwitcher.mount($('#btn-theme-switch'));
        }

        // 账户管理模态框
        function openAccountModal() {
            $('#acctMask').remove();
            var user = global.SJ.Auth.currentUser() || { username: '' };
            var username = user.username || '';
            var isAdmin = username === 'rlkjdzxx';
            if (!$('#accountModalCss').length) {
                $('head').append('<style id="accountModalCss">' +
                    '.acct-mask{position:fixed;inset:0;background:rgba(15,23,42,.55);backdrop-filter:blur(2px);-webkit-backdrop-filter:blur(2px);z-index:99990;display:flex;align-items:center;justify-content:center;padding:16px;}' +
                    '.acct-box{width:440px;max-width:100%;max-height:calc(100vh - 48px);background:var(--ds-bg-elev-1);border:1px solid var(--ds-line);border-radius:16px;box-shadow:var(--ds-sh-3);overflow:hidden;display:flex;flex-direction:column;animation:acctIn .18s ease-out;}' +
                    // 数据包面板内容更宽（数据集 + 计数 + 按钮），单独放宽，避免挤成窄条
                    '.acct-box.is-wide{width:620px;}' +
                    '@keyframes acctIn{from{opacity:0;transform:translateY(10px) scale(.98);}to{opacity:1;transform:none;}}' +
                    '.acct-header{background:var(--ds-bg-elev-2);color:var(--ds-text);border-bottom:1px solid var(--ds-line);padding:16px 20px;display:flex;align-items:center;gap:14px;flex-shrink:0;}' +
                    '.acct-avatar{width:46px;height:46px;border-radius:50%;background:color-mix(in srgb,var(--ds-accent) 14%,var(--ds-bg-elev-1));border:1px solid var(--ds-line-2);color:var(--ds-accent-text);display:flex;align-items:center;justify-content:center;font-size:20px;font-weight:600;flex-shrink:0;}' +
                    '.acct-user{flex:1;min-width:0;display:flex;align-items:center;gap:10px;}' +
                    '.acct-user h3{margin:0;font-size:17px;font-weight:600;color:var(--ds-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;}' +
                    '.acct-user p{margin:0;font-size:12px;color:var(--ds-text-2);display:flex;align-items:center;gap:6px;white-space:nowrap;flex-shrink:0;}' +
                    '.acct-role{background:var(--ds-bg-elev-3);border:1px solid var(--ds-line-2);color:var(--ds-text-2);border-radius:20px;padding:1px 8px;font-size:11px;}' +
                    '.acct-close{background:none;border:none;color:var(--ds-text-2);font-size:22px;line-height:1;cursor:pointer;opacity:.8;padding:4px 8px;border-radius:6px;}' +
                    '.acct-close:hover{opacity:1;background:var(--ds-bg-hover);color:var(--ds-text);}' +
                    '.acct-body{padding:6px 16px 18px;overflow-y:auto;flex:1 1 auto;min-height:0;}' +
                    '.acct-group-title{font-size:12px;color:var(--ds-text-3);font-weight:600;margin:14px 8px 8px;letter-spacing:.5px;}' +
                    '.acct-group{background:var(--ds-bg-elev-1);border:1px solid var(--ds-line);border-radius:12px;overflow:hidden;}' +
                    '.acct-item{width:100%;display:flex;align-items:center;gap:12px;padding:13px 14px;background:var(--ds-bg-elev-1);border:none;border-bottom:1px solid var(--ds-divider);text-align:left;cursor:pointer;font-family:inherit;transition:background .15s;}' +
                    '.acct-item:last-child{border-bottom:none;}' +
                    '.acct-item:hover{background:var(--ds-bg-hover);}' +
                    '.acct-item:disabled{cursor:not-allowed;opacity:.55;background:var(--ds-bg-elev-2);}' +
                    '.acct-item-ico{width:32px;height:32px;border-radius:9px;background:color-mix(in srgb,var(--ds-accent) 14%,var(--ds-bg-elev-1));color:var(--ds-accent-text);display:flex;align-items:center;justify-content:center;font-size:15px;flex-shrink:0;}' +
                    '.acct-item-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;}' +
                    '.acct-item-name{font-size:14px;color:var(--ds-text);font-weight:500;}' +
                    '.acct-item-desc{font-size:12px;color:var(--ds-text-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
                    '.acct-item-arrow{color:var(--ds-text-3);font-size:13px;}' +
                    '.acct-item-danger .acct-item-name{color:var(--ds-danger);}' +
                    '.acct-item-danger .acct-item-ico{background:color-mix(in srgb,var(--ds-danger) 14%,var(--ds-bg-elev-1));color:var(--ds-danger);}' +
                    '.acct-item-danger:hover{background:color-mix(in srgb,var(--ds-danger) 10%,var(--ds-bg-elev-1));}' +
                    '.acct-view[hidden]{display:none;}' +
                    '.acct-subheader{display:flex;align-items:center;gap:8px;padding:14px 2px 4px;}' +
                    '.acct-back{background:none;border:none;font-size:18px;color:var(--ds-text-2);cursor:pointer;padding:4px 8px;border-radius:6px;line-height:1;}' +
                    '.acct-back:hover{background:var(--ds-bg-elev-2);}' +
                    '.acct-subheader h4{margin:0;font-size:15px;font-weight:600;color:var(--ds-text);}' +
                    '.acct-field{display:flex;align-items:center;gap:10px;margin-top:12px;}' +
                    '.acct-field label{flex:0 0 76px;font-size:14px;color:var(--ds-text-2);margin:0;white-space:nowrap;text-align:right;}' +
                    '.acct-input-wrap{position:relative;}' +
                    '.acct-field .acct-input-wrap{flex:1;min-width:0;}' +
                    '.acct-field>.acct-input{flex:1;min-width:0;width:auto;}' +
                    '.acct-input{width:100%;height:40px;padding:0 12px;border:1px solid var(--ds-input-border);border-radius:8px;font-size:14px;box-sizing:border-box;font-family:inherit;background:var(--ds-input-bg);color:var(--ds-text);transition:border-color .2s,box-shadow .2s;}' +
                    '.acct-input:focus{border-color:var(--ds-accent);outline:none;box-shadow:var(--ds-ring);}' +
                    '.acct-input-wrap .acct-input{padding-right:42px;}' +
                    '.acct-eye{position:absolute;right:5px;top:50%;transform:translateY(-50%);border:none;background:none;color:var(--ds-text-3);cursor:pointer;padding:7px;font-size:15px;line-height:1;border-radius:6px;}' +
                    '.acct-eye:hover{color:var(--ds-accent-text);}' +
                    '.acct-hint{font-size:12px;color:var(--ds-text-3);margin-top:8px;line-height:1.5;}' +
                    '.acct-msg{font-size:12px;margin-top:8px;display:none;}' +
                    '.acct-msg.show{display:block;}' +
                    '.acct-msg.error{color:var(--ds-danger);}' +
                    '.acct-msg.success{color:var(--ds-ok);}' +
                    '.acct-actions{display:flex;gap:10px;margin-top:18px;}' +
                    '.acct-btn{flex:1;height:40px;border:none;border-radius:8px;font-size:14px;cursor:pointer;font-weight:500;font-family:inherit;transition:background .15s;}' +
                    '.acct-btn-primary{background:var(--ds-accent);color:var(--ds-accent-ink);}' +
                    '.acct-btn-primary:hover{background:color-mix(in srgb,var(--ds-accent) 88%,#fff);}' +
                    '.acct-btn-primary:disabled{background:color-mix(in srgb,var(--ds-accent) 20%,var(--ds-bg-elev-1));cursor:not-allowed;}' +
                    '.acct-btn-ghost{background:var(--ds-bg-elev-2);color:var(--ds-text-2);}' +
                    '.acct-btn-ghost:hover{background:var(--ds-bg-elev-3);}' +
                    '.acct-btn-danger{background:var(--ds-danger);color:var(--ds-danger-ink);}' +
                    '.acct-btn-danger:hover{background:color-mix(in srgb,var(--ds-danger) 86%,#fff);}' +
                    '.acct-btn-danger:disabled{background:color-mix(in srgb,var(--ds-danger) 22%,var(--ds-bg-elev-1));cursor:not-allowed;}' +
                    '.acct-alert{background:color-mix(in srgb,var(--ds-danger) 10%,var(--ds-bg-elev-1));border:1px solid color-mix(in srgb,var(--ds-danger) 30%,transparent);border-radius:10px;padding:12px 14px;font-size:12.5px;color:var(--ds-text-2);line-height:1.7;margin-top:14px;}' +
                    '.acct-alert strong{display:block;font-size:13px;margin-bottom:6px;color:var(--ds-danger);font-weight:600;}' +
                    '.acct-alert div+div{margin-top:6px;}' +
                    '.acct-alert .acct-alert-sub{color:var(--ds-text-3);}' +
                    '.acct-userlist{padding:2px 0 6px;}' +
                    '.acct-urow{display:flex;align-items:center;gap:10px;background:var(--ds-bg-elev-1);border:1px solid var(--ds-line);border-radius:10px;padding:10px 12px;margin-top:8px;}' +
                    '.acct-uinfo{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px;}' +
                    '.acct-uname{font-size:14px;font-weight:500;color:var(--ds-text);word-break:break-all;}' +
                    '.acct-udesc{font-size:12px;color:var(--ds-text-3);}' +
                    '.acct-uempty{color:var(--ds-text-3);font-size:13px;text-align:center;padding:20px 0;}' +
                    '.acct-ureset{height:30px;padding:0 12px;border:1px solid var(--ds-line);background:var(--ds-bg-elev-1);border-radius:6px;font-size:12px;color:var(--ds-accent-text);cursor:pointer;flex-shrink:0;font-family:inherit;}' +
                    '.acct-ureset:hover{border-color:var(--ds-accent);background:var(--ds-accent-wash);}' +
                    '.acct-toast{position:fixed;left:50%;top:50%;transform:translate(-50%,-8px);display:flex;align-items:center;gap:8px;max-width:min(90vw,420px);padding:10px 16px;border-radius:8px;background:var(--ds-bg-elev-1);box-shadow:var(--ds-sh-2);font-size:14px;line-height:1.5;color:var(--ds-text);opacity:0;visibility:hidden;transition:opacity .2s,transform .2s,visibility .2s;z-index:99999;pointer-events:none;}' +
                    '.acct-toast.show{opacity:1;visibility:visible;transform:translate(-50%,0);}' +
                    '.acct-toast i{font-size:16px;flex-shrink:0;}' +
                    '.acct-toast.success i{color:var(--ds-ok);}' +
                    '.acct-toast.error i{color:var(--ds-danger);}' +
                '</style>');
            }
            var escAcct = function (s) {
                return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
                    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
                });
            };
            var html = [
                '<div class="acct-mask" id="acctMask">',
                '<div class="acct-box" role="dialog" aria-modal="true" aria-label="账户管理">',
                '<div class="acct-header">',
                '<div class="acct-avatar">' + escAcct((username || '学').slice(0, 1).toUpperCase()) + '</div>',
                '<div class="acct-user"><h3>' + escAcct(username) + '</h3><p>账户管理<span class="acct-role">' + (isAdmin ? '超级管理员' : '普通账号') + '</span></p></div>',
                '<button type="button" class="acct-close" data-act="close" aria-label="关闭">&times;</button>',
                '</div>',
                '<div class="acct-body">',
                '<div class="acct-view" data-view="list">',
                '<div class="acct-group-title">账号与安全</div>',
                '<div class="acct-group">',
                '<button type="button" class="acct-item" data-act="rename"' + (isAdmin ? ' disabled' : '') + '>',
                '<span class="acct-item-ico"><i class="bi bi-person-badge"></i></span>',
                '<span class="acct-item-main"><span class="acct-item-name">修改账号</span><span class="acct-item-desc">' + (isAdmin ? '超级管理员账号不可修改' : '当前账号：' + escAcct(username)) + '</span></span>',
                '<i class="bi bi-chevron-right acct-item-arrow"></i>',
                '</button>',
                '<button type="button" class="acct-item" data-act="password">',
                '<span class="acct-item-ico"><i class="bi bi-shield-lock"></i></span>',
                '<span class="acct-item-main"><span class="acct-item-name">修改密码</span><span class="acct-item-desc">定期更换密码，保障账号安全</span></span>',
                '<i class="bi bi-chevron-right acct-item-arrow"></i>',
                '</button>',
                '</div>',
                (isAdmin ? '<div class="acct-group-title">用户账号（仅超级管理员）</div><div class="acct-group"><button type="button" class="acct-item" data-act="accounts"><span class="acct-item-ico"><i class="bi bi-people"></i></span><span class="acct-item-main"><span class="acct-item-name">用户账号列表</span><span class="acct-item-desc">查看本机账号，可重置其密码</span></span><i class="bi bi-chevron-right acct-item-arrow"></i></button></div>' : ''),
                '<div class="acct-group-title">数据包</div>',
                '<div class="acct-group">',
                '<button type="button" class="acct-item" data-act="exportPkg">',
                '<span class="acct-item-ico"><i class="bi bi-box-arrow-up"></i></span>',
                '<span class="acct-item-main"><span class="acct-item-name">导出数据包</span><span class="acct-item-desc">打包本系统全部数据，用于换机迁移或备份恢复</span></span>',
                '<i class="bi bi-chevron-right acct-item-arrow"></i>',
                '</button>',
                '<button type="button" class="acct-item" data-act="importPkg">',
                '<span class="acct-item-ico"><i class="bi bi-box-arrow-in-down"></i></span>',
                '<span class="acct-item-main"><span class="acct-item-name">导入数据包</span><span class="acct-item-desc">从数据包恢复或换机迁移，自动对齐班级学生教师</span></span>',
                '<i class="bi bi-chevron-right acct-item-arrow"></i>',
                '</button>',
                '</div>',
                '<div class="acct-group-title">危险操作</div>',
                '<div class="acct-group">',
                '<button type="button" class="acct-item acct-item-danger" data-act="resetSysView">',
                '<span class="acct-item-ico"><i class="bi bi-arrow-counterclockwise"></i></span>',
                '<span class="acct-item-main"><span class="acct-item-name">重置系统</span><span class="acct-item-desc">清空本系统全部业务数据，恢复到初始化状态（需验证最高权限管理员密码）</span></span>',
                '<i class="bi bi-chevron-right acct-item-arrow"></i>',
                '</button>',
                '</div>',
                '<div class="acct-group-title">退出与注销</div>',
                '<div class="acct-group">',
                '<button type="button" class="acct-item" data-act="logout">',
                '<span class="acct-item-ico"><i class="bi bi-box-arrow-right"></i></span>',
                '<span class="acct-item-main"><span class="acct-item-name">退出登录</span><span class="acct-item-desc">退出后可重新登录，本机数据不受影响</span></span>',
                '</button>',
                '<button type="button" class="acct-item acct-item-danger" data-act="deleteView"' + (isAdmin ? ' disabled' : '') + '>',
                '<span class="acct-item-ico"><i class="bi bi-trash3"></i></span>',
                '<span class="acct-item-main"><span class="acct-item-name">注销账号</span><span class="acct-item-desc">' + (isAdmin ? '超级管理员账号不允许注销' : '永久删除本机保存的账号信息，不可恢复') + '</span></span>',
                '<i class="bi bi-chevron-right acct-item-arrow"></i>',
                '</button>',
                '</div>',
                '</div>',
                '<div class="acct-view" data-view="rename" hidden>',
                '<div class="acct-subheader"><button type="button" class="acct-back" data-act="back" aria-label="返回"><i class="bi bi-chevron-left"></i></button><h4>修改账号</h4></div>',
                '<div class="acct-field"><label for="acctNewName">新账号</label><input type="text" class="acct-input" id="acctNewName" value="' + escAcct(username) + '" placeholder="请输入新账号"></div>',
                '<div class="acct-hint">修改成功后需使用新账号重新登录。</div>',
                '<div class="acct-msg" id="acctNameMsg"></div>',
                '<div class="acct-actions"><button type="button" class="acct-btn acct-btn-ghost" data-act="back">取消</button><button type="button" class="acct-btn acct-btn-primary" data-act="saveName">保存账号</button></div>',
                '</div>',
                '<div class="acct-view" data-view="password" hidden>',
                '<div class="acct-subheader"><button type="button" class="acct-back" data-act="back" aria-label="返回"><i class="bi bi-chevron-left"></i></button><h4>修改密码</h4></div>',
                '<div class="acct-field"><label for="acctOldPwd">当前密码</label><div class="acct-input-wrap"><input type="password" class="acct-input" id="acctOldPwd" placeholder="请输入当前密码"><button type="button" class="acct-eye" data-eye="acctOldPwd" aria-label="显示或隐藏密码"><i class="bi bi-eye"></i></button></div></div>',
                '<div class="acct-field"><label for="acctNewPwd">新密码</label><div class="acct-input-wrap"><input type="password" class="acct-input" id="acctNewPwd" placeholder="至少 6 位"><button type="button" class="acct-eye" data-eye="acctNewPwd" aria-label="显示或隐藏密码"><i class="bi bi-eye"></i></button></div></div>',
                '<div class="acct-field"><label for="acctNewPwd2">确认新密码</label><div class="acct-input-wrap"><input type="password" class="acct-input" id="acctNewPwd2" placeholder="请再次输入新密码"><button type="button" class="acct-eye" data-eye="acctNewPwd2" aria-label="显示或隐藏密码"><i class="bi bi-eye"></i></button></div></div>',
                '<div class="acct-hint">密码至少 6 位，建议包含字母和数字。</div>',
                '<div class="acct-msg" id="acctPwdMsg"></div>',
                '<div class="acct-actions"><button type="button" class="acct-btn acct-btn-ghost" data-act="back">取消</button><button type="button" class="acct-btn acct-btn-primary" data-act="savePwd">保存修改</button></div>',
                '</div>',
                '<div class="acct-view" data-view="delete" hidden>',
                '<div class="acct-subheader"><button type="button" class="acct-back" data-act="back" aria-label="返回"><i class="bi bi-chevron-left"></i></button><h4>注销账号</h4></div>',
                '<div class="acct-alert"><strong>将清空本机全部数据</strong>账号、学籍、成绩、收费、台账等一律删除，不可恢复。</div>',
                '<div class="acct-field"><label for="acctDelPwd">当前密码</label><div class="acct-input-wrap"><input type="password" class="acct-input" id="acctDelPwd" placeholder="请输入当前密码"><button type="button" class="acct-eye" data-eye="acctDelPwd" aria-label="显示或隐藏密码"><i class="bi bi-eye"></i></button></div></div>',
                '<div class="acct-field"><label for="acctDelConfirm">确认</label><input type="text" class="acct-input" id="acctDelConfirm" autocomplete="off"></div>',
                '<div class="acct-msg" id="acctDelMsg"></div>',
                '<div class="acct-actions"><button type="button" class="acct-btn acct-btn-ghost" data-act="back">取消</button><button type="button" class="acct-btn acct-btn-danger" data-act="doDelete" disabled>确认注销</button></div>',
                '</div>',
                (isAdmin ? '<div class="acct-view" data-view="accounts" hidden><div class="acct-subheader"><button type="button" class="acct-back" data-act="back" aria-label="返回"><i class="bi bi-chevron-left"></i></button><h4>用户账号列表</h4></div><div class="acct-userlist" id="acctUserList"></div></div>' : ''),
                (isAdmin ? '<div class="acct-view" data-view="reset" hidden><div class="acct-subheader"><button type="button" class="acct-back" data-act="back" aria-label="返回"><i class="bi bi-chevron-left"></i></button><h4>重置密码</h4></div><div class="acct-field"><label for="acctResetName">账号</label><input type="text" class="acct-input" id="acctResetName" disabled></div><div class="acct-field"><label for="acctResetPwd">新密码</label><div class="acct-input-wrap"><input type="password" class="acct-input" id="acctResetPwd" placeholder="至少 6 位"><button type="button" class="acct-eye" data-eye="acctResetPwd" aria-label="显示或隐藏密码"><i class="bi bi-eye"></i></button></div></div><div class="acct-field"><label for="acctResetPwd2">确认新密码</label><div class="acct-input-wrap"><input type="password" class="acct-input" id="acctResetPwd2" placeholder="请再次输入新密码"><button type="button" class="acct-eye" data-eye="acctResetPwd2" aria-label="显示或隐藏密码"><i class="bi bi-eye"></i></button></div></div><div class="acct-msg" id="acctResetMsg"></div><div class="acct-actions"><button type="button" class="acct-btn acct-btn-ghost" data-act="accounts">返回</button><button type="button" class="acct-btn acct-btn-primary" data-act="doReset">保存新密码</button></div></div>' : ''),
                '<div class="acct-view" data-view="resetSys" hidden>',
                '<div class="acct-subheader"><button type="button" class="acct-back" data-act="back" aria-label="返回"><i class="bi bi-chevron-left"></i></button><h4>重置系统</h4></div>',
                '<div class="acct-alert"><strong>此操作不可撤销</strong>',
                '<div>会清空本机当前学期的全部业务数据：学生与教职工名册、成绩与收费记录、德育与考勤记录、各类字典与台账配置，恢复到首次使用的初始化状态。</div>',
                '<div style="margin-top:6px;">保留：登录账号与密码、学校信息（校名 / LOGO）、学期设置。</div>',
                '<div style="margin-top:6px;">执行前需验证<strong>最高权限管理员密码</strong>（无论当前以哪个账号登录，均校验最高权限管理员密码）。</div>',
                '<div class="acct-alert-sub">重置前系统会自动在数据中心「历史快照」留一份「重置前_时间.json」，万一需要可从设置里的数据恢复找回。</div>',
                '</div>',
                '<div class="acct-field"><label for="acctResetSysPwd">最高权限管理员密码</label><input type="password" class="acct-input" id="acctResetSysPwd" placeholder="请输入最高权限管理员密码（不是当前账号密码）"></div>',
                '<div class="acct-field"><label for="acctResetSysConfirm">确认文字</label><input type="text" class="acct-input" id="acctResetSysConfirm" placeholder="输入「重置」" autocomplete="off"></div>',
                '<div class="acct-msg" id="acctResetSysMsg"></div>',
                '<div class="acct-actions"><button type="button" class="acct-btn acct-btn-ghost" data-act="back">取消</button><button type="button" class="acct-btn acct-btn-danger" data-act="doResetSys" disabled>确认重置</button></div>',
                '</div>',
                '<div class="acct-view" data-view="pkgExport" hidden><div id="dpExportHost"></div></div>',
                '<div class="acct-view" data-view="pkgImport" hidden><div id="dpImportHost"></div></div>',
                '</div></div>',
                '<div class="acct-toast" id="acctToast"><i class="bi bi-info-circle-fill"></i><span class="acct-toast-text"></span></div>',
                '</div>'
            ].join('');
            $('body').append(html);
            var $mask = $('#acctMask');
            var resetTarget = '';
            var acctToastTimer = null;
            // 提示浮在账户面板下方居中，样式与登录/注册页一致
            function acctMsg($el, text, type) {
                if ($el && $el.length) $el.removeClass('show error success').text('');
                var $t = $('#acctToast');
                $t.removeClass('success error').addClass(type);
                $t.find('i').attr('class', 'bi ' + (type === 'success' ? 'bi-check-circle-fill' : 'bi-x-circle-fill'));
                $t.find('.acct-toast-text').text(text);
                var box = document.querySelector('.acct-box');
                if (box) {
                    var rect = box.getBoundingClientRect();
                    var h = $t.outerHeight() || 40;
                    var top = rect.bottom + 14;
                    if (top + h > window.innerHeight - 10) top = Math.max(10, window.innerHeight - h - 10);
                    $t.css({ left: (rect.left + rect.width / 2) + 'px', top: top + 'px' });
                }
                $t.addClass('show');
                clearTimeout(acctToastTimer);
                acctToastTimer = setTimeout(function () { $t.removeClass('show success error'); }, 2400);
            }
            function renderUserList() {
                var list = global.SJ.Auth.getAccounts();
                var rows = '';
                if (!list.length) {
                    rows = '<div class="acct-uempty">暂无可管理的账号</div>';
                } else {
                    list.forEach(function (a) {
                        var created = a.createdAt ? String(a.createdAt).slice(0, 10) : '';
                        rows += '<div class="acct-urow">' +
                            '<div class="acct-uinfo"><span class="acct-uname">' + escAcct(a.username) + '</span>' +
                            '<span class="acct-udesc">' + (a.role === 'admin' ? '管理员' : '普通账号') + (created ? ' · 创建于 ' + created : '') + '</span></div>' +
                            '<button type="button" class="acct-ureset" data-act="resetFor" data-user="' + escAcct(a.username) + '">重置密码</button>' +
                            '</div>';
                    });
                }
                $('#acctUserList').html(rows);
            }
            function showView(name) {
                $mask.find('.acct-view').each(function () {
                    $(this).prop('hidden', $(this).data('view') !== name);
                });
                // 数据包视图用更宽的对话框；其余视图恢复常规宽度
                $mask.find('.acct-box').toggleClass('is-wide', name === 'pkgExport' || name === 'pkgImport');
                if (name === 'password') {
                    $('#acctOldPwd, #acctNewPwd, #acctNewPwd2').val('');
                    $('#acctPwdMsg').removeClass('show error success').text('');
                    $('#acctOldPwd').focus();
                } else if (name === 'rename') {
                    $('#acctNameMsg').removeClass('show error success').text('');
                    $('#acctNewName').val(username).focus();
                } else if (name === 'delete') {
                    $('#acctDelPwd, #acctDelConfirm').val('');
                    $('#acctDelMsg').removeClass('show error success').text('');
                    $mask.find('[data-act="doDelete"]').prop('disabled', true);
                } else if (name === 'accounts') {
                    renderUserList();
                } else if (name === 'reset') {
                    $('#acctResetName').val(resetTarget);
                    $('#acctResetPwd, #acctResetPwd2').val('');
                    $('#acctResetMsg').removeClass('show error success').text('');
                    $('#acctResetPwd').focus();
                } else if (name === 'resetSys') {
                    $('#acctResetSysPwd, #acctResetSysConfirm').val('');
                    $('#acctResetSysMsg').removeClass('show error success').text('');
                    $mask.find('[data-act="doResetSys"]').prop('disabled', true).text('确认重置');
                    $('#acctResetSysPwd').focus();
                } else if (name === 'pkgExport' || name === 'pkgImport') {
                    var _dpHost = name === 'pkgExport' ? '#dpExportHost' : '#dpImportHost';
                    var _dp = global.SJ && global.SJ.DataPackage;
                    if (_dp) {
                        _dp.mount(name === 'pkgExport' ? 'export' : 'import', $mask.find(_dpHost)[0], function () { showView('list'); });
                    } else {
                        $mask.find(_dpHost).html('<div class="acct-hint">数据包模块未加载，请重启系统后再试。</div>');
                    }
                }
            }
            // 回车键：跳到当前面板的下一个输入框；已是最后一个输入框时才执行对应操作
            $mask.on('keydown', '.acct-input', function (e) {
                if (e.key !== 'Enter' && e.keyCode !== 13) return;
                if (this.disabled) return;
                var $view = $(this).closest('.acct-view');
                var $fields = $view.find('.acct-input').filter(function () {
                    return !this.disabled && $(this).is(':visible');
                });
                var idx = $fields.index(this);
                if (idx > -1 && idx < $fields.length - 1) {
                    e.preventDefault();
                    $fields.eq(idx + 1).focus();
                } else {
                    e.preventDefault();
                    $view.find('.acct-btn-primary:not(:disabled), .acct-btn-danger:not(:disabled)').first().trigger('click');
                }
            });
            $mask.on('click', function (e) {
                var $act = $(e.target).closest('[data-act]');
                if (!$act.length) {
                    if (e.target === this) $mask.remove();
                    return;
                }
                var act = $act.data('act');
                if (act === 'close') { $mask.remove(); return; }
                if (act === 'back') { showView('list'); return; }
                if (act === 'rename') { showView('rename'); return; }
                if (act === 'password') { showView('password'); return; }
                if (act === 'deleteView') { showView('delete'); return; }
                if (act === 'accounts') { showView('accounts'); return; }
                if (act === 'resetFor') { resetTarget = String($act.data('user') || ''); showView('reset'); return; }
                if (act === 'doReset') {
                    var rp1 = $('#acctResetPwd').val();
                    var rp2 = $('#acctResetPwd2').val();
                    var $resetMsg = $('#acctResetMsg');
                    if (!rp1 || rp1.length < 6) { acctMsg($resetMsg, '新密码至少 6 位', 'error'); return; }
                    if (rp1 !== rp2) { acctMsg($resetMsg, '两次输入的新密码不一致', 'error'); return; }
                    if (global.SJ.Auth.resetPassword(resetTarget, rp1)) {
                        acctMsg($resetMsg, '已重置「' + resetTarget + '」的密码', 'success');
                        $('#acctResetPwd, #acctResetPwd2').val('');
                    } else {
                        acctMsg($resetMsg, '重置失败，账号不存在', 'error');
                    }
                    return;
                }
                if (act === 'saveName') {
                    var newName = $('#acctNewName').val().trim();
                    var $nameMsg = $('#acctNameMsg');
                    var nameRes = global.SJ.Auth.renameAccount(username, newName);
                    if (nameRes.ok) {
                        acctMsg($nameMsg, '账号修改成功，请使用新账号重新登录', 'success');
                        setTimeout(function () { location.reload(); }, 1200);
                    } else {
                        acctMsg($nameMsg, nameRes.msg || '修改失败', 'error');
                    }
                    return;
                }
                if (act === 'savePwd') {
                    var oldPwd = $('#acctOldPwd').val();
                    var newPwd = $('#acctNewPwd').val();
                    var newPwd2 = $('#acctNewPwd2').val();
                    var $pwdMsg = $('#acctPwdMsg');
                    if (!oldPwd) { acctMsg($pwdMsg, '请输入当前密码', 'error'); return; }
                    if (!newPwd || newPwd.length < 6) { acctMsg($pwdMsg, '新密码至少 6 位', 'error'); return; }
                    if (newPwd !== newPwd2) { acctMsg($pwdMsg, '两次输入的新密码不一致', 'error'); return; }
                    if (newPwd === oldPwd) { acctMsg($pwdMsg, '新密码不能与当前密码相同', 'error'); return; }
                    var pwdOk = global.SJ.Auth.changePassword(username, oldPwd, newPwd);
                    if (pwdOk) {
                        $('#acctOldPwd, #acctNewPwd, #acctNewPwd2').val('');
                        acctMsg($pwdMsg, '密码修改成功', 'success');
                    } else {
                        acctMsg($pwdMsg, '当前密码错误', 'error');
                    }
                    return;
                }
                if (act === 'resetSysView') { showView('resetSys'); return; }
                if (act === 'doResetSys') {
                    var rsPwd = $('#acctResetSysPwd').val();
                    var rsMsg = $('#acctResetSysMsg');
                    if ($('#acctResetSysConfirm').val().trim() !== '重置') { acctMsg(rsMsg, '请输入「重置」两个字确认', 'error'); return; }
                    var rsPwdOk = false;
                    if (rsPwd) {
                        // 重置系统一律校验最高权限管理员（rlkjdzxx）的密码，与当前登录账号无关
                        // 管理员原始密码没有写入 sj_pwd_* 摘要，单独走内置校验
                        try {
                            if (typeof global.SJ.Auth._isOriginalAdminPwd === 'function'
                                && global.SJ.Auth._isOriginalAdminPwd(rsPwd)) rsPwdOk = true;
                        } catch (e) {}
                        if (!rsPwdOk) {
                            try { rsPwdOk = !!global.SJ.Auth.verifyPwd('rlkjdzxx', rsPwd); } catch (e) {}
                        }
                    }
                    if (!rsPwdOk) { acctMsg(rsMsg, '最高权限管理员密码错误', 'error'); return; }
                    $mask.find('[data-act="doResetSys"]').prop('disabled', true).text('正在重置…');
                    var doReset = function () {
                        var okReset = false;
                        try { okReset = global.SJ.DataBackup.resetSystem(); } catch (e) {}
                        if (!okReset) {
                            acctMsg(rsMsg, '重置失败，请重试或联系管理员', 'error');
                            $mask.find('[data-act="doResetSys"]').prop('disabled', false).text('确认重置');
                            return;
                        }
                        acctMsg(rsMsg, '已重置，正在退出…', 'success');
                        setTimeout(function () {
                            try { global.SJ.Auth.logout(); } catch (e) {}
                            location.replace('../index.html');
                        }, 900);
                    };
                    var snapNow = global.NativeBridge && global.NativeBridge.snapshotNow;
                    if (typeof snapNow === 'function') {
                        acctMsg(rsMsg, '正在保存重置前快照…', 'success');
                        Promise.resolve(snapNow('重置前')).then(doReset, doReset);
                    } else { doReset(); }
                    return;
                }
                if (act === 'exportPkg') { showView('pkgExport'); return; }
                if (act === 'importPkg') { showView('pkgImport'); return; }
                if (act === 'logout') {
                    global.SJ.Utils.confirm('确定要退出登录吗？', function () {
                        global.SJ.Auth.logout();
                        location.replace('../index.html');
                    });
                    return;
                }
                if (act === 'doDelete') {
                    var delPwd = $('#acctDelPwd').val();
                    var $delMsg = $('#acctDelMsg');
                    if ($('#acctDelConfirm').val().trim() !== username) { acctMsg($delMsg, '输入有误，请重新确认', 'error'); return; }
                    if (!delPwd) { acctMsg($delMsg, '请输入当前密码', 'error'); return; }
                    var delRes = global.SJ.Auth.deleteAccount(username, delPwd);
                    if (delRes.ok) {
                        acctMsg($delMsg, '账号已注销，本机数据已清除，正在退出…', 'success');
                        setTimeout(function () { global.SJ.Auth.logout(); location.replace('../index.html'); }, 900);
                    } else {
                        acctMsg($delMsg, delRes.msg || '注销失败', 'error');
                    }
                    return;
                }
            });
            $mask.on('click', '[data-eye]', function (e) {
                e.stopPropagation();
                var id = $(this).data('eye');
                var $i = $('#' + id);
                var isPwd = $i.attr('type') === 'password';
                $i.attr('type', isPwd ? 'text' : 'password');
                $(this).find('i').toggleClass('bi-eye', !isPwd).toggleClass('bi-eye-slash', isPwd);
            });
            function syncResetSysBtn() {
                var okTxt = $('#acctResetSysConfirm').val().trim() === '重置';
                var okPwd = !!$('#acctResetSysPwd').val();
                $mask.find('[data-act="doResetSys"]').prop('disabled', !(okTxt && okPwd));
            }
            $mask.on('input', '#acctResetSysConfirm, #acctResetSysPwd', syncResetSysBtn);
            $mask.on('input', '#acctDelConfirm', function () {
                $mask.find('[data-act="doDelete"]').prop('disabled', $(this).val().trim() !== username);
            });
        }
        window.openAccountModal = openAccountModal;

        // 账户按钮：打开账户管理模态框
        $('#btn-account').on('click', function () {
            openAccountModal();
        });

        // 侧边栏：桌面端可收成图标轨（250px ↔ 64px）；≤1180px 改为抽屉，避免挤压内容
        var collapsed = sessionStorage.getItem('sj_sidebar_collapsed') === '1';
        var wasMobileSidebar = window.innerWidth <= 1180;

        function isMobileSidebar() {
            return window.innerWidth <= 1180;
        }

        function setMobileSidebar(open) {
            var enabled = isMobileSidebar() && !!open;
            $('body').toggleClass('sidebar-mobile-open', enabled);
            $('#sidebar-overlay').attr('aria-hidden', enabled ? 'false' : 'true');
            $('#btn-toggle-sidebar').attr('aria-expanded', enabled ? 'true' : 'false');
        }

        function applySidebar() {
            if (isMobileSidebar()) {
                $('.app-shell').removeClass('is-rail');
                setMobileSidebar(false);
                return;
            }
            $('.app-shell').toggleClass('is-rail', collapsed);
            setMobileSidebar(false);
            $('#btn-toggle-sidebar').attr('aria-expanded', collapsed ? 'true' : 'false');
        }

        applySidebar();

        $('#btn-toggle-sidebar').on('click', function () {
            if (isMobileSidebar()) {
                setMobileSidebar(!$('body').hasClass('sidebar-mobile-open'));
                return;
            }
            collapsed = !collapsed;
            try { sessionStorage.setItem('sj_sidebar_collapsed', collapsed ? '1' : '0'); } catch (e) { }
            applySidebar();
        });
        $('#sidebar-overlay').on('click', function () { setMobileSidebar(false); });
        $('#sidebarNav').on('click', 'a', function () { if (isMobileSidebar()) setMobileSidebar(false); });
        // 侧栏分组标题：点击/回车展开收起（手风琴式，同原主系统一次只展开一个部门）
        $('#sidebarNav').off('click.layoutGroup').on('click.layoutGroup', '.app-nav-group-title', function () {
            var $g = $(this).closest('.app-nav-group');
            var open = !$g.hasClass('is-open');
            if (open) {
                $('#sidebarNav .app-nav-group.is-open').not($g)
                    .removeClass('is-open open')
                    .children('.app-nav-group-title').attr('aria-expanded', 'false');
            }
            $g.toggleClass('is-open', open).toggleClass('open', open);
            $(this).attr('aria-expanded', open ? 'true' : 'false');
        });
        $('#sidebarNav').off('keydown.layoutGroup').on('keydown.layoutGroup', '.app-nav-group-title', function (e) {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $(this).trigger('click'); }
        });
        $(document).on('keydown.layoutSidebar', function (e) { if (e.key === 'Escape') setMobileSidebar(false); });
        $(window).on('resize.layoutSidebar', function () {
            var mobile = isMobileSidebar();
            if (mobile === wasMobileSidebar) return;
            wasMobileSidebar = mobile;
            applySidebar();
        });

        // ---- 侧栏滚动位置记忆 ----
        // 菜单列表在 .app-sidebar-nav 内部滚动；每次点击菜单都会整页重新加载，
        // 若不落盘，新页面渲染时滚动位置会被重置到顶部。这里把位置存在 localStorage，
        // 页面渲染后按记录恢复（并按当前可滚动范围做钳制，避免菜单变短后越界）。
        (function keepSidebarScroll() {
            var SCROLL_KEY = 'sj_sidebar_scroll';
            var nav = document.getElementById('sidebarNav');
            if (!nav) return;

            function readScroll() {
                var v = 0;
                try { v = parseInt(localStorage.getItem(SCROLL_KEY) || '0', 10) || 0; } catch (e) { v = 0; }
                return v > 0 ? v : 0;
            }

            // 性能：原实现每次滚动帧/点击/卸载都同步写一次 localStorage（写盘是同步阻塞的，
            // 偶发卡顿可达数百毫秒）。这里记住上次写入值，值没变就不写；滚动时再节流 100ms。
            var lastSaved = null;
            try { lastSaved = localStorage.getItem(SCROLL_KEY); } catch (e) { }
            function saveScroll() {
                var v = String(nav.scrollTop || 0);
                if (v === lastSaved) return;
                lastSaved = v;
                try { localStorage.setItem(SCROLL_KEY, v); } catch (e) { }
            }

            function restoreScroll() {
                var v = readScroll();
                if (!v) return;
                var max = nav.scrollHeight - nav.clientHeight;
                if (max <= 0) return;
                nav.scrollTop = Math.min(v, max);
            }

            var ticking = false;
            nav.addEventListener('scroll', function () {
                if (ticking) return;
                ticking = true;
                (window.requestAnimationFrame || function (f) { setTimeout(f, 16); })(function () {
                    ticking = false;
                    saveScroll();
                });
            }, { passive: true });

            // 点击菜单时立刻落盘，避免卸载瞬间 scroll 事件来不及触发
            nav.addEventListener('click', function (e) {
                var a = e.target && e.target.closest ? e.target.closest('a') : null;
                if (a) saveScroll();
            }, true);

            window.addEventListener('pagehide', saveScroll);
            window.addEventListener('beforeunload', saveScroll);

            // 恢复：立刻一次 + 下一帧 + 图标/字体加载后再校正（此时 nav 高度才稳定）
            restoreScroll();
            (window.requestAnimationFrame || function (f) { setTimeout(f, 16); })(restoreScroll);
            setTimeout(restoreScroll, 120);
            window.addEventListener('load', restoreScroll);
        })();

        /** 学期先后顺序：学年起始年×2 +（第二学期=1），用于判断是否为「往后结转」 */
        function termSeq(t) {
            var m = /^(\d{4})/.exec(String(t || ''));
            if (!m) return 0;
            return parseInt(m[1], 10) * 2 + (String(t).indexOf('第二学期') >= 0 ? 1 : 0);
        }

        /** 流水方向：+1 加项，-1 减项，0 未知 */
        function flowDir(type) {
            var t = String(type || '');
            if (/归还|入库|退回|采购|调入|盘盈/.test(t)) return 1;
            if (/出库|借出|发放|领用|损坏|报废|损耗|丢失|调出|盘亏/.test(t)) return -1;
            return 0;
        }
        /** 台账当前库存：数量 + 全部流水增减（与页面 stockOf 同口径） */
        function ledgerStockOf(x) {
            var s = Number(x && x.qty) || 0;
            var flows = (x && Array.isArray(x.flows)) ? x.flows : [];
            flows.forEach(function (f) {
                s += flowDir(f && f.type) * (Number(f && f.qty) || 0);
            });
            return Math.max(0, s);
        }
        /** 学期起始时间：第一学期 8/26，第二学期次年 2/26 */
        function termStartMs(term) {
            var y = parseInt(term, 10) || new Date().getFullYear();
            if (String(term).indexOf('第二学期') >= 0) return new Date(y + 1, 1, 26).getTime();
            return new Date(y, 7, 26).getTime();
        }
        /** 学期结转快照：数量 = 上期末库存（期初结存），入库/出库流水清空重新累计 */
        function carrySnapshot(x) {
            var c = JSON.parse(JSON.stringify(x));
            c.qty = ledgerStockOf(x);
            c.flows = [];
            return c;
        }

        /**
         * 校正本月台账：把「早于本学期开始」的流水并入数量（即上期末库存→本学期期初数量），
         * 这些旧流水从流水列表中移除，使本学期入库/出库从 0 重新累计。多次执行结果一致。
         */
        function normalizeTermLedgers(term) {
            if (!term) return;
            var st = termStartMs(term);
            ['sj_school_assets_v1', 'sj_office_assets_v1', 'sj_fin_ledger_v1', 'sj_library_books_v1', 'sj_uniform_items_v1', 'sj_canteen_assets_v1', 'sj_textbook_books_v1'].forEach(function (key) {
                var raw = null;
                try { raw = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return; }
                if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
                var list = raw[term];
                if (!Array.isArray(list) || !list.length) return;
                var changed = 0;
                list.forEach(function (x) {
                    if (!x || !Array.isArray(x.flows) || !x.flows.length) return;
                    var keep = [], delta = 0, dirty = false;
                    x.flows.forEach(function (f) {
                        if (f && typeof f.time === 'string') {
                            var nd = f.time.trim().slice(0, 10);
                            if (/^\d{4}-\d{2}-\d{2}$/.test(nd) && nd !== f.time) { f.time = nd; dirty = true; }
                        }
                        var t = new Date(String((f && f.time) || '').replace(' ', 'T')).getTime();
                        if (isNaN(t)) t = 0;   // 无时间的旧流水按「历史」处理，并入数量
                        if (t < st) { delta += flowDir(f && f.type) * (Number(f && f.qty) || 0); dirty = true; }
                        else keep.push(f);
                    });
                    if (keep.length !== x.flows.length) {
                        x.qty = Math.max(0, (Number(x.qty) || 0) + delta);
                        x.flows = keep;
                    }
                    if (dirty) changed++;
                });
                if (changed) {
                    try { localStorage.setItem(key, JSON.stringify(raw)); } catch (e) {}
                }
            });
        }

        /**
         * 学期结转：把上一学期的台账资产带入新学期。
         * - 资产数量 = 上学期末库存（即新学期期初结存）；
         * - 出入库流水清空，新学期从 0 重新累计；
         * - 只在往后结转时执行，避免切到旧学期时把新数据写回历史；
         * - 按记录 id 去重；原学期数据保留不删除。
         */
        function migrateLedgerTerms(from, to) {
            if (!from || !to || from === to) return;
            if (termSeq(to) <= termSeq(from)) return;
            ['sj_school_assets_v1', 'sj_office_assets_v1', 'sj_fin_ledger_v1', 'sj_library_books_v1', 'sj_uniform_items_v1', 'sj_canteen_assets_v1', 'sj_textbook_books_v1'].forEach(function (key) {
                var raw = null;
                try { raw = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return; }
                if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
                var src = Array.isArray(raw[from]) ? raw[from] : [];
                if (!src.length) return;
                var dst = Array.isArray(raw[to]) ? raw[to].slice() : [];
                var ids = {};
                dst.forEach(function (x) { if (x && x.id) ids[x.id] = 1; });
                var added = 0;
                src.forEach(function (x) {
                    if (!x || !x.id) return;
                    if (ids[x.id]) return;   // 新学期已有该资产：保留其自身数量与流水，不覆盖
                    dst.push(carrySnapshot(x));
                    ids[x.id] = 1;
                    added++;
                });
                if (!added) return;
                raw[to] = dst;
                try { localStorage.setItem(key, JSON.stringify(raw)); } catch (e) {}
            });
        }

        /**
         * 首次进入新学期时：该学期的台账数据还未建立（不是空数组），
         * 就把上一个有数据的学期结转过来——数量 = 上期末库存，流水清空重新累计。
         */
        function ensureLedgerCarryForward(to) {
            if (!to) return;
            ['sj_school_assets_v1', 'sj_office_assets_v1', 'sj_fin_ledger_v1', 'sj_library_books_v1', 'sj_uniform_items_v1', 'sj_canteen_assets_v1', 'sj_textbook_books_v1'].forEach(function (key) {
                var raw = null;
                try { raw = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return; }
                if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
                if (Array.isArray(raw[to])) return;   // 本学期台账已建立（含空数组），不重复带入
                var best = '', bestSeq = -1;
                Object.keys(raw).forEach(function (t) {
                    if (termSeq(t) >= termSeq(to)) return;
                    if (!Array.isArray(raw[t]) || !raw[t].length) return;
                    if (termSeq(t) > bestSeq) { bestSeq = termSeq(t); best = t; }
                });
                if (!best) return;
                raw[to] = raw[best].map(carrySnapshot);
                try { localStorage.setItem(key, JSON.stringify(raw)); } catch (e) {}
            });
        }

        // 学年学期选择器初始化：默认自动跟随今天（第一学期 8/26 起、第二学期 2/26 起）；
        // 只有用户「亲手选过学期」时才沿用他选的那个学期——手动选择记在 localStorage 里，
        // 关掉程序、第二天再打开也不会被自动跟随意覆盖（否则切到上学期会被强行弹回默认学期）。
        var terms = global.SJ.Utils.listTerms();
        var _todayStr = (function () { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); })();
        var _manTerm = '';
        try {
            _manTerm = global.SJ.Utils.normalizeTerm(localStorage.getItem('sj_manual_term') || '');
        } catch (e) {}
        var currentTerm = _manTerm || global.SJ.Utils.defaultTerm();
        var _savedTerm = global.SJ.Utils.getCurrentTerm();
        if (_savedTerm !== currentTerm) {
            // 自动跟进新学期时，把上学期的台账数据带入当前学期
            if (!_manTerm) migrateLedgerTerms(_savedTerm, currentTerm);
            global.SJ.Utils.setCurrentTerm(currentTerm);
        }
        // 本学期台账还没建立时，把上一学期的资产/库存结转过来
        ensureLedgerCarryForward(currentTerm);
        // 校正本学期台账：上学期的旧流水并入数量（成为本学期期初数量），入库/出库从 0 重新累计
        normalizeTermLedgers(currentTerm);
        // 首次进入某学期时：保证该学期的年级和班级数据完整。
        // 性能：该修复会全量读取并 JSON.parse 年级/班级/学生三张表，每次点击菜单
        // （整页跳转）都重复执行代价很大；且 ensureDefaultGrades 内部已调一次
        // ensureClassesFromStudents。改为按"会话+学期"只兜底一次——数据变更后的
        // 修复由各业务操作点自行保证（名册导入、学期管理、课程/排课页均会主动调用），
        // 切换学期后会 reload，新学期 key 不存在仍会执行一次。
        if (currentTerm) {
            var _ensureKey = 'sj_layout_ensured_' + currentTerm;
            if (!sessionStorage.getItem(_ensureKey)) {
                if (typeof global.SJ.ensureDefaultGrades === 'function') {
                    global.SJ.ensureDefaultGrades(currentTerm);
                } else if (typeof global.SJ.ensureClassesFromStudents === 'function') {
                    global.SJ.ensureClassesFromStudents(currentTerm);
                }
                sessionStorage.setItem(_ensureKey, '1');
                // 修复后重新获取学期列表（修复班级后可能产生新的学期关联）
                terms = global.SJ.Utils.listTerms();
            }
        }
        var termOptions = '';
        if (terms.length === 0) {
            // 没有任何学期数据，提示用户去添加
            termOptions = '<option value="">— 请先添加学期 —</option>';
        } else {
            termOptions = '<option value="">— 请选择学期 —</option>';
            // 如果当前学期不在列表中但已被设置，也加入列表
            if (currentTerm && terms.indexOf(currentTerm) < 0) {
                terms.push(currentTerm);
            }
            termOptions += terms.map(function (t) {
                return '<option value="' + t + '"' + (t === currentTerm ? ' selected' : '') + '>' + global.SJ.Utils.termLabel(t) + '</option>';
            }).join('');
        }
        $('#globalTermSelect').html(termOptions);
        $('#globalTermSelect').on('change', function () {
            var val = global.SJ.Utils.normalizeTerm($(this).val());
            if (!val) return; // 空值不处理
            // 往后切换学期时：把上一学期的台账资产库存结转到新学期
            migrateLedgerTerms(global.SJ.Utils.getCurrentTerm(), val);
            // 记录「用户亲手选的学期」：写 localStorage（跨天/重启程序都沿用），
            // 保证刷新后不会被"按今天推算的默认学期"改回去
            try {
                var _d2 = new Date();
                localStorage.setItem('sj_manual_term', val);
                localStorage.setItem('sj_manual_term_date', _d2.getFullYear() + '-' + ('0' + (_d2.getMonth() + 1)).slice(-2) + '-' + ('0' + _d2.getDate()).slice(-2));
                sessionStorage.setItem('sj_manual_term', val);   // 兼容旧逻辑（其他模块可能读）
            } catch (e) {}
            global.SJ.Utils.setCurrentTerm(val);
            // 切到新学期时：初始化默认年级 + 从该学期已有的学生数据补回班级（保持学期隔离）
            if (typeof global.SJ.ensureDefaultGrades === 'function') {
                global.SJ.ensureDefaultGrades(val);
            }
            if (typeof global.SJ.ensureClassesFromStudents === 'function') {
                global.SJ.ensureClassesFromStudents(val);
            }
            // 切学期：先把「当前学期」这个键真正落盘，再刷新页面。
            // 数据量大的库一次 flush 可能几十毫秒~几百毫秒，原来直接 location.reload()
            // 会在写事务提交前就把页面销毁，新页面读到的还是旧学期 → 表现为"切了没反应，要按 F5 才对"。
            var _reloadNow = function () {
                try { location.reload(); } catch (e) { location.href = location.href; }
            };
            var _flushThenReload = function () {
                var s = global.SJ && global.SJ.Store;
                if (!s || typeof s.flush !== 'function') { _reloadNow(); return; }
                var done = false;
                var go = function () { if (done) return; done = true; _reloadNow(); };
                try {
                    Promise.resolve(s.flush()).then(go, go);
                } catch (e) { go(); }
                // 兜底：落盘超过 1.2 秒也不再等（避免卡在支付界面）
                setTimeout(go, 1200);
            };
            _flushThenReload();
        });

        // 初始化日期选择器（脚本已通过 <script> 标签同步加载）
        if (global.SJDatePicker) {
            global.SJDatePicker.init();
            // 监听后续动态添加的日期输入框
            if (!global._sjDpObserver) {
                var obs = new MutationObserver(function (mutations) {
                    var needsRefresh = false;
                    mutations.forEach(function (m) {
                        m.addedNodes.forEach(function (node) {
                            if (node.nodeType === 1) {
                                if (node.tagName === 'INPUT' && node.type === 'date' && !$(node).hasClass('sj-dp-done')) {
                                    needsRefresh = true;
                                } else if (node.querySelectorAll) {
                                    if (node.querySelectorAll('input[type=date]:not(.sj-dp-done)').length) {
                                        needsRefresh = true;
                                    }
                                }
                            }
                        });
                    });
                    if (needsRefresh) {
                        global.SJDatePicker.refresh();
                        setTimeout(function(){ global.SJDatePicker.refresh(); }, 50);
                    }
                });
                obs.observe(document.body, { childList: true, subtree: true });
                global._sjDpObserver = obs;
            }
        }

        // 自动调整搜索框宽度（根据 placeholder / option 文字自适应）
        autoSizeSearchBoxes();

        // 监听后续动态添加的搜索框
        if (!global._sjSearchBoxObserver) {
            var sobs = new MutationObserver(function (mutations) {
                var needsResize = false;
                mutations.forEach(function (m) {
                    m.addedNodes.forEach(function (node) {
                        if (node.nodeType === 1) {
                            if ((node.tagName === 'INPUT' && node.placeholder) ||
                                (node.tagName === 'SELECT') ||
                                (node.querySelectorAll && (node.querySelectorAll('input[placeholder]').length || node.querySelectorAll('select').length))) {
                                needsResize = true;
                            }
                        }
                    });
                });
                if (needsResize) {
                    setTimeout(autoSizeSearchBoxes, 30);
                }
            });
            sobs.observe(document.body, { childList: true, subtree: true });
            global._sjSearchBoxObserver = sobs;
        }

        // 首页置顶滚动播报（此时当前学期已确保就绪）
        if (activeKey === 'dashboard') initHomeTicker();

        return $('#main-content');
    }

    // 根据 placeholder 文字测量并设置 input 宽度
    // 性能：原实现为每个输入框「创建并追加隐藏 span → 读 offsetWidth → 移除 span → 写 width」，
    // 会为每个输入框强制同步布局（页面刚渲染完、DOM 上万节点时一次 170~260ms）。
    // 改用 Canvas 2D 的 measureText 按输入框实际字体测量文字宽度：完全不触碰 DOM 布局，
    // 只在最后统一写一次 width。Canvas 不可用时回退到原来的 span 测量。
    var _sjMeasureCtx = null;
    function _measureTextWidth(text, cs) {
        try {
            if (!_sjMeasureCtx) _sjMeasureCtx = document.createElement('canvas').getContext('2d');
            if (_sjMeasureCtx) {
                _sjMeasureCtx.font = [cs.fontStyle || 'normal', cs.fontWeight || '400', cs.fontSize || '14px', cs.fontFamily || 'sans-serif'].join(' ');
                var w = _sjMeasureCtx.measureText(text).width;
                var ls = parseFloat(cs.letterSpacing);
                if (ls) w += ls * String(text).length;
                if (w > 0) return w;
            }
        } catch (e) {}
        // 回退：离屏 span 测量
        var span = document.createElement('span');
        span.style.cssText = 'visibility:hidden;position:absolute;white-space:nowrap;z-index:-1;font-size:' + cs.fontSize + ';font-family:' + cs.fontFamily + ';font-weight:' + cs.fontWeight + ';letter-spacing:' + cs.letterSpacing;
        span.textContent = text;
        document.body.appendChild(span);
        var tw = span.offsetWidth;
        document.body.removeChild(span);
        return tw;
    }
    function autoSizeSearchBoxes() {
        var inputs = document.querySelectorAll('.search-box input[placeholder]:not([data-auto-sized]), #filterBar input[placeholder]:not([data-auto-sized])');
        if (!inputs.length) return;
        var jobs = [];
        Array.prototype.forEach.call(inputs, function (input) {
            var placeholder = input.placeholder;
            if (!placeholder) return;
            // 页面自己已经定过宽度的（内联 width 或显式 data-fixed-width）就不再改写，
            // 否则这里延迟 30ms 再设一次宽度，会和页面脚本打架，表现为刷新时被“拉长/收窄”
            if (input.hasAttribute('data-fixed-width')) { input.setAttribute('data-auto-sized', '1'); return; }
            if (input.style.width && input.style.width !== 'auto' && input.style.width !== '100%') {
                input.setAttribute('data-auto-sized', '1');
                return;
            }
            var cs = window.getComputedStyle(input);
            jobs.push({ input: input, cs: cs, textW: _measureTextWidth(placeholder, cs) });
        });
        // 统一写回宽度（不读取布局）
        for (var k = 0; k < jobs.length; k++) {
            var j = jobs[k];
            var cs2 = j.cs;
            // 加上左右 padding + 边框 + 余量
            var pad = parseFloat(cs2.paddingLeft) + parseFloat(cs2.paddingRight) + parseFloat(cs2.borderLeftWidth) + parseFloat(cs2.borderRightWidth) + 16;
            var w = Math.ceil(j.textW + pad);
            if (w < 100) w = 100;
            if (w > 420) w = 420;
            j.input.style.width = w + 'px';
            j.input.style.maxWidth = 'none';
            j.input.style.flex = 'none';
            j.input.setAttribute('data-auto-sized', '1');
        }
    }

    global.Layout = {
        render: render,
        MENUS: MENUS,
        MENU_GROUPS: MENU_GROUPS,
        getDeptName: getDeptName,
        getCurrentDept: getCurrentDept,
        autoSizeSearchBoxes: autoSizeSearchBoxes
    };

})(window);
