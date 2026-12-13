/*
 @UPDATEURL: https://codeberg.org/AvaLilac/Ava-s-AviaClient-Plugins/raw/branch/main/FluxerPlugins/ProfileConnections.js
 @VERSION: 1.2
*/

(function() {
    if (window.__PROFILE_CONNECTIONS__) return;
    window.__PROFILE_CONNECTIONS__ = true;

    const BACKEND_URL = "https://api.github.com/repos/AvaLilac/ProfileConnections/contents/backend.json";
    const PROFILE_REGEX = /\/api\/v1\/users\/(\d+)\/profile(?:\?|$)/;

    const COMPACT_CONNECTION_SELECTOR = '[data-flx="user.user-profile-shared.user-profile-connections.connection-compact-icon.connection-click"]';
    const CARD_CONNECTION_SELECTOR = '[data-flx="user.user-profile-shared.connection-card.connection-card"]';
    const CONNECTION_SELECTOR = `${COMPACT_CONNECTION_SELECTOR}, ${CARD_CONNECTION_SELECTOR}`;
    const CONNECTION_ICON_SELECTOR = '[data-flx="connection.connection-icon.glyph"]';
    const CARD_ICON_SELECTOR = '[data-flx="user.user-profile-shared.connection-card.connection-icon"]';
    const CARD_LINK_SELECTOR = '[data-flx="user.user-profile-shared.connection-card.connection-external-link.link-click"]';

    const DOMAIN_ICON_PATH = "M128,24h0A104,104,0,1,0,232,128,104.12,104.12,0,0,0,128,24Zm87.62,96H175.79C174,83.49,159.94,57.67,148.41,42.4A88.19,88.19,0,0,1,215.63,120ZM96.23,136h63.54c-2.31,41.61-22.23,67.11-31.77,77C118.45,203.1,98.54,177.6,96.23,136Zm0-16C98.54,78.39,118.46,52.89,128,43c9.55,9.93,29.46,35.43,31.77,77Zm52.18,93.6c11.53-15.27,25.56-41.09,27.38-77.6h39.84A88.19,88.19,0,0,1,148.41,213.6Z";

    const originalFetch = window.fetch;
    const originalOpen = XMLHttpRequest.prototype.open;
    const originalSend = XMLHttpRequest.prototype.send;
    const xhrData = new WeakMap();
    const connectionIds = new Map();
    const connectionStates = new WeakSet();

    function getUrl(value) {
        try {
            let url = typeof value === "string" ? value : value.url;
            return decodeURIComponent(url);
        } catch {
            return "";
        }
    }

    function getUserId(url) {
        const match = getUrl(url).match(PROFILE_REGEX);
        return match ? match[1] : null;
    }

    const backendPromise = originalFetch.call(window, BACKEND_URL, {
        headers: {
            Accept: "application/vnd.github+json"
        }
    })
    .then(response => {
        if (!response.ok) throw new Error("GitHub API request failed");
        return response.json();
    })
    .then(data => JSON.parse(decodeURIComponent(
        Array.from(atob(data.content.replace(/\s/g, "")))
        .map(char => "%" + char.charCodeAt(0).toString(16).padStart(2, "0"))
        .join("")
    )))
    .then(data => Array.isArray(data) ? data : [])
    .catch(() => []);

    function generateId(key) {
        if (connectionIds.has(key)) {
            return connectionIds.get(key);
        }

        const bytes = new Uint8Array(32);
        crypto.getRandomValues(bytes);

        const id = Array.from(bytes, byte =>
            byte.toString(16).padStart(2, "0")
        ).join("");

        connectionIds.set(key, id);
        return id;
    }

    function modifyResponse(data) {
        if (!data || typeof data !== "object" || !data.user) {
            return data;
        }

        const userId = data.user.id;

        if (!userId) return data;

        const entries = window.__PROFILE_CONNECTIONS_BACKEND__ || [];

        const matchingEntries = entries.filter(entry =>
            entry &&
            entry.userID === userId &&
            Array.isArray(entry.urls)
        );

        const urls = matchingEntries.flatMap(entry => entry.urls);

        if (!urls.length) return data;

        const existing = Array.isArray(data.connected_accounts) ?
            data.connected_accounts : [];

        const existingUrls = new Set(existing.map(account => account.url));

        const injected = urls
            .filter(url =>
                typeof url === "string" &&
                /^https?:\/\//i.test(url) &&
                !existingUrls.has(url)
            )
            .map((url, index) => ({
                id: generateId(`${userId}:${url}`),
                type: "domain",
                name: url.replace(/^https?:\/\//i, ""),
                verified: true,
                visibility_flags: 1,
                sort_order: existing.length + index,
                provider_id: null,
                url: url
            }));

        return {
            ...data,
            connected_accounts: [
                ...existing,
                ...injected
            ]
        };
    }

    function modifyText(text) {
        try {
            return JSON.stringify(modifyResponse(JSON.parse(text)));
        } catch {
            return text;
        }
    }

    backendPromise.then(data => {
        window.__PROFILE_CONNECTIONS_BACKEND__ = data;
    });

    window.fetch = async function(...args) {
        const userId = getUserId(args[0]);

        if (!userId) {
            return originalFetch.apply(this, args);
        }

        await backendPromise;

        const response = await originalFetch.apply(this, args);

        return wrapResponse(response);
    };

    function wrapResponse(response) {
        return new Proxy(response, {
            get(target, property) {
                if (property === "json") {
                    return async function() {
                        return modifyResponse(await target.clone().json());
                    };
                }

                if (property === "text") {
                    return async function() {
                        return modifyText(await target.clone().text());
                    };
                }

                if (property === "clone") {
                    return function() {
                        return wrapResponse(target.clone());
                    };
                }

                const value = Reflect.get(target, property, target);

                return typeof value === "function" ?
                    value.bind(target) :
                    value;
            }
        });
    }

    XMLHttpRequest.prototype.open = function(method, url, ...args) {
        const userId = getUserId(url);

        xhrData.set(this, {
            userId
        });

        return originalOpen.call(this, method, url, ...args);
    };

    XMLHttpRequest.prototype.send = function(...args) {
        const xhr = this;
        const data = xhrData.get(xhr);

        if (!data?.userId) {
            return originalSend.apply(xhr, args);
        }

        return backendPromise.then(() => originalSend.apply(xhr, args));
    };

    const responseTextDescriptor = Object.getOwnPropertyDescriptor(
        XMLHttpRequest.prototype,
        "responseText"
    );

    const responseDescriptor = Object.getOwnPropertyDescriptor(
        XMLHttpRequest.prototype,
        "response"
    );

    if (responseTextDescriptor?.get && responseTextDescriptor.configurable) {
        Object.defineProperty(XMLHttpRequest.prototype, "responseText", {
            configurable: true,
            enumerable: responseTextDescriptor.enumerable,
            get: function() {
                const text = responseTextDescriptor.get.call(this);

                if (!xhrData.get(this)?.userId || typeof text !== "string") {
                    return text;
                }

                return modifyText(text);
            }
        });
    }

    if (responseDescriptor?.get && responseDescriptor.configurable) {
        Object.defineProperty(XMLHttpRequest.prototype, "response", {
            configurable: true,
            enumerable: responseDescriptor.enumerable,
            get: function() {
                const response = responseDescriptor.get.call(this);

                if (!xhrData.get(this)?.userId) {
                    return response;
                }

                if (this.responseType === "json") {
                    return modifyResponse(response);
                }

                if (
                    (this.responseType === "" || this.responseType === "text") &&
                    typeof response === "string"
                ) {
                    return modifyText(response);
                }

                return response;
            }
        });
    }

    function getFaviconUrls(value) {
        try {
            const url = new URL(value);

            return [
                `${url.origin}/favicon.ico`,
                `https://t2.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&drop_404_icon=true&fallback_opts=TYPE,SIZE,URL&url=${encodeURIComponent(url.origin)}&size=64`
            ];
        } catch {
            return [];
        }
    }

    function replaceConnectionIcon(connection) {
        if (!(connection instanceof Element)) return;
        if (connectionStates.has(connection)) return;

        const isCard = connection.matches(CARD_CONNECTION_SELECTOR);

        const icon = isCard ?
            connection.querySelector(`${CARD_ICON_SELECTOR} ${CONNECTION_ICON_SELECTOR}`) :
            connection.querySelector(CONNECTION_ICON_SELECTOR);

        if (!icon) return;

        const path = icon.querySelector("path");

        if (!path || path.getAttribute("d") !== DOMAIN_ICON_PATH) {
            return;
        }

        const link = isCard ?
            connection.querySelector(CARD_LINK_SELECTOR) :
            connection;

        if (!link?.href) return;

        const faviconUrls = getFaviconUrls(link.href);

        if (!faviconUrls.length) return;

        connectionStates.add(connection);

        let index = 0;

        function loadNextFavicon() {
            if (index >= faviconUrls.length) return;

            const image = new Image();

            image.onload = function() {
                const currentIcon = isCard ?
                    connection.querySelector(`${CARD_ICON_SELECTOR} ${CONNECTION_ICON_SELECTOR}`) :
                    connection.querySelector(CONNECTION_ICON_SELECTOR);

                if (!currentIcon || !connection.isConnected) return;

                image.width = 16;
                image.height = 16;
                image.style.width = currentIcon.getAttribute("width") || "1rem";
                image.style.height = currentIcon.getAttribute("height") || "1rem";
                image.style.objectFit = "contain";
                image.style.display = "block";

                currentIcon.replaceWith(image);
            };

            image.onerror = function() {
                index++;
                loadNextFavicon();
            };

            image.src = faviconUrls[index];
        }

        loadNextFavicon();
    }

    function processNode(node) {
        if (!(node instanceof Element)) return;

        if (node.matches(CONNECTION_SELECTOR)) {
            replaceConnectionIcon(node);
        }

        const parentConnection = node.closest(CONNECTION_SELECTOR);

        if (parentConnection) {
            replaceConnectionIcon(parentConnection);
        }

        node.querySelectorAll(CONNECTION_SELECTOR).forEach(replaceConnectionIcon);
    }

    function scanConnections() {
        document.querySelectorAll(CONNECTION_SELECTOR).forEach(replaceConnectionIcon);
    }

    const observer = new MutationObserver(mutations => {
        for (const mutation of mutations) {
            for (const node of mutation.addedNodes) {
                processNode(node);
            }
        }
    });

    function startIconLoader() {
        scanConnections();

        if (document.documentElement) {
            observer.observe(document.documentElement, {
                childList: true,
                subtree: true
            });
        }
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", startIconLoader, {
            once: true
        });
    } else {
        startIconLoader();
    }
})();