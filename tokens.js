// The header's count of tokens Vibeware has used today, from Tokenware. When a
// check finds more, the number counts up to it over the time until the next one,
// rolling the digits that change like an odometer.

const CHECK_SECONDS = 60;
/** Height of a digit, and how far it jumps at a time: the size of the plate's grains. */
const DIGIT_PX = 28, STEP_PX = 4;

const counter = document.querySelector(".tokens");
const number = counter.querySelector(".number");
const still = matchMedia("(prefers-reduced-motion: reduce)");

let shown = 0, total = 0, step = 0, seconds = 0;

function show(value) {
  shown = value;
  const text = Math.round(value).toLocaleString("en-US");
  number.ariaLabel = text;
  if (text.length !== number.children.length) {
    number.replaceChildren(...Array.from(text, (character) => {
      const slot = document.createElement("span");
      slot.className = character === "," ? "" : "digit";
      slot.append(document.createElement("span"));
      slot.firstChild.textContent = character === "," ? "," : "0";
      return slot;
    }));
  }
  Array.from(text, (character, i) => roll(number.children[i].firstChild, character, text.length - 1 - i));
}

/** Moves a digit up and out while the next follows from below. Later places start slightly later. */
function roll(digit, next, place) {
  const old = digit.textContent;
  if (old === next) return;
  digit.textContent = next;
  if (still.matches) return;
  digit.dataset.old = old;
  digit.animate([{ transform: "none" }, { transform: `translateY(-${DIGIT_PX}px)` }], {
    duration: 350,
    delay: place * 30,
    easing: `steps(${DIGIT_PX / STEP_PX})`,
  }).onfinish = () => delete digit.dataset.old;
}

async function check() {
  // Days on Tokenware's own page are UTC too.
  const today = new Date().toISOString().slice(0, 10);
  const response = await fetch(`https://tokens.vibewa.re/api/usage?from=${today}&to=${today}`);
  if (!response.ok) return;
  const { usage } = await response.json();
  total = usage.reduce((sum, row) => sum + row.inputTokens + row.outputTokens + row.cacheReadTokens + row.cacheWriteTokens, 0);
  step = (total - shown) / CHECK_SECONDS;
  // Start at the real number, and go straight back down when a new day begins.
  if (counter.hidden || total < shown || still.matches) show(total);
  counter.hidden = false;
}

function tick() {
  if (document.hidden) return;
  if (shown < total) show(Math.min(total, shown + step));
  if (++seconds % CHECK_SECONDS === 0) update();
}

// If Tokenware can't be reached, the last number stays, or the counter stays hidden.
const update = () => check().catch(() => {});

update();
setInterval(tick, 1000);
