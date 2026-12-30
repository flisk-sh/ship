// Many people deploy one public repository. Each of them gets an address with their own name (ADR 0059).
import { describe, expect, test } from 'bun:test';
import { freeSlug } from '../src/domain.js';
import { fakeD1 } from './d1.js';

const add = async (db, owner, repo, login) => {
  const slug = await freeSlug(db, owner, repo, login, () => 'abc123');
  db.raw.run('INSERT INTO projects (id, owner, repo, user_login, slug, created_at) VALUES (?, ?, ?, ?, ?, ?)', [`${login}/${repo}/${slug}`, owner, repo, login, slug, 'now']);
  return slug;
};

describe('the long address', () => {
  test('the starter page is named after each person who puts it online', async () => {
    const db = fakeD1();
    expect(await add(db, 'flisk-sh', 'platform', 'kburym')).toBe('page-kburym');
    expect(await add(db, 'Flisk-sh', 'Platform', 'Ana')).toBe('page-ana');
  });

  test("a second person who deploys one repository gets their own name, not random characters", async () => {
    const db = fakeD1();
    expect(await add(db, 'octo', 'hello', 'ana')).toBe('hello-ana');
    expect(await add(db, 'octo', 'hello', 'ben')).toBe('hello-ben');
    // The owner still gets theirs, however late.
    expect(await add(db, 'octo', 'hello', 'octo')).toBe('hello-octo');
  });

  test('the same name twice still gets random characters', async () => {
    const db = fakeD1();
    await add(db, 'octo', 'hello', 'ana');
    expect(await add(db, 'other', 'hello', 'ana')).toBe('hello-ana-abc123');
  });
});
