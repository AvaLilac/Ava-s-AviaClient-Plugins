(function() {

    if (window.__TIMESTAMP__) return;
    window.__TIMESTAMP__ = true;

    const MODAL_HOST_ID = "avia-timestamp-modal-host";
    const MODAL_CLOSE_MS = 150;

    const COMPOSER_SELECTORS = [
        '[data-flx="lexical.composer.lexical-composer-input.composer-inner.editable"]',
        '[data-flx$="composer-inner.editable"]',
        '[data-lexical-editor="true"][data-channel-textarea="true"]',
        '[data-channel-textarea="true"][contenteditable="true"]'
    ];

    const FORMATS = [{
            id: "R",
            tags: ["R"]
        },
        {
            id: "t",
            tags: ["t"]
        },
        {
            id: "T",
            tags: ["T"]
        },
        {
            id: "d",
            tags: ["d"]
        },
        {
            id: "dt",
            tags: ["d", "t"]
        },
        {
            id: "dT",
            tags: ["d", "T"]
        },
        {
            id: "D",
            tags: ["D"]
        },
        {
            id: "f",
            tags: ["f"]
        },
        {
            id: "F",
            tags: ["F"]
        }
    ];
    const DEFAULT_FORMAT = "f";

    function pad(n) {
        return String(n).padStart(2, "0");
    }

    function toLocalInputValue(date) {
        return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate()) +
            "T" + pad(date.getHours()) + ":" + pad(date.getMinutes()) + ":" + pad(date.getSeconds());
    }

    function formatTag(tag, date) {
        const locale = navigator.language || undefined;
        const opts = {
            t: {
                timeStyle: "short"
            },
            T: {
                timeStyle: "medium"
            },
            d: {
                dateStyle: "short"
            },
            D: {
                dateStyle: "long"
            },
            f: {
                dateStyle: "long",
                timeStyle: "short"
            },
            F: {
                dateStyle: "full",
                timeStyle: "short"
            }
        };
        if (tag === "R") return formatRelative(date, locale);
        try {
            return new Intl.DateTimeFormat(locale, opts[tag]).format(date);
        } catch {
            return date.toLocaleString();
        }
    }

    function formatRelative(date, locale) {
        const diff = Math.round((date.getTime() - Date.now()) / 1000);
        const abs = Math.abs(diff);
        const units = [
            ["year", 31536000],
            ["month", 2592000],
            ["day", 86400],
            ["hour", 3600],
            ["minute", 60],
            ["second", 1]
        ];
        let unit = "second";
        let div = 1;
        for (const [u, s] of units) {
            if (abs >= s) {
                unit = u;
                div = s;
                break;
            }
        }
        const value = Math.trunc(diff / div);
        try {
            return new Intl.RelativeTimeFormat(locale, {
                numeric: "always"
            }).format(value, unit);
        } catch {
            return diff < 0 ? abs + " seconds ago" : "in " + abs + " seconds";
        }
    }

    function formatDisplay(format, date) {
        return format.tags.map((t) => formatTag(t, date)).join(" ");
    }

    function buildMarkdown(format, unix) {
        return format.tags.map((t) => "<t:" + unix + ":" + t + ">").join(" ");
    }

    async function copyText(text) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch {
            try {
                const ta = document.createElement("textarea");
                ta.value = text;
                ta.style.position = "fixed";
                ta.style.opacity = "0";
                document.body.appendChild(ta);
                ta.select();
                const ok = document.execCommand("copy");
                ta.remove();
                return ok;
            } catch {
                return false;
            }
        }
    }

    function findComposer() {
        for (const sel of COMPOSER_SELECTORS) {
            const el = document.querySelector(sel);
            if (el) return el;
        }
        return null;
    }

    function insertIntoChat(markdown) {
        const editor = findComposer();
        if (!editor) return false;

        editor.focus();

        const sel = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(editor);
        range.collapse(false);
        sel.removeAllRanges();
        sel.addRange(range);

        const text = " " + markdown;
        const before = editor.textContent;

        let ok = false;
        try {
            ok = document.execCommand("insertText", false, text);
        } catch {
            ok = false;
        }

        if (!ok || editor.textContent === before) {
            try {
                editor.dispatchEvent(new InputEvent("beforeinput", {
                    inputType: "insertText",
                    data: text,
                    bubbles: true,
                    cancelable: true
                }));
            } catch {}
            if (editor.textContent === before) {
                try {
                    const dt = new DataTransfer();
                    dt.setData("text/plain", text);
                    editor.dispatchEvent(new ClipboardEvent("paste", {
                        clipboardData: dt,
                        bubbles: true,
                        cancelable: true
                    }));
                } catch {}
            }
        }
        return true;
    }

    const MODAL_CSS = `
        * {
            box-sizing: border-box;
        }

        .overlay {
            position: absolute;
            inset: 0;
            z-index: 100000;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 24px;
            background: rgba(0, 0, 0, 0.65);
            pointer-events: auto;
            font-family: var(--avia-custom-font, Arial), Arial, Helvetica, sans-serif;
            color: #f2f3f5;
        }

        .modal {
            width: 100%;
            max-width: 480px;
            max-height: calc(100% - 48px);
            overflow: hidden;
            display: flex;
            flex-direction: column;
            background: #23252a;
            color: #f2f3f5;
            border: 1px solid #ffffff12;
            border-radius: 12px;
            box-shadow: 0 10px 30px #00000060;
        }

        .overlay.closing {
            pointer-events: none;
            animation: fade-out ${MODAL_CLOSE_MS}ms ease-in forwards;
        }

        .overlay.closing .modal {
            animation: modal-out ${MODAL_CLOSE_MS}ms ease-in forwards;
        }

        .header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 16px;
            padding: 20px 24px 16px;
        }

        .title {
            margin: 0;
            color: #f2f3f5;
            font-size: 20px;
            font-weight: 700;
            line-height: 1.25;
        }

        .close {
            flex-shrink: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            width: 32px;
            height: 32px;
            padding: 0;
            border: 0;
            border-radius: 6px;
            background: transparent;
            color: #949ba4;
            font-family: inherit;
            cursor: pointer;
        }

        .close:hover {
            background: #ffffff12;
            color: #ffffff;
        }

        .body {
            display: flex;
            flex-direction: column;
            gap: 16px;
            padding: 0 24px 24px;
            overflow-y: auto;
            min-height: 0;
        }

        .date-input {
            width: 100%;
            min-height: 42px;
            padding: 10px 12px;
            border: 1px solid #ffffff20;
            border-radius: 6px;
            outline: none;
            background: #1e1f22;
            color: #f2f3f5;
            color-scheme: dark;
            font-family: inherit;
            font-size: 14px;
            transition: border-color 120ms ease;
        }

        .date-input:focus {
            border-color: #5865f2;
        }

        .section-title {
            margin: 0;
            color: #f2f3f5;
            font-size: 14px;
            font-weight: 600;
        }

        .format-grid {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 8px;
        }

        .format-button {
            min-height: 48px;
            padding: 8px 10px;
            border: 1px solid #ffffff12;
            border-radius: 6px;
            background: #1e1f22;
            color: #dbdee1;
            font-family: inherit;
            font-size: 13px;
            line-height: 1.3;
            text-align: center;
            overflow-wrap: anywhere;
            cursor: pointer;
            transition: background 120ms ease, border-color 120ms ease, color 120ms ease;
        }

        .format-button:hover {
            background: #ffffff0f;
            color: #ffffff;
        }

        .format-button[aria-pressed="true"] {
            background: #5865f2;
            border-color: #5865f2;
            color: #ffffff;
        }

        .format-button:focus-visible {
            outline: 2px solid #949cf7;
            outline-offset: 2px;
        }

        .raw {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 8px;
            margin: 0;
            color: #f2f3f5;
            font-size: 14px;
            font-weight: 600;
        }

        .raw-code {
            padding: 2px 6px;
            border-radius: 4px;
            background: #1e1f22;
            border: 1px solid #ffffff12;
            color: #b5bac1;
            font-family: Consolas, "Courier New", monospace;
            font-size: 13px;
            font-weight: 400;
            overflow-wrap: anywhere;
            user-select: text;
        }

        .error {
            display: none;
            color: #ed4245;
            font-size: 13px;
            line-height: 1.4;
        }

        .error.visible {
            display: block;
        }

        .footer {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 16px 24px;
            background: #292b30;
        }

        .button {
            flex: 1;
            min-height: 38px;
            min-width: 80px;
            padding: 0 16px;
            border: 0;
            border-radius: 6px;
            color: #ffffff;
            font-family: inherit;
            font-size: 14px;
            font-weight: 600;
            cursor: pointer;
            transition: background 120ms ease, opacity 120ms ease;
        }

        .button:disabled {
            opacity: 0.5;
            cursor: not-allowed;
        }

        .button.primary {
            background: #5865f2;
        }

        .button.primary:hover:not(:disabled) {
            background: #4752c4;
        }

        .button.secondary {
            background: #4e5058;
        }

        .button.secondary:hover:not(:disabled) {
            background: #6d6f78;
        }

        .button:focus-visible {
            outline: 2px solid #949cf7;
            outline-offset: 2px;
        }

        @keyframes fade-out {
            from { opacity: 1; }
            to { opacity: 0; }
        }

        @keyframes modal-out {
            from {
                opacity: 1;
                transform: translateY(0) scale(1);
            }
            to {
                opacity: 0;
                transform: translateY(8px) scale(0.98);
            }
        }

        @media (max-width: 480px) {
            .overlay {
                padding: 16px;
            }

            .header {
                padding: 18px 18px 14px;
            }

            .body {
                padding: 0 18px 20px;
            }

            .footer {
                padding: 14px 18px;
            }

            .format-grid {
                grid-template-columns: repeat(2, 1fr);
            }
        }
    `;

    let relativeTimer = null;

    function closeTimestampModal() {
        const host = document.getElementById(MODAL_HOST_ID);
        if (!host) return;

        if (host.dataset.closing === "true") return;
        host.dataset.closing = "true";

        if (relativeTimer) {
            clearInterval(relativeTimer);
            relativeTimer = null;
        }

        const overlay = host.shadowRoot?.querySelector(".overlay");
        const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

        if (!overlay || reduceMotion) {
            host.remove();
            return;
        }

        overlay.classList.add("closing");
        setTimeout(() => host.remove(), MODAL_CLOSE_MS);
    }

    function showTimestampModal() {
        if (document.getElementById(MODAL_HOST_ID)) return;

        const titlebar = document.querySelector('[data-flx="app.native-titlebar.titlebar"]') || document.querySelector("[data-native-titlebar]");
        const titlebarHeight = titlebar?.getBoundingClientRect().height || 0;

        const host = document.createElement("div");
        host.id = MODAL_HOST_ID;
        Object.assign(host.style, {
            position: "fixed",
            top: `${titlebarHeight}px`,
            right: "0",
            bottom: "0",
            left: "0",
            zIndex: "100000",
            pointerEvents: "none"
        });

        const shadow = host.attachShadow({
            mode: "open"
        });

        const style = document.createElement("style");
        style.textContent = MODAL_CSS;
        shadow.appendChild(style);

        const overlay = document.createElement("div");
        overlay.className = "overlay";

        const modal = document.createElement("div");
        modal.className = "modal";
        modal.setAttribute("role", "dialog");
        modal.setAttribute("aria-modal", "true");
        modal.setAttribute("aria-labelledby", "avia-timestamp-modal-title");

        const header = document.createElement("div");
        header.className = "header";

        const title = document.createElement("h2");
        title.className = "title";
        title.id = "avia-timestamp-modal-title";
        title.textContent = "Timestamp Picker";

        const closeButton = document.createElement("button");
        closeButton.type = "button";
        closeButton.className = "close";
        closeButton.setAttribute("aria-label", "Close");
        closeButton.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24" width="24" fill="currentColor" aria-hidden="true"><path d="M6.4,19L5,17.6L10.6,12L5,6.4L6.4,5L12,10.6L17.6,5L19,6.4L13.4,12L19,17.6L17.6,19L12,13.4L6.4,19Z"/></svg>`;

        const body = document.createElement("div");
        body.className = "body";

        const footer = document.createElement("div");
        footer.className = "footer";

        header.appendChild(title);
        header.appendChild(closeButton);
        modal.appendChild(header);
        modal.appendChild(body);
        modal.appendChild(footer);
        overlay.appendChild(modal);
        shadow.appendChild(overlay);

        const dateInput = document.createElement("input");
        dateInput.type = "datetime-local";
        dateInput.step = "1";
        dateInput.className = "date-input";
        dateInput.setAttribute("aria-label", "Date and time");
        dateInput.value = toLocalInputValue(new Date());

        const formatHeading = document.createElement("h5");
        formatHeading.className = "section-title";
        formatHeading.textContent = "Format";

        const grid = document.createElement("div");
        grid.className = "format-grid";

        const raw = document.createElement("h5");
        raw.className = "raw";
        raw.appendChild(document.createTextNode("Raw Markdown:"));

        const rawCode = document.createElement("code");
        rawCode.className = "raw-code";
        raw.appendChild(rawCode);

        const error = document.createElement("div");
        error.className = "error";
        error.setAttribute("role", "alert");

        function showError(message) {
            error.textContent = message;
            error.classList.add("visible");
        }

        function hideError() {
            error.textContent = "";
            error.classList.remove("visible");
        }

        body.appendChild(dateInput);
        body.appendChild(formatHeading);
        body.appendChild(grid);
        body.appendChild(raw);
        body.appendChild(error);

        const copyBtn = document.createElement("button");
        copyBtn.type = "button";
        copyBtn.className = "button secondary";
        copyBtn.textContent = "Copy";

        const insertBtn = document.createElement("button");
        insertBtn.type = "button";
        insertBtn.className = "button primary";
        insertBtn.textContent = "Insert";

        footer.appendChild(copyBtn);
        footer.appendChild(insertBtn);

        let selectedId = DEFAULT_FORMAT;
        const buttons = new Map();

        FORMATS.forEach((format) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "format-button";
            btn.addEventListener("click", () => {
                selectedId = format.id;
                refresh();
            });
            buttons.set(format.id, btn);
            grid.appendChild(btn);
        });

        function getDate() {
            const value = dateInput.value;
            if (!value) return null;
            const d = new Date(value);
            return isNaN(d.getTime()) ? null : d;
        }

        function getMarkdown() {
            const date = getDate();
            if (!date) return "";
            const format = FORMATS.find((f) => f.id === selectedId) || FORMATS[0];
            return buildMarkdown(format, Math.floor(date.getTime() / 1000));
        }

        function refresh() {
            const date = getDate();
            FORMATS.forEach((format) => {
                const btn = buttons.get(format.id);
                btn.textContent = date ? formatDisplay(format, date) : "—";
                btn.setAttribute("aria-pressed", String(format.id === selectedId));
            });
            const md = getMarkdown();
            rawCode.textContent = md || "—";
            copyBtn.disabled = !md;
            insertBtn.disabled = !md;
        }

        dateInput.addEventListener("input", () => {
            hideError();
            refresh();
        });

        let copyResetTimer = null;
        copyBtn.addEventListener("click", async () => {
            hideError();
            const md = getMarkdown();
            if (!md) return;
            const ok = await copyText(md);
            if (!ok) {
                showError("Couldn't copy to the clipboard.");
                return;
            }
            copyBtn.textContent = "Copied!";
            clearTimeout(copyResetTimer);
            copyResetTimer = setTimeout(() => {
                copyBtn.textContent = "Copy";
            }, 1500);
        });

        insertBtn.addEventListener("click", () => {
            hideError();
            const md = getMarkdown();
            if (!md) return;
            if (!findComposer()) {
                showError("Couldn't find the chat box. Open a channel first.");
                return;
            }
            closeTimestampModal();
            setTimeout(() => insertIntoChat(md), 0);
        });

        closeButton.addEventListener("click", closeTimestampModal);

        overlay.addEventListener("mousedown", (event) => {
            if (event.target === overlay) closeTimestampModal();
        });

        host.addEventListener("keydown", (event) => {
            event.stopPropagation();
            if (event.key === "Escape") {
                event.preventDefault();
                closeTimestampModal();
            }
        });

        ["paste", "copy", "cut", "keyup", "keypress"].forEach((type) => {
            host.addEventListener(type, (event) => event.stopPropagation());
        });

        relativeTimer = setInterval(() => {
            const date = getDate();
            const btn = buttons.get("R");
            if (date && btn) btn.textContent = formatTag("R", date);
        }, 1000);

        refresh();
        document.body.appendChild(host);
        dateInput.focus();
    }

    function registerWithAviaToolbar() {
        const register = () => {
            window.AviaToolbar.register({
                id: "avia_timestamp",
                name: "Insert Timestamp",
                svg: "M19 3h-1V1h-2v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V8h14v11zM7 10h5v5H7v-5z",
                viewBox: "0 0 24 24",
                onClick: showTimestampModal
            });
        };

        if (window.AviaToolbar) {
            register();
        } else {
            const interval = setInterval(() => {
                if (window.AviaToolbar) {
                    clearInterval(interval);
                    register();
                }
            }, 100);
        }
    }

    registerWithAviaToolbar();

})();