// Reads the newest commit of a repository over the git protocol, which needs no token, no webhook and no API quota.
const GITHUB_WAIT_MS = 5000;

// What GitHub shows someone without an account, which is how a pod clones: { state, sha }. With `authorization`, what it shows its holder
// (src/private-repo.js). state is 'public', 'empty' (no commit yet),
// 'hidden' (private, or it does not exist: GitHub does not say which) or 'unknown' (GitHub gave no usable answer).
export async function readRepo(owner, repo, fetchImpl = fetch, authorization = null) {
  try {
    const res = await fetchImpl(`https://github.com/${owner}/${repo}.git/info/refs?service=git-upload-pack`, { headers: { 'user-agent': 'git/flisk-ship', ...(authorization ? { authorization } : {}) }, signal: AbortSignal.timeout(GITHUB_WAIT_MS) });
    if (res.status === 401 || res.status === 404) { await res.body?.cancel(); return { state: 'hidden', sha: null }; }
    if (!res.ok || !res.body) return { state: 'unknown', sha: null };
    // HEAD is the first ref. A big repository lists thousands more, so stop as soon as it was read.
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let text = '';
    while (!text.includes('\0')) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
    }
    await reader.cancel();
    const sha = /([0-9a-f]{40}) HEAD\0/.exec(text)?.[1] || null;
    return { state: sha ? 'public' : text.includes('capabilities^{}') ? 'empty' : 'unknown', sha };
  } catch {
    return { state: 'unknown', sha: null };
  }
}
