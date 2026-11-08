import { test } from 'node:test'
import process from 'node:process'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

test('comment avatars use current profiles and only non-Google profiles offer photo uploads', async () => {
  const result = await build({
    stdin: { resolveDir: fileURLToPath(new URL('../', import.meta.url)), contents: `
      import React from 'react';
      import { renderToStaticMarkup } from 'react-dom/server';
      import assert from 'node:assert/strict';
      import ReviewDiscussion from './src/components/ReviewDiscussion.jsx';
      import { Account } from './src/pages/Account.jsx';
      const members = [
        { id: 'alice', name: 'Alice', photoURL: 'https://example.com/alice.webp' },
        { id: 'bob', name: 'Bob', photoURL: 'https://example.com/current-bob.webp' },
      ];
      const comment = { id: 'c1', authorId: 'bob', author: 'Bob', content: 'Reviewed.', date: '2026-11-08T00:00:00Z', photoURL: 'https://example.com/old-bob.webp' };
      const html = renderToStaticMarkup(React.createElement(ReviewDiscussion, { members, comments: [comment] }));
      assert.match(html, /src="https:\\/\\/example.com\\/current-bob.webp"/);
      assert(!html.includes('old-bob.webp'));
      const legacy = renderToStaticMarkup(React.createElement(ReviewDiscussion, {
        members: members.map(({ id, ...member }) => member), comments: [{ ...comment, authorId: undefined, photoURL: undefined }],
      }));
      assert.match(legacy, /current-bob.webp/);
      const google = renderToStaticMarkup(React.createElement(Account, { user: { name: 'Google member', email: 'google@example.com', canUploadPhoto: false, emailVerified: true } }));
      assert(!google.includes('Upload photo'));
      assert(google.includes('managed by your Google account'));
      const email = renderToStaticMarkup(React.createElement(Account, { user: { name: 'Email member', email: 'email@example.com', canUploadPhoto: true, emailVerified: true } }));
      assert(email.includes('Upload photo'));
    ` },
    bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', write: false,
  })
  execFileSync(process.execPath, ['-'], { input: result.outputFiles[0].text, stdio: ['pipe', 'pipe', 'pipe'] })
})
