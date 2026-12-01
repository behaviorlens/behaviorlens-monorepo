// How the runner operates the browser for an agent action. Two drivers with the
// same interface:
//   - direct: Playwright's instant clicks and fills (experiment v1).
//   - human:  the mouse travels to each target, the page scrolls with the wheel,
//             text is typed key by key, with short pauses. Replays then look like
//             a person browsing (experiment v2).
// The driver changes only what happens in the browser, never what the agent
// sees or how many actions it uses.

const wait = ms => new Promise(resolve => { setTimeout(resolve, ms); });
const between = (min, max) => min + Math.random() * (max - min);

export const createDirectInput = page => ({
  mode: 'direct',
  click: selector => page.click(selector),
  type: (selector, text) => page.fill(selector, text),
  reveal: async () => {},
  pause: async () => {}
});

export const createHumanInput = page => {
  let mouse = { x: 640, y: 160 };

  // Moves along a slight arc, at a speed that depends on the distance.
  const moveTo = async (x, y) => {
    const dx = x - mouse.x;
    const dy = y - mouse.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 2) return;
    const steps = Math.max(10, Math.min(45, Math.round(distance / 18)));
    const bend = between(-0.12, 0.12) * distance;
    const nx = distance ? -dy / distance : 0;
    const ny = distance ? dx / distance : 0;
    for (let i = 1; i <= steps; i += 1) {
      const t = i / steps;
      const ease = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      const arc = Math.sin(Math.PI * t) * bend;
      await page.mouse.move(mouse.x + dx * ease + nx * arc, mouse.y + dy * ease + ny * arc);
      await wait(between(8, 16));
    }
    mouse = { x, y };
  };

  // Wheel-scrolls until the element is comfortably inside the viewport.
  const reveal = async selector => {
    const locator = page.locator(selector).first();
    const viewport = page.viewportSize() || { width: 1280, height: 900 };
    let lastTop = null;
    for (let i = 0; i < 25; i += 1) {
      const box = await locator.boundingBox();
      if (!box) return;
      const top = box.y;
      const bottom = box.y + Math.min(box.height, viewport.height - 160);
      // Already on screen: no scrolling (a person does not scroll to click a header link).
      if (top >= 0 && bottom <= viewport.height) return;
      if (lastTop !== null && Math.abs(lastTop - top) < 1) return; // cannot scroll further
      lastTop = top;
      const needed = top < 0 ? top - 140 : bottom - (viewport.height - 140);
      const delta = Math.sign(needed) * Math.min(Math.abs(needed), between(220, 320));
      await moveTo(Math.min(Math.max(mouse.x, 200), viewport.width - 200), Math.min(Math.max(mouse.y, 200), viewport.height - 200));
      await page.mouse.wheel(0, delta);
      await wait(between(110, 200));
    }
  };

  const click = async selector => {
    const locator = page.locator(selector).first();
    await locator.waitFor({ state: 'visible', timeout: 10000 });
    await reveal(selector);
    const box = await locator.boundingBox();
    if (!box) {
      await locator.click();
      return;
    }
    await moveTo(box.x + box.width * between(0.3, 0.7), box.y + box.height * between(0.35, 0.65));
    await wait(between(120, 300));
    await page.mouse.down();
    await wait(between(50, 110));
    await page.mouse.up();
  };

  const type = async (selector, text) => {
    await click(selector);
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Backspace');
    await page.keyboard.type(text, { delay: between(60, 120) });
    await wait(between(200, 400));
  };

  return {
    mode: 'human',
    click,
    type,
    reveal,
    pause: (min = 400, max = 900) => wait(between(min, max))
  };
};

export const createInput = (page, mode) => (mode === 'human' ? createHumanInput(page) : createDirectInput(page));
