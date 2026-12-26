/*
  @UPDATEURL: https://codeberg.org/AvaLilac/Ava-s-AviaClient-Plugins/raw/branch/main/FluxerPlugins/HideTyping.js
  @VERSION: 1.1
*/

(() => {
    if (window.__HideTyping) return;
    window.__HideTyping = true;

    const STORAGE_KEY = "AviaHideTyping";
    let enabled = localStorage.getItem(STORAGE_KEY) === "true";

    const isTypingRequest = (url, method) => {
        if (method?.toUpperCase() !== "POST") return false;

        let decoded = String(url);

        for (let i = 0; i < 3; i++) {
            try {
                const next = decodeURIComponent(decoded);
                if (next === decoded) break;
                decoded = next;
            } catch {
                break;
            }
        }

        return /\/api\/v\d+\/channels\/[^/?]+\/typing(?:[?#]|$)/i.test(decoded);
    };

    const originalFetch = window.fetch;

    window.fetch = function (input, init) {
        const url = typeof input === "string" ? input : input?.url || "";
        const method = init?.method || input?.method || "GET";

        if (enabled && isTypingRequest(url, method)) {
            return Promise.resolve(new Response(null, { status: 204 }));
        }

        return originalFetch.apply(this, arguments);
    };

    const originalOpen = XMLHttpRequest.prototype.open;
    const originalSend = XMLHttpRequest.prototype.send;

    XMLHttpRequest.prototype.open = function (method, url) {
        this.__aviaMethod = method;
        this.__aviaUrl = url;

        return originalOpen.apply(this, arguments);
    };

    XMLHttpRequest.prototype.send = function () {
        if (enabled && isTypingRequest(this.__aviaUrl, this.__aviaMethod)) {
            const xhr = this;

            Object.defineProperties(xhr, {
                readyState: { configurable: true, get: () => 4 },
                status: { configurable: true, get: () => 204 },
                statusText: { configurable: true, get: () => "No Content" },
                response: { configurable: true, get: () => null },
                responseText: { configurable: true, get: () => "" },
                responseURL: { configurable: true, get: () => String(xhr.__aviaUrl) }
            });

            queueMicrotask(() => {
                xhr.dispatchEvent(new Event("readystatechange"));
                xhr.dispatchEvent(new ProgressEvent("load"));
                xhr.dispatchEvent(new ProgressEvent("loadend"));
            });

            return;
        }

        return originalSend.apply(this, arguments);
    };

    const ICON_VIEWBOX = "0 0 24 24";

    const KEYBOARD_PATH = "M18.333 15.556H1.667a1.667 1.667 0 0 1 -1.667 -1.667v-10a1.667 1.667 0 0 1 1.667 -1.667h16.667a1.667 1.667 0 0 1 1.667 1.667v10a1.667 1.667 0 0 1 -1.667 1.667M4.444 6.25V4.861a0.417 0.417 0 0 0 -0.417 -0.417H2.639a0.417 0.417 0 0 0 -0.417 0.417V6.25a0.417 0.417 0 0 0 0.417 0.417h1.389a0.417 0.417 0 0 0 0.417 -0.417m3.333 0V4.861a0.417 0.417 0 0 0 -0.417 -0.417H5.973a0.417 0.417 0 0 0 -0.417 0.417V6.25a0.417 0.417 0 0 0 0.417 0.417h1.389a0.417 0.417 0 0 0 0.417 -0.417m3.333 0V4.861a0.417 0.417 0 0 0 -0.417 -0.417h-1.389a0.417 0.417 0 0 0 -0.417 0.417V6.25a0.417 0.417 0 0 0 0.417 0.417h1.389a0.417 0.417 0 0 0 0.417 -0.417m3.333 0V4.861a0.417 0.417 0 0 0 -0.417 -0.417h-1.389a0.417 0.417 0 0 0 -0.417 0.417V6.25a0.417 0.417 0 0 0 0.417 0.417h1.389a0.417 0.417 0 0 0 0.417 -0.417m3.333 0V4.861a0.417 0.417 0 0 0 -0.417 -0.417h-1.389a0.417 0.417 0 0 0 -0.417 0.417V6.25a0.417 0.417 0 0 0 0.417 0.417h1.389a0.417 0.417 0 0 0 0.417 -0.417m-11.667 3.333V8.194a0.417 0.417 0 0 0 -0.417 -0.417H4.306a0.417 0.417 0 0 0 -0.417 0.417V9.583a0.417 0.417 0 0 0 0.417 0.417h1.389a0.417 0.417 0 0 0 0.417 -0.417m3.333 0V8.194a0.417 0.417 0 0 0 -0.417 -0.417H7.639a0.417 0.417 0 0 0 -0.417 0.417V9.583a0.417 0.417 0 0 0 0.417 0.417h1.389a0.417 0.417 0 0 0 0.417 -0.417m3.333 0V8.194a0.417 0.417 0 0 0 -0.417 -0.417h-1.389a0.417 0.417 0 0 0 -0.417 0.417V9.583a0.417 0.417 0 0 0 0.417 0.417h1.389a0.417 0.417 0 0 0 0.417 -0.417m3.333 0V8.194a0.417 0.417 0 0 0 -0.417 -0.417h-1.389a0.417 0.417 0 0 0 -0.417 0.417V9.583a0.417 0.417 0 0 0 0.417 0.417h1.389a0.417 0.417 0 0 0 0.417 -0.417m-11.667 3.333v-1.389a0.417 0.417 0 0 0 -0.417 -0.417H2.639a0.417 0.417 0 0 0 -0.417 0.417V12.917a0.417 0.417 0 0 0 0.417 0.417h1.389a0.417 0.417 0 0 0 0.417 -0.417m10 0v-1.389a0.417 0.417 0 0 0 -0.417 -0.417H5.973a0.417 0.417 0 0 0 -0.417 0.417V12.917a0.417 0.417 0 0 0 0.417 0.417h8.056a0.417 0.417 0 0 0 0.417 -0.417m3.333 0v-1.389a0.417 0.417 0 0 0 -0.417 -0.417h-1.389a0.417 0.417 0 0 0 -0.417 0.417V12.917a0.417 0.417 0 0 0 0.417 0.417h1.389a0.417 0.417 0 0 0 0.417 -0.417";

    const TYPING_VISIBLE_ICON = `<path fill="currentColor" d="${KEYBOARD_PATH}" transform="translate(2, 3)"/>`;

    const TYPING_HIDDEN_ICON = `<path fill="currentColor" mask="url(#silent-typing-msg-mask)" d="${KEYBOARD_PATH}" transform="translate(2, 3)"/><mask id="silent-typing-msg-mask"><path fill="#fff" d="M0 0h24v24H0Z"/><path stroke="#000" stroke-width="5.99068" d="M0 24 24 0" transform="translate(-2, -3)"/></mask><path fill="var(--status-danger)" d="m21.178 1.70703 1.414 1.414L4.12103 21.593l-1.414-1.415L21.178 1.70703Z"/>`;

    const update = () => {
        window.AviaToolbar.update({
            id: "hide_typing",
            name: enabled ? "Typing Indicator Disabled" : "Typing Indicator Enabled",
            svg: enabled ? TYPING_HIDDEN_ICON : TYPING_VISIBLE_ICON,
            viewBox: ICON_VIEWBOX
        });
    };

    window.AviaToolbar.register({
        id: "hide_typing",
        name: enabled ? "Typing Indicator Disabled" : "Typing Indicator Enabled",
        svg: enabled ? TYPING_HIDDEN_ICON : TYPING_VISIBLE_ICON,
        viewBox: ICON_VIEWBOX,
        onClick: () => {
            enabled = !enabled;
            localStorage.setItem(STORAGE_KEY, String(enabled));
            update();
        }
    });
})();