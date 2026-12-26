/**
 * ===================================================================
 * data-package.js  学校师生学籍管理系统 全量数据包
 * ===================================================================
 * 作用：
 *   1) 导出：把本系统全部业务数据打成 sj-dept-package（dept=main）JSON，
 *      用于换机迁移、整机备份，或交给运维归档。
 *   2) 导入：读取本系统数据包，按业务键对齐 id 后写入，班级/学生/教师/考场
 *      等引用自动改写，不产生孤儿数据；支持合并 / 覆盖两种模式。
 *   3) 预览：导入前逐数据集列出「包内 / 本机 / 新增 / 更新」，确认后再落库。
 *
 * 包格式（v2，兼容 v1）：
 *   { type:'sj-dept-package', version:2, dept:'main', source:'学校师生学籍管理系统',
 *     exportedAt, term, counts:{datasets,records,...}, data:{ 数据集名: 数据 } }
 *   data 的键：标准数据集用 SJ.KEYS 名（STUDENTS / SCORES / FEES…），
 *   旁路业务键用存储键（sj_* 台账等）。
 * ===================================================================
 */
(function (global) {
    'use strict';

    var SJ = global.SJ;
    if (!SJ || !SJ.Store || !SJ.KEYS) return;

    var KEYS = SJ.KEYS;
    var Store = SJ.Store;

    var PKG_TYPE = 'sj-dept-package';
    var PKG_VERSION = 2;
    var DEPT = 'main';
    var DEPT_NAME = '学校师生学籍';
    var APP_NAME = '学校师生学籍管理系统';
    /* 从「系统设置 → 数据导入」按部门按钮进入预览时，记录用户点击的部门：
       预览的跳过/可写标记与真正落库的网关都按这个部门判定（旧包无 dept 标记时也靠它兜底）。 */
    var forcedDept = '';

    /* 不随数据包迁移的键：账号/登录态/外观偏好/当前学期/学校信息/通知/迁移标记
       注意：这里绝不能按业务部门前缀（sj_fees / sj_meal_fee* / sj_fin_ledger* / sj_payroll /
       sj_schedule_ / sj_positions / sj_exam_types / sj_scores / sj_resumes / sj_student_movements
       等）排除——子系统之间的数据包就是「换一台电脑」用的整机迁移，本系统页面读写的
       业务数据必须原样带走；要分给谁由主系统导入时按部门白名单自动过滤，不在这里提前丢。*/
    var SKIP_RE = /^(sj_login|sj_auth|sj_accounts|sj_admin|sj_remember|sj_auto_backup|sj_schema|sj_current_term|sj_terms|sj_school_info|sj_office_notice|sj_theme_pref|sj_theme_mirror|sj_sidebar_|sj_roster_|sj_disk_restored|sj_layout_ensured_|sj_migrate_|sj_ticker_entered|sj_word_head|sj_manual_term_date|sj_legal_org|sj_sl_carry|sj_data_mtime|sj_import_|sj_blob_db|sj_blob_tombstones|sj_school_banner_shown|sj_teacher_moral_tab|sj_moral_tab|sj_fee_type_keys_v3|sj_fee_xiaofu_210|sj_meal_cat_keys_v3|sj_[a-z0-9_]*_migrated|sj_[a-z0-9_]*_inited|sj_admin_authed|sj_login_lock|sj_manual_term|sj_term_mirror|sj_award_ui_state|sj_grading_page_state|sj_grading_plan_draft|sj_shell_ghost|sj_score_class|sj_score_exam|sj_settings_tab|sj_schedule_tab|sj_data_check_summary|sj_ai_norm_cache|sj_card_basket|sj_roster_basket|sj_workcard_basket|sj_photo_dir|sj_exam_invig_last_exam|sj_school_banner)/i;

    var EXTRA_LABEL = {
        'teacher_salary_score_records': '教职工加减分明细',
        'sj_schedule_template_target': '周课时目标总节数'
    };
    var EXTRA_ICON = {
        'teacher_salary_score_records': 'bi-person-plus',
        'sj_schedule_template_target': 'bi-123'
    };

    /* 数据集顺序：先人/班级/维度（依赖），后业务 */
    var DEP_ORDER = ['GRADES', 'SUBJECTS', 'TEACHERS', 'CLASSES', 'STUDENTS', 'COURSES',
        'TEACHER_EVAL_ITEMS', 'CLASS_EVAL_ITEMS', 'TEACHER_EVAL_ROUNDS', 'DORM_ROOMS', 'EXAM_ROOMS'];

    /* 人员引用检查规格：by=按学生/教师；nest=该字段里的子记录也带 studentId（周末留校）。
       这些明细在人员被删或重新导入（id 变了）之后会挂空，页面上表现为姓名空白。 */
    var ORPHAN_SPEC = [
        { k: 'MORAL_RECORDS', by: 'stu' },
        { k: 'DISCIPLINE_HANDLINGS', by: 'stu' },
        { k: 'SCORE_RECORDS', by: 'stu' },
        { k: 'DORM_STAY_V1', by: 'stu' },
        { k: 'WEEKEND_STAY', by: 'stu', nest: 'records' },
        { k: 'FEES', by: 'stu' },
        { k: 'MEAL_FEES', by: 'stu' },
        { k: 'TEACHER_EVAL_RECORDS', by: 'tea' },
        { k: 'TEACHER_ATTENDANCE', by: 'tea' },
        { k: 'teacher_salary_score_records', by: 'tea' }
    ];

    var SPEC = [
        { key: 'GRADES', dep: true, label: '年级', icon: 'bi-diagram-3' },
        { key: 'SUBJECTS', dep: true, label: '学科', icon: 'bi-book' },
        { key: 'TEACHERS', dep: true, label: '教职工', icon: 'bi-person-vcard' },
        { key: 'CLASSES', dep: true, label: '班级', icon: 'bi-people' },
        { key: 'STUDENTS', dep: true, label: '学生', icon: 'bi-person-lines-fill' },
        { key: 'COURSES', dep: true, label: '任课安排', icon: 'bi-journal-bookmark' },
        { key: 'TEACHER_EVAL_ITEMS', dep: true, label: '教师考核维度', icon: 'bi-sliders' },
        { key: 'CLASS_EVAL_ITEMS', dep: true, label: '班级评比维度', icon: 'bi-sliders2' },
        { key: 'TEACHER_EVAL_ROUNDS', dep: true, label: '教师考核轮次', icon: 'bi-calendar3' },
        { key: 'DORM_ROOMS', dep: true, label: '宿舍房间', icon: 'bi-door-closed' },
        { key: 'EXAM_ROOMS', dep: true, label: '考场', icon: 'bi-building' },

        /* 教学与成绩 */
        { key: 'SCORES', label: '成绩记录', icon: 'bi-journal-check' },
        { key: 'EXAM_TYPES', label: '考试类型', icon: 'bi-list-ol' },
        { key: 'INVIGILATION', label: '监考安排', icon: 'bi-person-check' },
        { key: 'INVIG_OUTSIDE', label: '校外监考', icon: 'bi-geo-alt' },
        { key: 'INVIG_NOJOIN', label: '不参与监考名单', icon: 'bi-person-dash' },
        { key: 'GRADING_TASKS', label: '阅卷任务', icon: 'bi-pencil-square' },
        { key: 'GRADING_LEADS', label: '阅卷组长', icon: 'bi-person-badge' },
        { key: 'GRADING_EXCLUDED', label: '不阅卷科目', icon: 'bi-slash-circle' },
        { key: 'SCHEDULE_TIMETABLE', label: '课程表安排', icon: 'bi-table' },
        { key: 'SCHEDULE_HOURS', label: '周课时配置', icon: 'bi-calendar3-week' },
        { key: 'SCHEDULE_ROUTINE', label: '作息时间', icon: 'bi-clock' },
        { key: 'SCHEDULE_TEMPLATE', label: '周课时模板', icon: 'bi-sliders' },
        { key: 'TEXTBOOK_BOOKS_V1', label: '教材台账', icon: 'bi-book-half' },

        /* 政教与德育 */
        { key: 'MORAL_RECORDS', label: '德育量化记录', icon: 'bi-clipboard-check' },
        { key: 'SCORE_RECORDS', label: '加减分明细（学生）', icon: 'bi-plus-slash-minus' },
        { key: 'MORAL_CUSTOM_RULES', label: '加减分细则', icon: 'bi-list-check' },
        { key: 'DISCIPLINE_HANDLINGS', label: '违纪处置（学生）', icon: 'bi-exclamation-triangle' },
        { key: 'TEACHER_DISCIPLINE_HANDLINGS', label: '违纪处置（教职工）', icon: 'bi-person-exclamation' },
        { key: 'MORAL_LEDGER_V1', label: '政教台账', icon: 'bi-journal-text' },
        { key: 'WEEK_DUTY_V1', label: '值周安排', icon: 'bi-calendar-check' },
        { key: 'WEEK_DUTY_SETTINGS_V1', label: '值周规则', icon: 'bi-sliders' },
        { key: 'CLASS_EVAL_RECORDS', label: '班级周评分', icon: 'bi-flag' },
        { key: 'TEACHER_EVAL_RECORDS', label: '教师考核评分', icon: 'bi-clipboard-data' },
        { key: 'TEACHER_ATTENDANCE', label: '教师考勤', icon: 'bi-clock-history' },
        { key: 'DORM_BEDS', label: '住宿床位（旧版）', icon: 'bi-grid-3x3-gap' },
        { key: 'DORM_STAY_V1', label: '在住名单', icon: 'bi-door-open' },
        { key: 'DORM_ROOM_CFG_V1', label: '宿舍房间配置', icon: 'bi-gear' },
        { key: 'DORM_MOVEMENTS', label: '住宿异动', icon: 'bi-arrow-left-right' },
        { key: 'WEEKEND_STAY', label: '周末留校', icon: 'bi-house-heart' },

        /* 名册与学籍 */
        { key: 'RESUMES', label: '师生履历', icon: 'bi-file-earmark-text' },
        { key: 'STUDENT_MOVEMENTS', label: '学籍异动', icon: 'bi-arrow-left-right' },
        { key: 'POSITIONS', label: '教师职务字典', icon: 'bi-person-badge' },
        { key: 'CARDS', label: '学生卡', icon: 'bi-credit-card' },
        { key: 'WORK_CARDS', label: '工作证', icon: 'bi-person-vcard' },

        /* 财务与收费 */
        { key: 'FEES', label: '收费记录', icon: 'bi-cash-coin' },
        { key: 'FEE_STD', label: '收费标准', icon: 'bi-cash-stack' },
        { key: 'FEE_TYPE_STD', label: '收费类型标准', icon: 'bi-tags' },
        { key: 'MEAL_FEES', label: '伙食费记录', icon: 'bi-bowl' },
        { key: 'MEAL_FEE_CATS', label: '伙食费分类', icon: 'bi-tags' },
        { key: 'MEAL_FEE_STD', label: '伙食费标准', icon: 'bi-bowl-hot' },
        { key: 'MEAL_FIN_INCOME', label: '伙食收入', icon: 'bi-arrow-down-circle' },
        { key: 'MEAL_FIN_EXPENSE', label: '伙食支出', icon: 'bi-arrow-up-circle' },
        { key: 'PAYROLL', label: '工资表', icon: 'bi-wallet2' },
        { key: 'FIN_LEDGER', label: '财务台账', icon: 'bi-journal-richtext' },
        { key: 'FIN_LEDGER_V1', label: '财务台账（新版）', icon: 'bi-journal-richtext' },

        /* 总务 · 台账 · 资产 */
        { key: 'SCHOOL_ASSETS_V1', label: '学校资产', icon: 'bi-building' },
        { key: 'OFFICE_ASSETS_V1', label: '办公室资产', icon: 'bi-archive' },
        { key: 'CANTEEN_ASSETS_V1', label: '食堂资产', icon: 'bi-shop' },
        { key: 'LIBRARY_BOOKS_V1', label: '图书馆藏书', icon: 'bi-book' },
        { key: 'UNIFORM_ITEMS_V1', label: '校服物品', icon: 'bi-person-standing' },
        { key: 'SUPERMARKET_LEDGER', label: '校超市台账', icon: 'bi-basket' },
        { key: 'SUPERMARKET_BATCHES', label: '超市批次', icon: 'bi-boxes' },
        { key: 'SUPERMARKET_OVERRIDE', label: '超市覆盖配置', icon: 'bi-sliders' },
        { key: 'SCHOOL_DOCS_V1', label: '学校文档', icon: 'bi-folder2-open' },
        { key: 'SCHOOL_DOC_CATS_V1', label: '文档分类', icon: 'bi-folder' }
    ];

    var SPEC_BY = {};
    SPEC.forEach(function (d) { SPEC_BY[d.key] = d; });

    /* 财务专属数据集：只由财务处数据包（cwc）或主系统本机备份（main）写入；
       其它部门包即使误带（如政教的退宿空壳、本机残留的财务 sj_ 键）也一律不落地，
       防止学杂费 / 伙食费金额、收费标准、台账、工资被别部门数据覆盖串改。 */
    var FINANCE_KEYS = {
        FEES: 1, FEE_STD: 1, FEE_TYPE_STD: 1,
        MEAL_FEES: 1, MEAL_FEE_CATS: 1, MEAL_FEE_STD: 1,
        MEAL_FIN_INCOME: 1, MEAL_FIN_EXPENSE: 1,
        FIN_LEDGER: 1, FIN_LEDGER_V1: 1, PAYROLL: 1
    };
    function isFinanceSource(dept) { return dept === 'cwc' || dept === 'main'; }
    function financeLocked(pkg) { return !isFinanceSource(pkgDept(pkg)); }

    /* 超市专属数据集：只由校超市包（cs）或主系统本机备份（main）写入；
       其它部门包（含财务包本机残留的超市台账）一律不落地，避免别部门超市商品
       进货/销售/结存混进主系统超市页。 */
    var SUPERMARKET_KEYS = {
        SUPERMARKET_LEDGER: 1, SUPERMARKET_BATCHES: 1, SUPERMARKET_OVERRIDE: 1,
        sj_supermarket_ledger: 1, sj_supermarket_ledger_batches: 1, sj_supermarket_ledger_override: 1
    };
    function isSuperSource(dept) { return dept === 'cs' || dept === 'main'; }
    function superLocked(pkg) { return !isSuperSource(pkgDept(pkg)); }
    function superKeyLocked(k) { return SUPERMARKET_KEYS[k] || SUPERMARKET_KEYS[storeOf(k)]; }

    /* 名册（学生 / 教师）：只有财务处包(cwc)或主系统本机备份(main)能写入主系统；
       其它部门包一律不导入名册，主系统名册以本机为准。财务包例外，是因为收费情况、
       学生异动以财务端记录最准。部门明细仍靠学号 / 工号兜底接回本机人员，不会成孤儿。 */
    var ROSTER_KEYS = { STUDENTS: 1, TEACHERS: 1 };
    function rosterLocked(pkg) { return !isFinanceSource(pkgDept(pkg)); }

    /* ================= 基础工具 ================= */

    function storeOf(name) { return KEYS[name] || name; }
    /* 子系统 collect() 对未登记进 SPEC 的键按 sj_* 存储键原样带出，
       而导入的 DEP_ORDER / natKey / remapRec / 部门锁全部按标准名分派；
       把能反查到标准名的 sj_* 键先归一，避免绕开依赖顺序与业务键匹配。 */
    var STD_BY_STORE = {};
    Object.keys(KEYS).forEach(function (std) { STD_BY_STORE[KEYS[std]] = std; });
    function normalizeDataKeys(data) {
        var out = {};
        Object.keys(data || {}).forEach(function (k) {
            var std = STD_BY_STORE[k];
            if (std && out[std] === undefined) out[std] = data[k];
            else out[k] = data[k];
        });
        return out;
    }

    /* 部门锁按「标准名 + 实际存储键」双重归一：
       acceptKey 允许任意 sj_ 键，而 1/2/3 等子系统的 collect() 会把本机残留的
       sj_fees / sj_fee_std / sj_students 等原样打进包里；只查标准名会让
       FINANCE_KEYS['sj_fees'] / ROSTER_KEYS['sj_students'] 为空，锁被直接绕过。 */
    var FINANCE_LOCK_KEYS = {};
    Object.keys(FINANCE_KEYS).forEach(function (k) {
        FINANCE_LOCK_KEYS[k] = 1;
        FINANCE_LOCK_KEYS[storeOf(k)] = 1;
    });
    function financeKeyLocked(k) {
        return !!(FINANCE_LOCK_KEYS[k] || FINANCE_LOCK_KEYS[storeOf(k)]);
    }
    var ROSTER_LOCK_KEYS = {};
    Object.keys(ROSTER_KEYS).forEach(function (k) {
        ROSTER_LOCK_KEYS[k] = 1;
        ROSTER_LOCK_KEYS[storeOf(k)] = 1;
    });
    function rosterKeyLocked(k) {
        return !!(ROSTER_LOCK_KEYS[k] || ROSTER_LOCK_KEYS[storeOf(k)]);
    }

    /* 年级/班级骨架：非财务包不得以存储键（sj_grades / sj_classes）在覆盖模式下
       整表替换本机年级/班级，否则 FEE_STD[学期][gradeId] 会挂空，应收全错。 */
    var SKELETON_KEYS = { GRADES: 1, CLASSES: 1, sj_grades: 1, sj_classes: 1 };
    function skeletonKeyLocked(k) {
        return !!(SKELETON_KEYS[k] || SKELETON_KEYS[storeOf(k)]);
    }
    function asArr(v) { return Array.isArray(v) ? v : []; }
    function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
    function clone(v) { try { return JSON.parse(JSON.stringify(v)); } catch (e) { return v; } }
    function isEmpty(v) {
        if (v === null || v === undefined) return true;
        if (Array.isArray(v)) return v.length === 0;
        if (isObj(v)) return Object.keys(v).length === 0;
        return false;
    }
    function s(v) { return v === null || v === undefined ? '' : String(v).trim(); }
    function msg(e) { return (e && (e.message || e.msg)) || String(e); }
    function fmtNum(n) { return String(n == null ? 0 : n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
    function fmtTerm(t) {
        t = String(t || '');
        return t.replace(/^(\d{4}-\d{4})第/, '$1学年第');
    }
    function fmtTime(iso) {
        if (!iso) return '—';
        try { return new Date(iso).toLocaleString('zh-CN', { hour12: false }); } catch (e) { return String(iso); }
    }
    function esc(v) {
        return String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function isTermMap(v) {
        if (!isObj(v)) return false;
        var ks = Object.keys(v);
        if (!ks.length) return false;
        for (var i = 0; i < ks.length; i++) { if (!/^\d{4}-\d{4}/.test(ks[i])) return false; }
        return true;
    }
    function kindOf(v) {
        if (Array.isArray(v)) return 'array';
        if (isObj(v)) return isTermMap(v) ? 'terms' : 'setting';
        return 'value';
    }
    function sizeOf(v) {
        var k = kindOf(v);
        if (k === 'array') return v.length;
        if (k === 'terms') return Object.keys(v).length;
        return isEmpty(v) ? 0 : 1;
    }
    function countOf(v) {
        if (v === null || v === undefined) return 0;
        if (Array.isArray(v)) return v.length;
        if (isObj(v)) {
            var n = 0;
            Object.keys(v).forEach(function (k) { n += countOf(v[k]); });
            return n;
        }
        return 1;
    }
    /* 跨部门共用的数据集名：本系统 SPEC 里没有登记（如办公室没有 FEES），
       断链报告里就会直接显示英文键名，补一层中文兜底。 */
    var COMMON_LABEL = { FEES: '收费', MEAL_FEES: '伙食费', MEAL_FIN_INCOME: '伙食收入', MEAL_FIN_EXPENSE: '伙食支出',
        FIN_LEDGER: '财务台账', FIN_LEDGER_V1: '财务台账', PAYROLL: '工资表', TEACHER_ATTENDANCE: '教职工考勤',
        MORAL_RECORDS: '德育记录', DISCIPLINE_HANDLINGS: '违纪处置', SCORE_RECORDS: '加减分明细',
        DORM_STAY_V1: '住宿床位', WEEKEND_STAY: '周末留校', TEACHER_EVAL_RECORDS: '教师考核',
        teacher_salary_score_records: '教师绩效加减分' };
    function labelOf(k) {
        return (SPEC_BY[k] && SPEC_BY[k].label) || EXTRA_LABEL[k] || COMMON_LABEL[k] || k;
    }
    function iconOf(k) {
        return (SPEC_BY[k] && SPEC_BY[k].icon) || EXTRA_ICON[k] || 'bi-database';
    }
    function slotOf(k) {
        return ({ TEACHERS: 'teacher', CLASSES: 'cls', GRADES: 'grade', STUDENTS: 'stu', SUBJECTS: 'subject',
            TEACHER_EVAL_ITEMS: 'item', CLASS_EVAL_ITEMS: 'citem',
            TEACHER_EVAL_ROUNDS: 'round', DORM_ROOMS: 'room' })[k] || '';
    }
    function allKeys() {
        if (typeof Store.allKeys === 'function') {
            try { return Store.allKeys() || []; } catch (e) { }
        }
        var a = [];
        try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k) a.push(k); } } catch (e2) { }
        return a;
    }
    function acceptExtra(k) {
        if (!k || SKIP_RE.test(k)) return false;
        if (k === 'teacher_salary_score_records') return true;
        return k.indexOf('sj_') === 0;
    }
    function acceptKey(k) {
        if (!k || SKIP_RE.test(k)) return false;
        if (SPEC_BY[k]) return true;
        if (k === 'teacher_salary_score_records') return true;
        return k.indexOf('sj_') === 0;
    }
    function genId(k) {
        try {
            if (SJ.Utils && typeof SJ.Utils.genId === 'function') return SJ.Utils.genId('IMP');
        } catch (e) { }
        return 'IMP_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    }

    /* ================= 业务键 / id 对齐 ================= */

    function reg(k, from, to, m) {
        var slot = slotOf(k);
        if (!slot || from === null || from === undefined) return;
        m[slot][String(from)] = to;
    }

    function gradeNameMap(data) {
        var map = {};
        asArr(Store.getJSON(storeOf('GRADES'))).forEach(function (g) { if (g) map[String(g.id)] = s(g.name); });
        asArr(data && data.GRADES).forEach(function (g) { if (g) map[String(g.id)] = s(g.name); });
        return map;
    }

    function natKey(k, r, gm) {
        if (!r) return '';
        switch (k) {
            case 'GRADES': return 'G|' + s(r.term) + '|' + s(r.name);
            case 'SUBJECTS': return 'SUB|' + s(r.name);
            case 'TEACHERS': {
                var no = r.teacherNo || r.empNo || '';
                return no ? 'T|no:' + s(no) : 'T|nm:' + s(r.name);
            }
            case 'CLASSES': return 'C|' + s(r.term) + '|' + s(r.name) + '|' + ((gm && gm[String(r.gradeId)]) || s(r.gradeId));
            case 'STUDENTS': {
                var sno = r.studentNo || '';
                return sno ? 'S|no:' + s(sno) : 'S|nm:' + s(r.name) + '|' + s(r.classId);
            }
            case 'COURSES': return 'CS|' + s(r.term) + '|' + s(r.teacherId) + '|' + s(r.classId) + '|' + s(r.subjectId);
            case 'TEACHER_EVAL_ITEMS': return 'TI|' + s(r.category) + '|' + s(r.name);
            case 'CLASS_EVAL_ITEMS': return 'CI|' + s(r.category) + '|' + s(r.name);
            case 'TEACHER_EVAL_ROUNDS': return 'RD|' + s(r.term) + '|' + s(r.name);
            case 'DORM_ROOMS': return 'RM|' + s(r.term) + '|' + s(r.building) + '|' + s(r.roomNo);
            case 'TEACHER_EVAL_RECORDS': return 'TER|' + s(r.term) + '|' + s(r.roundId) + '|' + s(r.teacherId) + '|' + s(r.week);
            case 'CLASS_EVAL_RECORDS': return 'CER|' + s(r.term) + '|' + s(r.roundId) + '|' + s(r.classId);
            case 'TEACHER_ATTENDANCE': return 'TA|' + s(r.term) + '|' + s(r.month) + '|' + s(r.teacherId);
            case 'MORAL_RECORDS': return 'MR|' + s(r.term) + '|' + s(r.month) + '|' + s(r.studentId);
            case 'DORM_STAY_V1': return 'DS|' + s(r.term) + '|' + s(r.studentId) + '|' + s(r.roomNo) + '|' + s(r.bedNo);
            case 'WEEK_DUTY_V1': return 'WD|' + s(r.term) + '|' + s(r.week);
            /* 无 id 或 id 由导入方重新生成的记录：必须给业务键，否则每次合并导入都会再追加一遍 */
            case 'EXAM_TYPES': return 'ET|' + s(r.name);
            case 'POSITIONS': return 'POS|' + s(r.type) + '|' + s(r.name);
            case 'FEES': return 'FEE|' + s(r.term) + '|' + s(r.studentId);
            case 'MEAL_FEES': return 'MF|' + s(r.term) + '|' + s(r.month) + '|' + s(r.studentId);
            case 'PAYROLL': return 'PR|' + s(r.term) + '|' + s(r.month) + '|' + s(r.name) + '|' + s(r.empNo);
            case 'MEAL_FIN_INCOME':
                return 'MI|' + s(r.term) + '|' + s(r.month) + '|' + s(r.date) + '|' + s(r.project) + '|' + s(r.amount);
            case 'MEAL_FIN_EXPENSE':
                return 'ME|' + s(r.term) + '|' + s(r.month) + '|' + s(r.date) + '|' + s(r.project) + '|' + s(r.amount);
            case 'FIN_LEDGER':
                return 'FL|' + s(r.term) + '|' + s(r.month) + '|' + s(r.date) + '|' + s(r.kind) + '|' + s(r.project) + '|' + s(r.amount);
            case 'FIN_LEDGER_V1':
                return 'LV|' + s(r.term) + '|' + s(r.category) + '|' + s(r.name) + '|' + s(r.spec || r.unit);
            case 'SCORES': return 'SC|' + s(r.studentId) + '|' + s(r.subject) + '|' + s(r.examType || r.examName) + '|' + s(r.term);
            case 'RESUMES': return 'RS|' + s(r.ownerType) + '|' + s(r.ownerId) + '|' + s(r.remark).replace(/\s+/g, ' ').trim();
            case 'SCHEDULE_TIMETABLE': return 'TT|' + s(r.term) + '|' + s(r.classId) + '|' + s(r.dayIndex) + '|' + s(r.periodIndex);
            case 'SCHEDULE_HOURS': return 'HS|' + s(r.term) + '|' + s(r.classId) + '|' + s(r.subjectId);
            case 'SCHEDULE_ROUTINE': return 'RT|' + s(r.label) + '|' + s(r.start);
            default: return '';
        }
    }

    function buildIndex(list, k, gm) {
        var idx = {};
        asArr(list).forEach(function (r, i) {
            if (!r) return;
            var nk = natKey(k, r, gm);
            if (nk && idx[nk] === undefined) idx[nk] = i;
        });
        return idx;
    }

    function findLocal(list, k, rec, gm, idx) {
        var nk = natKey(k, rec, gm);
        if (nk && idx[nk] !== undefined) return idx[nk];
        if (rec.id !== null && rec.id !== undefined) {
            for (var i = 0; i < list.length; i++) {
                if (list[i] && String(list[i].id) === String(rec.id)) return i;
            }
        }
        return -1;
    }

    /* ===== 同名 + 同班兜底匹配 =====
       学生业务键是「学号」。本机若早先手工录入或从 Excel 导入（学号规则不同、甚至为空），
       与包内同一个人学号对不上，合并导入就判成「另一个人」而新增，人数直接翻倍（275 → 593）。
       这里在学号对不上时再用「姓名 + 班级名」找一次：只有两边都唯一时才认，
       同班确实有多个同名的（真重名）不猜，只报冲突，绝不把两个人并成一个。 */
    function clsNameMap(data) {
        var map = {};
        asArr(Store.getJSON(storeOf('CLASSES'))).forEach(function (c) { if (c) map[String(c.id)] = s(c.name); });
        asArr(data && data.CLASSES).forEach(function (c) { if (c) map[String(c.id)] = s(c.name); });
        return map;
    }
    function fbKey(k, r, cm, gm) {
        if (!r) return '';
        var nm = s(r.name).replace(/\s+/g, '');
        if (!nm) return '';
        /* 班级名在各年级之间会重复（都叫「1班」），必须带年级名，否则同名学生跨年级串在一起，
           候选数一多就永远 match 不上，等于兜底失效。 */
        if (k === 'STUDENTS') return 'N|' + nm + '|' + s((gm && gm[String(r.gradeId)]) || r.gradeId) + '|' + s((cm && cm[String(r.classId)]) || r.classId);
        if (k === 'TEACHERS') return 'N|' + nm;
        return '';
    }
    function fbIndex(list, k, cm, gm) {
        var idx = {};
        asArr(list).forEach(function (r, i) {
            var fk = fbKey(k, r, cm, gm);
            if (!fk) return;
            if (!idx[fk]) idx[fk] = [];
            idx[fk].push(i);
        });
        return idx;
    }

    /* 把包内 id 引用改写成当前系统 id */
    function remapRec(k, r, m) {
        if (!r) return;
        var mapT = function (id) { return m.teacher[String(id)] != null ? m.teacher[String(id)] : id; };
        var mapC = function (id) { return m.cls[String(id)] != null ? m.cls[String(id)] : id; };
        var mapG = function (id) { return m.grade[String(id)] != null ? m.grade[String(id)] : id; };
        /* 学科：按名称对齐后本机可能沿用自己的学科 id，课程表/周课时/授课课程里的 subjectId 必须跟着改写，
           否则换机后单元格找不到学科，表现为课程表有行无科目。 */
        var mapJ = function (id) { return (m.subject && m.subject[String(id)] != null) ? m.subject[String(id)] : id; };
        var mapS = function (id) { return m.stu[String(id)] != null ? m.stu[String(id)] : id; };
        var mapR = function (id) { return m.room[String(id)] != null ? m.room[String(id)] : id; };

        /* id 映射之外再兜一层「学号 / 工号」：名册清空重建、或包内人员没被写进本机时，
           明细仍然能接回同一个人，不会被判成孤儿。 */
        var mapS2 = function (id, no) {
            var v = mapS(id);
            if (v === id && no && m.stuNo && m.stuNo[String(no)] != null) return m.stuNo[String(no)];
            return v;
        };
        var mapT2 = function (id, no) {
            var v = mapT(id);
            if (v === id && no && m.teaNo && m.teaNo[String(no)] != null) return m.teaNo[String(no)];
            return v;
        };

        if (r.teacherId != null) r.teacherId = mapT2(r.teacherId, r.teacherNo);
        if (r.evaluator && m.teacher[String(r.evaluator)] != null) r.evaluator = mapT(r.evaluator);
        if (r.headTeacherId) r.headTeacherId = mapT(r.headTeacherId);
        if (Array.isArray(r.headTeacherIds)) r.headTeacherIds = r.headTeacherIds.map(mapT);
        if (Array.isArray(r.dormHeadIds)) r.dormHeadIds = r.dormHeadIds.map(mapT);
        if (r.classId) r.classId = mapC(r.classId);
        if (r.gradeId) r.gradeId = mapG(r.gradeId);
        if (r.subjectId) r.subjectId = mapJ(r.subjectId);
        if (Array.isArray(r.subjectIds)) r.subjectIds = r.subjectIds.map(mapJ);
        if (r.studentId) r.studentId = mapS2(r.studentId, r.studentNo);
        if (r.roomId) r.roomId = mapR(r.roomId);
        if (r.roundId) {
            var rm = (k === 'CLASS_EVAL_RECORDS') ? m.cround : m.round;
            if (rm && rm[String(r.roundId)] != null) r.roundId = rm[String(r.roundId)];
        }
        /* 加减分明细 / 教师明细：ownerId 按 ownerType 改写 */
        if (r.ownerId) {
            if (s(r.ownerType) === 'teacher') r.ownerId = mapT(r.ownerId);
            else if (s(r.ownerType) === 'student' || !r.ownerType) r.ownerId = mapS(r.ownerId);
        }
        if (r.scores && isObj(r.scores)) {
            var im = (k === 'CLASS_EVAL_RECORDS') ? (m.citem || {}) : (m.item || {});
            var ns = {};
            Object.keys(r.scores).forEach(function (id) { ns[im[id] != null ? im[id] : id] = r.scores[id]; });
            r.scores = ns;
        }
        /* 周末留校：records[].studentId */
        if (Array.isArray(r.records)) {
            r.records.forEach(function (x) { if (x && x.studentId) x.studentId = mapS(x.studentId); });
        }
        /* 住宿异动：refund 记录里的 studentId 已在上面处理 */
        return r;
    }

    /* ================= 采集 / 打包 ================= */

    function collect() {
        var data = {}, rows = [];
        SPEC.forEach(function (d) {
            var v = Store.getJSON(storeOf(d.key));
            if (isEmpty(v)) return;
            data[d.key] = v;
            rows.push({ key: d.key, label: d.label, icon: d.icon, dep: !!d.dep, count: sizeOf(v), kind: kindOf(v) });
        });
        var known = {};
        SPEC.forEach(function (d) { known[storeOf(d.key)] = 1; });
        allKeys().forEach(function (k) {
            if (known[k] || !acceptExtra(k)) return;
            var v = Store.getJSON(k);
            if (isEmpty(v)) return;
            data[k] = v;
            rows.push({ key: k, label: EXTRA_LABEL[k] || k, icon: EXTRA_ICON[k] || 'bi-database', dep: false, count: sizeOf(v), kind: kindOf(v) });
        });
        return { data: attachPeopleNo(data), rows: rows };
    }

    /* 导出时给明细补上「学号 / 姓名」：德育、宿舍、考勤、成绩等明细本身只存内部 studentId，
       名册一旦清空重建，内部 id 全变，这些明细就永久挂不上人（页面上只剩空白姓名）。
       补上编号后，不管哪一方换机、清库、重新导入名册，都能按学号把明细接回同一个人。 */
    function attachPeopleNo(data) {
        var stuNo = {}, stuNm = {}, teaNo = {}, teaNm = {};
        var stuList = asArr(data.STUDENTS).length ? asArr(data.STUDENTS) : asArr(Store.getJSON(storeOf('STUDENTS')));
        var teaList = asArr(data.TEACHERS).length ? asArr(data.TEACHERS) : asArr(Store.getJSON(storeOf('TEACHERS')));
        stuList.forEach(function (r) {
            if (!r || r.id == null) return;
            stuNo[String(r.id)] = s(r.studentNo); stuNm[String(r.id)] = s(r.name);
        });
        teaList.forEach(function (r) {
            if (!r || r.id == null) return;
            teaNo[String(r.id)] = s(r.teacherNo); teaNm[String(r.id)] = s(r.name);
        });
        function fill(rec) {
            if (!rec) return rec;
            var o = null;
            if (rec.studentId != null) {
                var sid = String(rec.studentId);
                if (!s(rec.studentNo) && stuNo[sid]) { o = o || clone(rec); o.studentNo = stuNo[sid]; }
                if (!s(rec.studentName) && stuNm[sid]) { o = o || clone(rec); o.studentName = stuNm[sid]; }
            }
            if (rec.teacherId != null) {
                var tid = String(rec.teacherId);
                if (!s(rec.teacherNo) && teaNo[tid]) { o = o || clone(rec); o.teacherNo = teaNo[tid]; }
                if (!s(rec.teacherName) && teaNm[tid]) { o = o || clone(rec); o.teacherName = teaNm[tid]; }
            }
            return o || rec;
        }
        ORPHAN_SPEC.forEach(function (sp) {
            var v = data[sp.k];
            if (Array.isArray(v)) {
                data[sp.k] = v.map(function (rec) {
                    var out = fill(rec);
                    /* 周末留校：records 数组里的子项也带 studentId，一并补 */
                    if (sp.nest && out && Array.isArray(out[sp.nest])) {
                        var cs = out[sp.nest], ch = false, ns = [];
                        cs.forEach(function (c) { var o2 = fill(c); if (o2 !== c) ch = true; ns.push(o2); });
                        if (ch) { if (out === rec) out = clone(rec); out[sp.nest] = ns; }
                    }
                    return out;
                });
            } else if (isObj(v)) {
                Object.keys(v).forEach(function (t) {
                    if (Array.isArray(v[t])) v[t] = v[t].map(fill);
                });
            }
        });
        return data;
    }

    function statsOf(data) {
        var n = function (k) { return countOf(data[k]); };
        return {
            students: n('STUDENTS'),
            teachers: n('TEACHERS'),
            classes: n('CLASSES'),
            scores: n('SCORES'),
            fees: n('FEES'),
            moral: n('MORAL_RECORDS') + n('SCORE_RECORDS'),
            dorm: n('DORM_STAY_V1') + n('DORM_ROOMS'),
            ledger: n('MORAL_LEDGER_V1') + n('FIN_LEDGER_V1') + n('SCHOOL_ASSETS_V1')
        };
    }

    function buildPackage() {
        var c = collect();
        var total = 0;
        c.rows.forEach(function (r) { total += r.count; });
        return {
            type: PKG_TYPE,
            version: PKG_VERSION,
            dept: DEPT,
            app: APP_NAME,
            source: APP_NAME,
            exportedAt: new Date().toISOString(),
            // 学期统一输出全名（2026-2027学年第一学期），与主系统口径一致，
            // 否则导入方按“学期|名称”对齐年级会错位、多出一整套年级。
            term: (function () {
                var t = (SJ.Utils && SJ.Utils.getCurrentTerm) ? SJ.Utils.getCurrentTerm() : '';
                try { if (SJ.Utils && SJ.Utils.normalizeTerm) t = SJ.Utils.normalizeTerm(t); } catch (e) { }
                return t;
            })(),
            counts: { datasets: c.rows.length, records: total, stats: statsOf(c.data) },
            data: c.data
        };
    }

    function pkgData(pkg) {
        if (!pkg) return {};
        if (isObj(pkg.data)) return pkg.data;
        /* 兼容裸数据集导出 */
        var out = {};
        Object.keys(pkg).forEach(function (k) {
            if (['type', 'version', 'source', 'exportedAt', 'term', 'counts', 'dept', 'app'].indexOf(k) >= 0) return;
            out[k] = pkg[k];
        });
        return out;
    }

    function pkgDept(pkg) {
        if (!pkg) return '';
        if (pkg.dept) return String(pkg.dept);
        var src = String(pkg.source || '');
        if (src.indexOf('政教') >= 0) return 'zjc';
        if (src.indexOf('学校师生学籍') >= 0 || src.indexOf('主系统') >= 0) return 'main';
        var dn = { '办公室': 'office', '教务处': 'jwc', '财务处': 'cwc', '总务处': 'zwc', '校超市': 'cs', '实时教学': 'sj' };
        for (var k in dn) { if (src.indexOf(k) >= 0) return dn[k]; }
        return '';
    }

    var DEPT_NAMES = { office: '办公室', jwc: '教务处', cwc: '财务处', zjc: '政教处', zwc: '总务处', cs: '校超市', sj: '实时教学运行', main: '学校师生学籍管理系统' };

    /* 严格校验数据包归属：只接受本系统的数据包（或主系统按本部门白名单反向导出的包）。
       其它部门的数据包一律拒绝，一个字段都不写——各系统存在同名存储键
       （sj_students / sj_teachers / sj_fees / sj_teacher_attendance …），
       含义并不相同，混导会把别部门的数据写进本系统，造成数据错乱。 */
    function blockReason(pkg) {
        if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) return '文件内容不是有效的数据包。';
        if (pkg.type && pkg.type !== PKG_TYPE) return '这不是本系统的数据包文件，已拒绝导入。';
        var d = pkgDept(pkg);
        if (d) {
            if (d !== DEPT) {
                /* 主系统是校长汇总端：放行各部门数据包（预览界面标注来源部门），按合并模式
                   写入共享名册与本部门业务数据；子系统之间仍互相拒绝，避免同名存储键混导错乱。 */
                if (DEPT === 'main') return '';
                var dn = DEPT_NAMES[d] || d;
                return '这是「' + dn + '」的数据包，不能导入' + DEPT_NAME + '管理系统。请到「' + dn +
                    '管理系统」中导入；各子系统的数据包互不通用。';
            }
            return '';
        }
        /* 没有 dept / source 标记的旧包：只有包内数据集全部属于本系统才放行 */
        var data = pkgData(pkg);
        var foreign = Object.keys(data).filter(function (k) { return !acceptKey(k) && !isEmpty(data[k]); });
        if (foreign.length) {
            return '这个数据包来源不明，且含有' + DEPT_NAME + '管理系统不使用的数据集（' + foreign.slice(0, 3).join('、') +
                (foreign.length > 3 ? ' 等' : '') + '），已拒绝导入。请使用本系统导出的数据包。';
        }
        return '';
    }

    /* ================= 导入预览 ================= */

    function analyze(pkg) {
        var data = normalizeDataKeys(pkgData(pkg));
        /* [v49] 预览口径与落库一致：先按人的固有身份净化（副本），
           否则预览说「新增 53 条」，实际导入只落 27 条，用户无法判断。 */
        try {
            if (SJ.Identity && SJ.Identity.sanitizeData) {
                data = clone(data);
                var _an = SJ.Identity.sanitizeData(data);
                if (_an.teachers || _an.students || _an.courses || _an.byId) {
                    try { console.info('[data-package] 预览净化：合并教职工 ' + _an.teachers +
                        ' 条、学生 ' + _an.students + ' 条，清理重复课程 ' + _an.courses + ' 条'); } catch (e) {}
                }
            }
        } catch (eAn) { try { console.warn('[data-package] 预览净化失败', eAn); } catch (e) {} }
        var gm = gradeNameMap(data);
        var cm = clsNameMap(data);
        var rows = [], total = 0, recognized = 0;
        var keys = [];
        /* 预览清单要完整列出包内全部数据集（含本部门不写入的名册 / 财务等），
           由 renderPreview 按部门逐行如实标注「跳过（主系统不导入）」，不能直接藏掉——
           否则用户看不到包里有名册、也看不到这些名册不会写入。 */
        SPEC.forEach(function (d) {
            if (data[d.key] !== undefined && !isEmpty(data[d.key])) keys.push(d.key);
        });
        Object.keys(data).forEach(function (k) {
            if (keys.indexOf(k) >= 0) return;
            if (!acceptKey(k) || isEmpty(data[k])) return;
            keys.push(k);
        });
        keys.forEach(function (k) {
            var v = data[k];
            var spec = SPEC_BY[k];
            var local = Store.getJSON(storeOf(k));
            var row = {
                key: k, label: labelOf(k), icon: iconOf(k), dep: !!(spec && spec.dep),
                inCount: sizeOf(v), localCount: sizeOf(local), add: 0, upd: 0,
                hasLocal: !isEmpty(local), kind: kindOf(v)
            };
            if (Array.isArray(v)) {
                var curL = asArr(local);
                var idx = buildIndex(curL, k, gm);
                var fbi = fbIndex(curL, k, cm, gm);
                var claimed = {};
                v.forEach(function (r) {
                    if (!r) return;
                    if (findLocal(curL, k, r, gm, idx) >= 0) { row.upd++; return; }
                    var fk = fbKey(k, r, cm, gm);
                    var cand = fk ? (fbi[fk] || []) : [];
                    if (cand.length === 1 && !claimed[cand[0]]) {
                        claimed[cand[0]] = 1;
                        row.nmMerge = (row.nmMerge || 0) + 1;
                        return;
                    }
                    if (cand.length > 1) row.nmAmbig = (row.nmAmbig || 0) + 1;
                    row.add++;
                });
                row.finalCount = row.localCount + row.add;
            } else if (isObj(v)) {

                var terms = Object.keys(v);
                row.terms = terms.length;
                row.termNames = terms.slice(0, 3).join('、') + (terms.length > 3 ? ' 等' : '');
                row.upd = row.inCount;
            }
            total += row.inCount;
            recognized++;
            rows.push(row);
        });
        return {
            rows: rows, total: total, recognized: recognized,
            dept: pkgDept(pkg),
            source: pkg.source || pkg.app || '未知来源',
            exportedAt: pkg.exportedAt || '',
            term: pkg.term || '',
            version: pkg.version || 1
        };
    }

    /* ================= 导入落库 ================= */

    function fillEmpty(dst, src) {
        var changed = false;
        Object.keys(src).forEach(function (f) {
            if (f === 'id') return;
            var cur = dst[f];
            if (cur === undefined || cur === null || cur === '') { dst[f] = src[f]; changed = true; }
        });
        return changed;
    }

    /* 覆盖模式下的字段覆盖：包内有值就以包内为准，包内为空则保留本机值。
       用途：换电脑迁移时让「住校 / 走读 / 退学 / 班级 / 备注」等状态跟包内一致，
       又不至于把本机独有的照片、联系方式、地址清空。 */
    function overwriteFields(dst, src) {
        var changed = false;
        Object.keys(src).forEach(function (f) {
            if (f === 'id') return;
            var v = src[f];
            if (v === undefined || v === null || v === '') return;
            var same = (typeof v === 'object')
                ? (JSON.stringify(dst[f]) === JSON.stringify(v))
                : (String(dst[f] === undefined || dst[f] === null ? '' : dst[f]) === String(v));
            if (!same) { dst[f] = v; changed = true; }
        });
        return changed;
    }

    function mergeById(local, incoming) {
        var cur = asArr(local).slice(0), idx = {};
        cur.forEach(function (r, i) { if (r && r.id != null) idx[String(r.id)] = i; });
        incoming.forEach(function (r) {
            if (!r) return;
            var i = r.id != null && idx[String(r.id)] !== undefined ? idx[String(r.id)] : -1;
            if (i >= 0) cur[i] = r;
            else { cur.push(r); if (r.id != null) idx[String(r.id)] = cur.length - 1; }
        });
        return cur;
    }

    function mergeObject(base, incoming) {
        var out = clone(base) || {};
        Object.keys(incoming).forEach(function (t) {
            var a = out[t], b = incoming[t];
            if (Array.isArray(a) && Array.isArray(b)) out[t] = mergeById(a, b);
            else if (isObj(a) && isObj(b)) out[t] = mergeObject(a, b);
            else out[t] = b;
        });
        return out;
    }

    /* 收费记录合并：财务包是收费事实源，应收/已缴/类型/备注以包内为准；
       但本机已有、包内缺失的缴费流水(payments)、退宿/结算附属结构不能被包内空值盖掉。 */
    var FEE_KEEP_FIELDS = ['manualSettle', 'dormSettle', 'dormSegments', 'uniformPurchase', 'dormExitDate'];
    function mergeProtectedRecord(k, local, inc) {
        var out = clone(inc) || {};
        if (!isObj(local)) return out;
        // 学杂费：财务包是收费事实源，items 整份以包内为准（包内已取消/删除的项目不再从本机回填），
        // 否则本机旧项目会残留，出现「合并导入数据错、只有覆盖导入才对」的不一致。
        // 仍保留下面 payments 流水并集与结算附属结构，避免丢缴费事实。
        // 缴费流水：按流水 id 并集，本机独有的流水不丢
        if (Array.isArray(local.payments)) {
            if (Array.isArray(out.payments)) {
                var seen = {};
                out.payments.forEach(function (p) { if (p && p.id != null) seen[String(p.id)] = 1; });
                local.payments.forEach(function (p) {
                    if (p && p.id != null && !seen[String(p.id)]) { out.payments.push(clone(p)); seen[String(p.id)] = 1; }
                });
            } else {
                out.payments = clone(local.payments);
            }
        }
        // 结算附属：包内缺失或为空对象时保留本机
        FEE_KEEP_FIELDS.forEach(function (f) {
            if (out[f] == null || (isObj(out[f]) && !Object.keys(out[f]).length)) {
                if (local[f] != null) out[f] = clone(local[f]);
            }
        });
        return out;
    }

    /* 设置类数据里以「年级 id / 学生 id」为键的映射，随依赖数据一起迁移。
       收费标准存的是 {学期:{年级id:{类型:{金额}}}}，导入/重建年级后年级 id 会变，
       旧键就成了挂不上号的孤儿 → 算出应收 0。这里按导入时建立的 id 映射把键改到新 id 上，标准跟着人走。
       pre：业务合并前迁本机旧键；post：业务合并后再迁包内刚并入的键（第一次落库前还没进来）。 */
    var SETTING_KEY_SPECS = [
        { key: 'FEE_TYPE_STD', slot: 'grade' },
        { key: 'FEE_STD', slot: 'grade' }
    ];
    function remapSettingMapKeys(map, allowFinance) {
        /* 非财务包不得改写本机收费标准（FEE_STD / FEE_TYPE_STD）的年级 id 键，
           否则包内年级 id 与本机交叉时会把标准搬到别的年级，应收金额整片错乱。 */
        if (!allowFinance) return;
        SETTING_KEY_SPECS.forEach(function (sp) {
            var m = map[sp.slot] || {};
            if (!Object.keys(m).length) return;
            var store = storeOf(sp.key);
            var v = null;
            try { v = Store.getJSON(store); } catch (e) { return; }
            if (!isObj(v)) return;
            var next = {}, moved = 0, touched = false;
            Object.keys(v).forEach(function (tk) {
                var sub = v[tk];
                if (!isObj(sub)) { next[tk] = sub; return; }
                var nsub = {}, hit = false;
                Object.keys(sub).forEach(function (id) {
                    var nid = (m[String(id)] != null) ? String(m[String(id)]) : id;
                    if (nid !== id) { hit = true; moved++; }
                    /* 包内年级 id 经映射后与本机键重合时，必须以包内（权威）标准为准。
                       合并模式下 mergeObject 会把包内年级键追加在本机键之后，若此处「先到先得」，
                       本机旧标准会挡住包内标准 → 收费标准怎么导都不更新，只有覆盖导入才对。
                       后写覆盖才能让「一样的保持不变、变动的更新」真正生效。 */
                    nsub[nid] = sub[id];
                });
                next[tk] = hit ? nsub : sub;
                if (hit) touched = true;
            });
            if (touched) {
                try { Store.setJSON(store, next); res.stdMapped = (res.stdMapped || 0) + moved; } catch (e) { }
            }
        });
    }

    /* ===== 学期范围（可选）：只导一个学期 =====
       数据包是整库快照，全量合并会把主系统里的历史/未来学期骨架（空年级、空班级）一起带进本机。
       规则分三层，核心约束是「不能把明细的引用切掉」：
         ① 跨学期共用档案（学生/教师/学科/考核维度）不过滤——学生记录被切掉，
            成绩、考勤、收费、床位里的 studentId 立刻变死链；
         ② 其余数组记录，凡带 term 且不等于目标学期即丢弃；无 term 或 term 为空保留（无从判断）；
         ③ 以学期为键的对象（收费标准等）只留目标学期的那个键，多留会让同一份标准存两版。
       目标学期取「数据包所属学期」，不是本机当前学期：导入上学期包时按当前学期切会切成空包。 */
    function filterByTerm(pkg, termOnly) {
        var data = pkgData(pkg);
        var out = { pkg: pkg, dropped: 0, term: '' };
        if (!termOnly) return out;
        var NT = function (t) {
            try { return (SJ.Utils && SJ.Utils.normalizeTerm) ? SJ.Utils.normalizeTerm(t) : String(t == null ? '' : t); }
            catch (e) { return String(t == null ? '' : t); }
        };
        var target = NT(pkg && pkg.term);
        if (!target) return out;
        var ARCHIVE = { TEACHERS: 1, STUDENTS: 1, SUBJECTS: 1, EXAM_TYPES: 1, POSITIONS: 1,
            TEACHER_EVAL_ITEMS: 1, CLASS_EVAL_ITEMS: 1, MEAL_FEE_CATS: 1 };
        /* 深拷贝，勾选来回切换时不污染原始数据包 */
        var copy = { term: pkg.term, source: pkg.source, app: pkg.app, dept: pkg.dept,
            version: pkg.version, exportedAt: pkg.exportedAt, data: {} };
        Object.keys(data).forEach(function (k) {
            var v = data[k];
            /* 本系统根本不接收的数据集原样透传、不计入跳过条数，否则「其它学期 N 条」会虚高 */
            if (!ARCHIVE[k] && typeof acceptKey === 'function' && !acceptKey(k)) { copy.data[k] = clone(v); return; }
            if (Array.isArray(v)) {
                if (ARCHIVE[k]) { copy.data[k] = clone(v); return; }
                var kept = [];
                v.forEach(function (r) {
                    if (!r || typeof r !== 'object' || !('term' in r)) { kept.push(clone(r)); return; }
                    var t = NT(r.term);
                    if (!t || t === target) kept.push(clone(r));
                    else out.dropped++;
                });
                if (kept.length) copy.data[k] = kept;
            } else if (isObj(v)) {
                var nv = {}, hitTermKey = false;
                Object.keys(v).forEach(function (kk) {
                    if (/学年|学期|^\d{4}\s*-\s*\d{4}/.test(kk)) {
                        hitTermKey = true;
                        if (NT(kk) !== target) { out.dropped++; return; }
                    }
                    nv[kk] = clone(v[kk]);
                });
                if (Object.keys(nv).length) copy.data[k] = nv;
            } else if (v !== undefined && v !== null) {
                copy.data[k] = clone(v);
            }
        });
        out.pkg = copy;
        out.term = target;
        return out;
    }

    /* ================= 主系统专用：部门业务数据白名单导入网关 =================
       设计规则（唯一权威，主系统 DEPT==='main' 且包来源不是财务处/主系统时走这里）：
       1. 只写「该部门业务数据集」；学生名册、教师名册、年级、班级、财务键（学杂费/伙食费/
          收费标准/工资/台账）无论包里有没有、无论合并还是覆盖，一律不写、不删、不改。
       2. 业务记录里引用的包内学生/教师/班级/年级/学科 id，先按
          「学号/工号 → 姓名+年级+班级 → 同名唯一」映射为本机 id 再落库；
          映射不上本机人员的明细整条丢弃并计数（绝不产生孤儿记录）。
       3. 导入全程暂停自动备份；任何异常回滚到导入前；落库后再核对
          名册人数 / 学杂费应收合计 / 伙食费应收合计 三项指纹，变了就回滚报错。
       —— 与旧逻辑彻底分离：旧逻辑的 DEP_ORDER / 名册合并 / 财务合并分支在这里完全不会执行。 */

    function _deptFeeTotal(v) {
        var t = 0;
        asArr(v).forEach(function (r) {
            if (!r) return;
            if (r.items && typeof r.items === 'object') {
                Object.keys(r.items).forEach(function (kk) { t += Number((r.items[kk] || {}).amount || 0); });
            } else {
                t += Number(r.amount || r.should || 0);
            }
        });
        return Math.round(t * 100) / 100;
    }

    function applyDeptPackage(pkg, mode, opts) {
        var res = { added: 0, updated: 0, same: 0, keys: 0, failed: [], dangling: 0, danglingBy: {},
            nameMatched: 0, nameAmbig: 0, reNo: 0, dropped: 0, droppedRef: 0, term: '',
            deptMode: 'businessOnly', guard: null, rolledBack: false,
            stuCount: 0, teaCount: 0, unmappedStudents: 0,
            cleanTeachers: 0, cleanStudents: 0, cleanCourses: 0, cleanById: 0, cleanRefs: 0 };
        var scoped = filterByTerm(pkg, !!(opts && opts.termOnly));
        pkg = scoped.pkg;
        res.dropped = scoped.dropped;
        res.term = scoped.term;
        var dept = pkgDept(pkg) || (opts && opts.dept) || '';
        var data = normalizeDataKeys(pkgData(pkg));
        res.dept = dept;
        res.deptName = DEPT_NAMES[dept] || dept;
        var overwrite = mode === 'overwrite';

        /* 学期名对齐（与主流程同一规则） */
        try {
            var NT = function (t) {
                try { return (SJ.Utils && SJ.Utils.normalizeTerm) ? SJ.Utils.normalizeTerm(t) : t; } catch (e) { return t; }
            };
            Object.keys(data).forEach(function (k) {
                var v = data[k];
                if (Array.isArray(v)) {
                    v.forEach(function (r) {
                        if (!r || typeof r !== 'object') return;
                        if ('term' in r) r.term = NT(r.term);
                    });
                }
            });
        } catch (e0) { }

        var localStu = asArr(Store.getJSON(storeOf('STUDENTS')));
        var localTea = asArr(Store.getJSON(storeOf('TEACHERS')));
        var localGrades = asArr(Store.getJSON(storeOf('GRADES')));
        var localClasses = asArr(Store.getJSON(storeOf('CLASSES')));
        var stuIds = {}, teaIds = {};
        localStu.forEach(function (r) { if (r && r.id != null) stuIds[String(r.id)] = 1; });
        localTea.forEach(function (r) { if (r && r.id != null) teaIds[String(r.id)] = 1; });
        res.stuCount = localStu.length; res.teaCount = localTea.length;

        var guard = {
            stu: localStu.length,
            tea: localTea.length,
            fee: _deptFeeTotal(Store.getJSON(storeOf('FEES'))),
            meal: _deptFeeTotal(Store.getJSON(storeOf('MEAL_FEES')))
        };

        /* ---------- 1) 只读映射表：包内 id → 本机 id ---------- */
        var map = { teacher: {}, cls: {}, grade: {}, stu: {}, subject: {}, item: {}, citem: {}, round: {}, cround: {}, room: {}, stuNo: {}, teaNo: {} };
        var gm = gradeNameMap(data);
        var cm = clsNameMap(data);

        var lGradeName = {}, pGradeName = {};
        localGrades.forEach(function (g) { if (g && g.id != null) lGradeName[String(g.id)] = s(g.name); });
        asArr(data.GRADES).forEach(function (g) { if (g && g.id != null) pGradeName[String(g.id)] = s(g.name); });

        // 年级：按名称
        var lgByName = {};
        localGrades.forEach(function (g) { if (g && g.name) lgByName[s(g.name)] = g; });
        asArr(data.GRADES).forEach(function (g) {
            if (!g || g.id == null) return;
            var lg = lgByName[s(g.name)];
            if (lg) map.grade[String(g.id)] = lg.id;
        });

        // 班级：年级名 + 班名
        var lClassName = {}, lcByKey = {};
        localClasses.forEach(function (c) {
            if (!c) return;
            if (c.id != null) lClassName[String(c.id)] = s(c.name);
            var key = s(lGradeName[String(c.gradeId)]) + '|' + s(c.name);
            if (lcByKey[key] == null) lcByKey[key] = c.id;
        });
        asArr(data.CLASSES).forEach(function (c) {
            if (!c || c.id == null) return;
            var key = s(pGradeName[String(c.gradeId)]) + '|' + s(c.name);
            if (lcByKey[key] != null) map.cls[String(c.id)] = lcByKey[key];
        });

        // 学科：按名称
        var lSubByName = {};
        asArr(Store.getJSON(storeOf('SUBJECTS'))).forEach(function (x) { if (x && x.name && lSubByName[s(x.name)] == null) lSubByName[s(x.name)] = x.id; });
        asArr(data.SUBJECTS).forEach(function (x) {
            if (!x || x.id == null) return;
            if (lSubByName[s(x.name)] != null) map.subject[String(x.id)] = lSubByName[s(x.name)];
        });

        // 教师：工号（且姓名一致）→ 姓名（唯一）
        // 工号必须与姓名同时一致才认：不同子系统工号编号规则可能撞号，只按工号会把 A 的明细挂到 B 名下。
        var lTeaByNo = {}, lTeaByName = {}, lTeaName = {};
        localTea.forEach(function (t) {
            if (!t) return;
            var tnm = s(t.name).replace(/\s+/g, '');
            if (t.id != null) lTeaName[String(t.id)] = tnm;
            if (s(t.teacherNo)) lTeaByNo[s(t.teacherNo)] = t.id;
            if (tnm) {
                if (lTeaByName[tnm] === undefined) lTeaByName[tnm] = t.id;
                else if (lTeaByName[tnm] !== t.id) lTeaByName[tnm] = null;
            }
        });
        asArr(data.TEACHERS).forEach(function (t) {
            if (!t || t.id == null) return;
            var tnm = s(t.name).replace(/\s+/g, '');
            var lid;
            var byNo = s(t.teacherNo) ? lTeaByNo[s(t.teacherNo)] : null;
            if (byNo != null && (!tnm || lTeaName[String(byNo)] === tnm)) lid = byNo;
            else if (tnm && lTeaByName[tnm] != null) { lid = lTeaByName[tnm]; res.nameMatched++; }
            if (lid != null) map.teacher[String(t.id)] = lid;
        });

        // 学生：同 id(且姓名一致) → 姓名+出生日期 → 姓名+年级名+班级名 → 学号(且姓名一致)
        // 不能优先按学号匹配：各子系统名册来源不同，学号可能撞号（教务处名册出现过
        // 「何辉恒」的学号等于主系统「李加珍」的学号），只按学号会把 A 的成绩/考勤挂到 B 名下。
        var lStuByNo = {}, lStuByNb = {}, lStuByNm = {}, lStuName = {};
        localStu.forEach(function (x) {
            if (!x || x.id == null) return;
            var nm = s(x.name).replace(/\s+/g, '');
            lStuName[String(x.id)] = nm;
            if (s(x.studentNo)) {
                var pno = s(x.studentNo);
                if (lStuByNo[pno] === undefined) lStuByNo[pno] = { id: x.id, nm: nm };
                else if (lStuByNo[pno] && lStuByNo[pno].nm !== nm) lStuByNo[pno] = null;
            }
            if (nm && s(x.birthday)) {
                var bk = nm + '|' + s(x.birthday);
                if (lStuByNb[bk] === undefined) lStuByNb[bk] = x.id;
                else if (lStuByNb[bk] !== x.id) lStuByNb[bk] = null;
            }
            var nk = nm + '|' + s(lGradeName[String(x.gradeId)]) + '|' + s(lClassName[String(x.classId)]);
            if (nk !== '||') {
                if (lStuByNm[nk] === undefined) lStuByNm[nk] = x.id;
                else if (lStuByNm[nk] !== x.id) lStuByNm[nk] = null;
            }
        });
        // 包内同一匹配键也必须唯一，重名/同生日不猜
        var pNbCount = {}, pNmCount = {};
        asArr(data.STUDENTS).forEach(function (x) {
            if (!x) return;
            var nm = s(x.name).replace(/\s+/g, '');
            if (nm && s(x.birthday)) { var bk = nm + '|' + s(x.birthday); pNbCount[bk] = (pNbCount[bk] || 0) + 1; }
            var nk = nm + '|' + s(pGradeName[String(x.gradeId)]) + '|' + s((cm[String(x.classId)] || ''));
            if (nk !== '||') pNmCount[nk] = (pNmCount[nk] || 0) + 1;
        });
        var stuClaimed = {};
        asArr(data.STUDENTS).forEach(function (x) {
            if (!x || x.id == null) return;
            var nm = s(x.name).replace(/\s+/g, '');
            var lid = null;
            /* 1) 本机同 id 且姓名对得上 */
            if (stuIds[String(x.id)] && (!lStuName[String(x.id)] || !nm || lStuName[String(x.id)] === nm)) lid = x.id;
            /* 2) 姓名 + 出生日期（跨系统最稳定的身份键） */
            if (lid == null && nm && s(x.birthday)) {
                var bk2 = nm + '|' + s(x.birthday);
                if (pNbCount[bk2] === 1 && lStuByNb[bk2] != null) lid = lStuByNb[bk2];
            }
            /* 3) 姓名 + 年级名 + 班级名 */
            if (lid == null) {
                var nk2 = nm + '|' + s(pGradeName[String(x.gradeId)]) + '|' + s((cm[String(x.classId)] || ''));
                if (nk2 !== '||' && pNmCount[nk2] === 1 && lStuByNm[nk2] != null) lid = lStuByNm[nk2];
            }
            /* 4) 学号：本机该学号的学生姓名必须与包内一致 */
            if (lid == null && s(x.studentNo) && lStuByNo[s(x.studentNo)] && lStuByNo[s(x.studentNo)].nm === nm) {
                lid = lStuByNo[s(x.studentNo)].id;
            }
            if (lid == null) { res.nameAmbig++; return; }
            /* 两个包内学生不能同时映射到同一个本机学生（否则明细会互相覆盖丢条） */
            if (stuClaimed[String(lid)] != null && String(stuClaimed[String(lid)]) !== String(x.id)) { res.nameAmbig++; return; }
            stuClaimed[String(lid)] = x.id;
            if (String(lid) !== String(x.id)) res.nameMatched++;
            map.stu[String(x.id)] = lid;
        });
        res.unmappedStudents = asArr(data.STUDENTS).length - Object.keys(map.stu).length;

        // 考核项 / 考核轮次（scores / roundId 重映射用）
        (function () {
            function dim(specKey, slot) {
                var loc = asArr(Store.getJSON(storeOf(specKey)));
                var byId = {}, byK = {};
                loc.forEach(function (x) {
                    if (!x) return;
                    byId[String(x.id)] = x.id;
                    var kk = s(x.category) + '|' + s(x.name);
                    if (byK[kk] === undefined) byK[kk] = x.id; else if (byK[kk] !== x.id) byK[kk] = null;
                });
                asArr(data[specKey]).forEach(function (x) {
                    if (!x || x.id == null) return;
                    var lid = byId[String(x.id)];
                    if (lid == null) { var kk = s(x.category) + '|' + s(x.name); if (byK[kk] != null) lid = byK[kk]; }
                    if (lid != null) map[slot][String(x.id)] = lid;
                });
            }
            try { dim('TEACHER_EVAL_ITEMS', 'item'); } catch (e1) { }
            try { dim('CLASS_EVAL_ITEMS', 'citem'); } catch (e2) { }
            try {
                var loc = asArr(Store.getJSON(storeOf('TEACHER_EVAL_ROUNDS')));
                var byK = {};
                loc.forEach(function (x) { if (x) byK[s(x.term) + '|' + s(x.name)] = x.id; });
                asArr(data.TEACHER_EVAL_ROUNDS).forEach(function (x) {
                    if (!x || x.id == null) return;
                    var lid = byK[s(x.term) + '|' + s(x.name)];
                    if (lid != null) { map.round[String(x.id)] = lid; map.cround[String(x.id)] = lid; }
                });
            } catch (e3) { }
        })();

        /* 业务记录的人员引用是否都能挂到本机名册 */
        function refOk(k, r) {
            if (!r || typeof r !== 'object') return false;
            if (r.studentId && !stuIds[String(r.studentId)]) return false;
            if (r.ownerType === 'student' || !r.ownerType) {
                if (r.ownerId && !stuIds[String(r.ownerId)]) return false;
            } else if (r.ownerType === 'teacher') {
                if (r.ownerId && !teaIds[String(r.ownerId)]) return false;
            }
            if (r.teacherId && !teaIds[String(r.teacherId)]) return false;
            if (Array.isArray(r.studentIds) && r.studentIds.some(function (x) { return x && !stuIds[String(x)]; })) return false;
            if (Array.isArray(r.records)) {
                for (var i = 0; i < r.records.length; i++) {
                    var x = r.records[i];
                    if (x && x.studentId && !stuIds[String(x.studentId)]) return false;
                }
            }
            return true;
        }

        /* 名册/骨架/财务/他部门专属：一律不写。
           例外：办公室子系统负责维护「教职工名册」，办公室包的 TEACHERS 允许合并进主系统教师名册
           （只写教师名册；学生名册、年级、班级、学杂费、伙食费仍然一个都不写）。 */
        var officeDept = (dept === 'office');
        var SKIP_ALWAYS = { STUDENTS: 1, GRADES: 1, CLASSES: 1 };
        var isSuperPkg = (dept === 'cs');

        var undo = {};      // 存储键 → 导入前原始 JSON 字符串
        var officeTeachers = null;
        var backupSuspended = false;
        try {
            if (SJ.DataBackup && typeof SJ.DataBackup.suspendAutoBackup === 'function') {
                SJ.DataBackup.suspendAutoBackup();
                backupSuspended = true;
            }
        } catch (eB) { }

        function rollback() {
            Object.keys(undo).forEach(function (st) {
                try {
                    if (undo[st] === null || undo[st] === undefined) Store.remove(st);
                    else Store.setJSON(st, JSON.parse(undo[st]));
                } catch (eR) { }
            });
        }

        /* ---------- 2.5) 办公室包：教职工名册（主系统教师名册由办公室维护） ----------
           办公室子系统负责人事，其数据包里的 TEACHERS 是主系统教师名册的权威来源：
           按「工号 + 姓名」→「姓名（唯一）」→「同 id 且同姓名」对齐，已有的用包内字段更新（保留主系统 id），
           新入职的追加；不做删除（离职通过 resign 标记回写，主系统保留历史记录与引用）。
           学生名册 STUDENTS / 年级 / 班级 / 财务仍然一个都不写。 */
        var writeOfficeTeachers = function () {
            var incT = asArr(data.TEACHERS);
            if (!officeDept || !incT.length) return;
            var tCur = asArr(Store.getJSON(storeOf('TEACHERS'))).slice();
            var tById = {}, tByNoName = {}, tByName = {};
            tCur.forEach(function (x, i) {
                if (!x) return;
                if (x.id != null) tById[String(x.id)] = i;
                var xnm = s(x.name).replace(/\s+/g, '');
                var xno = s(x.teacherNo || x.empNo || '');
                if (xno && xnm) tByNoName[xno + '|' + xnm] = i;
                if (xnm) {
                    if (tByName[xnm] === undefined) tByName[xnm] = i;
                    else if (tByName[xnm] !== i) tByName[xnm] = -2;
                }
            });
            var tAdd = 0, tUpd = 0, tSame = 0, tSkip = 0;
            incT.forEach(function (raw) {
                if (!raw || typeof raw !== 'object') { tSkip++; return; }
                var nm = s(raw.name).replace(/\s+/g, '');
                if (!nm) { tSkip++; return; }
                var no = s(raw.teacherNo || raw.empNo || '');
                var pkgId = raw.id != null ? String(raw.id) : '';
                var ti = -1;
                if (no && tByNoName[no + '|' + nm] != null) ti = tByNoName[no + '|' + nm];
                if (ti < 0 && tByName[nm] != null && tByName[nm] >= 0) ti = tByName[nm];
                if (ti < 0 && pkgId && tById[pkgId] != null) {
                    var cand = tCur[tById[pkgId]];
                    if (cand && s(cand.name).replace(/\s+/g, '') === nm) ti = tById[pkgId];
                }
                if (ti >= 0 && tCur[ti]) {
                    var old = tCur[ti];
                    var merged = clone(old);
                    Object.keys(raw).forEach(function (f) {
                        if (f === 'id') return;
                        var v = raw[f];
                        if (v === undefined) return;
                        /* 包内空值不抹掉主系统已有内容（如电话、住址未填） */
                        if (v === '' || v === null) { if (merged[f] === undefined) merged[f] = v; return; }
                        merged[f] = v;
                    });
                    merged.id = old.id;
                    if (JSON.stringify(old) === JSON.stringify(merged)) tSame++;
                    else { tCur[ti] = merged; tUpd++; }
                    if (pkgId) map.teacher[pkgId] = old.id;
                } else {
                    var nr = clone(raw);
                    /* id 必须唯一：包内 id 已被本机另一位教师占用时重新生成，并同步映射给后续明细引用 */
                    if (nr.id == null || nr.id === '' || tById[String(nr.id)] != null) nr.id = genId('TEACHERS');
                    if (!nr.term && res.term) nr.term = res.term;
                    tCur.push(nr);
                    tById[String(nr.id)] = tCur.length - 1;
                    if (tByName[nm] === undefined) tByName[nm] = tCur.length - 1; else tByName[nm] = -2;
                    if (pkgId) map.teacher[pkgId] = nr.id;
                    tAdd++;
                }
            });
            if (tAdd || tUpd) {
                if (undo[storeOf('TEACHERS')] === undefined) undo[storeOf('TEACHERS')] = Store.get(storeOf('TEACHERS'));
                Store.setJSON(storeOf('TEACHERS'), tCur);
            }
            /* 重建 refOk 使用的教师集合：本次新入职的教师也能挂住宿、考勤、考核等明细 */
            teaIds = {};
            tCur.forEach(function (x) { if (x && x.id != null) teaIds[String(x.id)] = 1; });
            res.keys++;
            res.added += tAdd; res.updated += tUpd; res.same += tSame;
            officeTeachers = { before: localTea.length, after: tCur.length, added: tAdd, updated: tUpd, same: tSame, skipped: tSkip };
            res.officeTeachers = officeTeachers;
        };

        try {
            writeOfficeTeachers();
            var gm2 = gm;
            Object.keys(data).forEach(function (k) {
                if (SKIP_ALWAYS[k]) return;                 // 学生名册 / 年级 / 班级 永不写
                if (k === 'TEACHERS') return;               // 教师名册只由上面的办公室专项处理（其他部门到此直接跳过）
                if (financeKeyLocked(k)) return;            // 财务键 永不写
                if (!isSuperPkg && (k.indexOf('SUPERMARKET_') === 0 || k.indexOf('sj_supermarket_') === 0)) return;
                if (!acceptKey(k)) return;
                var inc = data[k];
                if (isEmpty(inc)) return;
                try {
                    var store = storeOf(k);
                    if (Array.isArray(inc)) {
                        /* 纯字符串数组（文档分类 sj_school_doc_cats_v1 等）：没有 id/对象可对齐，
                           按值去重合并；以前会被下面 typeof raw !== 'object' 全部丢掉并写成空表。 */
                        var allPrim = inc.length > 0 && inc.every(function (x) { return x === null || typeof x !== 'object'; });
                        if (allPrim) {
                            var primOut = overwrite ? [] : asArr(Store.getJSON(store)).slice();
                            var seenPrim = {};
                            primOut.forEach(function (x) { seenPrim[String(x)] = 1; });
                            var addPrim = 0;
                            if (overwrite) {
                                inc.forEach(function (x) { var sv = String(x == null ? '' : x); if (!sv) return; primOut.push(x); addPrim++; });
                            } else {
                                inc.forEach(function (x) {
                                    var sv = String(x == null ? '' : x);
                                    if (!sv || seenPrim[sv]) return;
                                    seenPrim[sv] = 1; primOut.push(x); addPrim++;
                                });
                            }
                            if (addPrim) {
                                if (undo[store] === undefined) undo[store] = Store.get(store);
                                Store.setJSON(store, primOut);
                                res.added += addPrim;
                            }
                            res.keys++;
                            return;
                        }
                        var list = overwrite ? [] : asArr(Store.getJSON(store));
                        var idx2 = buildIndex(list, k, gm2);
                        var kept = [];
                        inc.forEach(function (raw) {
                            if (!raw || typeof raw !== 'object') return;
                            var r = clone(raw);
                            remapRec(k, r, map);
                            if (!refOk(k, r)) { res.droppedRef++; return; }
                            kept.push(r);
                        });
                        kept.forEach(function (r) {
                            var i = overwrite ? -1 : findLocal(list, k, r, gm2, idx2);
                            if (i >= 0) {
                                r.id = list[i].id;
                                if (JSON.stringify(list[i]) === JSON.stringify(r)) res.same++;
                                else { list[i] = r; res.updated++; }
                            } else {
                                if (r.id === null || r.id === undefined) r.id = genId(k);
                                list.push(r);
                                var nk = natKey(k, r, gm2);
                                if (nk) idx2[nk] = list.length - 1;
                                res.added++;
                            }
                        });
                        if (undo[store] === undefined) undo[store] = Store.get(store);
                        Store.setJSON(store, list);
                    } else if (isObj(inc)) {
                        var localObj = Store.getJSON(store);
                        var incObj = clone(inc);
                        Object.keys(incObj).forEach(function (t) {
                            var arr = incObj[t];
                            if (Array.isArray(arr)) {
                                arr.forEach(function (r) { if (r && typeof r === 'object') remapRec(k, r, map); });
                                incObj[t] = arr.filter(function (r) { return r && typeof r === 'object' ? refOk(k, r) : true; });
                            }
                        });
                        var out = overwrite ? incObj : mergeObject(isObj(localObj) ? localObj : {}, incObj);
                        if (undo[store] === undefined) undo[store] = Store.get(store);
                        Store.setJSON(store, out);
                    } else {
                        if (undo[store] === undefined) undo[store] = Store.get(store);
                        Store.setJSON(store, inc);
                    }
                    res.keys++;
                } catch (e2) { res.failed.push(labelOf(k) + '（' + msg(e2) + '）'); }
            });

            /* ---------- 3) 导入后对账：名册 / 学杂费 / 伙食费 一丝都不能变 ---------- */
            var afterStu = asArr(Store.getJSON(storeOf('STUDENTS'))).length;
            var afterTea = asArr(Store.getJSON(storeOf('TEACHERS'))).length;
            var afterFee = _deptFeeTotal(Store.getJSON(storeOf('FEES')));
            var afterMeal = _deptFeeTotal(Store.getJSON(storeOf('MEAL_FEES')));
            res.guard = { studentsBefore: guard.stu, studentsAfter: afterStu, teachersBefore: guard.tea, teachersAfter: afterTea, feeBefore: guard.fee, feeAfter: afterFee, mealBefore: guard.meal, mealAfter: afterMeal };
            if (afterStu !== guard.stu || afterFee !== guard.fee || afterMeal !== guard.meal || (afterTea !== guard.tea && !officeDept)) {
                rollback();
                res.rolledBack = true;
                res.failed.push('导入校验未通过：名册或财务金额发生变化，已自动回滚本次导入（名册/财务不允许任何部门包改动）。');
            }
        } catch (eAll) {
            rollback();
            res.rolledBack = true;
            res.failed.push('导入异常，已回滚：' + msg(eAll));
        } finally {
            if (backupSuspended) { try { SJ.DataBackup.resumeAutoBackup(); } catch (eC) { } }
            /* 导入是一次完整操作：落一次带标记的自动备份快照并同步磁盘备份 */
            try { if (SJ.DataBackup && SJ.DataBackup.autoBackup) SJ.DataBackup.autoBackup(); } catch (eD) { }
            try { if (SJ.DataBackup && SJ.DataBackup.autoBackupToDisk) SJ.DataBackup.autoBackupToDisk(); } catch (eE) { }
        }
        return res;
    }

    /* ===== 合并导入的「权威快照对齐」 =====
       数据包是本部门业务的完整快照：包内某月没有收费记录，往往就是「不就餐」
       （类别标准 0 元，页面本就不生成记录、不产生应收）。只做新增/更新时，
       本机上一条旧的应收记录会一直留着，页面按它派生「应缴 150、尚欠 150」，
       与覆盖导入的结果不一致 —— 这正是「合并导入没识别出月份不就餐」的根因。
       合并落库前，把「包覆盖学期 + 包覆盖主体」范围内、包内不存在的本机明细删掉：
       其它学期、包未覆盖的人员、无学期字段的记录一律不动，避免误删本机独有数据。 */
    function snapTerm(t) { return String(t == null ? '' : t).replace(/\s+/g, '').replace(/学年度|学年/g, ''); }
    function snapKey(k, r, gm) {
        var nk = natKey(k, r, gm);
        if (!nk) return '';
        var p = nk.split('|');
        /* 带 term 的业务键，学期统一写在第 2 段；归一后比较，避免全称/短名写法差异 */
        if (p.length > 1 && r && r.term != null && String(r.term) !== '') p[1] = snapTerm(p[1]);
        return p.join('|');
    }
    function snapOwner(k, r) {
        switch (k) {
            case 'FEES': case 'MEAL_FEES': case 'MORAL_RECORDS': case 'DORM_STAY_V1':
                return s(r.studentId) || s(r.studentNo);
            case 'TEACHER_ATTENDANCE': case 'TEACHER_EVAL_RECORDS': case 'COURSES':
                return s(r.teacherId) || s(r.teacherNo);
            case 'PAYROLL': return s(r.empNo) || s(r.name);
            case 'CLASS_EVAL_RECORDS': return s(r.classId);
            default: return '';
        }
    }
    function alignSnapshot(k, list, inc, gm) {
        var out = { list: list, removed: 0 };
        if (!Array.isArray(list) || !Array.isArray(inc) || !inc.length) return out;
        var keys = {}, terms = {}, scope = {}, hasTerm = false;
        inc.forEach(function (r) {
            if (!r || typeof r !== 'object' || r.term == null || String(r.term) === '') return;
            hasTerm = true;
            var t = snapTerm(r.term);
            terms[t] = 1;
            var nk = snapKey(k, r, gm);
            if (nk) keys[nk] = 1;
            scope[t + '|' + snapOwner(k, r)] = 1;
        });
        if (!hasTerm || !Object.keys(keys).length) return out;
        var kept = [];
        list.forEach(function (r) {
            if (!r || typeof r !== 'object' || r.term == null || String(r.term) === '') { kept.push(r); return; }
            var t = snapTerm(r.term);
            if (!terms[t] || !scope[t + '|' + snapOwner(k, r)]) { kept.push(r); return; }
            var nk = snapKey(k, r, gm);
            if (!nk || keys[nk]) { kept.push(r); return; }
            out.removed++;
        });
        out.list = kept;
        return out;
    }

    function applyPackage(pkg, mode, opts) {
        /* 归属兜底：不是本系统的数据包，任何入口都不得写入本机数据 */
        var _blocked = blockReason(pkg);
        if (_blocked) {
            return { added: 0, updated: 0, same: 0, keys: 0, failed: [_blocked], blocked: true,
                dangling: 0, nameMatched: 0, nameAmbig: 0, reNo: 0, dropped: 0, term: '',
                cleanTeachers: 0, cleanStudents: 0, cleanCourses: 0, cleanById: 0, cleanRefs: 0, stuCount: 0, teaCount: 0 };
        }
        /* 主系统（校长汇总端）：非财务部门包一律走「业务数据白名单导入网关」，
           名册 / 年级 / 班级 / 学杂费 / 伙食费 / 收费标准 一个都不写；只有财务处包与主系统
           整机备份才继续走下面的权威导入（名册权威同步 + 财务权威落库）。 */
        if (DEPT === 'main') {
            var _dept0 = pkgDept(pkg);
            var _clicked = opts && opts.dept;
            /* 数据包标注的来源部门与用户点击的部门按钮不一致：拒绝，避免选错文件把整机备份
               或财务包当成业务包导入（反之亦然）。 */
            if (_clicked && _dept0 && _clicked !== _dept0) {
                return { added: 0, updated: 0, same: 0, keys: 0, blocked: true, rolledBack: false,
                    failed: ['数据包来源是「' + (DEPT_NAMES[_dept0] || _dept0) + '」，与所选的「' + (DEPT_NAMES[_clicked] || _clicked) + '」不一致，已拒绝导入。请点击对应部门的导入按钮。'],
                    dangling: 0, nameMatched: 0, nameAmbig: 0, reNo: 0, dropped: 0, term: '', stuCount: 0, teaCount: 0 };
            }
            if (_dept0 && _dept0 !== 'cwc' && _dept0 !== 'main') {
                return applyDeptPackage(pkg, mode, opts);
            }
            /* 旧包无 dept 标记：按点击的部门按钮兜底，非财务按钮一律走业务白名单网关 */
            if (!_dept0 && _clicked && _clicked !== 'cwc' && _clicked !== 'main') {
                return applyDeptPackage(pkg, mode, opts);
            }
        }
        var scoped = filterByTerm(pkg, !!(opts && opts.termOnly));
        pkg = scoped.pkg;

        var data = normalizeDataKeys(pkgData(pkg));
        /* [v49] 导入前本机自愈：把已存在的重复名册先收敛，
           否则「本机 53 条 + 包内 27 条」仍会留下 26 条多余记录。 */
        var _localClean = null;
        try {
            if (SJ.Identity && SJ.Identity.sanitizeLocal) {
                _localClean = SJ.Identity.sanitizeLocal();
            }
        } catch (eLc) { try { console.warn('[data-package] 本机自愈失败', eLc); } catch (e) {} }
        /* 学期名对齐到本系统口径（本系统一律短名「2026-2027第一学期」）：
           主系统反向导出的是全名「2026-2027学年第一学期」，不换算就会按「学期|名称」
           对齐失败，导入一次多出一整套年级/班级，页面按学期过滤还会重复显示。 */
        (function alignTerms() {
            var NT = function (t) {
                try { return (SJ.Utils && SJ.Utils.normalizeTerm) ? SJ.Utils.normalizeTerm(t) : t; } catch (e) { return t; }
            };
            Object.keys(data).forEach(function (k) {
                var v = data[k];
                if (Array.isArray(v)) {
                    v.forEach(function (r) {
                        if (!r || typeof r !== 'object' || !('term' in r)) return;
                        var oldT = String(r.term == null ? '' : r.term);
                        var newT = NT(oldT);
                        r.term = newT;
                        // 名称里嵌了学期的（考核轮次、值周周次等）跟着换，否则业务键对不上会多出一条
                        if (newT && oldT && newT !== oldT) {
                            Object.keys(r).forEach(function (f) {
                                if (f === 'term') return;
                                var sv = r[f];
                                if (typeof sv === 'string' && sv.indexOf(oldT) >= 0) r[f] = sv.split(oldT).join(newT);
                            });
                        }
                    });
                } else if (isObj(v)) {
                    var nv = {}, hit = false;
                    Object.keys(v).forEach(function (kk) { var nk = NT(kk); if (nk !== kk) hit = true; nv[nk] = v[kk]; });
                    if (hit) data[k] = nv;
                }
            });
        })();
        /* [v49] 包内智能净化：同一人换了工号/id/职务写法也认得出来，
           合并后把全部明细引用改写到保留记录，课程按业务键去重。 */
        var _pkgClean = null;
        try {
            if (SJ.Identity && SJ.Identity.sanitizeData) {
                _pkgClean = SJ.Identity.sanitizeData(data);
                if (_pkgClean.teachers || _pkgClean.students || _pkgClean.courses || _pkgClean.byId) {
                    try { console.info('[data-package] 导入净化：合并教职工 ' + _pkgClean.teachers +
                        ' 条、学生 ' + _pkgClean.students + ' 条，清理重复课程 ' + _pkgClean.courses +
                        ' 条、重复档案 ' + _pkgClean.byId + ' 条'); } catch (e) {}
                }
            }
        } catch (ePc) { try { console.warn('[data-package] 导入净化失败', ePc); } catch (e) {} }
        var overwrite = mode === 'overwrite';
        var lockFinance = financeLocked(pkg);
        var lockSuper = superLocked(pkg);
        var lockRoster = rosterLocked(pkg);

        /* 财务处包 / 主系统本机备份是名册与财务的唯一权威源。
           若本机已被旧版导入政教处等部门的名册污染（多出另一套 id 的学生、
           学号/备注被改写、收费页按名册自动建档产生孤儿收费），导入财务包时
           必须以包内学生 id 为准收敛名册并清理孤儿收费，否则「锁」只挡新增、
           不清旧账，金额仍然错乱。非财务包不会进入此分支（名册/财务锁已拦住）。 */
        (function reconcileFinanceRoster() {
            if (lockFinance || lockRoster) return;
            var inc = data.STUDENTS;
            if (!Array.isArray(inc) || !inc.length) return;
            var auth = Object.create(null);
            inc.forEach(function (r) { if (r && r.id != null) auth[String(r.id)] = 1; });
            var stuStore = storeOf('STUDENTS');
            var cur = asArr(Store.getJSON(stuStore));
            var kept = cur.filter(function (r) { return r && r.id != null && auth[String(r.id)]; });
            var removed = cur.length - kept.length;
            if (removed) {
                Store.setJSON(stuStore, kept);
                try { console.info('[data-package] 财务名册权威收敛：移除非财务学生', removed, '条'); } catch (e) {}
            }
            ['FEES', 'MEAL_FEES'].forEach(function (k) {
                var st = storeOf(k);
                var list = asArr(Store.getJSON(st));
                var next = list.filter(function (r) { return !r || !r.studentId || auth[String(r.studentId)]; });
                if (next.length !== list.length) Store.setJSON(st, next);
            });
        })();
        var res = { added: 0, updated: 0, same: 0, keys: 0, failed: [], dangling: 0,
            nameMatched: 0, nameAmbig: 0, reNo: 0,
            dropped: scoped.dropped, term: scoped.term };
        /* [v49] 把系统自动做的去重写进结果，让用户看得见、可核对 */
        var _c = _pkgClean || {}, _lc = _localClean || {};
        res.cleanTeachers = (_c.teachers || 0) + (_lc.teachers || 0);
        res.cleanStudents = (_c.students || 0) + (_lc.students || 0);
        res.cleanCourses = (_c.courses || 0) + (_lc.courses || 0);
        res.cleanById = (_c.byId || 0) + (_lc.byId || 0);
        res.cleanRefs = (_c.refs || 0) + (_lc.refs || 0);
        var map = { teacher: {}, cls: {}, grade: {}, stu: {}, subject: {}, item: {}, citem: {}, round: {}, room: {}, stuNo: {}, teaNo: {} };
        var gm = gradeNameMap(data);

        /* 明细自带「学号 / 工号」→ 本机人员的索引。名册被清空重建后内部 id 全变，
           只靠 id 映射接不回来；有学号就能把明细重新接到同一个人身上。 */
        (function buildNoIndex() {
            asArr(Store.getJSON(storeOf('STUDENTS'))).forEach(function (r) {
                var no = s(r && r.studentNo);
                if (no && map.stuNo[no] == null) map.stuNo[no] = r.id;
            });
            asArr(Store.getJSON(storeOf('TEACHERS'))).forEach(function (r) {
                var no = s(r && r.teacherNo);
                if (no && map.teaNo[no] == null) map.teaNo[no] = r.id;
            });
        })();
        var cm = clsNameMap(data);

        /* 1) 依赖数据：只补空字段，永远不覆盖本机已有内容 */
        DEP_ORDER.forEach(function (k) {
            if (lockRoster && rosterKeyLocked(k)) return;
            var inc = data[k];
            if (!Array.isArray(inc) || !inc.length) return;
            try {
                var store = storeOf(k);
                var local = Store.getJSON(store);
                var cur = asArr(local);
                var idx = buildIndex(cur, k, gm);
                var fbi = fbIndex(cur, k, cm, gm);
                var claimed = {};
                inc.forEach(function (r) {
                    if (!r) return;
                    remapRec(k, r, map);
                    var i = findLocal(cur, k, r, gm, idx);
                    if (i < 0) {
                        /* 学号对不上：按「姓名 + 班级」兜底，两边都唯一才认 */
                        var fk = fbKey(k, r, cm, gm);
                        var cand = fk ? (fbi[fk] || []) : [];
                        var pick = -1;
                        for (var ci = 0; ci < cand.length; ci++) {
                            if (!claimed[cand[ci]]) { pick = cand[ci]; break; }
                        }
                        if (pick >= 0 && cand.length === 1) {
                            i = pick;
                            res.nameMatched++;
                            /* 采纳包内学号/工号：下次导入就能按编号对齐，不再反复走兜底 */
                            var noF = (k === 'STUDENTS') ? 'studentNo' : 'teacherNo';
                            var noV = r[noF];
                            if (noV && String(cur[i][noF] || '') !== String(noV)) {
                                cur[i][noF] = noV;
                                res.reNo++;
                            }
                        } else if (cand.length > 1) {
                            res.nameAmbig++;
                        }
                    }
                    if (i >= 0) {
                        claimed[i] = 1;
                        reg(k, r.id, cur[i].id, map);
                        /* 非财务包在覆盖模式下也不得改写本机年级/班级骨架：
                           年级 id 或名称被改会让 FEE_STD[学期][gradeId] 对不上号。 */
                        var depOverwrite = overwrite && !(lockFinance && skeletonKeyLocked(k));
                        /* 财务包导入名册属权威同步：即使用合并模式也要以包内学号/备注/
                           住校状态覆盖旧值，纠正此前被其它部门名册改写的字段。 */
                        var rosterAuthoritative = !lockFinance && !lockRoster && rosterKeyLocked(k);
                        var fieldMerge = (rosterAuthoritative || depOverwrite) ? overwriteFields : fillEmpty;
                        if (fieldMerge(cur[i], r)) res.updated++; else res.same++;
                    } else {
                        var nr = clone(r);
                        if (nr.id === null || nr.id === undefined) nr.id = genId(k);
                        cur.push(nr);
                        reg(k, r.id, nr.id, map);
                        var nk = natKey(k, nr, gm);
                        if (nk) idx[nk] = cur.length - 1;
                        res.added++;
                    }
                });
                /* 落库前按 id 兜底去重：导入是按业务键（工号/学期+年级+班名）合并的，
                   数据包内若把同一条记录重复追加两遍（id 相同），合并时都命中同一条本机记录，
                   但 cur 数组里的多余副本不会被删除，班级/教师就会成倍出现。
                   这里统一去掉 id 相同的多余副本，保证任何来源的数据包都不会制造重复。 */
                var _idSeen = Object.create(null), _idKept = [], _idDropped = 0;
                cur.forEach(function (_r) {
                    if (_r && _r.id != null) {
                        var _ik = 'id:' + _r.id;
                        if (_idSeen[_ik]) { _idDropped++; return; }
                        _idSeen[_ik] = 1;
                    }
                    _idKept.push(_r);
                });
                if (_idDropped) {
                    cur = _idKept;
                    try { console.info('[data-package] ' + k + ' 去除重复记录', _idDropped, '条'); } catch (e) {}
                }
                Store.setJSON(store, cur);
                res.keys++;
            } catch (e) { res.failed.push(labelOf(k) + '（' + msg(e) + '）'); }
        });

        /* 1.5) 第一次：迁移本机原有（上一次导入/旧数据留下的）标准表年级 id 键 */
        remapSettingMapKeys(map, !lockFinance);

        /* 2) 业务数据 */
        Object.keys(data).forEach(function (k) {
            if (DEP_ORDER.indexOf(k) >= 0) return;
            if (lockFinance && financeKeyLocked(k)) return;
            if (lockSuper && superKeyLocked(k)) return;
            if (lockRoster && rosterKeyLocked(k)) return;
            if (!acceptKey(k)) return;
            var inc = data[k];
            if (isEmpty(inc)) return;
            try {
                var store = storeOf(k);
                if (Array.isArray(inc)) {
                    var skelProtect = lockFinance && skeletonKeyLocked(k);
                    var list = (overwrite && !skelProtect) ? [] : asArr(Store.getJSON(store));
                    /* 纯字符串数组（文档分类等）没有 id，按值去重合并；
                       原来会走下面的按 id 分支，报「Cannot create property 'id' on string」。 */
                    if (inc.length && typeof inc[0] === 'string') {
                        var seenS = {};
                        list.forEach(function (x) { seenS[String(x)] = 1; });
                        var addS = 0;
                        inc.forEach(function (x) {
                            var sv = String(x == null ? '' : x);
                            if (!sv || seenS[sv]) return;
                            seenS[sv] = 1; list.push(x); addS++;
                        });
                        if (addS) res.added += addS; else res.same += inc.length;
                        Store.setJSON(store, list);
                        res.keys++;
                        return;
                    }
                    var idx2 = buildIndex(list, k, gm);
                    inc.forEach(function (r) {
                        if (!r) return;
                        remapRec(k, r, map);
                        var i = (overwrite && !skelProtect) ? -1 : findLocal(list, k, r, gm, idx2);
                        if (i >= 0) {
                            r.id = list[i].id;
                            var merged = (k === 'FEES' || k === 'MEAL_FEES') ? mergeProtectedRecord(k, list[i], r) : r;
                            if (JSON.stringify(list[i]) === JSON.stringify(merged)) res.same++;
                            else { list[i] = merged; res.updated++; }
                        } else {
                            var nr = clone(r);
                            if (nr.id === null || nr.id === undefined) nr.id = genId(k);
                            list.push(nr);
                            var nk = natKey(k, nr, gm);
                            if (nk) idx2[nk] = list.length - 1;
                            res.added++;
                        }
                    });
                    /* 合并模式：包内没有的月份明细要同步清除（如「不就餐」月份）。
                       覆盖模式本来就是整表替换，不需要这一步。 */
                    if (!overwrite) {
                        var _snap = alignSnapshot(k, list, inc, gm);
                        if (_snap.removed) {
                            list = _snap.list;
                            res.removed = (res.removed || 0) + _snap.removed;
                            try { console.info('[data-package] ' + k + ' 按包内快照清除失效明细 ' + _snap.removed + ' 条'); } catch (e) {}
                        }
                    }
                    Store.setJSON(store, list);
                } else if (isObj(inc)) {
                    /* 学期嵌套表（台账等）：逐学期按 id 合并；覆盖模式整键替换 */
                    Object.keys(inc).forEach(function (t) {
                        var arr = inc[t];
                        if (Array.isArray(arr)) arr.forEach(function (r) { if (r) remapRec(k, r, map); });
                    });
                    var localObj = Store.getJSON(store);
                    var out = overwrite ? clone(inc) : mergeObject(isObj(localObj) ? localObj : {}, inc);
                    if (!overwrite && JSON.stringify(out) === JSON.stringify(localObj)) res.same += countOf(inc);
                    else res.updated += countOf(inc);
                    Store.setJSON(store, out);
                } else {
                    Store.setJSON(store, inc);
                    res.updated++;
                }
                res.keys++;
            } catch (e2) { res.failed.push(labelOf(k) + '（' + msg(e2) + '）'); }
        });

        /* 2.1) 第二次：包内标准表在第 2 步才落库，第一次 remap 时还没进来；
           合并完成后再按同一份 id 映射迁移一次，让标准跟着本机年级 id 走。 */
        remapSettingMapKeys(map, !lockFinance);

        /* 3) 德育记录日期形态规范化（兼容字符串/空串/数组三种历史形态） */
        try { normalizeMoralDates(); } catch (e3) { }

        /* 4) 引用完整性检查：逐数据集统计挂不上人员的明细条数。
           只说一个总数，看不出是德育还是床位，也判断不了该不该清。 */
        try {
            var stuIds = {}, teaIds = {};
            asArr(Store.getJSON(storeOf('STUDENTS'))).forEach(function (x) { if (x && x.id != null) stuIds[String(x.id)] = 1; });
            asArr(Store.getJSON(storeOf('TEACHERS'))).forEach(function (x) { if (x && x.id != null) teaIds[String(x.id)] = 1; });
            res.stuCount = Object.keys(stuIds).length;
            res.teaCount = Object.keys(teaIds).length;
            var by = {};
            ORPHAN_SPEC.forEach(function (sp) {
                var v = Store.getJSON(storeOf(sp.k));
                if (!Array.isArray(v)) return;
                var ids = (sp.by === 'tea') ? teaIds : stuIds;
                var f = (sp.by === 'tea') ? 'teacherId' : 'studentId';
                var bad = 0;
                v.forEach(function (r) {
                    if (!r) return;
                    if (r[f] && !ids[String(r[f])]) bad++;
                    if (sp.nest && Array.isArray(r[sp.nest])) {
                        r[sp.nest].forEach(function (x) { if (x && x.studentId && !stuIds[String(x.studentId)]) bad++; });
                    }
                });
                if (bad) { by[sp.k] = bad; res.dangling += bad; }
            });
            res.danglingBy = by;
        } catch (e4) { }

        return res;
    }

    function normalizeMoralDates() {
        var recs = asArr(Store.getJSON(storeOf('MORAL_RECORDS')));
        if (!recs.length) return;
        var dh = {};
        asArr(Store.getJSON(storeOf('DISCIPLINE_HANDLINGS'))).forEach(function (h) {
            if (!h || !h.studentId || !h.violationDate) return;
            var mo = parseInt(String(h.violationDate).slice(5, 7), 10) || 0;
            var dk = String(h.studentId) + '|' + mo;
            if (!dh[dk] || String(h.violationDate) > dh[dk]) dh[dk] = String(h.violationDate);
        });
        var changed = false;
        recs.forEach(function (r) {
            if (!r) return;
            var fb = dh[String(r.studentId) + '|' + (parseInt(r.month, 10) || 0)] || '';
            ['deductions', 'additions'].forEach(function (f) {
                (r[f] || []).forEach(function (it) {
                    if (!it) return;
                    var ds = it.dates;
                    if (typeof ds === 'string') ds = ds ? [ds] : [];
                    if (!Array.isArray(ds)) ds = [];
                    ds = ds.filter(function (x) { return !!x; });
                    var n = parseInt(it.count, 10) || 1;
                    if (fb) { while (ds.length < n) ds.push(fb); }
                    var wasArray = Array.isArray(it.dates);
                    if (!wasArray || JSON.stringify(ds) !== JSON.stringify(it.dates)) { it.dates = ds; changed = true; }
                });
            });
        });
        if (changed) Store.setJSON(storeOf('MORAL_RECORDS'), recs);
    }

    /* ================= 保存文件 ================= */

    function fileName(prefix) {
        var d = new Date();
        var stamp = d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2);
        return APP_NAME + '_' + prefix + '_' + stamp + '.json';
    }

    function saveText(text, name, cb) {
        var B = global.NativeBridge;
        /* 桌面版：直接写入数据中心\当前学期\数据包，不弹任何另存为窗口 */
        if (B && typeof B.savePackage === 'function') {
            try {
                var bufP = new TextEncoder().encode(text);
                B.savePackage(name, bufP.buffer).then(function (r) {
                    if (r && r.ok && r.path) cb({ ok: true, name: name, path: r.path });
                    else cb({ ok: false, msg: (r && r.msg) || '写入文件失败' });
                }).catch(function (e) {
                    try {
                        var blob0 = new Blob([text], { type: 'application/json' });
                        var a0 = document.createElement('a');
                        a0.href = URL.createObjectURL(blob0);
                        a0.download = name;
                        document.body.appendChild(a0); a0.click();
                        setTimeout(function () { URL.revokeObjectURL(a0.href); a0.remove(); }, 1500);
                        cb({ ok: true, name: name });
                    } catch (e3) { cb({ ok: false, msg: msg(e3) }); }
                });
                return;
            } catch (e) { /* 落到下面的旧通道 */ }
        }
        // 桌面版：默认存到 数据中心\当前学期\数据包\，对话框里可改到 U 盘 / 桌面，
        // 保存后拿到真实路径，交给「导出完成」弹窗显示位置并可一键打开文件夹。
        if (B && typeof B.saveFileAs === 'function') {
            try {
                var buf0 = new TextEncoder().encode(text);
                B.saveFileAs(name, buf0.buffer, '数据包').then(function (r) {
                    if (r && r.ok && r.path) cb({ ok: true, name: name, path: r.path });
                    else if (r && r.canceled) cb({ ok: false, canceled: true });
                    else cb({ ok: false, msg: (r && r.msg) || '写入文件失败' });
                }).catch(function (e) { cb({ ok: false, msg: msg(e) }); });
                return;
            } catch (e) { /* 落到下面的旧通道 */ }
        }
        if (B && typeof B.saveFile === 'function') {
            try {
                var buf = new TextEncoder().encode(text);
                B.saveFile(name, buf.buffer).then(function (ok) {
                    cb(ok ? { ok: true, name: name } : { ok: false, canceled: true });
                }).catch(function (e) { cb({ ok: false, msg: msg(e) }); });
                return;
            } catch (e) { /* 落到浏览器下载 */ }
        }
        try {
            var blob = new Blob([text], { type: 'application/json' });
            var a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = name;
            document.body.appendChild(a); a.click();
            setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
            cb({ ok: true, name: name });
        } catch (e2) { cb({ ok: false, msg: msg(e2) }); }
    }

    /* 清理孤儿明细：删掉引用了「本机不存在的人员」的记录，只动这些，其余数据不碰。
       名册为空时拒绝执行——那说明名册还没导入，清了会把正常数据当孤儿删掉。 */
    /* 明细里有没有钱：换电脑 / 重新导入后人员 id 会变，这类记录绝不能因为「挂不上人」被删掉。 */
    function recHasMoney(r) {
        if (!r || typeof r !== 'object') return false;
        var it = r.items;
        if (it && typeof it === 'object') {
            var keys = Object.keys(it);
            for (var i = 0; i < keys.length; i++) {
                var c = it[keys[i]] || {};
                if ((Number(c.paid) || 0) > 0 || (Number(c.amount) || 0) > 0) return true;
            }
        }
        var nums = ['amount', 'paid', 'paidAmount', 'netPay', 'total', 'money', 'fee', 'salary', 'sum'];
        for (var j = 0; j < nums.length; j++) { if ((Number(r[nums[j]]) || 0) > 0) return true; }
        return false;
    }

    function cleanOrphans() {
        var stuIds = {}, teaIds = {};
        asArr(Store.getJSON(storeOf('STUDENTS'))).forEach(function (x) { if (x && x.id != null) stuIds[String(x.id)] = 1; });
        asArr(Store.getJSON(storeOf('TEACHERS'))).forEach(function (x) { if (x && x.id != null) teaIds[String(x.id)] = 1; });
        if (!Object.keys(stuIds).length && !Object.keys(teaIds).length) {
            return { ok: false, msg: '名册为空，请先导入学生 / 教职工名册再清理。' };
        }
        var out = { ok: true, removed: 0, by: {} };
        ORPHAN_SPEC.forEach(function (sp) {
            var v = Store.getJSON(storeOf(sp.k));
            if (!Array.isArray(v) || !v.length) return;
            var ids = (sp.by === 'tea') ? teaIds : stuIds;
            var f = (sp.by === 'tea') ? 'teacherId' : 'studentId';
            var kept = [], rm = 0;
            v.forEach(function (r) {
                if (!r) return;
                if (r[f] && !ids[String(r[f])] && !recHasMoney(r)) { rm++; return; }
                if (sp.nest && Array.isArray(r[sp.nest])) {
                    var sub = [], bad = 0;
                    r[sp.nest].forEach(function (x) {
                        if (x && x.studentId && !stuIds[String(x.studentId)]) { bad++; return; }
                        sub.push(x);
                    });
                    if (bad) { r[sp.nest] = sub; rm += bad; }
                }
                kept.push(r);
            });
            if (rm) { Store.setJSON(storeOf(sp.k), kept); out.by[sp.k] = rm; out.removed += rm; }
        });
        return out;
    }

    /* ================= 界面 ================= */

    var CSS_ID = 'dpCss';

    function ensureCss() {
        if (document.getElementById(CSS_ID)) return;
        var css = [
            '#acctMask .acct-box{background:var(--ds-bg-elev-2,#f7f8fa);color:var(--ds-text,#1f1f1f);}',
            '#acctMask .acct-group{background:var(--ds-bg-elev-1,#fff);border-color:var(--ds-line,#eef0f3);}',
            '#acctMask .acct-item{background:var(--ds-bg-elev-1,#fff);border-bottom-color:var(--ds-line,#f2f3f5);}',
            '#acctMask .acct-item:hover{background:var(--ds-bg-hover,#f8fafc);}',
            '#acctMask .acct-item-name{color:var(--ds-text,#1f1f1f);}',
            '#acctMask .acct-item-desc,#acctMask .acct-group-title{color:var(--ds-text-3,#8c8c8c);}',
            '#acctMask .acct-item-ico{background:color-mix(in srgb,var(--ds-accent,#1677ff) 12%,transparent);color:var(--ds-accent-text,#1677ff);}',
            '#acctMask .acct-subheader h4{color:var(--ds-text,#1f1f1f);}',
            '#acctMask .acct-input{background:var(--ds-bg-elev-1,#fff);border-color:var(--ds-line-2,#d9d9d9);color:var(--ds-text,#1f1f1f);}',
            '#acctMask .acct-back{color:var(--ds-text-2,#595959);}',
            '#acctMask .acct-back:hover{background:var(--ds-bg-hover,#ececf0);}',
            '#acctMask .acct-toast{background:var(--ds-bg-elev-1,#fff);color:var(--ds-text,#1f1f1f);}',

            '.dp{padding-bottom:6px;}',
            '.dp-modal-mask{position:fixed;inset:0;z-index:20000;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(0,0,0,.45);}',
            '.dp-modal-box{width:min(700px,96vw);max-height:94vh;overflow-y:auto;border-radius:16px;padding:2px 18px 18px;',
            '  background:var(--ds-bg-elev-2,#f7f8fa);color:var(--ds-text,#1f1f1f);border:1px solid var(--ds-line,#e8ecf2);',
            '  box-shadow:0 18px 60px rgba(0,0,0,.35);font-family:inherit;}',
            '.dp-modal-box .dp-sub{padding-top:10px;}',
            '.dp-modal-box .dp-list{max-height:260px;}',
            '.dp-sub{display:flex;align-items:center;gap:6px;padding:12px 0 4px;}',
            '.dp-sub h4{margin:0;font-size:15px;font-weight:600;color:var(--ds-text,#1f1f1f);}',
            '.dp-hero{display:flex;align-items:center;gap:12px;margin-top:12px;padding:14px;border-radius:12px;',
            '  background:linear-gradient(135deg,color-mix(in srgb,var(--ds-accent,#1e3c72) 16%,transparent),transparent);',
            '  border:1px solid var(--ds-line,#e8ecf2);}',
            '.dp-hero i{width:42px;height:42px;display:grid;place-items:center;border-radius:12px;font-size:20px;',
            '  background:var(--ds-bg-elev-1,#fff);color:var(--ds-accent-text,#2f6fbb);}',
            '.dp-hero b{display:block;font-size:14px;color:var(--ds-text,#1f1f1f);}',
            '.dp-hero span{display:block;margin-top:3px;font-size:12px;color:var(--ds-text-3,#8c8c8c);}',
            '.dp-kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:10px;}',
            '.dp-kpi{padding:10px;border-radius:10px;background:var(--ds-bg-elev-1,#fff);border:1px solid var(--ds-line,#eef0f3);text-align:center;}',
            '.dp-kpi b{display:block;font-size:17px;line-height:1.2;color:var(--ds-text,#1f1f1f);}',
            '.dp-kpi span{display:block;margin-top:2px;font-size:11px;color:var(--ds-text-3,#8c8c8c);}',
            '.dp-title{margin:16px 8px 6px;font-size:12px;font-weight:600;color:var(--ds-text-3,#8c8c8c);letter-spacing:.4px;}',
            '.dp-list{max-height:232px;overflow:auto;border:1px solid var(--ds-line,#eef0f3);border-radius:10px;background:var(--ds-bg-elev-1,#fff);}',
            '.dp-row{display:flex;align-items:center;gap:10px;padding:9px 12px;border-bottom:1px solid var(--ds-divider,#f4f5f7);font-size:13px;}',
            '.dp-row:last-child{border-bottom:0;}',
            '.dp-row i{color:var(--ds-accent-text,#2f6fbb);font-size:14px;width:16px;text-align:center;}',
            '.dp-row .dp-name{flex:1;min-width:0;color:var(--ds-text,#1f1f1f);}',
            '.dp-row .dp-count{color:var(--ds-text-3,#8c8c8c);font-size:12px;white-space:nowrap;}',
            '.dp-row .dp-delta{font-size:11px;white-space:nowrap;}',
            '.dp-up{color:var(--ds-ok,#52c41a);}',
            '.dp-add{color:var(--ds-accent-text,#1677ff);}',
            '.dp-nm{color:var(--ds-warn,#faad14);font-weight:600;}',
            '.dp-note{margin-top:10px;padding:10px 12px;border-radius:8px;font-size:12px;line-height:1.7;',
            '  background:var(--ds-bg-sunken,#f5f7fa);color:var(--ds-text-2,#595959);border:1px solid var(--ds-line,#eef0f3);}',
            '.dp-warn{margin-top:10px;padding:10px 12px;border-radius:8px;font-size:12px;line-height:1.7;',
            '  background:color-mix(in srgb,var(--ds-warn,#faad14) 12%,transparent);color:var(--ds-text,#7a5200);}',
            '.dp-actions{display:flex;gap:10px;margin-top:14px;}',
            '.dp-btn{flex:1;height:40px;border-radius:8px;border:1px solid transparent;font-size:14px;font-weight:500;cursor:pointer;font-family:inherit;}',
            '.dp-btn.primary{background:var(--ds-accent,#1677ff);color:var(--ds-accent-ink,#fff);}',
            '.dp-btn.primary:hover{filter:brightness(1.06);}',
            '.dp-btn.primary:disabled{opacity:.55;cursor:not-allowed;}',
            '.dp-btn.ghost{background:var(--ds-bg-elev-3,#eef0f3);color:var(--ds-text-2,#595959);}',
            '.dp-msg{margin-top:10px;font-size:12px;line-height:1.6;display:none;}',
            '.dp-msg.show{display:block;}',
            '.dp-msg.ok{color:var(--ds-ok,#3f9c35);}',
            '.dp-msg.err{color:var(--ds-danger,#ff4d4f);}',
            '.dp-drop{display:flex;flex-direction:column;align-items:center;gap:6px;margin-top:14px;padding:26px 16px;',
            '  border:1px dashed var(--ds-line-2,#cfd8e3);border-radius:12px;background:var(--ds-bg-elev-1,#fff);cursor:pointer;text-align:center;}',
            '.dp-drop:hover{border-color:var(--ds-accent,#1677ff);}',
            '.dp-drop i{font-size:26px;color:var(--ds-accent-text,#1677ff);}',
            '.dp-drop b{font-size:14px;color:var(--ds-text,#1f1f1f);}',
            '.dp-drop span{font-size:12px;color:var(--ds-text-3,#8c8c8c);line-height:1.6;}',
            '.dp-file{display:flex;align-items:center;gap:10px;margin-top:12px;padding:12px;border-radius:10px;',
            '  background:var(--ds-bg-elev-1,#fff);border:1px solid var(--ds-line,#eef0f3);}',
            '.dp-file i{font-size:20px;color:var(--ds-accent-text,#1677ff);}',
            '.dp-file b{display:block;font-size:13px;color:var(--ds-text,#1f1f1f);word-break:break-all;}',
            '.dp-file span{display:block;margin-top:2px;font-size:11px;color:var(--ds-text-3,#8c8c8c);}',
            '.dp-term{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:12px;padding:9px 12px;border-radius:9px;',
            '  background:var(--ds-bg-sunken,#f5f7fa);border:1px solid var(--ds-line,#eef0f3);font-size:12px;color:var(--ds-text-2,#595959);}',
            '.dp-term label{display:flex;align-items:center;gap:7px;cursor:pointer;font-weight:600;color:var(--ds-text,#1f1f1f);}',
            '.dp-term span{font-size:11px;color:var(--ds-text-3,#8c8c8c);}',
            '.dp-modes{display:flex;gap:8px;margin-top:10px;}',
            '.dp-mode{flex:1;display:flex;gap:8px;align-items:flex-start;padding:10px;border-radius:9px;cursor:pointer;',
            '  border:1px solid var(--ds-line,#e8ecf2);background:var(--ds-bg-elev-1,#fff);}',
            '.dp-mode input{margin-top:2px;}',
            '.dp-mode b{display:block;font-size:12px;color:var(--ds-text,#1f1f1f);}',
            '.dp-mode span{display:block;margin-top:2px;font-size:10px;line-height:1.5;color:var(--ds-text-3,#8c8c8c);}',
            '.dp-result{text-align:center;padding:18px 8px 4px;}',
            '.dp-result i{font-size:36px;color:var(--ds-ok,#3f9c35);}',
            '.dp-result h5{margin:8px 0 4px;font-size:16px;color:var(--ds-text,#1f1f1f);}',
            '.dp-result p{margin:0;font-size:12px;color:var(--ds-text-3,#8c8c8c);line-height:1.8;}'
        ].join('');
        var st = document.createElement('style');
        st.id = CSS_ID;
        st.textContent = css;
        document.head.appendChild(st);
    }

    function heroHtml(title, sub, icon) {
        return '<div class="dp-hero"><i class="bi ' + icon + '"></i><div><b>' + esc(title) + '</b><span>' + esc(sub) + '</span></div></div>';
    }

    function backHtml(title) {
        return '<div class="dp-sub"><button type="button" class="acct-back" data-dp="back" aria-label="返回"><i class="bi bi-chevron-left"></i></button><h4>' + esc(title) + '</h4></div>';
    }

    /* ---- 导出面板 ---- */
    function renderExport(host) {
        ensureCss();
        var c = collect();
        var total = 0;
        c.rows.forEach(function (r) { total += r.count; });
        var term = (SJ.Utils && SJ.Utils.getCurrentTerm) ? SJ.Utils.getCurrentTerm() : '';
        var deps = c.rows.filter(function (r) { return r.dep; });
        var biz = c.rows.filter(function (r) { return !r.dep; });

        function rowsHtml(list) {
            return list.map(function (r) {
                var unit = r.kind === 'terms' ? ' 个学期' : (r.kind === 'setting' ? ' 份' : ' 条');
                return '<div class="dp-row"><i class="bi ' + r.icon + '"></i>' +
                    '<span class="dp-name">' + esc(r.label) + '</span>' +
                    '<span class="dp-count">' + fmtNum(r.count) + unit + '</span></div>';
            }).join('');
        }

        host.innerHTML = backHtml('导出数据包') +
            heroHtml('主系统数据包 · .json', '当前学期：' + (fmtTerm(term) || '未设置'), 'bi-box-seam') +
            '<div class="dp-kpis">' +
              '<div class="dp-kpi"><b>' + fmtNum(c.rows.length) + '</b><span>数据集</span></div>' +
              '<div class="dp-kpi"><b>' + fmtNum(total) + '</b><span>记录</span></div>' +
              '<div class="dp-kpi"><b>' + fmtNum(statsOf(c.data).students) + '</b><span>学生</span></div>' +
            '</div>' +
            (biz.length ? '<div class="dp-title">业务数据</div><div class="dp-list" style="max-height:205px;">' + rowsHtml(biz) + '</div>' : '') +
            (deps.length ? '<div class="dp-title">基础数据（用于对齐班级 / 学生 / 教师）</div><div class="dp-list" style="max-height:164px;">' + rowsHtml(deps) + '</div>' : '') +
            (c.rows.length ? '' : '<div class="dp-note">当前系统还没有可导出的数据，请先录入后再导出。</div>') +
            '<div class="dp-note">导出后直接存到「数据中心 \\ 当前学期 \\ 数据包」，不弹另存为窗口；导出完成后在「导出完成」窗口可一键打开所在文件夹。该文件可在本系统「账户 → 导入数据包」中用于换机迁移或恢复；账号、密码与登录状态不会写入数据包</div>' +
            '<div class="dp-actions">' +
              '<button type="button" class="dp-btn ghost" data-dp="back">返回</button>' +
              '<button type="button" class="dp-btn primary" data-dp="doExport"' + (c.rows.length ? '' : ' disabled') + '>导出数据包</button>' +
            '</div>' +
            '<div class="dp-msg" id="dpExpMsg"></div>';

        var msgEl = host.querySelector('#dpExpMsg');
        var btn = host.querySelector('[data-dp="doExport"]');
        function say(text, type) {
            msgEl.className = 'dp-msg show ' + (type || '');
            msgEl.textContent = text;
        }
        if (btn) btn.addEventListener('click', function () {
            var pkg = buildPackage();
            if (!pkg.counts.datasets) { say('没有可导出的数据。', 'err'); return; }
            btn.disabled = true;
            var old = btn.textContent;
            btn.textContent = '正在导出…';
            var name = fileName('数据包');
            saveText(JSON.stringify(pkg, null, 2), name, function (r) {
                btn.disabled = false;
                btn.textContent = old;
                if (r.ok) {
                    if (r.path && global.SJ && SJ.Utils && SJ.Utils.exportDone) {
                        SJ.Utils.exportDone(r.name, r.path);
                    }
                    say('已导出：' + r.name + '（' + pkg.counts.datasets + ' 个数据集 / ' + pkg.counts.records + ' 条记录）' +
                        (r.path ? ' · ' + r.path : ''), 'ok');
                } else if (r.canceled) {
                    say('已取消导出。', '');
                } else {
                    say('导出失败：' + (r.msg || '未知错误'), 'err');
                }
            });
        });
    }

    /* ---- 导入面板 ---- */
    function renderImport(host) {
        ensureCss();
        host.innerHTML = backHtml('导入数据包') +
            heroHtml('从数据包恢复 / 迁移', '支持本系统导出的全量数据包，换机迁移、误删恢复都靠它', 'bi-box-arrow-in-down') +
            '<label class="dp-drop" id="dpDrop">' +
              '<i class="bi bi-cloud-arrow-up"></i>' +
              '<b>选择数据包文件</b>' +
              '<span>仅支持 .json；文件只在本机读取，不会上传</span>' +
              '<input type="file" accept=".json,application/json" id="dpFile" hidden>' +
            '</label>' +
            '<div class="dp-note">导入只影响本系统数据；账号、密码与登录状态不会被数据包覆盖。</div>' +
            '<div class="dp-msg" id="dpImpMsg"></div>';

        var input = host.querySelector('#dpFile');
        var msgEl = host.querySelector('#dpImpMsg');
        function say(text, type) {
            msgEl.className = 'dp-msg show ' + (type || '');
            msgEl.textContent = text;
        }
        if (input) input.addEventListener('change', function () {
            var f = input.files && input.files[0];
            if (!f) return;
            var fr = new FileReader();
            fr.onload = function (e) {
                var pkg;
                try { pkg = JSON.parse(e.target.result); }
                catch (err) { say('文件不是有效的数据包（JSON 解析失败）。', 'err'); return; }
                var blockedMsg = blockReason(pkg);
                if (blockedMsg) { say(blockedMsg, 'err'); try { input.value = ''; } catch (e2) { } return; }
                var info = analyze(pkg);
                if (!info.recognized) {
                    say('这个文件里没有本系统可识别的数据集，请确认选择的是「学校师生学籍管理系统数据包」。', 'err');
                    return;
                }
                renderPreview(host, pkg, info, f.name);
            };
            fr.onerror = function () { say('文件读取失败，请重试。', 'err'); };
            fr.readAsText(f);
        });
    }

    function renderPreview(host, pkg, info, fileName, termOnly) {
        if (typeof termOnly !== 'boolean') termOnly = true;
        /* 预览按当前勾选状态重算：勾上只算该学期，取消算全量 */
        var scoped = filterByTerm(pkg, termOnly);
        var info2 = analyze(scoped.pkg);
        var termTarget = scoped.term;
        var deptWarn = '';
        /* 部门归属：从设置页部门按钮进入时以点击的部门为准；账号面板进入时取数据包标注 */
        var useDept = forcedDept || info.dept || '';
        var officeTeachersIn = (useDept === 'office');
        var dn = { office: '办公室', jwc: '教务处', cwc: '财务处', zjc: '政教处', zwc: '总务处', cs: '校超市', sj: '实时教学运行' };
        /* 主系统导入非财务部门包：学生名册 / 年级 / 班级 / 财务 一律跳过（走业务数据白名单网关），
           预览里必须如实标「跳过」，不能显示成「新增/更新」误导用户；办公室包的教职工名册例外（正常同步）。
           财务处包(cwc)与主系统整机包(main)走权威导入，不在此列。 */
        var deptBusinessOnly = (DEPT === 'main') && !!useDept && useDept !== 'cwc' && useDept !== 'main';
        if (deptBusinessOnly) {
            deptWarn = officeTeachersIn
                ? '<div class="dp-warn">该数据包来源是「办公室」，主系统导入办公室业务数据，并同步<b>教职工名册</b>（按工号/姓名对齐：已有的更新、新入职的追加，不删除主系统已有教师）；<b>不导入学生名册、不改动学杂费与伙食费</b>；请核对下方数据集清单后继续。</div>'
                : '<div class="dp-warn">该数据包来源是「' + esc(dn[useDept] || useDept) + '」，主系统只导入该部门业务数据，<b>不导入名册、不改动学杂费与伙食费</b>；请核对下方数据集清单后继续。</div>';
        }
        var nmTotal = 0, stuRow = null;
        info2.rows.forEach(function (r) {
            if (r.nmMerge && !deptBusinessOnly) nmTotal += r.nmMerge;
            if (r.key === 'STUDENTS') stuRow = r;
        });
        var nmWarn = '';
        if (nmTotal) {
            nmWarn = '<div class="dp-warn"><b>注意：' + fmtNum(nmTotal) + ' 条档案「同名但学号不同」</b><br>' +
                '这些人在本机已经存在（多为此前手工录入或从 Excel 导入，学号规则与数据包不一致）。' +
                '合并导入会按<b>姓名 + 班级</b>对齐，只补齐缺失字段与学号，<b>不会重复新增</b>' +
                (stuRow ? '；学生名册 ' + fmtNum(stuRow.localCount) + ' → <b>' + fmtNum(stuRow.finalCount) + '</b> 人' : '') +
                '。若确有同班同名的两个人，结果页会单独列出未合并的冲突条数。</div>';
        }
        /* 该数据集在本次部门导入中是否会被网关跳过（与 applyDeptPackage 的规则逐项对齐） */
        var previewSkip = function (k) {
            if (!deptBusinessOnly) return false;
            if (k === 'STUDENTS' || k === 'GRADES' || k === 'CLASSES') return true;
            if (k === 'TEACHERS') return !officeTeachersIn;       // 办公室包：教职工名册正常同步
            if (financeKeyLocked(k)) return true;                // 财务键 永不写
            if (useDept !== 'cs' && superKeyLocked(k)) return true; // 他部门专属 永不写
            return false;
        };
        var rows = info2.rows.map(function (r) {
            if (previewSkip(r.key)) {
                return '<div class="dp-row"><i class="bi ' + r.icon + '"></i>' +
                    '<span class="dp-name">' + esc(r.label) + '</span>' +
                    '<span class="dp-count">包 ' + fmtNum(r.inCount) + ' / 本机 ' + fmtNum(r.localCount) + '</span>' +
                    '<span class="dp-delta">跳过（主系统不导入）</span></div>';
            }
            var delta;
            if (r.kind === 'terms') delta = '<span class="dp-delta dp-up">' + r.terms + ' 个学期</span>';
            else if (r.kind === 'setting') delta = '<span class="dp-delta dp-up">整份配置</span>';
            else delta = '<span class="dp-delta"><span class="dp-add">新增 ' + fmtNum(r.add) + '</span> · <span class="dp-up">' + (r.dep ? '对齐 ' : '更新 ') + fmtNum(r.upd) + '</span>' +
                (r.nmMerge ? ' · <span class="dp-nm">同名合并 ' + fmtNum(r.nmMerge) + '</span>' : '') + '</span>';
            return '<div class="dp-row"><i class="bi ' + r.icon + '"></i>' +
                '<span class="dp-name">' + esc(r.label) + '</span>' +
                '<span class="dp-count">包 ' + fmtNum(r.inCount) + ' / 本机 ' + fmtNum(r.localCount) + '</span>' +
                delta + '</div>';
        }).join('');

        host.innerHTML = backHtml('确认导入') +
            '<div class="dp-file"><i class="bi bi-file-earmark-code"></i><div><b>' + esc(fileName) + '</b>' +
              '<span>来源：' + esc(info.source) + '　·　导出时间：' + esc(fmtTime(info.exportedAt)) + '　·　版本 v' + esc(info.version) + '</span>' +
              '<span>数据包学期：' + esc(fmtTerm(info.term) || '未标注') + '　·　数据集：' + info2.recognized + ' 个　·　记录：' + fmtNum(info2.total) + ' 条</span>' +
            '</div></div>' +
            deptWarn + nmWarn +
            '<div class="dp-title">导入内容预览</div>' +
            '<div class="dp-list">' + rows + '</div>' +
            '<div class="dp-term">' +
              '<label><input type="checkbox" id="dpTermOnly"' + (termOnly ? ' checked' : '') + '>仅导入一个学期' +
                (termTarget ? '（' + esc(fmtTerm(termTarget)) + '）' : '') + '</label>' +
              '<span>' + (termOnly
                ? (scoped.dropped ? '其它学期 ' + fmtNum(scoped.dropped) + ' 条将跳过' : '包内只有该学期数据')
                : '合并包内全部学期') + '</span>' +
            '</div>' +
            '<div class="dp-modes">' +
              '<label class="dp-mode"><input type="radio" name="dpMode" value="merge" checked><span><b>合并导入（推荐）</b><span>按学期 / 编号 / 姓名对齐，同一条记录用包内内容更新，包内没有的月份明细（如不就餐）同步清除</span></span></label>' +
              '<label class="dp-mode"><input type="radio" name="dpMode" value="overwrite"><span><b>覆盖导入</b><span>整表替换为包内内容，适合换电脑迁移或从备份恢复</span></span></label>' +
            '</div>' +
            (deptBusinessOnly
              ? '<div class="dp-note">本次只导入「' + esc(dn[useDept] || useDept) + '」的' + (officeTeachersIn ? '业务数据与<b>教职工名册</b>' : '业务数据') + '：<b>' + (officeTeachersIn ? '学生名册' : '学生 / 教师名册') + '、年级 / 班级、学杂费 / 伙食费 / 收费标准一律不写</b>。' +
                (officeTeachersIn ? '教职工名册按工号 / 姓名对齐：已有教师用包内字段更新、新教师追加，主系统已有但包内没有的教师保留不删除。' : '') +
                '合并导入 = 按业务键对齐后更新；覆盖导入 = 仅整表替换该部门的业务数据集。导入前后系统会自动核对名册人数与应收金额，只要变了立即回滚。</div>'
              : '<div class="dp-note">基础数据（年级 / 班级 / 学生 / 教师）：合并导入只补齐空字段；覆盖导入按包内内容同步' +
                '（住校 / 走读、退学、班级、备注等），包内为空的字段保留本机值。导入后引用会自动对齐。</div>') +
            '<div class="dp-actions">' +
              '<button type="button" class="dp-btn ghost" data-dp="reselect">重新选择</button>' +
              '<button type="button" class="dp-btn primary" data-dp="doImport">开始导入</button>' +
            '</div>' +
            '<div class="dp-msg" id="dpImpMsg2"></div>';

        var msgEl = host.querySelector('#dpImpMsg2');
        function say(text, type) {
            msgEl.className = 'dp-msg show ' + (type || '');
            msgEl.textContent = text;
        }
        host.querySelector('[data-dp="reselect"]').addEventListener('click', function () {
            /* 从设置页部门按钮进入时：关掉预览回到设置页并重新选文件（保持所选部门） */
            if (forcedDept && typeof host.__dpReselect === 'function') { host.__dpReselect(); return; }
            renderImport(host);
        });
        var termCb = host.querySelector('#dpTermOnly');
        if (termCb) termCb.addEventListener('change', function () { renderPreview(host, pkg, info, fileName, termCb.checked); });
        host.querySelector('[data-dp="doImport"]').addEventListener('click', function () {
            var modeEl = host.querySelector('input[name="dpMode"]:checked');
            var mode = modeEl ? modeEl.value : 'merge';
            var btn = host.querySelector('[data-dp="doImport"]');
            function runImport() {
                btn.disabled = true;
                btn.textContent = '正在导入…';
                say('正在写入，请稍候…', '');
                setTimeout(function () {
                    var res;
                    /* 部门上下文一并传给网关：设置页按部门按钮进入时必须按所选部门校验与落库 */
                    try { res = applyPackage(pkg, mode, { termOnly: termOnly, dept: forcedDept || undefined }); }
                    catch (e) { res = { added: 0, updated: 0, keys: 0, failed: [msg(e)], dangling: 0 }; }
                    renderResult(host, res, info);
                }, 30);
            }
            if (mode !== 'overwrite') { runImport(); return; }
            /* 覆盖导入确认走应用内弹窗（SJ.Dialog.importConfirm），不再用 window.confirm：
               原生弹窗标题是进程名、样式也跟深色主题不搭。 */
            var warns = [];
            if (!deptBusinessOnly) {
                ((info && info.rows) || []).forEach(function (r) {
                    if (r.dep || r.kind !== 'array') return;
                    warns.push(r.label + '：本机 ' + fmtNum(r.localCount) + ' 条 → 包内 ' + fmtNum(r.inCount) + ' 条');
                });
            } else if (officeTeachersIn) {
                warns.push('仅覆盖「办公室」的业务数据集；教职工名册按工号/姓名合并（更新已有、追加新教师，不删除已有教师）；学生名册 / 年级班级 / 学杂费 / 伙食费 / 收费标准不会被替换');
            } else {
                warns.push('仅覆盖「' + (dn[useDept] || useDept) + '」的业务数据集；名册 / 年级班级 / 学杂费 / 伙食费 / 收费标准不会被替换');
            }
            SJ.Dialog.importConfirm({
                title: '覆盖导入确认',
                summary: deptBusinessOnly
                    ? '<div style="line-height:1.7">覆盖导入只会把「' + esc(dn[useDept] || useDept) + '」的<b>业务数据集</b>整表替换为包内内容，' +
                      '本机该类业务数据多出来的记录会被删除。<br><b>' + (officeTeachersIn
                        ? '教职工名册按工号 / 姓名合并更新（不删除主系统已有教师）；学生名册、年级 / 班级、学杂费 / 伙食费 / 收费标准不会被替换或修改。</b>'
                        : '学生 / 教师名册、年级 / 班级、学杂费 / 伙食费 / 收费标准不会被替换或修改。</b>') + '</div>'
                    : '<div style="line-height:1.7">覆盖导入会把下列数据集<b>整表替换</b>为包内内容，' +
                      '本机多出来的记录会被删除，<b>删除后不可撤销</b>。<br>' +
                      '基础数据（年级 / 班级 / 学生 / 教师）同样以包内为准：住校 / 走读、退学、班级、备注会被同步，' +
                      '包内为空的字段（如照片、地址）保留本机值。</div>',
                warnings: warns,
                okText: '确认覆盖导入',
                onConfirm: function () { runImport(); }
            });
        });
    }

    function renderResult(host, res, info) {
        var lines = [];
        lines.push('新增 ' + fmtNum(res.added) + ' 条，更新 ' + fmtNum(res.updated) + ' 条' +
            (res.same ? '，未变化 ' + fmtNum(res.same) + ' 条' : '') + '，写入 ' + res.keys + ' 个数据集');
        if (res.removed) lines.push('✓ 按数据包快照清除 ' + fmtNum(res.removed) + ' 条失效明细（如「不就餐」月份残留的旧应收），与覆盖导入口径一致');
        if (res.deptMode === 'businessOnly') {
            var ot = res.officeTeachers;
            if (ot) {
                lines.push('✔ 办公室数据导入：业务数据已写入；教职工名册已同步（新增 ' + fmtNum(ot.added) + ' 人、更新 ' + fmtNum(ot.updated) + ' 人，共 ' + fmtNum(ot.before) + ' → ' + fmtNum(ot.after) + ' 人；主系统已有但包内没有的教师保留不删）。');
                lines.push('✔ 学生名册、年级 / 班级、学杂费、伙食费、收费标准全部未改动。');
            } else {
                lines.push('✔ 部门业务数据导入：只写入「' + (res.deptName || '') + '」的业务数据集；学生/教师名册、年级班级、学杂费、伙食费、收费标准全部未改动。');
            }
            if (res.guard) {
                lines.push('导入前后核对：学生 ' + fmtNum(res.guard.studentsBefore) + ' → ' + fmtNum(res.guard.studentsAfter) + ' 人' +
                    (ot ? '；教职工 ' + fmtNum(res.guard.teachersBefore) + ' → ' + fmtNum(res.guard.teachersAfter) + ' 人' : '') +
                    '；学杂费应收 ￥' + fmtNum(res.guard.feeBefore) + ' → ￥' + fmtNum(res.guard.feeAfter) + '；伙食费应收 ￥' + fmtNum(res.guard.mealBefore) + ' → ￥' + fmtNum(res.guard.mealAfter));
            }
            if (res.droppedRef) lines.push('ℹ 有 ' + fmtNum(res.droppedRef) + ' 条明细在本机名册中找不到对应人员（两套学号体系对不上），已跳过，未产生孤儿记录。');
            if (res.rolledBack) lines.push('⚠ 本次导入已回滚，本机数据保持导入前状态。');
        }
        if (res.dropped) lines.push('📅 仅导入「' + fmtTerm(res.term) + '」，跳过其它学期 ' + fmtNum(res.dropped) + ' 条');
        if (res.nameMatched) lines.push('✓ 按「姓名 + 班级」匹配 ' + fmtNum(res.nameMatched) + ' 条：本机原有档案，未重复新增' + (res.reNo ? '，已补写学号/工号 ' + fmtNum(res.reNo) + ' 条' : ''));
        if (res.cleanTeachers || res.cleanStudents || res.cleanCourses || res.cleanById) {
            lines.push('✓ 智能去重：系统识别出同一人换了工号/编号的重复档案，已自动合并教职工 ' +
                fmtNum(res.cleanTeachers) + ' 条、学生 ' + fmtNum(res.cleanStudents) + ' 条，' +
                '清理重复任课安排 ' + fmtNum(res.cleanCourses) + ' 条、重复基础档案 ' +
                fmtNum(res.cleanById) + ' 条' + (res.cleanRefs ? '，并自动修正 ' +
                fmtNum(res.cleanRefs) + ' 处明细引用' : '') + '。证件号冲突且无法确认的已保留，不会误合并真同名。');
        }
        if (res.nameAmbig) lines.push('⚠ ' + fmtNum(res.nameAmbig) + ' 条同班同名有多人，未自动合并（已按新增处理），请人工核对');
        if (res.dangling) {
            var parts = [];
            Object.keys(res.danglingBy || {}).forEach(function (k) { parts.push(labelOf(k) + ' ' + fmtNum(res.danglingBy[k]) + ' 条'); });
            var who = (!res.stuCount && !res.teaCount)
                ? '本机名册为空，请先导入学生 / 教职工名册，再重新导入本数据包。'
                : '本机名册（学生 ' + fmtNum(res.stuCount) + ' / 教职工 ' + fmtNum(res.teaCount) + '）里没有这些人，多为人员删除或重新导入后遗留的旧明细。';
            lines.push('⚠ ' + fmtNum(res.dangling) + ' 条明细挂不上人员：' + (parts.join('、') || '—') + '。' + who);
        }
        if (res.failed && res.failed.length) lines.push('⚠ 未写入：' + res.failed.join('；'));
        var canClean = res.dangling > 0 && (res.stuCount || res.teaCount);
        host.innerHTML = backHtml('导入结果') +
            '<div class="dp-result"><i class="bi bi-check-circle-fill"></i>' +
              '<h5>导入完成</h5>' +
              '<p>' + lines.map(esc).join('<br>') + '</p>' +
            '</div>' +
            (canClean
                ? '<div class="dp-warn">上面这些明细指向的人员已经不在名册里（清空数据、重新导入名册后 id 会变），' +
                  '留着也只会显示空白姓名。可以一键删除它们，只删挂不上人的记录；' +
                  '<b>有金额或有实收的记录不会被删除</b>，其余数据不动。</div>'
                : '') +
            '<div class="dp-note">页面即将刷新以显示最新数据。若名册为空，请先在「教职工名册 / 学生名册」导入对应数据。</div>' +
            '<div class="dp-actions">' +
              (canClean ? '<button type="button" class="dp-btn ghost" data-dp="cleanOrphan">清理 ' + fmtNum(res.dangling) + ' 条孤儿明细</button>' : '') +
              '<button type="button" class="dp-btn primary" data-dp="done">完成</button>' +
            '</div>';
        var done = function () {
            /* 弹层预览（设置页部门导入）：由调用方关闭弹层并刷新顶层页面，不在此处 location.reload */
            if (typeof host.__dpDone === 'function') { host.__dpDone(); return; }
            location.reload();
        };
        host.querySelector('[data-dp="done"]').addEventListener('click', done);
        var co = host.querySelector('[data-dp="cleanOrphan"]');
        if (co) co.addEventListener('click', function () {
            var parts = [];
            Object.keys(res.danglingBy || {}).forEach(function (k) { parts.push(labelOf(k) + ' ' + fmtNum(res.danglingBy[k]) + ' 条'); });
            SJ.Dialog.confirm(
                '将删除下面这些挂不上人员的明细，共 ' + fmtNum(res.dangling) + ' 条：\n' + parts.join('\n') +
                '\n\n删除后不可恢复，其余数据不受影响。',
                function () {
                    var r = cleanOrphans();
                    if (!r.ok) { SJ.Dialog.alert(r.msg, 'error'); return; }
                    res.dangling = 0; res.danglingBy = {};
                    renderResult(host, res, info);
                },
                null,
                '清理挂不上人员的明细'
            );
        });
        /* 弹层模式下不自动关：结果里有对账明细，留给用户看完点「完成」 */
        if (typeof host.__dpDone !== 'function') {
            setTimeout(function () { if (!host.querySelector('[data-dp="cleanOrphan"]')) done(); }, 2200);
        }
    }

    /* ---- 设置页「按部门导入」：复用账号面板同一套「确认导入」预览 ----
       打开后显示：数据集清单（非本部门可写项标“跳过”）、仅导入一个学期、合并导入 / 覆盖导入 单选、开始导入。
       用户选合并还是覆盖后再落库，落库统一走 applyPackage 网关（按 dept 校验 + 白名单 + 对账回滚）。 */
    function openDeptImport(pkg, fileName, dept, cbs) {
        cbs = cbs || {};
        var info = analyze(pkg);
        function tip(text, type) {
            try { if (SJ.Utils && SJ.Utils.alert) { SJ.Utils.alert(text, type || 'error'); return; } } catch (e) { }
            try { alert(text); } catch (e2) { }
        }
        if (!info.recognized) { tip('这个文件里没有本系统可识别的数据集，请确认选择的是对应部门导出的数据包。'); return false; }
        if (info.dept && dept && info.dept !== dept) {
            tip('数据包来源是「' + (DEPT_NAMES[info.dept] || info.dept) + '」，与所选的「' + (DEPT_NAMES[dept] || dept) + '」不一致，已拒绝导入。请点击对应部门的导入按钮。');
            return false;
        }
        if (info.dept === 'main' && dept && dept !== 'main') {
            tip('这个文件是「学校师生学籍管理系统」的整机数据包，不是部门数据包。整机恢复请用右上角「账号 → 数据包 → 导入数据包」。');
            return false;
        }
        ensureCss();
        var old = document.getElementById('dpModalMask');
        if (old && old.parentNode) old.parentNode.removeChild(old);
        forcedDept = dept || '';
        var mask = document.createElement('div');
        mask.id = 'dpModalMask';
        mask.className = 'dp-modal-mask';
        mask.innerHTML = '<div class="dp-modal-box" role="dialog" aria-modal="true" aria-label="确认导入"><div class="dp" id="dpModalHost"></div></div>';
        document.body.appendChild(mask);
        var host = mask.querySelector('#dpModalHost');
        var closed = false;
        function close() {
            if (closed) return;
            closed = true;
            forcedDept = '';
            document.removeEventListener('keydown', onKey, true);
            if (mask.parentNode) mask.parentNode.removeChild(mask);
        }
        function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); close(); if (typeof cbs.onClose === 'function') cbs.onClose(); } }
        document.addEventListener('keydown', onKey, true);
        host.__dpDone = function () { close(); if (typeof cbs.onDone === 'function') cbs.onDone(); };
        host.__dpReselect = function () { close(); if (typeof cbs.onReselect === 'function') cbs.onReselect(); };
        mask.addEventListener('click', function (e) {
            var t = e.target && e.target.closest ? e.target.closest('[data-dp="back"]') : null;
            if (t && mask.contains(t)) { e.preventDefault(); close(); if (typeof cbs.onClose === 'function') cbs.onClose(); }
        });
        renderPreview(host, pkg, info, fileName || '数据包.json', true);
        return true;
    }

    /* ================= 对外 ================= */
    global.SJ.DataPackage = {
        version: PKG_VERSION,
        dept: DEPT,
        spec: SPEC,
        collect: collect,
        build: buildPackage,
        analyze: analyze,
        apply: applyPackage,
        openDeptImport: openDeptImport,
        cleanOrphans: cleanOrphans,
        mount: function (kind, host, onBack) {
            if (!host) return;
            // 返回按钮在两种面板里都只在进入时渲染一次，之前没有绑定任何处理器，
            // 表现为“进了导出/导入面板后返回点不动、其他菜单项也点不动”（它们都在隐藏的列表视图里）。
            // 用事件委托绑在容器上，面板内部重绘后依然有效。
            host.__dpBack = (typeof onBack === 'function') ? onBack : null;
            if (!host.__dpBound) {
                host.__dpBound = true;
                host.addEventListener('click', function (e) {
                    var t = e.target && e.target.closest ? e.target.closest('[data-dp="back"]') : null;
                    if (!t || !host.contains(t)) return;
                    e.preventDefault();
                    if (typeof host.__dpBack === 'function') host.__dpBack();
                });
            }
            if (kind === 'export') renderExport(host);
            else renderImport(host);
        }
    };
})(window);
