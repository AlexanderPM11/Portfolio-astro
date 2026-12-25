import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { embedUrl, extractYoutubeId, thumbnailUrl } from './youtube.ts';

const ID = 'dQw4w9WgXcQ';

describe('extractYoutubeId', () => {
  it('reads every supported link shape', () => {
    const links = [
      `https://www.youtube.com/watch?v=${ID}`,
      `https://youtube.com/watch?feature=share&v=${ID}&t=42s`,
      `https://m.youtube.com/watch?v=${ID}`,
      `https://music.youtube.com/watch?v=${ID}&list=abc`,
      `https://youtu.be/${ID}?si=xyz`,
      `https://www.youtube.com/embed/${ID}`,
      `https://www.youtube-nocookie.com/embed/${ID}`,
      `https://www.youtube.com/shorts/${ID}`,
      `https://www.youtube.com/live/${ID}?feature=share`,
      `http://youtu.be/${ID}`,
      `  youtu.be/${ID}  `,
      `www.youtube.com/watch?v=${ID}`,
    ];
    for (const link of links) assert.equal(extractYoutubeId(link), ID, link);
  });

  it('accepts ids with - and _', () => {
    assert.equal(extractYoutubeId('https://youtu.be/a-b_c-d_e-f'), 'a-b_c-d_e-f');
  });

  it('returns null for anything else and never throws', () => {
    const bad: unknown[] = [
      '',
      '   ',
      'hola',
      ID,
      null,
      undefined,
      42,
      {},
      `https://vimeo.com/${ID}`,
      `https://evil.test/watch?v=${ID}`,
      `https://youtube.com.evil.test/watch?v=${ID}`,
      'https://www.youtube.com/watch?v=short',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQextra',
      'https://www.youtube.com/watch',
      'https://www.youtube.com/live',
      'https://youtu.be/',
      `javascript:alert(1)//youtu.be/${ID}`,
      `ftp://youtu.be/${ID}`,
      'https://youtu.be/dQw4w9WgXc!',
      `https://www.youtube.com/watch?v=${ID} otro`,
    ];
    for (const value of bad) assert.equal(extractYoutubeId(value), null, String(value));
  });
});

describe('urls', () => {
  it('builds the privacy-friendly embed and the thumbnail', () => {
    assert.equal(embedUrl(ID), `https://www.youtube-nocookie.com/embed/${ID}`);
    assert.equal(thumbnailUrl(ID), `https://i.ytimg.com/vi/${ID}/hqdefault.jpg`);
  });
});
