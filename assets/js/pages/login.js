/* ==================== 登录页模块（主系统登录/激活/找回 · 保留当前背景） ==================== */
var LOGIN_HTML = [
    "<svg xmlns=\"http://www.w3.org/2000/svg\" style=\"display:none\" aria-hidden=\"true\">",
    "    <symbol id=\"i-eye\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\">",
    "      <path d=\"M2.5 12s3.6-6 9.5-6 9.5 6 9.5 6-3.6 6-9.5 6-9.5-6-9.5-6Z\"/><circle cx=\"12\" cy=\"12\" r=\"2.5\"/>",
    "    </symbol>",
    "    <symbol id=\"i-eye-off\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\">",
    "      <path d=\"m3 18 18-18\"/><path d=\"M10.6 6.2c.45-.08.92-.12 1.4-.12 5.9 0 9.5 6 9.5 6a17 17 0 0 1-3 3.6M6.2 8.1A16.6 16.6 0 0 0 2.5 12s3.6 6 9.5 6c1.3 0 2.5-.25 3.6-.68\"/><path d=\"M9.9 9.9a3 3 0 0 0 4.2 4.2\"/>",
    "    </symbol>",
    "    <symbol id=\"i-arrow-left\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\">",
    "      <path d=\"m15 18-6-6 6-6\"/>",
    "    </symbol>",
    "    <symbol id=\"i-check-circle\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\">",
    "      <circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"m8 12 2.5 2.5L16 9\"/>",
    "    </symbol>",
    "    <symbol id=\"i-lock\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\">",
    "      <rect x=\"5\" y=\"10\" width=\"14\" height=\"10\" rx=\"2\"/><path d=\"M8 10V7a4 4 0 0 1 8 0v3\"/>",
    "    </symbol>",
    "    <symbol id=\"i-x-circle\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"m9 9 6 6m0-6-6 6\"/></symbol>",
    "</svg>",
    "<main class=\"login-shell\">",
    "  <div class=\"login-inner\">",
    "  <aside class=\"login-brand-pane\" aria-label=\"学校介绍\">",
    "    <div class=\"brand-main\">",
    "      <div class=\"logo-mark logo-lg\"><img id=\"loginLogo\" class=\"login-logo\" src=\"tupian/xuexiaoLOGO.png?v=20261217\" alt=\"校徽\" width=\"40\" height=\"40\" draggable=\"false\" decoding=\"async\"></div>",
    "      <div class=\"brand-main-text\"><strong>榮玲康胶队中小学</strong><span>师生管理系统</span></div>",
    "    </div>",
    "    <div class=\"school-names\">",
    "      <div><strong id=\"loginNameMM\">ရုံလင်ခန်းကျောင်းတွေ.အလယ်တန်းကျောင်း</strong></div>",
    "      <div><strong id=\"loginNameWA\">NYIEX` GAU` LAI` GREUNG` IAK MA KHAOX RONG` LING KHANG</strong></div>",
    "      <div><strong id=\"loginNameCN\">榮玲康胶队中小学</strong></div>",
    "    </div>",
    "    <p class=\"brand-slogan\">面向师生日常事务，集教务、教职工、考勤奖惩、财务与后勤台账于一体的校内管理工作台。</p>",
    "    <ul class=\"brand-points\">",
    "      <li><span class=\"pt-dot\"></span>学生与教职工名册、班级与学籍管理</li>",
    "      <li><span class=\"pt-dot\"></span>教学排课、成绩、考勤与奖惩记录</li>",
    "      <li><span class=\"pt-dot\"></span>财务收费、工资绩效与超市物资台账</li>",
    "      <li><span class=\"pt-dot\"></span>宿舍、资产与后勤日常登记汇总</li>",
    "    </ul>",
    "    <div class=\"brand-footer\">系统版本 1.0 · 账号由学校统一管理</div>",
    "  </aside>",
    "  <section class=\"login-form-pane\">",
    "  <section class=\"form-panel login-panel\" aria-label=\"登录与账号服务\">",
    "    <header class=\"login-brand\">",
    "      <div class=\"brand-top-text\"><strong>师生管理系统</strong><span>请使用学校分配的账号登录</span></div>",
    "    </header>",
    "    <div class=\"form-heading\"><h2 id=\"formTitle\">账号登录</h2><p id=\"formDesc\">请使用学校分配的账号登录，进入管理工作台。</p></div>",
    "    <div class=\"tabs\" role=\"tablist\">",
    "      <button class=\"tab-btn\" type=\"button\" data-tab=\"login\" aria-selected=\"true\">登录</button>",
    "      <button class=\"tab-btn\" type=\"button\" data-tab=\"activate\" id=\"goActivate\" aria-selected=\"false\">激活</button>",
    "      <button class=\"tab-btn\" type=\"button\" data-tab=\"retrieve\" id=\"goForgot\" aria-selected=\"false\">找回</button>",
    "    </div>",
    "    <form class=\"form-pane\" data-form=\"login\" id=\"loginForm\" novalidate autocomplete=\"off\">",
    "      <div class=\"field\"><label for=\"loginUsername\">账号</label><input id=\"loginUsername\" type=\"text\" autocomplete=\"username\" placeholder=\"请输入账号\"><p class=\"error-text\"></p></div>",
    "      <div class=\"field password-field\"><label for=\"loginPassword\">密码</label><div class=\"input-wrap\"><input id=\"loginPassword\" type=\"password\" autocomplete=\"current-password\" placeholder=\"请输入密码\"><button class=\"toggle-pwd\" type=\"button\" id=\"toggleLoginPwd\" aria-label=\"显示密码\" aria-pressed=\"false\"><svg><use href=\"#i-eye\"></use></svg><span class=\"toggle-text\">显示</span></button></div><p class=\"error-text\"></p></div>",
    "      <div class=\"form-options\"><label class=\"check-line\"><input id=\"loginRemember\" type=\"checkbox\">记住账号</label><button class=\"link-btn\" type=\"button\" data-go=\"retrieve\">忘记密码？</button></div>",
    "      <label class=\"check-line agreement-line\"><input id=\"agreeLegal\" type=\"checkbox\"><span>我已阅读并同意<a href=\"pages/about-system.html#terms\">《用户协议》</a>和<a href=\"pages/about-system.html#privacy\">《隐私政策》</a></span></label>",
    "      <button class=\"primary-btn\" type=\"submit\"><svg><use href=\"#i-lock\"></use></svg><span>登录系统</span></button>",
    "      <div class=\"form-links\" id=\"activateEntry\"><span>还没有账号？</span><button class=\"link-btn\" type=\"button\" data-go=\"activate\">立即激活账号</button></div>",
    "      <p class=\"form-feedback\" aria-live=\"polite\"></p>",
    "    </form>",
    "    <form class=\"form-pane\" data-form=\"activate\" id=\"registerForm\" novalidate autocomplete=\"off\" hidden>",
    "      <div class=\"field\"><label for=\"regUsername\">管理员账号</label><input id=\"regUsername\" type=\"text\" autocomplete=\"username\" placeholder=\"请输入管理员账号\"><p class=\"error-text\"></p></div>",
    "      <div class=\"field password-field\"><label for=\"regPassword\">密码</label><div class=\"input-wrap\"><input id=\"regPassword\" type=\"password\" autocomplete=\"new-password\" placeholder=\"请设置密码（至少 6 位）\"><button class=\"toggle-pwd\" type=\"button\" id=\"toggleRegPwd\"><svg><use href=\"#i-eye\"></use></svg><span class=\"toggle-text\">显示</span></button></div><p class=\"error-text\"></p></div>",
    "      <div class=\"field password-field\"><label for=\"regPassword2\">确认密码</label><div class=\"input-wrap\"><input id=\"regPassword2\" type=\"password\" autocomplete=\"new-password\" placeholder=\"请再次输入密码\"><button class=\"toggle-pwd\" type=\"button\" id=\"toggleRegPwd2\"><svg><use href=\"#i-eye\"></use></svg><span class=\"toggle-text\">显示</span></button></div><p class=\"error-text\"></p></div>",
    "      <div class=\"field\"><label for=\"regQuestion\">密保问题</label><select id=\"regQuestion\"><option value=\"\">请选择密保问题</option><option>您的学校名称是？</option><option>您的出生地是？</option><option>您的母亲姓名是？</option><option>您的小学名称是？</option><option>您最喜欢的颜色是？</option></select><p class=\"error-text\"></p></div>",
    "      <div class=\"field\"><label for=\"regAnswer\">密保答案</label><input id=\"regAnswer\" type=\"text\" placeholder=\"请输入密保答案\"><p class=\"error-text\"></p></div>",
    "      <button class=\"primary-btn\" type=\"submit\"><span>完成激活</span></button>",
    "      <button class=\"back-link\" type=\"button\" id=\"goLoginFromReg\"><svg><use href=\"#i-arrow-left\"></use></svg>返回登录</button>",
    "      <p class=\"form-feedback\" aria-live=\"polite\"></p>",
    "    </form>",
    "    <form class=\"form-pane\" data-form=\"retrieve\" id=\"forgotForm\" novalidate autocomplete=\"off\" hidden>",
    "      <div class=\"field\"><label for=\"forgotUsername\">账号</label><input id=\"forgotUsername\" type=\"text\" autocomplete=\"username\" placeholder=\"请输入账号\"><p class=\"error-text\"></p></div>",
    "      <div class=\"field\" id=\"forgotQuestionGroup\" style=\"display:none;\"><label id=\"forgotQuestionLabel\">密保问题</label><input id=\"forgotAnswer\" type=\"text\" placeholder=\"请输入密保答案\"><p class=\"error-text\"></p></div>",
    "      <div class=\"field password-field\" id=\"forgotNewPwdGroup\" style=\"display:none;\"><label>新密码</label><div class=\"input-wrap\"><input id=\"forgotNewPwd\" type=\"password\" autocomplete=\"new-password\" placeholder=\"请输入新密码（至少 6 位）\"><button class=\"toggle-pwd\" type=\"button\" id=\"toggleForgotPwd\"><svg><use href=\"#i-eye\"></use></svg><span class=\"toggle-text\">显示</span></button></div><p class=\"error-text\"></p></div>",
    "      <button class=\"primary-btn\" type=\"submit\" id=\"forgotSubmitBtn\"><span>下一步</span></button>",
    "      <button class=\"back-link\" type=\"button\" id=\"goLoginFromForgot\"><svg><use href=\"#i-arrow-left\"></use></svg>返回登录</button>",
    "      <p class=\"form-feedback\" aria-live=\"polite\"></p>",
    "    </form>",
    "    <div class=\"secure-note\"><svg><use href=\"#i-check-circle\"></use></svg>账号由学校统一管理，请勿向他人透露密码</div>",
    "  </section>",
    "  </section>",
    "  </div>",
    "</main>"
].join('\n');

