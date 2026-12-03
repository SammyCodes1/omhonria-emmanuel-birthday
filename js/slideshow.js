import { firebaseConfig } from "./firebase-config.js";

const NAME_MAX = 60;
const MESSAGE_MAX = 6000;
const PHOTO_MAX = 700000;
const POSITIONS = ["Family", "Friends", "Church Member", "Leader", "Wife"];
const FIREBASE_VERSION = "10.14.1";
const CDN = "https://www.gstatic.com/firebasejs/" + FIREBASE_VERSION + "/";
const STORAGE_KEY = "omhonria-emmanuel-wishes";
const BASE_MS = 9000;
const CAP_MS = 25000;
const IDLE_MS = 3500;
const FADE_MS = 800;

const stage = document.querySelector("#slideshow-stage");
const statusEl = document.querySelector("#slideshow-status");
const countEl = document.querySelector("#slideshow-count");
const playBtn = document.querySelector("#slideshow-play");
const prevBtn = document.querySelector("#slideshow-prev");
const nextBtn = document.querySelector("#slideshow-next");
const fullBtn = document.querySelector("#slideshow-full");
const root = document.querySelector("#slideshow");
const controls = document.querySelector("#slideshow-controls");

if (!stage || !root) {
  /* Slideshow markup is missing; nothing to bind. */
} else {
  const slideA = stage.querySelector(".slideshow-slide--a");
  const slideB = stage.querySelector(".slideshow-slide--b");

  const state = {
    wishes: [],
    index: 0,
    playing: true,
    timer: null,
    front: slideA,
    back: slideB,
    firstPaint: true,
    idleTimer: null,
    reduceMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  };

  function sanitize(value, max) {
    return String(value || "")
      .replace(/[\u0000-\u001F\u007F]/g, "")
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
      .replace(/<[^>]*>/g, "")
      .replace(/[<>]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, max);
  }

  function sanitizeMessage(value, max) {
    return String(value || "")
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
      .replace(/<[^>]*>/g, "")
      .replace(/[<>]/g, "")
      .replace(/\r\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
      .slice(0, max);
  }

  function cleanPosition(value) {
    const clean = sanitize(value, 40);
    return POSITIONS.indexOf(clean) === -1 ? "" : clean;
  }

  function isFirebaseConfigured(config) {
    const apiKey = config && config.apiKey ? String(config.apiKey).trim() : "";
    const projectId = config && config.projectId ? String(config.projectId).trim() : "";
    if (!apiKey || !projectId) return false;
    if (apiKey.indexOf("YOUR_") !== -1) return false;
    if (projectId === "your-project-id") return false;
    return apiKey.length > 10;
  }

  function timeOf(wish) {
    const stamp = wish.createdAt;
    if (stamp && typeof stamp.toMillis === "function") return stamp.toMillis();
    if (typeof stamp === "number") return stamp;
    return 0;
  }

  // Joshua John's wish is the last one that stays above Boluwatife Maria.
  // Anything saved after that is a new wish and follows her.
  const NEW_WISH_AFTER_MS = Date.parse("2026-12-03T16:40:11.000Z");

  function wishRank(wish) {
    const name = String((wish && wish.name) || "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
    if (name === "omhonria pauline") return 0;
    if (name === "oriade victor") return 1;
    if (name === "boluwatife maria") return 3;
    if (timeOf(wish) > NEW_WISH_AFTER_MS) return 4;
    return 2;
  }

  function sortWishes(list) {
    return list.slice().sort(function (a, b) {
      const rank = wishRank(a) - wishRank(b);
      if (rank !== 0) return rank;
      if (wishRank(a) === 4) return timeOf(a) - timeOf(b);
      return timeOf(b) - timeOf(a);
    });
  }

  function cleanPhoto(value) {
    const raw = String(value || "").replace(/\s/g, "");
    if (!raw || raw.length >= PHOTO_MAX) return "";
    if (/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(raw)) return raw;
    return "";
  }

  function mapWish(id, data) {
    return {
      id: id,
      name: sanitize(data.name, NAME_MAX),
      position: cleanPosition(data.position),
      message: sanitizeMessage(data.message, MESSAGE_MAX),
      photo: cleanPhoto(data.photo),
      createdAt: data.createdAt || null,
    };
  }

  function durationFor(message) {
    const len = String(message || "").length;
    // About 9s for a short blessing; grow with length, never past ~25s.
    const extra = Math.max(0, len - 160) * 40;
    return Math.min(CAP_MS, BASE_MS + extra);
  }

  function setStatus(text, kind) {
    if (!statusEl) return;
    statusEl.textContent = text || "";
    statusEl.hidden = !text;
    statusEl.className = "slideshow-status" + (kind ? " is-" + kind : "");
  }

  function fitText(slide, retry) {
    const message = slide.querySelector(".slideshow-message");
    const area = slide.querySelector(".slideshow-copy");
    const sign = slide.querySelector(".slideshow-sign");
    if (!message || !area) return;
    if (area.clientHeight < 40) {
      if (!retry) {
        window.requestAnimationFrame(function () {
          fitText(slide, true);
        });
      }
      return;
    }
    const max = parseFloat(getComputedStyle(message).getPropertyValue("--slide-max-size")) || 56;
    const min = 15;
    const signStyle = sign ? window.getComputedStyle(sign) : null;
    const signBlock = sign
      ? sign.offsetHeight +
        (parseFloat(signStyle.marginTop) || 0) +
        (parseFloat(signStyle.marginBottom) || 0)
      : 0;
    const available = Math.max(48, area.clientHeight - signBlock - 4);
    message.style.maxHeight = "none";
    message.style.overflowY = "visible";
    let lo = min;
    let hi = Math.round(max);
    let best = min;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      message.style.fontSize = mid + "px";
      const overflow =
        message.scrollHeight > available + 1 || message.scrollWidth > message.clientWidth + 1;
      if (overflow) {
        hi = mid - 1;
      } else {
        best = mid;
        lo = mid + 1;
      }
    }
    message.style.fontSize = best + "px";
    if (message.scrollHeight > available + 1) {
      message.style.maxHeight = available + "px";
      message.style.overflowY = "auto";
    }
  }

  function fillSlide(slide, wish) {
    const message = slide.querySelector(".slideshow-message");
    const name = slide.querySelector(".slideshow-name");
    const position = slide.querySelector(".slideshow-position");
    const portrait = slide.querySelector(".slideshow-portrait");
    message.textContent = wish.message;
    name.textContent = wish.name;
    name.hidden = !wish.name;
    if (position) {
      const showPosition = wish.position && wish.position !== "Wife";
      position.textContent = showPosition ? wish.position : "";
      position.hidden = !showPosition;
    }
    if (portrait) {
      if (wish.photo) {
        portrait.src = wish.photo;
        portrait.alt = "Picture added by " + (wish.name || "this wish");
        portrait.hidden = false;
        slide.classList.add("has-portrait");
      } else {
        portrait.removeAttribute("src");
        portrait.alt = "";
        portrait.hidden = true;
        slide.classList.remove("has-portrait");
      }
    }
    fitText(slide);
  }

  function updateCount() {
    if (!countEl) return;
    const n = state.wishes.length;
    if (!n) {
      countEl.textContent = "";
      return;
    }
    countEl.textContent = state.index + 1 + " of " + n;
  }

  function updatePlayButton() {
    if (!playBtn) return;
    const paused = !state.playing;
    playBtn.setAttribute("aria-label", paused ? "Play" : "Pause");
    playBtn.setAttribute("aria-pressed", paused ? "false" : "true");
    playBtn.classList.toggle("is-paused", paused);
    const label = playBtn.querySelector(".slideshow-play-label");
    if (label) label.textContent = paused ? "Play" : "Pause";
  }

  function clearTimer() {
    if (state.timer) {
      window.clearTimeout(state.timer);
      state.timer = null;
    }
  }

  function scheduleAdvance() {
    clearTimer();
    if (!state.playing || state.wishes.length < 2) return;
    const wish = state.wishes[state.index];
    const wait = durationFor(wish && wish.message);
    state.timer = window.setTimeout(function () {
      goTo(state.index + 1, 1);
    }, wait);
  }

  function clearSlideMotion(slide) {
    if (!slide) return;
    slide.classList.remove("is-instant", "is-off-left", "is-off-right", "is-from-prev");
  }

  function goTo(nextIndex, direction, motion) {
    const n = state.wishes.length;
    if (!n) return;
    const index = ((nextIndex % n) + n) % n;
    const wish = state.wishes[index];
    if (!wish) return;
    const slideMotion = motion === "slide" && !state.reduceMotion && !state.firstPaint;

    if (state.firstPaint || state.reduceMotion || state.front === null) {
      fillSlide(state.front, wish);
      clearSlideMotion(state.front);
      clearSlideMotion(state.back);
      state.front.classList.add("is-current");
      if (state.back) state.back.classList.remove("is-current");
      state.firstPaint = false;
    } else if (slideMotion) {
      fillSlide(state.back, wish);
      const outgoing = state.front;
      const incoming = state.back;
      const enterFrom = direction < 0 ? "is-off-left" : "is-off-right";
      const leaveTo = direction < 0 ? "is-off-right" : "is-off-left";
      clearSlideMotion(incoming);
      incoming.classList.add("is-instant", enterFrom);
      incoming.classList.remove("is-current");
      void incoming.offsetWidth;
      incoming.classList.remove("is-instant", enterFrom);
      incoming.classList.add("is-current");
      outgoing.classList.remove("is-current");
      outgoing.classList.add(leaveTo);
      state.front = incoming;
      state.back = outgoing;
      state.slideToken = (state.slideToken || 0) + 1;
      const token = state.slideToken;
      window.setTimeout(function () {
        if (state.slideToken !== token) return;
        clearSlideMotion(outgoing);
      }, FADE_MS);
      window.setTimeout(function () {
        fitText(incoming);
      }, 40);
    } else {
      fillSlide(state.back, wish);
      const outgoing = state.front;
      const incoming = state.back;
      clearSlideMotion(incoming);
      clearSlideMotion(outgoing);
      incoming.classList.add("is-current");
      outgoing.classList.remove("is-current");
      state.front = incoming;
      state.back = outgoing;
      window.setTimeout(function () {
        fitText(incoming);
      }, 40);
    }

    state.index = index;
    updateCount();
    stage.setAttribute("data-wish-index", String(index));
    scheduleAdvance();
  }

  function showEmpty() {
    clearTimer();
    stage.hidden = true;
    if (controls) controls.hidden = true;
    setStatus("No wishes yet", "empty");
  }

  function showWishes() {
    stage.hidden = false;
    if (controls) controls.hidden = false;
    setStatus("");
    state.firstPaint = true;
    goTo(state.index, 1);
  }

  function applyList(list) {
    const currentId = state.wishes[state.index] && state.wishes[state.index].id;
    const wishes = list.filter(function (wish) {
      return wish && wish.message;
    });
    state.wishes = sortWishes(wishes);
    if (!wishes.length) {
      showEmpty();
      return;
    }
    let next = 0;
    if (currentId) {
      const found = wishes.findIndex(function (wish) {
        return wish.id === currentId;
      });
      if (found >= 0) next = found;
    }
    state.index = next;
    showWishes();
  }

  function readLocal() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) return [];
      return sortWishes(
        parsed.map(function (wish) {
          return mapWish(wish.id, wish);
        })
      );
    } catch (err) {
      return [];
    }
  }

  async function connectFirebase() {
    if (!isFirebaseConfigured(firebaseConfig)) return false;
    const appMod = await import(CDN + "firebase-app.js");
    const dbMod = await import(CDN + "firebase-firestore.js");
    const app = appMod.initializeApp(firebaseConfig);
    const db = dbMod.getFirestore(app);
    const collectionRef = dbMod.collection(db, "wishes");
    // Same collection as the wish wall. The client applies the wall order. No write path.
    const wishesQuery = dbMod.query(collectionRef, dbMod.orderBy("createdAt", "desc"));
    dbMod.onSnapshot(
      wishesQuery,
      function (snapshot) {
        const list = snapshot.docs.map(function (docSnap) {
          return mapWish(docSnap.id, docSnap.data() || {});
        });
        applyList(list);
      },
      function () {
        setStatus("The live wall could not be reached. Showing wishes from this browser.", "error");
        applyList(readLocal());
      }
    );
    return true;
  }

  function togglePlay() {
    state.playing = !state.playing;
    updatePlayButton();
    if (state.playing) scheduleAdvance();
    else clearTimer();
    pokeIdle();
  }

  function next() {
    if (state.wishes.length < 2) return;
    goTo(state.index + 1, 1);
    pokeIdle();
  }

  function prev(motion) {
    if (state.wishes.length < 2) return;
    goTo(state.index - 1, -1, motion);
    pokeIdle();
  }

  function bindSwipe() {
    let swipe = null;
    const minDistance = 48;

    function fromControl(target) {
      return Boolean(target && target.closest && target.closest("a, button, input, textarea, select"));
    }

    root.addEventListener(
      "touchstart",
      function (event) {
        if (event.touches.length !== 1 || state.wishes.length < 2) return;
        if (fromControl(event.target)) return;
        const touch = event.touches[0];
        swipe = {
          x: touch.clientX,
          y: touch.clientY,
          id: touch.identifier,
          axis: "",
        };
      },
      { passive: true }
    );

    root.addEventListener(
      "touchmove",
      function (event) {
        if (!swipe || event.touches.length !== 1) return;
        const touch = event.touches[0];
        if (touch.identifier !== swipe.id) return;
        const dx = touch.clientX - swipe.x;
        const dy = touch.clientY - swipe.y;
        if (!swipe.axis && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
          swipe.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
        }
        if (swipe.axis === "x") event.preventDefault();
      },
      { passive: false }
    );

    root.addEventListener(
      "touchend",
      function (event) {
        if (!swipe) return;
        const start = swipe;
        swipe = null;
        let touch = null;
        for (let i = 0; i < event.changedTouches.length; i += 1) {
          if (event.changedTouches[i].identifier === start.id) {
            touch = event.changedTouches[i];
            break;
          }
        }
        if (!touch || start.axis !== "x") return;
        const dx = touch.clientX - start.x;
        if (Math.abs(dx) < minDistance) return;
        if (dx < 0) next("slide");
        else prev("slide");
      },
      { passive: true }
    );

    root.addEventListener(
      "touchcancel",
      function () {
        swipe = null;
      },
      { passive: true }
    );
  }

  function isFullscreen() {
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  }

  function toggleFullscreen() {
    const target = root;
    if (isFullscreen()) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) exit.call(document);
    } else {
      const enter = target.requestFullscreen || target.webkitRequestFullscreen;
      if (enter) enter.call(target);
    }
    pokeIdle();
  }

  function syncFullscreenButton() {
    if (!fullBtn) return;
    const on = isFullscreen();
    fullBtn.setAttribute("aria-pressed", on ? "true" : "false");
    fullBtn.setAttribute("aria-label", on ? "Exit fullscreen" : "Fullscreen");
    const label = fullBtn.querySelector(".slideshow-full-label");
    if (label) label.textContent = on ? "Exit full screen" : "Full screen";
    root.classList.toggle("is-fullscreen", on);
  }

  function pokeIdle() {
    root.classList.remove("is-idle");
    if (state.idleTimer) window.clearTimeout(state.idleTimer);
    // Keep controls visible while paused so play is easy to find.
    if (!state.playing) return;
    state.idleTimer = window.setTimeout(function () {
      root.classList.add("is-idle");
    }, IDLE_MS);
  }

  bindSwipe();

  if (playBtn) playBtn.addEventListener("click", togglePlay);
  if (prevBtn) prevBtn.addEventListener("click", prev);
  if (nextBtn) nextBtn.addEventListener("click", next);
  if (fullBtn) fullBtn.addEventListener("click", toggleFullscreen);

  document.addEventListener("fullscreenchange", syncFullscreenButton);
  document.addEventListener("webkitfullscreenchange", syncFullscreenButton);

  document.addEventListener("keydown", function (event) {
    if (event.defaultPrevented) return;
    const tag = event.target && event.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (event.key === " " || event.code === "Space") {
      event.preventDefault();
      togglePlay();
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      next();
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      prev();
    } else if (event.key === "f" || event.key === "F") {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      event.preventDefault();
      toggleFullscreen();
    } else if (event.key === "Escape") {
      pokeIdle();
    } else {
      pokeIdle();
    }
  });

  ["mousemove", "pointerdown", "touchstart"].forEach(function (name) {
    root.addEventListener(name, pokeIdle, { passive: true });
  });

  window.addEventListener("resize", function () {
    if (state.front) fitText(state.front);
  });

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () {
      if (state.front) fitText(state.front);
    }).catch(function () {});
  }

  updatePlayButton();
  pokeIdle();
  setStatus("Loading wishes…", "loading");

  connectFirebase()
    .then(function (ok) {
      if (!ok) {
        applyList(readLocal());
        if (!state.wishes.length) setStatus("No wishes yet", "empty");
      }
    })
    .catch(function () {
      setStatus("The live wall could not be reached. Showing wishes from this browser.", "error");
      applyList(readLocal());
    });
}
