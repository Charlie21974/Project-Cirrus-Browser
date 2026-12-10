import { getCurrentWindow } from "@tauri-apps/api/window";
import { Webview } from "@tauri-apps/api/webview";
import "./styles.css";

const DEFAULT_URL = "https://duckduckgo.com/";
const CONTENT_LABEL = "cirrus-content";

const appWindow = getCurrentWindow();
const addressBar = document.querySelector("#address-bar");
const addressForm = document.querySelector("#address-form");
const clearAddress = document.querySelector("#clear-address");
const newTabSurface = document.querySelector("#new-tab-surface");

let contentWebview = null;

function resolveAddress(input) {
  const value = input.trim();
  if (!value) return DEFAULT_URL;
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(value)) return value;
  if (/^(localhost|[\w-]+\.[a-z]{2,})(\/.*)?$/i.test(value)) return `https://${value}`;
  return `https://duckduckgo.com/?q=${encodeURIComponent(value)}`;
}

async function openAddress(input) {
  const url = resolveAddress(input);
  addressBar.value = url.replace(/^https:\/\//, "");
  newTabSurface.hidden = true;

  if (contentWebview) {
    await contentWebview.close();
    contentWebview = null;
  }

  contentWebview = new Webview(appWindow, CONTENT_LABEL, {
    url,
    x: 0,
    y: 112,
    width: window.innerWidth,
    height: Math.max(240, window.innerHeight - 112),
  });

  contentWebview.once("tauri://error", (event) => {
    console.error("Cirrus content webview error", event);
  });
}

addressForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await openAddress(addressBar.value);
});

clearAddress.addEventListener("click", () => {
  addressBar.value = "";
  addressBar.focus();
});

document.querySelectorAll("[data-url]").forEach((button) => {
  button.addEventListener("click", () => openAddress(button.dataset.url));
});

document.querySelector("#reload-button").addEventListener("click", () => {
  if (contentWebview) {
    contentWebview.close().then(() => openAddress(addressBar.value));
  }
});

document.querySelector("#minimize-button").addEventListener("click", () => appWindow.minimize());
document.querySelector("#maximize-button").addEventListener("click", () => appWindow.toggleMaximize());
document.querySelector("#close-button").addEventListener("click", () => appWindow.close());

window.addEventListener("resize", () => {
  if (contentWebview) {
    contentWebview.setSize({
      type: "Logical",
      width: window.innerWidth,
      height: Math.max(240, window.innerHeight - 112),
    });
  }
});