/* 登录页逻辑（主系统登录 / 激活 / 找回弹窗；界面沿用原主系统登录卡片，背景沿用当前登录背景） */
(function () {
    'use strict';
    var rendered = false;
    var toastTimer = null;
    var pageRefresh = null;

    function initPage() {
        if (SJ.Auth.isLogin()) { location.replace('pages/dashboard.html'); return; }

        // 填充学校信息（三语校名 + LOGO，可由系统设置页编辑）
        var S = SJ.SCHOOL || {};
        var logoSrc = S.logo || 'tupian/xuexiaoLOGO.png?v=20261217';
        var $logo = $('#loginLogo');
        if ($logo.length && $logo.attr('src') !== logoSrc) $logo.attr('src', logoSrc);
        $('#loginNameCN').text(S.nameCN || '');
        $('#loginNameMM').text(S.nameMM || '');
        $('#loginNameWA').text(S.nameWA || '');

        // 是否已完成激活（系统里已存在账号）
        function hasAccount() {
            try { return (SJ.Auth.getAccounts() || []).length > 0; } catch (e) { return false; }
        }

        // 回填记住的账号
        function applyRemembered() {
            var remembered = '';
            try { remembered = SJ.Auth.getRememberedAccount() || ''; } catch (e) {}
            if (remembered) {
                if (!$.trim($('#loginUsername').val())) $('#loginUsername').val(remembered);
                $('#loginRemember').prop('checked', true);
            } else {
                $('#loginRemember').prop('checked', false);
            }
        }
        // 已同意过当前版本协议的用户，默认勾选（仍可取消）
        function applyConsent() {
            try {
                var c = SJ.Store.getJSON('sj_legal_consent_v1');
                if (c && c.version === '1.0' && !c.withdrawn) $('#agreeLegal').prop('checked', true);
            } catch (e) {}
        }
        // 未激活才显示「立即激活账号」入口，激活后只允许登录
        function syncActivateEntry() {
            var $e = $('#activateEntry');
            if (!$e.length) return;
            if (hasAccount()) $e.hide(); else $e.show();
        }
        function refreshState() { applyRemembered(); applyConsent(); syncActivateEntry(); }
        applyRemembered();
        applyConsent();
        syncActivateEntry();

        /* ---------- 轻提示 ---------- */
        function hideMsg() {
            clearTimeout(toastTimer);
            $('.form-feedback').removeClass('success error').text('');
        }
        function showMsg(text, type) {
            // 提示落在当前可见表单的按钮下方（内联反馈位），不再置顶悬浮
            var $form = $('.form-pane').not('[hidden]').first();
            var $fb = $form.find('.form-feedback');
            if (!$fb.length) $fb = $('.form-feedback').first();
            $fb.removeClass('success error').addClass(type).text(text);
            clearTimeout(toastTimer);
            toastTimer = setTimeout(hideMsg, 2600);
        }

        var FORM_COPY = {
            loginForm:    { name: 'login',    title: '账号登录', desc: '请使用学校分配的账号登录，进入管理工作台。' },
            registerForm: { name: 'activate', title: '激活账号', desc: '首次使用请设置管理员账号与密保信息。' },
            forgotForm:   { name: 'retrieve', title: '找回密码', desc: '验证密保问题后重置登录密码。' }
        };
        function switchForm(id) {
            var cfg = FORM_COPY[id] || FORM_COPY.loginForm;
            $('.form-pane').each(function () {
                var show = $(this).attr('data-form') === cfg.name;
                if (show) this.scrollTop = 0;
                $(this).prop('hidden', !show);
            });
            $('.tab-btn').each(function () { $(this).attr('aria-selected', String($(this).attr('data-tab') === cfg.name)); });
            $('#formTitle').text(cfg.title);
            $('#formDesc').text(cfg.desc);
            hideMsg();
        }

        /* ---------- 密码显示切换 ---------- */
        function togglePwd(inputId, btn) {
            var $i = $('#' + inputId);
            var isPwd = $i.attr('type') === 'password';
            $i.attr('type', isPwd ? 'text' : 'password');
            $(btn).find('use').attr('href', isPwd ? '#i-eye-off' : '#i-eye');
            $(btn).find('.toggle-text').text(isPwd ? '隐藏' : '显示');
            $(btn).attr('aria-pressed', String(isPwd));
        }
        $('#toggleLoginPwd').on('click', function () { togglePwd('loginPassword', this); });
        $('#toggleRegPwd').on('click', function () { togglePwd('regPassword', this); });
        $('#toggleRegPwd2').on('click', function () { togglePwd('regPassword2', this); });
        $('#toggleForgotPwd').on('click', function () { togglePwd('forgotNewPwd', this); });

        /* ---------- 表单切换（标签页 + 链接） ---------- */
        $('.tab-btn').on('click', function () {
            var t = $(this).attr('data-tab');
            if (t === 'activate') { switchForm('registerForm'); $('#regUsername').focus(); }
            else if (t === 'retrieve') { resetForgot(); switchForm('forgotForm'); $('#forgotUsername').focus(); }
            else { switchForm('loginForm'); }
        });
        $('[data-go]').on('click', function () {
            var m = { activate: 'registerForm', retrieve: 'forgotForm', login: 'loginForm' };
            var id = m[$(this).data('go')] || 'loginForm';
            if (id === 'forgotForm') resetForgot();
            switchForm(id);
        });
        $('#goLoginFromReg').on('click', function () { switchForm('loginForm'); });
        $('#goLoginFromForgot').on('click', function () { resetForgot(); switchForm('loginForm'); });

        /* ---------- 回车键：跳到当前表单的下一个输入框；最后一个才提交 ---------- */
        $('body').on('keydown', '.form-pane input[type="text"], .form-pane input[type="password"], .form-pane select', function (e) {
            if (e.key !== 'Enter' && e.keyCode !== 13) return;
            var $form = $(this).closest('form');
            var $fields = $form.find('input[type="text"], input[type="password"], select').filter(function () {
                return !this.disabled && $(this).is(':visible');
            });
            var idx = $fields.index(this);
            if (idx > -1 && idx < $fields.length - 1) {
                e.preventDefault();
                $fields.eq(idx + 1).focus();
            } else {
                e.preventDefault();
                $form.trigger('submit');
            }
        });

        /* ---------- 登录提交 ---------- */
        $('#loginForm').on('submit', function (e) {
            e.preventDefault();
            var username = $.trim($('#loginUsername').val());
            var password = $('#loginPassword').val();
            var remember = $('#loginRemember').is(':checked');

            // 合规要求：须先明示同意用户协议与隐私政策
            if (!$('#agreeLegal').is(':checked')) {
                showMsg('请先阅读并同意《用户协议》和《隐私政策》', 'error');
                $('#agreeLegal').focus();
                return;
            }
            if (!username) { showMsg('请输入账号', 'error'); $('#loginUsername').focus(); return; }
            if (!password) { showMsg('请输入密码', 'error'); $('#loginPassword').focus(); return; }

            var lockLeft = SJ.Auth.lockRemain(username);
            if (lockLeft > 0) {
                showMsg('密码错误次数过多，请 ' + Math.ceil(lockLeft / 60000) + ' 分钟后再试', 'error');
                return;
            }
            var ok = SJ.Auth.login(username, password, remember);
            if (ok) {
                // 记录协议同意（版本、时间、账号），供「关于系统」页展示与撤回
                try {
                    SJ.Store.setJSON('sj_legal_consent_v1', {
                        version: '1.0',
                        time: new Date().toISOString(),
                        user: username,
                        withdrawn: false
                    });
                } catch (e3) {}
                // 每次登录算一次「新进入」：首页校名横幅再播一次，页面内切换则不再重复
                try { sessionStorage.removeItem('sj_school_banner_shown'); } catch (e4) {}
                showMsg('登录成功，正在进入系统…', 'success');
                setTimeout(function () { location.replace('pages/dashboard.html'); }, 500);
            } else if (SJ.Auth.lockRemain(username) > 0) {
                showMsg('密码连续错误 ' + SJ.Auth._LOCK_MAX + ' 次，账号已锁定 ' + Math.round(SJ.Auth._LOCK_MS / 60000) + ' 分钟', 'error');
            } else {
                showMsg('账号或密码错误，请重试！', 'error');
                $('#loginPassword').val('').focus();
            }
        });

        /* ---------- 激活提交（首次使用：设置管理员账号、密码与密保） ---------- */
        $('#registerForm').on('submit', function (e) {
            e.preventDefault();
            if (hasAccount()) {
                showMsg('系统已完成激活，请直接登录', 'error');
                switchForm('loginForm');
                return;
            }
            var username = $.trim($('#regUsername').val());
            var password = $('#regPassword').val();
            var password2 = $('#regPassword2').val();
            var question = $('#regQuestion').val();
            var answer = $.trim($('#regAnswer').val());

            if (!username) { showMsg('请输入账号', 'error'); $('#regUsername').focus(); return; }
            if (!password || password.length < 6) { showMsg('密码至少 6 位', 'error'); $('#regPassword').focus(); return; }
            if (password !== password2) { showMsg('两次输入的密码不一致', 'error'); $('#regPassword2').focus(); return; }
            if (!question) { showMsg('请设置密保问题', 'error'); $('#regQuestion').focus(); return; }
            if (!answer) { showMsg('请填写密保答案', 'error'); $('#regAnswer').focus(); return; }

            var res = SJ.Auth.register(username, password, question, answer);
            if (res && res.ok) {
                $('#activateEntry').hide();
                $('#loginUsername').val(username);
                $('#regUsername').val(''); $('#regPassword').val(''); $('#regPassword2').val('');
                $('#regQuestion').val(''); $('#regAnswer').val('');
                switchForm('loginForm');
                showMsg('激活成功，请使用新账号登录', 'success');
            } else {
                showMsg((res && res.msg) || '激活失败，请稍后重试', 'error');
            }
        });

        /* ---------- 忘记密码流程 ---------- */
        var forgotStep = 1; // 1=输入账号, 2=验证密保, 3=设置新密码
        var forgotAcc = '';
        function resetForgot() {
            forgotStep = 1; forgotAcc = '';
            $('#forgotUsername').val('').prop('disabled', false);
            $('#forgotAnswer').val('');
            $('#forgotNewPwd').val('');
            $('#forgotQuestionGroup').hide();
            $('#forgotNewPwdGroup').hide();
            $('#forgotSubmitBtn').find('span').text('下一步');
        }
        $('#forgotForm').on('submit', function (e) {
            e.preventDefault();
            if (forgotStep === 1) {
                var username = $.trim($('#forgotUsername').val());
                if (!username) { showMsg('请输入账号', 'error'); return; }
                var acc = SJ.Auth.findAccount(username);
                if (!acc) { showMsg('该账号不存在', 'error'); return; }
                if (!acc.securityQuestion || !acc.securityAnswer) {
                    showMsg('该账号未设置密保问题，请联系系统管理员重置密码', 'error');
                    return;
                }
                forgotAcc = username;
                $('#forgotUsername').prop('disabled', true);
                $('#forgotQuestionLabel').text('密保问题：' + acc.securityQuestion);
                $('#forgotQuestionGroup').show();
                forgotStep = 2;
                hideMsg();
                $('#forgotAnswer').focus();
            } else if (forgotStep === 2) {
                var answer = $.trim($('#forgotAnswer').val());
                if (!answer) { showMsg('请输入密保答案', 'error'); return; }
                var verified = SJ.Auth.verifySecurity(forgotAcc, answer);
                if (!verified) { showMsg('密保答案错误', 'error'); return; }
                $('#forgotNewPwdGroup').show();
                forgotStep = 3;
                $('#forgotSubmitBtn').find('span').text('重置密码');
                hideMsg();
                $('#forgotNewPwd').focus();
            } else {
                var newPwd = $('#forgotNewPwd').val();
                if (!newPwd || newPwd.length < 6) { showMsg('密码至少 6 位', 'error'); return; }
                var okReset = SJ.Auth.resetPassword(forgotAcc, newPwd);
                if (okReset) {
                    showMsg('密码重置成功，请登录', 'success');
                    setTimeout(function () {
                        resetForgot();
                        $('#loginUsername').val(forgotAcc);
                        switchForm('loginForm');
                    }, 900);
                } else {
                    showMsg('密码重置失败，请稍后重试', 'error');
                }
            }
        });

        /* ---------- 统一固定三态表单高度：切换标签窗口高度恒定，内容无需滚动 ---------- */
        function lockFormHeight() {
            var $panes = $('.form-pane');
            if (!$panes.length) return;
            $panes.css({ 'height': '', 'min-height': '', 'overflow-y': '', 'overflow-x': '' });
            var $dyn = $('#forgotQuestionGroup, #forgotNewPwdGroup');
            var dynDisplay = $dyn.map(function () { return this.style.display; }).get();
            var states = $panes.map(function () { return $(this).prop('hidden'); }).get();
            $dyn.css('display', 'block');
            $panes.prop('hidden', false);
            var maxH = 0;
            $panes.each(function () { var h = Math.ceil($(this).outerHeight()); if (h > maxH) maxH = h; });
            $panes.each(function (i) { $(this).prop('hidden', states[i]); });
            $dyn.each(function (i) { this.style.display = dynDisplay[i]; });
            if (maxH > 0) $panes.css('height', maxH + 'px');
        }
        lockFormHeight();
        $(window).on('resize', lockFormHeight);
        setTimeout(function () { $('#loginUsername').focus(); }, 100);

        pageRefresh = refreshState;
        // 存储层就绪后再校正一次（账号列表 / 记住的账号都在这时才读得到）
        try {
            if (SJ && typeof SJ.onReady === 'function') SJ.onReady(refreshState);
        } catch (e) {}
    }

    window.LoginPage = {
        render: function () {
            if (rendered) return;
            rendered = true;
            $('#app-loading').hide();
            var $app = $('#app');
            if ($app.length === 0) { $('body').append('<div id="app"></div>'); $app = $('#app'); }
            $app.html(
                '<div class="login-wrap">' +
                '  <div class="login-marquee">' +
                '    <div class="login-marquee-track">' +
                '      <span class="login-marquee-text">欢迎使用榮玲康胶队中小学师生管理系统！本系统涵盖学籍名册、教务成绩、政教德育、财务收费、总务台账、校超市与实时教学等功能。首次使用请先通过【数据导入】导入学生名册、教职工名册及班级等基础数据，完成后各项业务功能方可正常使用；日常操作请及时备份数据，避免数据丢失。</span>' +
                '    </div>' +
                '  </div>' +
                LOGIN_HTML +
                '</div>'
            );
            initPage();
        },
        refresh: function () { if (pageRefresh) pageRefresh(); }
    };
})();
