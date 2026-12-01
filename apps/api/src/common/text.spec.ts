import { excerpt, extractMentions, hotScore, slugify } from './text';
import { scoreToxicity } from './toxicity';
import { WebhooksService } from '../notify/webhooks.service';
import { createHmac } from 'crypto';

describe('slugify', () => {
  it('lower-cases and dashes', () => expect(slugify('Help & Support!')).toBe('help-support'));
  it('strips accents', () => expect(slugify('Café Crème')).toBe('cafe-creme'));
  it('caps length', () => expect(slugify('a'.repeat(200))).toHaveLength(64));
});

describe('extractMentions', () => {
  it('finds unique lower-cased usernames', () => {
    expect(extractMentions('hey @Priya and @leo, also @priya again').sort()).toEqual(['leo', 'priya']);
  });
  it('ignores emails and code', () => {
    expect(extractMentions('mail ava@hearth.dev or run `@decorator` then\n```\n@inside\n```')).toEqual([]);
  });
  it('requires 2+ chars', () => expect(extractMentions('@a @ab')).toEqual(['ab']));
});

describe('excerpt', () => {
  it('strips markdown syntax', () => {
    expect(excerpt('# Title\n\n**bold** and [link](http://x) `code`')).toBe('Title bold and link code');
  });
  it('drops code blocks, images and table separators', () => {
    expect(excerpt('a\n```js\nconst x = 1\n```\n![img](/u.png)\n| A | B |\n|---|---|\n| 1 | 2 |')).toBe('a A B 1 2');
  });
  it('truncates with an ellipsis', () => {
    const out = excerpt('word '.repeat(100), 20);
    expect(out.length).toBeLessThanOrEqual(20);
    expect(out.endsWith('…')).toBe(true);
  });
});

describe('hotScore', () => {
  const now = new Date();
  const dayAgo = new Date(Date.now() - 24 * 3600_000);
  it('ranks newer above older at equal score', () => expect(hotScore(10, now)).toBeGreaterThan(hotScore(10, dayAgo)));
  it('ranks higher score above lower at equal age', () => expect(hotScore(100, now)).toBeGreaterThan(hotScore(5, now)));
  it('a fresh post can beat an older popular one', () => expect(hotScore(3, now)).toBeGreaterThan(hotScore(50, dayAgo)));
  it('penalises negative scores', () => expect(hotScore(-10, now)).toBeLessThan(hotScore(0, now)));
});

describe('scoreToxicity', () => {
  it('scores friendly text as 0', () => expect(scoreToxicity('Thanks so much, this helped!').score).toBe(0));
  it('flags insults above the default threshold', () => {
    const r = scoreToxicity('you are a stupid idiot, pathetic');
    expect(r.score).toBeGreaterThanOrEqual(0.6);
    expect(r.reasons).toEqual(expect.arrayContaining(['word:stupid', 'word:idiot']));
  });
  it('detects spam patterns', () => {
    const r = scoreToxicity('FREE MONEY click here https://a.x https://b.x https://c.x https://d.x');
    expect(r.reasons).toEqual(expect.arrayContaining(['spam-phrase', 'many-links']));
    expect(r.score).toBe(1);
  });
  it('is capped at 1', () => expect(scoreToxicity('idiot '.repeat(50)).score).toBe(1));
});

describe('WebhooksService.sign', () => {
  it('produces a GitHub-style sha256 HMAC header', () => {
    const body = JSON.stringify({ event: 'post.created' });
    const expected = 'sha256=' + createHmac('sha256', 's3cret').update(body).digest('hex');
    expect(WebhooksService.sign('s3cret', body)).toBe(expected);
  });
});
