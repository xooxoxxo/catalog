// "The Scan" — scroll-driven motion for getcatalog.app.
// Progressive enhancement: the page is fully visible and usable without this.
// Reduced motion keeps the static layout and native scrolling.
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { exampleIndex } from "../lib/sequence";

// Give CSS ownership of positioning. ScrollTrigger only reads native progress,
// so a swipe, the keyboard and a jump to a fragment all use the same timeline.
function track(section: HTMLElement, render: (progress: number) => void, lead = "top top") {
  const stage = section.firstElementChild as HTMLElement;
  const measure = () => {
    section.classList.add("is-tracked");
    // Large type and short windows must be able to scroll through all the text.
    if (stage.offsetHeight > window.innerHeight + 1) section.classList.remove("is-tracked");
  };
  const update = (self: ScrollTrigger) => {
    render(section.classList.contains("is-tracked") ? self.progress : 1);
  };
  measure();
  ScrollTrigger.create({
    trigger: section, start: lead, end: "bottom bottom",
    onRefreshInit: measure, onRefresh: update, onUpdate: update,
  });
}

function examples(section: HTMLElement, selector: string) {
  const cards = section.querySelectorAll(selector);
  const markers = section.querySelectorAll(".check-progress span");
  let previous: number | undefined;
  track(section, (progress) => {
    // Animate the first card as it settles into place below the navigation.
    const index = progress === 0 ? -1 : exampleIndex(progress, cards.length);
    if (index === previous) return;
    previous = index;
    cards.forEach((card, i) => {
      card.classList.toggle("played", i <= index);
      card.classList.toggle("current", i === index);
      markers[i]?.classList.toggle("current", i === index);
    });
  }, "top 18%");
}

