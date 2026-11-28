import { mountCaseCarousel } from "./case-carousel.js";
import { mountCaseExperiment } from "./case-experiments.js";

const $ = selector => document.querySelector(selector);
const $$ = selector => Array.from(document.querySelectorAll(selector));
const pages = $$(".page");
const navigation = $$(".topbar nav a, .page-dots a");
let navigationFrame = 0;

function markVisiblePage() {
  navigationFrame = 0;
  const midline = window.innerHeight / 2;
  const active = pages.find(page => {
    const bounds = page.getBoundingClientRect();
    return bounds.top <= midline && bounds.bottom > midline;
  });
  if (!active || document.body.dataset.page === active.id) return;
  document.body.dataset.page = active.id;
  for (const link of navigation) {
    if (link.hash === "#" + active.id) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}

function requestNavigationUpdate() {
  if (!navigationFrame) navigationFrame = requestAnimationFrame(markVisiblePage);
}
markVisiblePage();
window.addEventListener("scroll", requestNavigationUpdate, {passive: true});
window.addEventListener("resize", requestNavigationUpdate);

const caseCovers = $(".case-covers");
const detail = $("#detail-modal");
const detailContent = detail.querySelector(".modal-content");
const materials = new Map($$("template[data-case-detail]").map(template => [template.dataset.caseDetail, template]));
let detailTrigger;
let disposeExperiment;
mountCaseCarousel(caseCovers);

caseCovers.addEventListener("click", event => {
  const cover = event.target.closest(".case-cover");
  const material = cover && materials.get(cover.dataset.case);
  if (!material || detail.open) return;

  detailTrigger = cover;
  $("#modal-cover").src = cover.querySelector("img").src;
  $("#modal-title").textContent = cover.querySelector(".case-cover-title").textContent;
  $("#modal-body").replaceChildren(material.content.cloneNode(true));
  detail.showModal();
  detailContent.scrollTop = 0;
  disposeExperiment = mountCaseExperiment(detailContent.querySelector("[data-case-experiment]"));
});

detail.querySelector(".modal-close").addEventListener("click", () => detail.close());
detail.addEventListener("click", event => {
  if (event.target !== detail) return;
  const bounds = detail.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom) {
    detail.close();
  }
});
detail.addEventListener("close", () => {
  disposeExperiment?.();
  disposeExperiment = null;
  detailTrigger?.focus({preventScroll: true});
  detailTrigger = null;
});
