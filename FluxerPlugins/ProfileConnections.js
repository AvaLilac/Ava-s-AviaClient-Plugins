/*
  @UPDATEURL: https://codeberg.org/AvaLilac/Ava-s-AviaClient-Plugins/raw/branch/main/FluxerPlugins/ProfileConnections.js
  @VERSION: 1.0
*/

(function() {
    if (window.__PROFILE_CONNECTIONS__) return;
    window.__PROFILE_CONNECTIONS__ = true;

    const BACKEND_URL = "https://api.github.com/repos/AvaLilac/ProfileConnections/contents/backend.json";
    const PROFILE_REGEX = /\/api\/v1\/users\/(\d+)\/profile(?:\?|$)/;

    const originalFetch = window.fetch;
    const originalOpen = XMLHttpRequest.prototype.open;
    const originalSend = XMLHttpRequest.prototype.send;
    const xhrData = new WeakMap();
    const connectionIds = new Map();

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
})();