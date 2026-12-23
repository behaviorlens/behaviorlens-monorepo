// Each entry represents one fictional participant. Consecutive attempts in a study
// share a participant, but start with a fresh cart and their own recording.
import { byTestId, click, pause, type } from './journeys.mjs';

// A string is a shop test id, a number is reading time in milliseconds.
const walk = (...steps) => async page => {
  for (const step of steps) {
    if (typeof step === 'number') await pause(step);
    else if (typeof step === 'function') await step(page);
    else {
      const target = page.getByTestId(step);
      await target.scrollIntoViewIfNeeded();
      await click(page, byTestId(step));
    }
  }
};

const search = query => walk(page => type(page, 'search-input', query), 'search-submit', 1200);
const total = page => click(page, byTestId('cart-total'), { times: 5 });
const scroll = async page => {
  for (let i = 0; i < 6; i += 1) {
    await page.mouse.wheel(0, 85);
    await pause(100);
  }
  await pause(1400);
};
const pay = async page => {
  await walk('checkout-button', 900)(page);
  for (const [field, value] of Object.entries({
    fullName: 'Demo Shopper', email: 'shopper@example.com', address: '7 Example Road',
    city: 'Ankara', cardNumber: '4242 4242 4242 4242'
  })) {
    const id = `checkout-${field}`;
    await page.getByTestId(id).scrollIntoViewIfNeeded();
    await type(page, id, value);
  }
  await walk('place-order')(page);
  await page.getByTestId('order-confirmation').waitFor();
  await pause(1800);
};

const lamp = walk('nav-category-desk', 1100, 'product-link-p9', 1700, 'add-to-cart');
const blanket = walk('product-link-p6', 1600, 'add-to-cart', 'go-to-cart', 1400);
const kitchen = walk('product-link-p1', 900, 'add-to-cart', 'nav-category-kitchen',
  'product-link-p2', 1300, 'add-to-cart', 'go-to-cart', 1900);
const outdoor = walk('nav-category-outdoor', 1300);
const compare = walk(outdoor, 'product-link-p5', 2400, outdoor, 'product-link-p7', 2100);
const attempt = (task, reason, run, review) => ({ task, reason, run, review });
const success = (task, run, review) => attempt(task, 'criteria_met', run, review);

export const participants = [
  {
    visitor: 'Leah Ortiz', study: 'baseline', attempts: [
      success('baseline', walk(search('desk lamp'), 'product-link-p9', 1900,
        'add-to-cart', 'go-to-cart', 1600, pay), {
        priority: 'low', resolved: true,
        text: 'Lowercase search leads directly to the lamp. Compare the visible checkout button below the total with the hidden link in Grace Kim’s cart.'
      })
    ]
  },
  {
    visitor: 'Owen Hill', study: 'baseline', attempts: [
      success('baseline', walk(lamp, 'go-to-cart', 1500, pay))
    ]
  },
  {
    visitor: 'Zoe Wilson', study: 'baseline', attempts: [
      attempt('baseline', 'criteria_not_met', walk('product-link-p9', 1600, 'add-to-cart',
        'go-to-cart', 'checkout-button', 1900, 'place-order', 3200))
    ]
  },
  {
    visitor: 'Mila Reyes', study: 'cart', attempts: [
      attempt('editCart', 'failure_criteria_met', walk(kitchen, pay), {
        priority: 'high', text: 'The mug is still in the order. The minus sign is the only way to remove the last unit. Try a separate Remove action.'
      }),
      attempt('checkout', 'time_limit', walk(blanket, total, 12000, 'nav-category-outdoor',
        1600, 'product-link-p6', 3200, 'nav-cart', 11000, total, 3200))
    ]
  },
  {
    visitor: 'Nora Patel', study: 'cart', attempts: [
      success('editCart', walk(kitchen, 'decrease-p1', 1800, pay), {
        priority: 'low', resolved: true, text: 'Watch the total change after removing the mug. The order confirmation contains just the kettle.'
      }),
      success('checkout', walk(blanket, 1800, scroll, 'checkout-button', 1000))
    ]
  },
  {
    visitor: 'Eden Cole', study: 'outdoor', attempts: [
      success('findOutdoor', walk('nav-all', scroll, outdoor, 'product-link-p8', 2300)),
      success('buyTwoItems', walk(outdoor, 'product-link-p7', 1400, 'add-to-cart',
        outdoor, 'product-link-p5', 2000, 'add-to-cart', 'go-to-cart', 1500, pay))
    ]
  },
  {
    visitor: 'Jon Bell', study: 'outdoor', attempts: [
      attempt('findOutdoor', 'criteria_not_met', walk(search('blanket'), 'product-link-p6', 2000), {
        priority: 'medium', text: 'The shopper found an outdoor item by searching. The task specifically asks for the category page, so this route does not satisfy the rule.'
      }),
      success('buyTwoItems', walk(blanket, 'increase-p6', 1200, pay))
    ]
  },
  {
    visitor: 'Priya Das', study: 'outdoor', attempts: [
      success('findOutdoor', walk('nav-category-kitchen', 900, outdoor)),
      attempt('buyTwoItems', 'recording_incomplete', walk(outdoor, 'product-link-p7', 1800,
        'add-to-cart', 'go-to-cart', 'increase-p7', 'checkout-button', 2400))
    ]
  },
  {
    visitor: 'Theo Brooks', study: 'gifts', attempts: [
      success('compare', compare),
      success('budget', walk('nav-category-desk', 'product-link-p12', 2100,
        'nav-category-desk', 900, 'product-link-p11', 1800))
    ]
  },
  {
    visitor: 'Isla Chen', study: 'gifts', attempts: [
      attempt('compare', 'criteria_not_met', walk(outdoor, 'product-link-p5', 3000, outdoor)),
      success('budget', walk(search('notebook'), 'product-link-p10', 2100))
    ]
  },
  {
    visitor: 'Luis Moreno', study: 'gifts', attempts: [
      success('compare', walk(search('bottle'), 'product-link-p7', 1600, outdoor,
        'product-link-p5', 2100)),
      attempt('budget', 'gave_up', walk('nav-category-desk', 900))
    ]
  },
  {
    visitor: 'Eva Martin', study: 'lamp', attempts: [
      attempt('buyLamp', 'failure_criteria_met', walk('product-link-p1', 1500,
        'add-to-cart', 'go-to-cart', scroll, pay)),
      success('addLampToCart', lamp)
    ]
  },
  {
    visitor: 'Leo Bennett', study: 'lamp', attempts: [
      attempt('buyLamp', 'criteria_not_met', walk(lamp, 'go-to-cart', 2100)),
      attempt('addLampToCart', 'criteria_not_met', walk('nav-category-desk',
        'product-link-p9', 2100, 'nav-category-desk', 1200))
    ]
  },
  {
    visitor: 'Grace Kim', study: 'lamp', attempts: [
      attempt('buyLamp', 'gave_up', walk(lamp, 'go-to-cart', 1500, total, 2400,
        page => click(page, 'h1', { times: 4 }), 2500), {
        priority: 'critical', bookmark: true,
        text: 'Repeated clicks on the total and cart heading. The checkout link is below the fold. Compare this with Casey Morgan’s completed checkout.'
      }),
      success('addLampToCart', walk(search('desk lamp'), 'product-link-p9', 1300, 'add-to-cart'))
    ]
  },
  {
    visitor: 'Jamie Stone', study: 'lamp', attempts: [
      success('buyLamp', walk(search('Desk Lamp'), 'product-link-p9', 2000, 'add-to-cart',
        'go-to-cart', 1800, scroll, pay))
    ]
  }
];
