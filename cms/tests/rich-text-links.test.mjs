import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { renderEntryMarkdown } = require(path.join(process.env.TEAMUP_TEST_BUILD, 'services', 'markdown.js'));
const uid = 'api::faq-item.faq-item';
const strapi = { contentTypes: { [uid]: { attributes: { answer: { type: 'blocks' } } } } };
const publicUrl = 'https://club.example/faq';
const text = (value) => ({ type: 'text', text: value });
const link = (url, ...children) => ({ type: 'link', url, children });
const paragraph = (...children) => ({ type: 'paragraph', children });
const listItem = (...children) => ({ type: 'list-item', children });
const list = (format, ...children) => ({ type: 'list', format, children });
const render = (...answer) => renderEntryMarkdown({ strapi, uid, publicUrl, entry: { answer } });

test('indexes action links and contact links with the surrounding FAQ text and page source', () => {
  const actionUrl = 'https://forms.example/guest?lang=en&member=1';
  const result = render(paragraph(text('Use the '), link(actionUrl, text('Guest '), text('Form')),
    text(' or email '), link('mailto:info@club.example', text('Member Services')), text('.')));
  assert.ok(result.includes(`Use the [Guest Form](${actionUrl}) or email [Member Services](mailto:info@club.example).`));
  assert.ok(result.includes(publicUrl));
});

test('resolves internal links, keeps unlabeled destinations and ignores malformed editor links', () => {
  const result = render(paragraph(link('/membership', text('')), text(' / '),
    link('Thinkspace: Reserve meeting rooms.', text('Desk')), text(' / '),
    link('https://forms.example/guest', text('https://forms.example/guest'))));
  assert.ok(result.includes('https://club.example/membership / Desk / https://forms.example/guest'));
  assert.ok(!result.includes('Thinkspace:'));
});

test('formats bulleted lists cleanly, separates adjacent links, and uses FAQ question as title', () => {
  const faqStrapi = {
    contentTypes: {
      [uid]: {
        info: { displayName: 'FAQ: Items' },
        attributes: {
          question: { type: 'string' },
          answer: { type: 'blocks' },
        },
      },
    },
  };
  const result = renderEntryMarkdown({
    strapi: faqStrapi,
    uid,
    publicUrl: 'https://club.example/faq#online-order-forms',
    entry: {
      question: "Can I access the Club's Online Order Forms using TAC Connect? ",
      answer: [
        paragraph(text('Access the forms directly below:')),
        list(
          'unordered',
          listItem(text('TAC2Go! - '), link('https://amclub.jotform.com/form/TAC2Go', text('https://amclub.jotform.com/form/TAC2Go'))),
          listItem(
            text('Essentials2Go! - '),
            link('https://amclub.jotform.com/form/Essentials2Go', text('https://amclub.jotform.com/form/Essentials2Go')),
            link('https://club.example/dining#club-favorites-straight-to-your-door', text('')),
          ),
        ),
      ],
    },
  });
  assert.match(result, /^# Can I access the Club's Online Order Forms using TAC Connect\?/);
  assert.doesNotMatch(result, /FAQ: Items/);
  assert.doesNotMatch(result, /Essentials2Gohttps:/, 'adjacent links must never concatenate into one broken URL');
  assert.ok(result.includes('- TAC2Go! - https://amclub.jotform.com/form/TAC2Go\n- Essentials2Go! - https://amclub.jotform.com/form/Essentials2Go https://club.example/dining#club-favorites-straight-to-your-door'));
  assert.ok(result.includes('https://club.example/faq#online-order-forms'));
});

test('emits section deep-link #anchor URLs, resolves relative block CTAs, and renders overlay descriptions', () => {
  const diningUid = 'api::dining-page.dining-page';
  const diningStrapi = {
    contentTypes: {
      [diningUid]: {
        attributes: {
          title: { type: 'string' },
          hero: { type: 'component', component: 'blocks.hero' },
          clubFavorites: { type: 'component', component: 'blocks.card-grid' },
          essentials: { type: 'component', component: 'blocks.overlay-section' },
        },
      },
    },
  };
  const md = renderEntryMarkdown({
    strapi: diningStrapi,
    uid: diningUid,
    publicUrl: 'https://club.example/dining',
    entry: {
      title: 'Dining & Retail',
      hero: { heading: 'Dining & Retail', subheading: 'Drink for leisure.' },
      clubFavorites: {
        heading: 'Club Favorites, Straight to Your Door',
        subheading: 'Delivery and takeaway services.',
        cards: [
          {
            heading: 'TAC2Go!',
            description: 'Club favorites at home.',
            cta: { label: 'Order Now', href: 'https://amclub.jotform.com/form/TAC2Go' },
          },
        ],
      },
      essentials: {
        heading: 'Essentials',
        description: 'Essentials2Go! online platform for delivery or collection.',
        ctas: [
          { label: 'Essentials2Go!', href: 'https://amclub.jotform.com/form/Essentials2Go' },
          { label: 'Retail Store', href: '/dining/essentials' },
        ],
      },
    },
  });
  assert.ok(md.includes('Source: [Dining & Retail — Club Favorites, Straight to Your Door](https://club.example/dining#club-favorites-straight-to-your-door)'));
  assert.ok(md.includes('Essentials2Go! online platform for delivery or collection.'));
  assert.ok(md.includes('- Retail Store → https://club.example/dining/essentials'));
  assert.ok(md.includes('Source: [Dining & Retail — Essentials](https://club.example/dining#essentials)'));
});