document.querySelectorAll(".reveal").forEach((el) => el.classList.add("is-in"));
gsap.registerPlugin(ScrollTrigger);
gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
  document.documentElement.classList.add("enhanced");

  // Smooth scroll, wired into ScrollTrigger's update loop.
  const lenis = new Lenis({ duration: 1.05 });
  lenis.on("scroll", ScrollTrigger.update);
  const tick = (time: number) => lenis.raf(time * 1000);
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(0);

  const EASE = "power3.out";

  // ---- Hero boot: the window "scans" awake ----
  const hero = document.querySelector<HTMLElement>("[data-scan]");
  if (hero) {
    const win = hero.querySelector(".aw");
    const rows = hero.querySelectorAll(".aw-row");
    const pills = hero.querySelectorAll(".aw-pill");
    const line = hero.querySelector(".scan-line");

    // Owl fades + scales in, then the wordmark text slides in.
    const owl = document.querySelector(".wordmark .owlmark");
    gsap.set(owl, { opacity: 0, scale: 0.85, transformOrigin: "left center" });
    gsap.set(".wordmark .wm-img", { opacity: 0, x: -8 });

    const tl = gsap.timeline({ defaults: { ease: EASE } });
    tl.to(owl, { opacity: 1, scale: 1, duration: 0.6, ease: "power3.out" })
      .to(".wordmark .wm-img", { opacity: 1, x: 0, duration: 0.4 }, "-=0.25")
      // fromTo (not from): the start state is also pre-set in CSS under .anim so
      // a cold load never flashes these before GSAP runs. from() would read the
      // CSS-hidden value as the END and never reveal them.
      .fromTo(".hero-copy h1", { y: 26, opacity: 0 }, { y: 0, opacity: 1, duration: 0.7 }, "-=0.2")
      .fromTo(".hero-copy .lede", { y: 18, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6 }, "-=0.45")
      .fromTo(".hero-copy .hero-cta", { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: 0.55 }, "-=0.4")
      .fromTo(win, { y: 34, opacity: 0, scale: 0.985 }, { y: 0, opacity: 1, scale: 1, duration: 0.8 }, "-=0.65");

    if (line) {
      tl.set(line, { opacity: 1, top: "0%" }, "-=0.25")
        .to(line, { top: "100%", duration: 0.85, ease: "power2.inOut" }, "<")
        .from(rows, { opacity: 0, x: -12, stagger: 0.06, duration: 0.4 }, "<0.08")
        .to(line, { opacity: 0, duration: 0.3 }, ">-0.15");
    }
    tl.from(pills, { opacity: 0, scale: 0.8, stagger: 0.12, duration: 0.4 }, ">-0.2");

    // Count the pill numbers up, landing as the pills settle.
    hero.querySelectorAll<HTMLElement>("[data-count]").forEach((el) => {
      const target = Number(el.dataset.count || "0");
      const obj = { v: 0 };
      gsap.to(obj, {
        v: target, duration: 0.7, ease: "power1.out", delay: Math.max(0, tl.duration() - 0.5),
        onUpdate: () => { el.textContent = String(Math.round(obj.v)); },
      });
    });
  }

  // ---- Scroll parallax: window + glow drift as the hero leaves ----
  const heroSt = { trigger: ".hero", start: "top top", end: "bottom top", scrub: true } as const;
  gsap.to(".hero-window", { yPercent: 12, ease: "none", scrollTrigger: heroSt });
  gsap.to(".hero-glow", { yPercent: 34, ease: "none", scrollTrigger: heroSt });

  // ---- Nav: hidden over the hero, slides in once scrolled past ----
  const nav = document.querySelector("[data-nav]");
  if (nav) {
    // .nav-armed (set pre-paint in head) hides it over the hero; reveal once past.
    ScrollTrigger.create({
      start: 0, end: "max",
      onUpdate: (self) => nav.classList.toggle("nav--shown", self.scroll() > window.innerHeight * 0.85),
    });
  }

  // ---- Sample scan ----
  const story = document.querySelector<HTMLElement>("[data-story]");
  if (story) {
    const w1 = story.querySelectorAll(".sline:not(.sline-dim) .sletter");
    const w2 = story.querySelectorAll(".sline-dim .sletter");
    const rows = gsap.utils.toArray<HTMLElement>(story.querySelectorAll(".pkg"));
    const list = story.querySelector(".story-list");
    const numEl = story.querySelector(".story-num");
    const forgotten = story.querySelectorAll(".pkg--forgotten");
    const massDim = rows.filter(
      (r) => !r.classList.contains("pkg--keep") && !r.classList.contains("pkg--cve") && !r.classList.contains("pkg--forgotten"),
    );
    const counter = { v: 0 };
    const countTarget = rows.length;
    if (numEl) numEl.textContent = "0";

    gsap.set(w1, { opacity: 0 });
    gsap.set(w2, { opacity: 0 });
    gsap.set(rows, { opacity: 0, y: 10 });
    gsap.set(list, { "--pkg-fs": "17px" });

    // Positions below are fractions of the (≈1.0) timeline; stagger uses
    // `amount` (total spread) so row count never balloons the duration.
    const tl = gsap.timeline({ paused: true, defaults: { ease: "none" } });
    tl.to(rows, { opacity: 1, y: 0, duration: 0.45, stagger: { amount: 0.42 } }, 0);            // flood starts first
    tl.to(list, { "--pkg-fs": "9.5px", duration: 0.5 }, 0);                                     // shrink to fit hundreds
    tl.to(counter, { v: countTarget, duration: 0.5, onUpdate: () => { if (numEl) numEl.textContent = String(Math.round(counter.v)); } }, 0);
    tl.to(w1, { opacity: 1, duration: 0.34, stagger: { amount: 0.42 } }, 0.18);                 // then the line builds, letter by letter
    tl.to(".story-risk", { opacity: 1, duration: 0.12 }, 0.5);                                  // risk count appears
    tl.to(forgotten, { opacity: 0, duration: 0.16, stagger: { amount: 0.08 } }, 0.5);           // some are forgotten
    tl.to(massDim, { opacity: 0.14, duration: 0.2 }, 0.72);                                     // the mass dims away
    tl.to(w2, { opacity: 1, duration: 0.3, stagger: { amount: 0.3 } }, 0.7);

    track(story, (progress) => {
      tl.progress(Math.min(1, progress / 0.9), false);
      story.classList.toggle("story--alerts", tl.time() >= 0.5);
    }, "top 25%");
  }

  const how = document.querySelector<HTMLElement>("[data-how]");
  if (how) examples(how, ".how-step");

  // ---- Search by name ----
  const cat = document.querySelector<HTMLElement>("[data-catalog-demo]");
  if (cat) {
    const qEl = cat.querySelector("[data-sd-query]");
    const countEl = cat.querySelector("[data-sd-count]");
    const rows = gsap.utils.toArray<HTMLElement>(cat.querySelectorAll(".sd-row"));
    const query = "git";
    // Leave time to read the final matches before the stage moves away.
    const apply = (progress: number) => {
      const typed = query.slice(0, exampleIndex(progress, query.length + 1));
      if (qEl?.textContent === typed) return;
      if (qEl) qEl.textContent = typed;
      let shown = 0;
      rows.forEach((row) => {
        const match = !typed || (row.dataset.name || "").toLowerCase().includes(typed);
        row.classList.toggle("is-hidden", !match);
        if (match) shown++;
      });
      if (countEl) countEl.textContent = String(shown);
    };
    // Keep the full list in normal flow if the screen cannot fit this demo.
    // Collapsing rows in that layout would move every section below it.
    track(cat, (progress) => apply(cat.classList.contains("is-tracked") ? progress : 0));
  }

  // ---- Describe a tool ----
  const dd = document.querySelector<HTMLElement>("[data-describe-demo]");
  if (dd) {
    const btn = dd.querySelector("[data-dd-btn]");
    const empty = dd.querySelector("[data-dd-empty]");
    const spinner = dd.querySelector("[data-dd-spinner]");
    const desc = dd.querySelector("[data-dd-desc]");
    const tags = dd.querySelectorAll("[data-dd-tag]");
    // The full result remains visible without JavaScript or with reduced motion.
    gsap.set(empty, { opacity: 1 });
    gsap.set(desc, { opacity: 0, y: 10 });
    gsap.set(tags, { opacity: 0, y: 8 });
    const dtl = gsap.timeline({ paused: true });
    dtl.to(btn, { scale: 0.94, duration: 0.05 }, 0.26).to(btn, { scale: 1, duration: 0.05 }, 0.32);
    dtl.to(empty, { opacity: 0, duration: 0.08 }, 0.3);
    dtl.to(spinner, { opacity: 1, duration: 0.08 }, 0.33);
    dtl.to(dd.querySelector(".dd-ring"), { rotation: 360, duration: 0.3, ease: "none" }, 0.33);
    dtl.to(spinner, { opacity: 0, duration: 0.08 }, 0.56);
    dtl.to(desc, { opacity: 1, y: 0, duration: 0.18 }, 0.58);
    dtl.to(tags, { opacity: 1, y: 0, duration: 0.16, stagger: { amount: 0.12 } }, 0.66);
    track(dd, (progress) => dtl.progress(Math.min(1, progress / 0.8)));
  }

  const checks = document.querySelector<HTMLElement>("#checks");
  if (checks) examples(checks, "[data-check]");

  // Rise once for the remaining unpinned content.
  gsap.utils.toArray<HTMLElement>(".r-up").forEach((el) => {
    gsap.from(el, {
      y: 28, opacity: 0, duration: 0.6, ease: EASE,
      scrollTrigger: { trigger: el, start: "top 88%" },
    });
  });

  ScrollTrigger.refresh();
  return () => {
    gsap.ticker.remove(tick);
    lenis.destroy();
    document.documentElement.classList.remove("enhanced", "anim", "nav-armed");
    document.querySelectorAll(".is-tracked").forEach((el) => el.classList.remove("is-tracked"));
    story?.classList.remove("story--alerts");
    const count = story?.querySelector(".story-num");
    if (count && story) count.textContent = String(story.querySelectorAll(".pkg").length);
    cat?.querySelectorAll(".is-hidden").forEach((el) => el.classList.remove("is-hidden"));
    const query = cat?.querySelector("[data-sd-query]");
    const total = cat?.querySelector("[data-sd-count]");
    if (query) query.textContent = "";
    if (total && cat) total.textContent = String(cat.querySelectorAll(".sd-row").length);
  };
});
