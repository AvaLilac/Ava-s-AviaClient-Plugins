/*
  @UPDATEURL: https://codeberg.org/AvaLilac/Ava-s-AviaClient-Plugins/raw/branch/main/FluxerPlugins/Translate.js
  @VERSION: 1.7
*/

(function() {
    if (window.__AVIA_TRANSLATE__) return;
    window.__AVIA_TRANSLATE__ = true;

    const STORAGE_INCOMING_TO = "avia_translate";
    const STORAGE_INCOMING_FROM = "avia_translate_incoming_from";
    const STORAGE_OUTGOING_FROM = "avia_translate_outgoing_from";
    const STORAGE_OUTGOING_TO = "avia_translate_outgoing_to";
    const STORAGE_OUTGOING = "avia_translate_messages";

    const AUTO = "auto";
    const DEFAULT_LANG = "en";

    const languages = {
        af: "Afrikaans",
        ar: "Arabic",
        bn: "Bengali",
        bg: "Bulgarian",
        zh: "Chinese",
        hr: "Croatian",
        cs: "Czech",
        da: "Danish",
        nl: "Dutch",
        en: "English",
        fi: "Finnish",
        fr: "French",
        de: "German",
        el: "Greek",
        he: "Hebrew",
        hi: "Hindi",
        hu: "Hungarian",
        id: "Indonesian",
        it: "Italian",
        ja: "Japanese",
        ko: "Korean",
        no: "Norwegian",
        pl: "Polish",
        pt: "Portuguese",
        ro: "Romanian",
        ru: "Russian",
        es: "Spanish",
        sv: "Swedish",
        th: "Thai",
        tr: "Turkish",
        uk: "Ukrainian",
        vi: "Vietnamese"
    };

    function readSetting(key, {
        allowAuto,
        fallback
    }) {
        let value = null;
        try {
            value = localStorage.getItem(key);
        } catch {}

        if (allowAuto && value === AUTO) return AUTO;
        if (value && languages[value]) return value;
        return fallback;
    }

    function writeSetting(key, value) {
        try {
            localStorage.setItem(key, value);
        } catch (error) {
            console.error("[Avia Translate] Could not save setting:", error);
        }
    }

    let INCOMING_FROM = readSetting(STORAGE_INCOMING_FROM, {
        allowAuto: true,
        fallback: AUTO
    });
    let INCOMING_TO = readSetting(STORAGE_INCOMING_TO, {
        allowAuto: false,
        fallback: DEFAULT_LANG
    });

    let OUTGOING_FROM = readSetting(STORAGE_OUTGOING_FROM, {
        allowAuto: true,
        fallback: AUTO
    });
    let OUTGOING_TO = readSetting(STORAGE_OUTGOING_TO, {
        allowAuto: false,
        fallback: DEFAULT_LANG
    });

    let OUTGOING_ENABLED = false;
    try {
        OUTGOING_ENABLED = localStorage.getItem(STORAGE_OUTGOING) === "true";
    } catch {}

    const originalFetch = window.fetch.bind(window);

    function baseLang(code) {
        return String(code || "").toLowerCase().split("-")[0];
    }

    async function translateWithDetect(text, target, source = AUTO) {
        try {
            const url = new URL("https://translate-pa.googleapis.com/v1/translate");
            url.searchParams.set("params.client", "gtx");
            url.searchParams.set("query.source_language", source || AUTO);
            url.searchParams.set("query.target_language", target);
            url.searchParams.set("query.text", text);
            url.searchParams.append("data_types", "TRANSLATION");
            url.searchParams.append("data_types", "SENTENCE_SPLITS");
            url.searchParams.append("data_types", "BILINGUAL_DICTIONARY_FULL");
            url.searchParams.set("key", "AIzaSyDLEeFI5OtFBwYBIoK_jj5m32rZK5CkCXA");

            const res = await originalFetch(url.toString());
            if (!res.ok) throw new Error(`Google Translate returned HTTP ${res.status}`);

            const data = await res.json();
            const translated = data?.translation;
            if (typeof translated !== "string" || !translated) return null;

            const detectedLang =
                data?.sourceLanguage ||
                data?.source_language ||
                data?.detectedSourceLanguage ||
                (source && source !== AUTO ? source : "");

            return {
                translated,
                detectedLang
            };
        } catch (error) {
            console.error("[Avia Translate] Translation request failed:", error);
            return null;
        }
    }

    const MESSAGE_ENDPOINT = /\/api\/v\d+\/channels\/\d+\/messages(?:[?#]|$)/;
    const OUTGOING_TIMEOUT_MS = 8000;

    const PROTECTED_PARTS = new RegExp(
        "(" + [
            "```[\\s\\S]*?```",
            "`[^`\\n]+`",
            "https?:\\/\\/\\S+",
            "<a?:\\w+:\\d+>",
            "<[@#][!&]?\\d+>",
            "<t:\\d+(?::[a-zA-Z])?>",
            "@everyone",
            "@here"
        ].join("|") + ")",
        "g"
    );

    function isMessageRequest(url) {
        let value = String(url);

        for (let i = 0; i < 3; i++) {
            if (MESSAGE_ENDPOINT.test(value)) return true;

            try {
                value = decodeURIComponent(value);
            } catch {
                break;
            }
        }

        return MESSAGE_ENDPOINT.test(value);
    }

    function withTimeout(promise, ms) {
        return Promise.race([
            promise,
            new Promise((resolve) => setTimeout(() => resolve(null), ms))
        ]);
    }

    async function translateOutgoingText(content) {
        const target = OUTGOING_TO;
        const source = OUTGOING_FROM;
        if (!target) return null;

        const parts = content.split(PROTECTED_PARTS);

        const translatedParts = await Promise.all(parts.map(async (part, index) => {
            if (index % 2 === 1) return part;

            const core = part.trim();
            if (!core || !/\p{L}/u.test(core)) return part;

            const lead = part.match(/^\s*/)[0];
            const trail = part.match(/\s*$/)[0];

            const result = await translateWithDetect(core, target, source);
            if (!result) throw new Error("translation failed");

            if (baseLang(result.detectedLang) === baseLang(target)) return part;

            return lead + result.translated + trail;
        }));

        return translatedParts.join("");
    }

    async function translatePayload(payload) {
        if (!payload || typeof payload.content !== "string" || !payload.content.trim()) return null;

        try {
            const translated = await withTimeout(translateOutgoingText(payload.content), OUTGOING_TIMEOUT_MS);
            if (typeof translated !== "string" || !translated.trim()) return null;
            if (translated === payload.content) return null;
            return translated;
        } catch (error) {
            console.error("[Avia Translate] Outgoing translation failed, sending original:", error);
            return null;
        }
    }

    async function translateBody(body) {
        try {
            if (typeof body === "string") {
                const payload = JSON.parse(body);
                const translated = await translatePayload(payload);
                if (translated === null) return body;
                payload.content = translated;
                return JSON.stringify(payload);
            }

            if (typeof FormData !== "undefined" && body instanceof FormData) {
                const raw = body.get("payload_json");
                if (typeof raw !== "string") return body;

                const payload = JSON.parse(raw);
                const translated = await translatePayload(payload);
                if (translated === null) return body;
                payload.content = translated;

                const copy = new FormData();
                for (const [key, value] of body.entries()) {
                    if (key === "payload_json") continue;
                    copy.append(key, value);
                }
                copy.append("payload_json", JSON.stringify(payload));
                return copy;
            }
        } catch (error) {
            console.error("[Avia Translate] Failed to translate outgoing body:", error);
        }

        return body;
    }

    function shouldHandle(method, url) {
        if (!OUTGOING_ENABLED || !OUTGOING_TO) return false;
        if (String(method || "GET").toUpperCase() !== "POST") return false;
        return isMessageRequest(url);
    }

    const previousFetch = window.fetch;

    window.fetch = async function(input, init) {
        try {
            const isRequest = input instanceof Request;
            const url = isRequest ? input.url : input;
            const method = init?.method || (isRequest ? input.method : "GET");

            if (shouldHandle(method, url)) {
                if (init && init.body != null) {
                    const newBody = await translateBody(init.body);
                    if (newBody !== init.body) {
                        init = {
                            ...init,
                            body: newBody
                        };
                    }
                } else if (isRequest && (!init || init.body === undefined)) {
                    const request = new Request(input, init);
                    const body = await request.clone().text();
                    const newBody = await translateBody(body);

                    if (newBody !== body) {
                        input = new Request(request, {
                            body: newBody
                        });
                        init = undefined;
                    }
                }
            }
        } catch (error) {
            console.error("[Avia Translate] Fetch interception failed:", error);
        }

        return previousFetch.call(this, input, init);
    };

    const xhrProto = XMLHttpRequest.prototype;
    const previousOpen = xhrProto.open;
    const previousSend = xhrProto.send;

    xhrProto.open = function(method, url, ...args) {
        this.__aviaTranslateUrl = String(url);
        this.__aviaTranslateMethod = String(method || "GET");
        return previousOpen.call(this, method, url, ...args);
    };

    xhrProto.send = function(body) {
        if (shouldHandle(this.__aviaTranslateMethod, this.__aviaTranslateUrl)) {
            translateBody(body)
                .catch(() => body)
                .then((newBody) => previousSend.call(this, newBody));
            return;
        }

        return previousSend.call(this, body);
    };

    const MODAL_ID = "avia-translate";

    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    async function waitForAviaUI(timeout = 30000) {
        const start = Date.now();
        while (!window.AviaUI || typeof window.AviaUI.create !== "function") {
            if (Date.now() - start > timeout) throw new Error("AviaUI is not available.");
            await sleep(100);
        }
        return window.AviaUI;
    }

    const sortedLanguages = Object.entries(languages)
        .sort((a, b) => a[1].localeCompare(b[1]))
        .map(([value, label]) => ({
            label,
            value
        }));

    const LANGUAGE_OPTIONS = sortedLanguages;
    const SOURCE_OPTIONS = [{
        label: "Detect language",
        value: AUTO
    }, ...sortedLanguages];

    function buildModalContent() {
        return [{
                type: "dropdown",
                searchable: true,
                id: "incomingFrom",
                label: "Language incoming messages are translated from",
                value: INCOMING_FROM,
                options: SOURCE_OPTIONS,
                onChange: (value) => {
                    if (!value) return;
                    INCOMING_FROM = value;
                    writeSetting(STORAGE_INCOMING_FROM, value);
                }
            },
            {
                type: "dropdown",
                searchable: true,
                id: "incomingTo",
                label: "Language incoming messages are translated to",
                value: INCOMING_TO,
                options: LANGUAGE_OPTIONS,
                onChange: (value) => {
                    if (!value) return;
                    INCOMING_TO = value;
                    writeSetting(STORAGE_INCOMING_TO, value);
                }
            },
            {
                type: "dropdown",
                searchable: true,
                id: "outgoingFrom",
                label: "Language your messages are translated from",
                value: OUTGOING_FROM,
                options: SOURCE_OPTIONS,
                onChange: (value) => {
                    if (!value) return;
                    OUTGOING_FROM = value;
                    writeSetting(STORAGE_OUTGOING_FROM, value);
                }
            },
            {
                type: "dropdown",
                searchable: true,
                id: "outgoingTo",
                label: "Language your messages are translated to",
                value: OUTGOING_TO,
                options: LANGUAGE_OPTIONS,
                onChange: (value) => {
                    if (!value) return;
                    OUTGOING_TO = value;
                    writeSetting(STORAGE_OUTGOING_TO, value);
                }
            },
            {
                type: "divider",
                spacing: 0
            },
            {
                type: "switch",
                id: "autoTranslate",
                label: "Auto Translate",
                description: "Automatically translate your messages before sending. You can also right-click the translate button to toggle this",
                value: OUTGOING_ENABLED,
                onChange: (value) => {
                    setAutoTranslate(value);
                }
            }
        ];
    }

    async function openTranslateModal() {
        try {
            const AviaUI = await waitForAviaUI();

            const existing = AviaUI.get(MODAL_ID);
            if (existing && existing.isOpen) {
                existing.close();
                return;
            }

            AviaUI.create({
                type: "modal",
                id: MODAL_ID,
                size: "small",
                title: "Translate",
                content: buildModalContent()
            });
        } catch (error) {
            console.error("[Avia Translate] Could not open the settings modal:", error);
        }
    }

    const ICON_VIEWBOX = "0 0 24 24";

    const TRANSLATE_ICON_PATH = "M11.9,22l4.55-12h2.1L23.1,22H21l-1.07-3.05H15.08L14,22H11.9ZM4,19L2.6,17.6l5.05-5.05q-0.88-0.88-1.59-2T4.75,8h2.1q0.5 0.97 1 1.7t1.2 1.45q0.82-0.82 1.71-2.31T12.1,6H1V4H8V2h2V4h7V6H14.1q-0.53,1.8-1.58,3.7t-2.07,2.9l2.4,2.45L12.1,17.1L9.05,13.98L4,19Zm11.7-1.8h3.6l-1.8-5.1l-1.8,5.1Z";

    const AUTO_TRANSLATE_COLOUR = "#3d9e60";

    const TOOLBAR_ID = "avia_translate";

    function toolbarIconSettings() {
        if (OUTGOING_ENABLED) {
            return {
                svg: `<path fill="${AUTO_TRANSLATE_COLOUR}" d="${TRANSLATE_ICON_PATH}"/>`,
                viewBox: ICON_VIEWBOX
            };
        }

        return {
            icon: "translate"
        };
    }

    function updateToolbarIcon() {
        window.AviaToolbar?.update?.({
            id: TOOLBAR_ID,
            ...toolbarIconSettings()
        });
    }

    function setAutoTranslate(enabled) {
        OUTGOING_ENABLED = !!enabled;
        writeSetting(STORAGE_OUTGOING, OUTGOING_ENABLED ? "true" : "false");
        updateToolbarIcon();
    }

    function registerToolbarButton() {
        window.AviaToolbar.register({
            id: TOOLBAR_ID,
            name: "Translate",
            ...toolbarIconSettings(),
            onClick: () => openTranslateModal(),
            onRightClick: () => setAutoTranslate(!OUTGOING_ENABLED)
        });
    }

    if (window.AviaToolbar?.register) {
        registerToolbarButton();
    } else {
        const wait = setInterval(() => {
            if (window.AviaToolbar?.register) {
                clearInterval(wait);
                registerToolbarButton();
            }
        }, 250);
        setTimeout(() => clearInterval(wait), 15000);
    }

    const SEL_MSG_TEXT = '[data-search-highlight-scope="message"]';

    const ACTION_MENU_ID = "avia_translate_message";
    const TRANSLATE_TOOLTIP_TEXT = "Translate Message";

    const PENDING_ICON_PATH = "M8.06,13.06Q8.5,12.63 8.5,12T8.06,10.94T7,10.5T5.94,10.94T5.5,12t0.44,1.06T7,13.5t1.06-0.44Zm5,0Q13.5,12.63 13.5,12t-0.44-1.06T12,10.5t-1.06,0.44T10.5,12t0.44,1.06T12,13.5t1.06-0.44Zm5,0Q18.5,12.63 18.5,12t-0.44-1.06T17,10.5t-1.06,0.44T15.5,12t0.44,1.06T17,13.5t1.06-0.44ZM12,22q-2.07,0-3.9-0.79q-1.82-0.79-3.17-2.14Q3.58,17.73 2.79,15.9T2,12Q2,9.92 2.79,8.1Q3.58,6.27 4.93,4.93Q6.28,3.57 8.1,2.79Q9.93,2 12,2t3.9,0.79t3.17,2.14q1.35,1.35 2.14,3.17Q22,9.92 22,12t-0.79,3.9t-2.14,3.17q-1.35,1.35-3.17,2.14T12,22Zm0-2q3.35,0 5.68-2.32T20,12T17.68,6.32T12,4T6.33,6.32T4,12t2.33,5.68T12,20Zm0-8Z";

    let pendingCount = 0;

    function setActionMenuIcon(path) {
        window.AviaActionMenu?.update?.({
            id: ACTION_MENU_ID,
            name: TRANSLATE_TOOLTIP_TEXT,
            svg: path,
            viewBox: ICON_VIEWBOX
        });
    }

    function startPending() {
        pendingCount++;
        if (pendingCount === 1) setActionMenuIcon(PENDING_ICON_PATH);
    }

    function endPending() {
        pendingCount = Math.max(0, pendingCount - 1);
        if (pendingCount === 0) setActionMenuIcon(TRANSLATE_ICON_PATH);
    }

    function findMessageById(messageId) {
        if (!messageId) return null;
        return document.querySelector(`[role="article"][data-message-id="${CSS.escape(String(messageId))}"]`);
    }

    function getMessageText(message) {
        const markup = message.querySelector(SEL_MSG_TEXT);
        if (!markup) return {
            markup: null,
            text: ""
        };

        const text = (markup.getAttribute("data-message-copy-text") || markup.innerText || "").trim();
        return {
            markup,
            text
        };
    }

    function insertTranslationBlock(markup, text) {
        const block = document.createElement("div");
        block.className = "avia-inline-translation";
        block.textContent = text;
        Object.assign(block.style, {
            marginTop: "6px",
            padding: "8px",
            borderRadius: "8px",
            background: "rgba(255,255,255,0.06)",
            fontSize: "13px",
            userSelect: "text"
        });
        markup.insertAdjacentElement("afterend", block);
    }

    async function translateMessage(messageId) {
        const message = findMessageById(messageId);
        if (!message) return;

        const existing = message.querySelector(".avia-inline-translation");
        if (existing) {
            existing.remove();
            return;
        }

        const {
            markup,
            text
        } = getMessageText(message);
        if (!markup || !text) return;

        startPending();
        let result = null;
        try {
            result = await translateWithDetect(text, INCOMING_TO, INCOMING_FROM);
        } finally {
            endPending();
        }

        if (!result) return;

        if (message.querySelector(".avia-inline-translation")) return;

        const detectedCode = baseLang(result.detectedLang);
        const detectedName = languages[detectedCode] || detectedCode || "Unknown";

        insertTranslationBlock(markup, result.translated + " - Translated from " + detectedName);
    }

    function registerActionMenuButton() {
        window.AviaActionMenu.register({
            id: ACTION_MENU_ID,
            name: TRANSLATE_TOOLTIP_TEXT,
            svg: TRANSLATE_ICON_PATH,
            viewBox: ICON_VIEWBOX,
            onClick: ({
                messageId
            }) => translateMessage(messageId)
        });
    }

    if (window.AviaActionMenu?.register) {
        registerActionMenuButton();
    } else {
        const waitActionMenu = setInterval(() => {
            if (window.AviaActionMenu?.register) {
                clearInterval(waitActionMenu);
                registerActionMenuButton();
            }
        }, 250);
        setTimeout(() => clearInterval(waitActionMenu), 15000);
    }

})();